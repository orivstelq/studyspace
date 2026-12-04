export const MAX_CITY_LENGTH = 80;
export const RADIUS_METERS = 8_000;
export const OSM_ATTRIBUTION_URL = "https://www.openstreetmap.org/copyright";

export const DISCOVERY_CATEGORIES = {
    library: "Libraries",
    cafe: "Cafés",
    coworking: "Coworking",
} as const;

export type DiscoveryCategory = keyof typeof DISCOVERY_CATEGORIES;

export interface Coordinates {
    lat: number;
    lon: number;
}

export interface City extends Coordinates {
    id: string;
    name: string;
    label: string;
}

export interface DiscoveredPlace extends Coordinates {
    id: string;
    name: string;
    category: DiscoveryCategory;
    distanceMiles: number;
    address: string | null;
    sourceUrl: string;
    website: string | null;
}

export type DiscoveryResult =
    | { status: "choose-city"; cities: City[] }
    | { status: "city-not-found" }
    | { status: "places"; city: City; places: DiscoveredPlace[]; stale: boolean }
    | { status: "nearby-places"; places: DiscoveredPlace[]; stale: boolean };

export type DiscoveryError = { status: "invalid" | "busy" | "unavailable" };
