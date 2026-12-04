import { afterEach, describe, expect, it, vi } from "vitest";
import { parseCitySearch } from "./input";
import { findCities, findPlaces, PROVIDER_TIMEOUT, ProviderError } from "./provider";

vi.mock("server-only", () => ({}));

const geocoder = "https://geocoder.example/search";
const overpass = "https://overpass.example/api/interpreter";
const agent = "StudySpace Test";
const fixtures = [
    ["Austin", "Texas", "TX", 30.27, -97.74, "Austin Central Library"],
    ["Houston", "Texas", "TX", 29.76, -95.37, "Houston Public Library"],
    ["Chicago", "Illinois", "IL", 41.88, -87.63, "Harold Washington Library Center"],
    ["New York", "New York", "NY", 40.71, -74.01, "New Amsterdam Library"],
    ["Seattle", "Washington", "WA", 47.61, -122.33, "Seattle Central Library"],
    ["Los Angeles", "California", "CA", 34.05, -118.25, "Los Angeles Central Library"],
] as const;

function cityRow(id: number, name: string, state: string, lat: number, lon: number) {
    return {
        osm_type: "relation", osm_id: id, addresstype: "city", name,
        lat: String(lat), lon: String(lon), address: { country_code: "us", state },
    };
}

afterEach(() => vi.unstubAllGlobals());

describe("US city input", () => {
    it("normalizes state abbreviations and spacing", () => {
        expect(parseCitySearch({ query: "  San  Marcos , tx  " })).toEqual({
            city: "San Marcos", region: "Texas", selected: undefined,
        });
    });

    it.each(["", "Austin, ZZ", "123", "Austin, TX, USA", "Austin\nTX", "x".repeat(81)])("rejects invalid city input %j", (query) => {
        expect(parseCitySearch({ query })).toBeNull();
        expect(parseCitySearch({ query: "Austin", selected: "123" })).toBeNull();
    });
});

