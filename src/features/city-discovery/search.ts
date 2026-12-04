import "server-only";
import { cachedProvider } from "./cache";
import type { CitySearch } from "./input";
import { findCities, findPlaces, ProviderError } from "./provider";
import type { DiscoveryResult } from "./types";

function endpoint(value: string | undefined, fallback: string) {
    const url = new URL(value ?? fallback);
    if (url.protocol !== "https:" || url.username || url.password) throw new ProviderError();
    return url.href;
}

export async function discoverCity(input: CitySearch): Promise<DiscoveryResult> {
    const userAgent = process.env.DISCOVERY_USER_AGENT;
    if (!userAgent) throw new ProviderError();

    const geocoder = endpoint(process.env.DISCOVERY_NOMINATIM_URL, "https://nominatim.openstreetmap.org/search");
    const overpass = endpoint(process.env.DISCOVERY_OVERPASS_URL, "https://overpass.private.coffee/api/interpreter");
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
