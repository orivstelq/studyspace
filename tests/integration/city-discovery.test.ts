import "dotenv/config";
import { createHash } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PrismaClient } from "../../src/generated/prisma/client";
import { privateDatabase } from "../../src/lib/db/private-client";
import { ProviderError } from "../../src/features/city-discovery/provider";
import { discoverCity, discoverNearby } from "../../src/features/city-discovery/search";
import { searchCell } from "../../src/features/city-discovery/geo";
import { parseCitySearch } from "../../src/features/city-discovery/input";
import { getTestDatabaseUrl, type TestDatabaseUrlKey } from "../helpers/test-database";

vi.mock("server-only", () => ({}));
vi.mock("../../src/lib/db/private-client", () => ({ privateDatabase: vi.fn() }));

function testClient(role: TestDatabaseUrlKey) {
    return new PrismaClient({ adapter: new PrismaPg({ connectionString: getTestDatabaseUrl(role), max: 4 }) });
}

const providerKey = (provider: "geocode" | "places") =>
    createHash("sha256").update(`studyspace-discovery-global:${provider}`).digest("hex");
const providers = [providerKey("geocode"), providerKey("places")];
const cityRow = (id: number, state: string) => ({
    osm_type: "relation", osm_id: id, name: "Springfield", addresstype: "city",
    lat: "39.8", lon: "-89.65", address: { country_code: "us", state },
});
const result = { elements: [
    { type: "node", id: 50, lat: 39.8, lon: -89.65, tags: { amenity: "library", name: "City Library" } },
] };

