import "server-only";
import { cachedProvider } from "./cache";
import { cellCenter, NEARBY_PROVIDER_RADIUS, type SearchCell } from "./geo";
import type { CitySearch } from "./input";
import { findCities, findPlaces, ProviderError } from "./provider";
import type { DiscoveryResult } from "./types";

function endpoint(value: string | undefined, fallback: string) {
    const url = new URL(value ?? fallback);
    if (url.protocol !== "https:" || url.username || url.password) throw new ProviderError();
    return url.href;
}

function providerSettings() {
    const userAgent = process.env.DISCOVERY_USER_AGENT;
    if (!userAgent) throw new ProviderError();
    return {
        userAgent,
        overpass: endpoint(process.env.DISCOVERY_OVERPASS_URL, "https://ovp.dresel.systems/api-na/interpreter"),
    };
}

export async function discoverCity(input: CitySearch): Promise<DiscoveryResult> {
    const { overpass, userAgent } = providerSettings();
    const geocoder = endpoint(process.env.DISCOVERY_NOMINATIM_URL, "https://nominatim.openstreetmap.org/search");
    const geocode = await cachedProvider(
        "geocode",
        JSON.stringify([geocoder, input.city.toLocaleLowerCase("en-US"), input.region]),
        () => findCities(geocoder, userAgent, input),
    );
    const cities = geocode.value;
    const city = input.selected ? cities.find(({ id }) => id === input.selected) : cities[0];
    if (!cities.length) return { status: "city-not-found" };
    if (!city || (!input.selected && cities.length > 1)) return { status: "choose-city", cities };

    const { value: places, stale } = await cachedProvider(
        "places",
        JSON.stringify([overpass, city.id, city.lat.toFixed(5), city.lon.toFixed(5)]),
        () => findPlaces(overpass, userAgent, city),
    );
    return { status: "places", city, places, stale: geocode.stale || stale };
}

export async function discoverNearby(cell: SearchCell): Promise<DiscoveryResult> {
    const { overpass, userAgent } = providerSettings();
    const { value: places, stale } = await cachedProvider(
        "places",
        JSON.stringify([overpass, "nearby", cell.row, cell.column, NEARBY_PROVIDER_RADIUS]),
        async () => {
            const { inUnitedStates } = await import("./us-boundary");
            return findPlaces(overpass, userAgent, cellCenter(cell), {
                radius: NEARBY_PROVIDER_RADIUS,
                withinScope: inUnitedStates,
            });
        },
    );
    return { status: "nearby-places", places, stale };
}
