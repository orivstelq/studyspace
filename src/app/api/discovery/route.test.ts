import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";
import { discoverCity, discoverNearby } from "../../../features/city-discovery/search";
import { searchCell } from "../../../features/city-discovery/geo";
import { ProviderError } from "../../../features/city-discovery/provider";
import { enforceRateLimit } from "../../../lib/security/rate-limit";

vi.mock("server-only", () => ({}));
vi.mock("../../../features/city-discovery/search", () => ({ discoverCity: vi.fn(), discoverNearby: vi.fn() }));
vi.mock("../../../lib/security/rate-limit", () => ({
    clientAddress: () => "caller",
    enforceRateLimit: vi.fn(),
}));

const rateLimit = vi.mocked(enforceRateLimit);
const discover = vi.mocked(discoverCity);

function request(body: unknown, site = "same-origin") {
    return new Request("http://localhost/api/discovery", {
        method: "POST", headers: { "Content-Type": "application/json", "Sec-Fetch-Site": site },
        body: JSON.stringify(body),
    });
}

beforeEach(() => {
    vi.resetAllMocks();
    rateLimit.mockResolvedValue({ allowed: true, limit: 12, remaining: 11, retryAfter: 1, resetAt: new Date() });
});

describe("city discovery POST", () => {
    it("rejects untrusted browsers, invalid input, and oversized bodies before looking up a city", async () => {
        expect((await POST(request({ query: "Austin" }, "cross-site"))).status).toBe(400);
        expect((await POST(request({ query: "" }))).status).toBe(400);
        expect((await POST(request({ query: "Austin", extra: "x".repeat(1100) }))).status).toBe(400);
        expect(rateLimit).not.toHaveBeenCalled();
        expect(discover).not.toHaveBeenCalled();
    });

    it("honors per-client limits and does not call the provider after a denial", async () => {
        rateLimit.mockResolvedValue({ allowed: false, limit: 12, remaining: 0, retryAfter: 30, resetAt: new Date() });
        const result = await POST(request({ query: "Austin" }));
        expect(result.status).toBe(429);
        expect(result.headers.get("Retry-After")).toBe("30");
        expect(discover).not.toHaveBeenCalled();
    });

    it("preserves successful empty results and reports provider failures distinctly", async () => {
        discover.mockResolvedValueOnce({ status: "city-not-found" })
            .mockRejectedValueOnce(new ProviderError(60))
            .mockRejectedValueOnce(new ProviderError());
        const result = await POST(request({ query: "Austin, TX" }));
        expect(result.headers.get("Cache-Control")).toBe("no-store");
        expect(await result.json()).toEqual({ status: "city-not-found" });
        const busy = await POST(request({ query: "Austin" }));
        expect(busy.status).toBe(503);
        expect(busy.headers.get("Retry-After")).toBe("60");
        expect(await busy.json()).toEqual({ status: "busy" });
        expect(await (await POST(request({ query: "Austin" }))).json()).toEqual({ status: "unavailable" });
    });
});

describe("nearby discovery POST", () => {
    it("uses the city rate limit and sends only a coarse US cell to discovery", async () => {
        const nearby = searchCell({ lat: 47.607889, lon: -122.340821 });
        const discover = vi.mocked(discoverNearby);
        discover.mockResolvedValue({ status: "nearby-places", places: [], stale: false });

        expect((await POST(request({ nearby: { ...nearby, lon: -122.340821 } }))).status).toBe(400);
        expect(rateLimit).not.toHaveBeenCalled();
        expect((await POST(request({ nearby: searchCell({ lat: 49.1, lon: -122 }) }))).status).toBe(400);
        expect(discover).not.toHaveBeenCalled();
        const response = await POST(request({ nearby }));
        expect(response.status).toBe(200);
        expect(response.headers.get("Cache-Control")).toBe("no-store");
        expect(await response.json()).toEqual({ status: "nearby-places", places: [], stale: false });
        expect(discover).toHaveBeenCalledExactlyOnceWith(nearby);
        expect(rateLimit).toHaveBeenLastCalledWith({ scope: "city-discovery", limit: 12, windowMs: 60_000 }, "caller");
    });
});
