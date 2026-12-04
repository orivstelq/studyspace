import { cellCenter, type SearchCell } from "./geo";
import type { Coordinates } from "./types";
import boundary from "./us-boundary.json";

interface Bounds {
    west: number; south: number; east: number; north: number;
}

// Generalized 2024 US Census cartographic boundaries for the 50 states and DC.
const polygons = boundary.map(([exterior, ...holes]) => {
    const bounds = { west: Infinity, south: Infinity, east: -Infinity, north: -Infinity };
    for (let i = 0; i < exterior.length; i += 2) {
        bounds.west = Math.min(bounds.west, exterior[i]);
        bounds.east = Math.max(bounds.east, exterior[i]);
        bounds.south = Math.min(bounds.south, exterior[i + 1]);
        bounds.north = Math.max(bounds.north, exterior[i + 1]);
    }
    return { bounds, exterior, holes };
});

function inBounds({ lat, lon }: Coordinates, { west, south, east, north }: Bounds) {
    return lon >= west && lon <= east && lat >= south && lat <= north;
}

function inRing({ lat, lon }: Coordinates, ring: number[]) {
    let inside = false;
    for (let i = 2; i < ring.length; i += 2) {
        const [x, y, nextX, nextY] = [ring[i - 2], ring[i - 1], ring[i], ring[i + 1]];
        if ((y > lat) !== (nextY > lat) && lon < x + (nextX - x) * (lat - y) / (nextY - y)) inside = !inside;
    }
    return inside;
}

export function inUnitedStates(point: Coordinates) {
    return polygons.some(({ bounds, exterior, holes }) =>
        inBounds(point, bounds) && inRing(point, exterior) && !holes.some((hole) => inRing(point, hole)));
}

function ringTouchesCell(ring: number[], bounds: Bounds) {
    // Check each segment where it enters the cell's longitude interval.
    for (let i = 2; i < ring.length; i += 2) {
        const [x, y, nextX, nextY] = [ring[i - 2], ring[i - 1], ring[i], ring[i + 1]];
        if (Math.max(x, nextX) < bounds.west || Math.min(x, nextX) > bounds.east) continue;
        const clippedY = (lon: number) => x === nextX ? y : y + (nextY - y) * (lon - x) / (nextX - x);
        const westY = clippedY(Math.max(Math.min(x, nextX), bounds.west));
        const eastY = x === nextX ? nextY : clippedY(Math.min(Math.max(x, nextX), bounds.east));
        if (Math.max(westY, eastY) >= bounds.south && Math.min(westY, eastY) <= bounds.north) return true;
    }
    return false;
}

export function cellTouchesUnitedStates(cell: SearchCell) {
    const center = cellCenter(cell);
    const south = center.lat - 0.01;
    const north = center.lat + 0.01;
    const west = center.lon - 0.01;
    const east = center.lon + 0.01;
    const cellBounds = { south, north, west, east };
    if (inUnitedStates(center)) return true;
    return polygons.some(({ bounds, exterior, holes }) =>
        bounds.east >= west && bounds.west <= east && bounds.north >= south && bounds.south <= north &&
        (ringTouchesCell(exterior, cellBounds) || holes.some((hole) => ringTouchesCell(hole, cellBounds))));
}