describe("OSM providers", () => {
    it.each(fixtures)("resolves and retrieves bounded study places for %s, %s", async (name, region, state, lat, lon, library) => {
        const fetch = vi.fn()
            .mockResolvedValueOnce(Response.json([cityRow(1, name, region, lat, lon)]))
            .mockResolvedValueOnce(Response.json({ elements: [
                { type: "node", id: 1, lat, lon, tags: { name: library, amenity: "library", website: "https://library.example" } },
                { type: "way", id: 2, center: { lat: lat + 0.01, lon }, tags: { name: "Test Café", amenity: "cafe" } },
                { type: "node", id: 3, lat: lat + 0.02, lon, tags: { name: "Test Coworking", office: "coworking" } },
            ] }));
        vi.stubGlobal("fetch", fetch);
        const [city] = await findCities(geocoder, agent, parseCitySearch({ query: `${name}, ${state}` })!);
        const places = await findPlaces(overpass, agent, city);
        expect(city.label).toBe(`${name}, ${region}`);
        expect(places.map(({ name, category }) => ({ name, category }))).toEqual([
            { name: library, category: "library" }, { name: "Test Café", category: "cafe" },
            { name: "Test Coworking", category: "coworking" },
        ]);
        expect(fetch.mock.calls[0][0].searchParams.get("countrycodes")).toBe("us");
        expect(fetch.mock.calls[0][0].searchParams.get("state")).toBe(region);
        expect(fetch.mock.calls[0][1].headers["User-Agent"]).toBe(agent);
        const query = fetch.mock.calls[1][1].body.get("data");
        const bounds = [...query.matchAll(/nwr\(([^)]+)\)/g)].map((match) => match[1]);
        expect(bounds).toHaveLength(4);
        expect(new Set(bounds).size).toBe(1);
        const [south, west, north, east] = bounds[0].split(",").map(Number);
        expect(lat - south).toBeCloseTo(0.072, 3);
        expect(north - lat).toBeCloseTo(0.072, 3);
        expect(east - lon).toBeCloseTo(lon - west, 5);
        expect(east).toBeGreaterThan(lon);
        expect(query.match(/out center qt 24;/g)).toHaveLength(3);
        expect(query).toContain("[timeout:6][maxsize:16777216]");
    });

    it("returns genuine same-name choices and ignores duplicate, non-US, or invalid locations", async () => {
        const il = cityRow(1, "Springfield", "Illinois", 39.8, -89.65);
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json([
            il, { ...il, osm_id: 2 },
            cityRow(3, "Springfield", "Missouri", 37.2, -93.3),
            { ...il, osm_id: 4, address: { country_code: "ca", state: "Ontario" } },
            { ...il, osm_id: 5, lat: "not a point" },
            { ...il, osm_id: 6, addresstype: "suburb" },
        ])));
        const cities = await findCities(geocoder, agent, parseCitySearch({ query: "Springfield" })!);
        expect(cities.map(({ label }) => label)).toEqual(["Springfield, Illinois", "Springfield, Missouri"]);
    });

    it("keeps only bounded, geocoded facilities and only safe website links", async () => {
        const valid = { type: "node", id: 1, lat: 30, lon: -97, tags: { name: "Library", amenity: "library", website: "javascript:alert(1)" } };
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ elements: [
            valid, valid,
            { ...valid, id: 2, lat: null }, { ...valid, id: 3, lon: -96.5 },
            { ...valid, id: 4, tags: { name: "Store", amenity: "marketplace" } },
            { ...valid, id: 5, lat: 30.065, lon: -97.075 },
        ] })));
        const city = { id: "relation/1", name: "Austin", label: "Austin, Texas", lat: 30, lon: -97 };
        expect(await findPlaces(overpass, agent, city)).toEqual([{
            id: "node/1", name: "Library", lat: 30, lon: -97, category: "library", address: null,
            distanceMiles: 0, sourceUrl: "https://www.openstreetmap.org/node/1", website: null,
        }]);
    });

    it("keeps the bounding box narrow and the radius filter accurate across the antimeridian", async () => {
        const fetch = vi.fn().mockResolvedValue(Response.json({ elements: [
            { type: "node", id: 1, lat: 52, lon: -179.99, tags: { name: "Library", amenity: "library" } },
        ] }));
        vi.stubGlobal("fetch", fetch);
        const city = { id: "node/2", name: "Test", label: "Test, Alaska", lat: 52, lon: 179.99 };
        await expect(findPlaces(overpass, agent, city)).resolves.toMatchObject([{ name: "Library" }]);
        const query = fetch.mock.calls[0][1].body.get("data") as string;
        const [, west, , east] = query.match(/nwr\(([^)]+)\)/)![1].split(",").map(Number);
        expect(west).toBeGreaterThan(179);
        expect(east).toBeLessThan(-179);
    });

    it("treats empty results as successful, and rejects partial or oversized responses", async () => {
        vi.stubGlobal("fetch", vi.fn()
            .mockResolvedValueOnce(Response.json([]))
            .mockResolvedValueOnce(Response.json({ elements: [] }))
            .mockResolvedValueOnce(Response.json({ elements: [], remark: "runtime error: timed out" }))
            .mockResolvedValueOnce(new Response(" ".repeat(64_001))));
        const input = parseCitySearch({ query: "Test" })!;
        const city = { id: "relation/1", name: "Test", label: "Test, Texas", lat: 30, lon: -97 };
        await expect(findCities(geocoder, agent, input)).resolves.toEqual([]);
        await expect(findPlaces(overpass, agent, city)).resolves.toEqual([]);
        await expect(findPlaces(overpass, agent, city)).rejects.toBeInstanceOf(ProviderError);
        await expect(findCities(geocoder, agent, input)).rejects.toBeInstanceOf(ProviderError);
    });

    it("honors rate-limit responses and attaches a timeout that aborts a stalled request", async () => {
        const timeout = vi.spyOn(AbortSignal, "timeout");
        vi.stubGlobal("fetch", vi.fn()
            .mockResolvedValueOnce(new Response(null, { status: 429, headers: { "Retry-After": "45" } }))
            .mockImplementationOnce((_url: URL, { signal }: RequestInit) => new Promise((_resolve, reject) => {
                signal!.addEventListener("abort", () => reject(signal!.reason), { once: true });
            })));
        try {
            const input = parseCitySearch({ query: "Seattle" })!;
            await expect(findCities(geocoder, agent, input)).rejects.toMatchObject({ retryAfter: 45 });
            expect(timeout).toHaveBeenCalledWith(PROVIDER_TIMEOUT.geocode);
            timeout.mockImplementationOnce(() => {
                const controller = new AbortController();
                queueMicrotask(() => controller.abort(new DOMException("Timed out", "TimeoutError")));
                return controller.signal;
            });
            await expect(findCities(geocoder, agent, input)).rejects.toBeInstanceOf(ProviderError);
        } finally {
            timeout.mockRestore();
        }
    });
});
