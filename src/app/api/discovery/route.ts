import { parseCitySearch } from "../../../features/city-discovery/input";
import { readBoundedJson } from "../../../features/city-discovery/json";
import { ProviderError } from "../../../features/city-discovery/provider";
import { discoverCity } from "../../../features/city-discovery/search";
import { clientAddress, enforceRateLimit } from "../../../lib/security/rate-limit";

const citySearchLimit = { scope: "city-discovery", limit: 12, windowMs: 60_000 };

function reply(body: unknown, status = 200, retryAfter?: number) {
    return Response.json(body, {
        status,
        headers: { "Cache-Control": "no-store", ...(retryAfter ? { "Retry-After": String(retryAfter) } : {}) },
    });
}

export async function POST(request: Request) {
    // Searches are explicitly submitted by StudySpace clients. Cross-origin JSON would require CORS.
    if (request.headers.get("sec-fetch-site") === "cross-site" ||
        request.headers.get("content-type")?.split(";")[0]?.trim() !== "application/json") {
        return reply({ status: "invalid" }, 400);
    }

    const input = parseCitySearch(await readBoundedJson(request, 1024).catch(() => null));
    if (!input) return reply({ status: "invalid" }, 400);

    try {
        const limit = await enforceRateLimit(citySearchLimit, clientAddress(request.headers));
        if (!limit.allowed) return reply({ status: "busy" }, 429, limit.retryAfter);
        return reply(await discoverCity(input));
    } catch (error) {
        if (error instanceof ProviderError && error.retryAfter) {
            return reply({ status: "busy" }, 503, error.retryAfter);
        }
        if (!(error instanceof ProviderError)) {
            console.error("City discovery unavailable:", error instanceof Error ? error.name : "Unknown error");
        }
        return reply({ status: "unavailable" }, 503);
    }
}
