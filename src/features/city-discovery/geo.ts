import { RADIUS_METERS, type Coordinates, type DiscoveredPlace } from "./types";

export const RADIANS_PER_DEGREE = Math.PI / 180;
export const EARTH_RADIUS_MILES = 3958.76;
export const METERS_PER_MILE = 1609.344;
const STEPS_PER_DEGREE = 50; // 0.02° grid
const ROWS = 180 * STEPS_PER_DEGREE;
const COLUMNS = 360 * STEPS_PER_DEGREE;

// Half the diagonal of a cell is at most 1.6 km. Include that margin in the
// provider query, then apply the original radius around the actual position locally.
export const NEARBY_PROVIDER_RADIUS = RADIUS_METERS + 1_600;

export interface SearchCell {
    row: number;
    column: number;
}

export function milesBetween(a: Coordinates, b: Coordinates) {
    const rad = RADIANS_PER_DEGREE;
    const chord = Math.sin((a.lat - b.lat) * rad / 2) ** 2 +
        Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((a.lon - b.lon) * rad / 2) ** 2;
    return EARTH_RADIUS_MILES * 2 * Math.asin(Math.sqrt(Math.min(1, chord)));
}

export function searchCell({ lat, lon }: Coordinates): SearchCell {
    return {
        row: Math.min(ROWS - 1, Math.floor((lat + 90) * STEPS_PER_DEGREE)),
        column: Math.min(COLUMNS - 1, Math.floor((lon + 180) * STEPS_PER_DEGREE)),
    };
}

export function cellCenter({ row, column }: SearchCell): Coordinates {
    return {
        lat: (row - ROWS / 2 + 0.5) / STEPS_PER_DEGREE,
        lon: (column - COLUMNS / 2 + 0.5) / STEPS_PER_DEGREE,
    };
}

export function parseSearchCell(body: unknown): SearchCell | null {
    if (typeof body !== "object" || body === null || !("nearby" in body) || Object.keys(body).length !== 1) return null;
    const cell = body.nearby;
    if (typeof cell !== "object" || cell === null || !("row" in cell) || !("column" in cell) ||
        Object.keys(cell).length !== 2) return null;
    const { row, column } = cell;
    if (typeof row !== "number" || !Number.isInteger(row) || row < 0 || row >= ROWS ||
        typeof column !== "number" || !Number.isInteger(column) || column < 0 || column >= COLUMNS) return null;
    return { row, column };
}

export function rankNearby(places: DiscoveredPlace[], position: Coordinates) {
    return places.map((place) => ({ ...place, distanceMiles: milesBetween(position, place) }))
        .filter((place) => place.distanceMiles <= RADIUS_METERS / METERS_PER_MILE)
        .sort((a, b) => a.distanceMiles - b.distanceMiles || a.name.localeCompare(b.name));
}