describe("city discovery storage with PostgreSQL runtime roles", () => {
    const admin = testClient("DIRECT_URL");
    const runtime = testClient("FAVORITES_DATABASE_URL");
    const publicRuntime = testClient("DATABASE_URL");
    const query = parseCitySearch({ query: "Springfield" })!;

    beforeEach(async () => {
        await admin.cityDiscoveryCache.deleteMany();
        await admin.rateLimitBucket.deleteMany({ where: { key: { in: providers } } });
        vi.mocked(privateDatabase).mockReturnValue(runtime);
        vi.stubEnv("DISCOVERY_USER_AGENT", "StudySpace integration test");
        vi.stubEnv("DISCOVERY_NOMINATIM_URL", "https://test-geocoder.example/search");
        vi.stubEnv("DISCOVERY_OVERPASS_URL", "https://test-overpass.example/interpreter");
    });

    afterEach(() => {
        vi.unstubAllEnvs();
        vi.unstubAllGlobals();
    });

    afterAll(async () => {
        await admin.cityDiscoveryCache.deleteMany();
        await admin.rateLimitBucket.deleteMany({ where: { key: { in: providers } } });
        await Promise.all([admin.$disconnect(), runtime.$disconnect(), publicRuntime.$disconnect()]);
    });

    it("serializes cold geocoding across callers, verifies selections, and caches each provider independently", async () => {
        const fetch = vi.fn()
            .mockResolvedValueOnce(Response.json([cityRow(101, "Illinois"), cityRow(202, "Missouri")]))
            .mockResolvedValueOnce(Response.json(result));
        vi.stubGlobal("fetch", fetch);
        const settled = await Promise.allSettled([discoverCity(query), discoverCity(query), discoverCity(query)]);
        const completed = settled.filter((item) => item.status === "fulfilled");
        expect(completed.length).toBeGreaterThanOrEqual(1);
        expect(completed.every((item) => item.value.status === "choose-city")).toBe(true);
        expect(fetch).toHaveBeenCalledTimes(1);
        const geocodeLease = await admin.rateLimitBucket.findUniqueOrThrow({ where: { key: providers[0] } });
        expect(geocodeLease.resetAt.getTime() - geocodeLease.updatedAt.getTime()).toBeCloseTo(1100, -1);

        await expect(discoverCity({ ...query, selected: "node/9999" })).resolves.toMatchObject({ status: "choose-city" });
        await expect(discoverCity({ ...query, selected: "relation/101" })).resolves.toMatchObject({
            status: "places", city: { label: "Springfield, Illinois" }, places: [{ name: "City Library" }], stale: false,
        });
        await expect(discoverCity({ ...query, selected: "relation/101" })).resolves.toMatchObject({ status: "places", stale: false });
        expect(fetch).toHaveBeenCalledTimes(2);
        expect(await admin.cityDiscoveryCache.count()).toBe(2);
    });

    it.each([
        { failure: "rate limit", response: () => new Response(null, { status: 429, headers: { "Retry-After": "40" } }), delayMs: 40_000 },
        { failure: "HTML error with HTTP 200", response: () => new Response("<html>Runtime error: database socket unavailable</html>", {
            headers: { "Content-Type": "text/html" },
        }), delayMs: 5_000 },
    ])("serves retained results after upstream $failure, and drops them when they expire", async ({ response, delayMs }) => {
        const fetch = vi.fn()
            .mockResolvedValueOnce(Response.json([cityRow(101, "Illinois")]))
            .mockResolvedValueOnce(Response.json(result))
            .mockResolvedValueOnce(response());
        vi.stubGlobal("fetch", fetch);
        await discoverCity(query);
        await admin.cityDiscoveryCache.updateMany({
            where: { slot: { gte: 1024 } }, data: { freshUntil: new Date(0) },
        });
        await admin.rateLimitBucket.update({ where: { key: providers[1] }, data: { resetAt: new Date(0) } });
        await expect(discoverCity(query)).resolves.toMatchObject({ status: "places", stale: true, places: [{ name: "City Library" }] });
        const placesLease = await admin.rateLimitBucket.findUniqueOrThrow({ where: { key: providers[1] } });
        expect(placesLease.resetAt.getTime() - placesLease.updatedAt.getTime()).toBeCloseTo(delayMs, -1);
        await admin.cityDiscoveryCache.updateMany({
            where: { slot: { gte: 1024 } }, data: { expiresAt: new Date(0) },
        });
        await expect(discoverCity(query)).rejects.toBeInstanceOf(ProviderError);
        expect(fetch).toHaveBeenCalledTimes(3);
    });

    it("shares an Overpass lease, reuses a coarse cell, and serves cached nearby places on timeout", async () => {
        const cell = searchCell({ lat: 39.801234, lon: -89.649876 });
        const sameCell = searchCell({ lat: 39.802, lon: -89.648 });
        expect(sameCell).toEqual(cell);
        const fetch = vi.fn()
            .mockResolvedValueOnce(Response.json(result))
            .mockRejectedValueOnce(new DOMException("Timed out", "TimeoutError"));
        vi.stubGlobal("fetch", fetch);
        await expect(discoverNearby(cell)).resolves.toMatchObject({
            status: "nearby-places", places: [{ name: "City Library" }], stale: false,
        });
        await expect(discoverNearby(sameCell)).resolves.toMatchObject({ stale: false });
        expect(fetch).toHaveBeenCalledTimes(1);
        const [providerUrl, request] = fetch.mock.calls[0];
        expect(providerUrl.hostname).toBe("test-overpass.example");
        expect(request.body.toString()).not.toMatch(/39\.801234|89\.649876/);
        expect(await admin.rateLimitBucket.findUnique({ where: { key: providers[0] } })).toBeNull();

        await admin.cityDiscoveryCache.updateMany({ data: { freshUntil: new Date(0) } });
        await expect(discoverNearby(cell)).resolves.toMatchObject({ stale: true });
        expect(fetch).toHaveBeenCalledTimes(1); // The shared Overpass cooldown is still active.
        await admin.rateLimitBucket.update({ where: { key: providers[1] }, data: { resetAt: new Date(0) } });
        await expect(discoverNearby(cell)).resolves.toMatchObject({ status: "nearby-places", stale: true });
        expect(fetch).toHaveBeenCalledTimes(2);
    });

    it("keeps nearby places inside the US when an Overpass area crosses the border", async () => {
        const library = (id: number, name: string, lat: number, lon: number) => ({
            type: "node", id, lat, lon, tags: { amenity: "library", name },
        });
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ elements: [
            library(501, "Detroit library", 42.33, -83.05),
            library(502, "Windsor library", 42.308, -83.025),
        ] })));
        await expect(discoverNearby(searchCell({ lat: 42.33, lon: -83.05 }))).resolves.toMatchObject({
            status: "nearby-places", places: [{ name: "Detroit library" }], stale: false,
        });
    });

    it("caches a city miss and limits storage privileges", async () => {
        const fetch = vi.fn().mockResolvedValueOnce(Response.json([]));
        vi.stubGlobal("fetch", fetch);
        await expect(discoverCity(query)).resolves.toEqual({ status: "city-not-found" });
        await expect(discoverCity(query)).resolves.toEqual({ status: "city-not-found" });
        expect(fetch).toHaveBeenCalledTimes(1);
        await expect(publicRuntime.cityDiscoveryCache.findMany()).rejects.toThrow();
        await expect(publicRuntime.cityDiscoveryCache.deleteMany()).rejects.toThrow();
        await expect(runtime.cityDiscoveryCache.deleteMany()).rejects.toThrow();
    });
});
