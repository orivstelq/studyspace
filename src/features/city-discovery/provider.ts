import "server-only";
import { OSM_ID, type CitySearch } from "./input";
import { readBoundedJson } from "./json";
import { RADIUS_METERS, type City, type Coordinates, type DiscoveredPlace, type DiscoveryCategory } from "./types";

export const PROVIDER_TIMEOUT = { geocode: 5_000, places: 9_000 } as const;
export const MAX_PER_CATEGORY = 24;
const RADIANS_PER_DEGREE = Math.PI / 180;
const EARTH_RADIUS_MILES = 3958.76;
const METERS_PER_MILE = 1609.344;
export type Provider = keyof typeof PROVIDER_TIMEOUT;

export class ProviderError extends Error {
    constructor(readonly retryAfter: number | null = null) {
        super("The discovery provider is unavailable.");
    }
}

function record(value: unknown): Record<string, unknown> {
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function field(value: unknown, max = 160) {
    return typeof value === "string" ? value.replace(/\p{C}/gu, "").trim().slice(0, max) : "";
}

function number(value: unknown) {
    if (typeof value === "number") return value;
    return typeof value === "string" && /^-?\d+(\.\d+)?$/u.test(value) ? Number(value) : NaN;
}

function coordinates(raw: Record<string, unknown>): Coordinates | null {
    const lat = number(raw.lat);
    const lon = number(raw.lon);
    return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}

function osmId(type: unknown, id: unknown) {
    const result = `${field(type, 10)}/${typeof id === "string" || typeof id === "number" ? id : ""}`;
    return OSM_ID.test(result) ? result : null;
}

function milesBetween(a: Coordinates, b: Coordinates) {
    const rad = RADIANS_PER_DEGREE;
    const chord = Math.sin((a.lat - b.lat) * rad / 2) ** 2 +
        Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((a.lon - b.lon) * rad / 2) ** 2;
    return EARTH_RADIUS_MILES * 2 * Math.asin(Math.sqrt(Math.min(1, chord)));
}

function overpassBounds(city: Coordinates) {
    const angularRadius = RADIUS_METERS / (EARTH_RADIUS_MILES * METERS_PER_MILE);
    const latitudeDelta = angularRadius / RADIANS_PER_DEGREE;
    const south = Math.max(-90, city.lat - latitudeDelta);
    const north = Math.min(90, city.lat + latitudeDelta);
    if (south === -90 || north === 90) return `(${south},-180,${north},180)`;

    const longitudeDelta = Math.asin(Math.sin(angularRadius) / Math.cos(city.lat * RADIANS_PER_DEGREE)) /
        RADIANS_PER_DEGREE;
    const wrapLongitude = (lon: number) => ((lon + 540) % 360) - 180;
    const west = wrapLongitude(city.lon - longitudeDelta);
    const east = wrapLongitude(city.lon + longitudeDelta);
    return `(${[south, west, north, east].map((value) => value.toFixed(6)).join(",")})`;
}

function website(value: unknown) {
    try {
        const url = new URL(field(value, 512));
        return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password ? url.href : null;
    } catch {
        return null;
    }
}

function retryAfterSeconds(header: string | null) {
    const seconds = header && (/^\d+$/u.test(header) ? Number(header) : (Date.parse(header) - Date.now()) / 1000);
    return typeof seconds === "number" && Number.isFinite(seconds) ? Math.max(1, Math.ceil(seconds)) : null;
}

async function providerJson(provider: Provider, url: URL, userAgent: string, body?: URLSearchParams) {
    try {
        const response = await fetch(url, {
            method: body ? "POST" : "GET",
            body,
            signal: AbortSignal.timeout(PROVIDER_TIMEOUT[provider]),
            redirect: "error",
            cache: "no-store",
            headers: { "User-Agent": userAgent, Accept: "application/json" },
        });
        if (!response.ok) {
            void response.body?.cancel().catch(() => undefined);
            const delay = retryAfterSeconds(response.headers.get("Retry-After"));
            throw new ProviderError(delay ?? (response.status === 429 ? 60 : null));
        }
        return await readBoundedJson(response, provider === "geocode" ? 64_000 : 350_000);
    } catch (error) {
        if (error instanceof ProviderError) throw error;
        throw new ProviderError();
    }
}

const SETTLEMENT_TYPES = new Set(["city", "town", "village", "municipality", "borough", "hamlet", "census"]);

export async function findCities(endpoint: string, userAgent: string, input: CitySearch): Promise<City[]> {
    const url = new URL(endpoint);
    for (const [key, value] of Object.entries({
        city: input.city, countrycodes: "us", format: "jsonv2", addressdetails: "1",
        featureType: "settlement", limit: "8", "accept-language": "en",
    })) url.searchParams.set(key, value);
    if (input.region) url.searchParams.set("state", input.region);

    const data = await providerJson("geocode", url, userAgent);
    if (!Array.isArray(data)) throw new ProviderError();

    const cities: City[] = [];
    const counties = new Map<string, string>();
    for (const item of data.slice(0, 8)) {
        const row = record(item);
        const address = record(row.address);
        const point = coordinates(row);
        const id = osmId(row.osm_type, row.osm_id);
        const name = field(row.name);
        const region = field(address.state);
        const county = field(address.county);
        if (!point || !id || !name || !region || address.country_code !== "us" ||
            (input.region && input.region.toLowerCase() !== region.toLowerCase()) ||
            !SETTLEMENT_TYPES.has(field(row.addresstype))) continue;

        const label = [name, region].join(", ");
        const duplicate = cities.find((city) => city.id === id ||
            (city.label === label && milesBetween(city, point) < 3));
        if (duplicate) continue;
        cities.push({ ...point, id, name, label });
        // Include the county if a second locality with the same name and state is returned.
        if (county) counties.set(id, county);
    }
    return cities.map((city) => cities.some((other) => other.id !== city.id && other.label === city.label)
        ? { ...city, label: `${city.label} · ${counties.get(city.id) ?? city.id}` }
        : city);
}

export async function findPlaces(endpoint: string, userAgent: string, city: City): Promise<DiscoveredPlace[]> {
    // Overpass filters by bounding box more efficiently. Enforce the circular radius on returned coordinates.
    const bounds = overpassBounds(city);
    const named = '["name"]["disused"!="yes"]["abandoned"!="yes"]';
    const query = [
        "[out:json][timeout:6][maxsize:16777216];",
        `nwr${bounds}["amenity"="library"]${named}; out center qt ${MAX_PER_CATEGORY};`,
        `nwr${bounds}["amenity"="cafe"]${named}; out center qt ${MAX_PER_CATEGORY};`,
        `(nwr${bounds}["office"="coworking"]${named}; nwr${bounds}["amenity"="coworking_space"]${named};); out center qt ${MAX_PER_CATEGORY};`,
    ].join("\n");
    const data = record(await providerJson("places", new URL(endpoint), userAgent, new URLSearchParams({ data: query })));
    // Overpass can return HTTP 200 with a remark and incomplete results.
    if (!Array.isArray(data.elements) || data.remark) throw new ProviderError();

    const places = new Map<string, DiscoveredPlace>();
    const counts = { library: 0, cafe: 0, coworking: 0 };
    for (const element of data.elements.slice(0, 3 * MAX_PER_CATEGORY)) {
        const row = record(element);
        const tags = record(row.tags);
        const point = coordinates(row) ?? coordinates(record(row.center));
        const id = osmId(row.type, row.id);
        const name = field(tags.name);
        if (!point || !id || !name || places.has(id)) continue;

        let category: DiscoveryCategory;
        if (tags.amenity === "library" || tags.amenity === "cafe") category = tags.amenity;
        else if (tags.office === "coworking" || tags.amenity === "coworking_space") category = "coworking";
        else continue;

        const distanceMiles = milesBetween(city, point);
        if (distanceMiles > RADIUS_METERS / METERS_PER_MILE || counts[category] >= MAX_PER_CATEGORY) continue;
        const street = field(tags["addr:street"]);
        const streetAddress = street ? [field(tags["addr:housenumber"], 24), street].filter(Boolean).join(" ") : "";
        const address = [streetAddress, field(tags["addr:city"]), field(tags["addr:state"], 40)].filter(Boolean).join(", ");
        places.set(id, {
            ...point, id, name, category, distanceMiles, address: address || null,
            sourceUrl: `https://www.openstreetmap.org/${id}`, website: website(tags.website ?? tags["contact:website"]),
        });
        counts[category]++;
    }
    return [...places.values()].sort((a, b) => a.distanceMiles - b.distanceMiles || a.name.localeCompare(b.name));
}
