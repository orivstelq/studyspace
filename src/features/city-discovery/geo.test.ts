import { describe, expect, it } from "vitest";
import { directionsLinks } from "./directions";
import { cellCenter, METERS_PER_MILE, milesBetween, NEARBY_PROVIDER_RADIUS, parseSearchCell, rankNearby, searchCell } from "./geo";
import { RADIUS_METERS, type DiscoveredPlace } from "./types";
import { cellTouchesUnitedStates, inUnitedStates } from "./us-boundary";

describe("nearby search", () => {
    it.each([
        ["Austin", 30.267321, -97.743012], ["Seattle", 47.61, -122.33],
        ["San Marcos", 29.88, -97.94], ["Anchorage", 61.217, -149.9],
        ["Honolulu", 21.31, -157.86], ["Washington, DC", 38.9, -77.03],
    ])("accepts supported locations, including %s", (_, lat, lon) => {
        expect(inUnitedStates({ lat, lon })).toBe(true);
        expect(cellTouchesUnitedStates(searchCell({ lat, lon }))).toBe(true);
    });

    it.each([
        ["Vancouver", 49.28, -123.12], ["Windsor", 42.308, -83.025],
        ["Tijuana", 32.51, -117.04], ["Puerto Rico", 18.46, -66.11], ["ocean", 27, -70],
    ])("rejects out-of-scope positions and cells, including %s", (_, lat, lon) => {
        expect(inUnitedStates({ lat, lon })).toBe(false);
        expect(cellTouchesUnitedStates(searchCell({ lat, lon }))).toBe(false);
    });

    it("keeps valid positions whose grid center falls on the other side of the US border", () => {
        const position = { lat: 42.29, lon: -83.1 };
        expect(inUnitedStates(position)).toBe(true);
        // A boundary cell can contain points on both sides. Each result is checked separately.
        expect(cellTouchesUnitedStates(searchCell(position))).toBe(true);
        expect(inUnitedStates(cellCenter(searchCell(position)))).toBe(false);
    });

    it("accepts only coarse integer indices and covers the far edge of a cell", () => {
        const position = { lat: 0.0001, lon: 0.0001 };
        const cell = searchCell(position);
        expect(parseSearchCell({ nearby: cell })).toEqual(cell);
        expect(parseSearchCell({ nearby: { ...cell, lat: position.lat } })).toBeNull();
        expect(parseSearchCell({ nearby: { ...cell, row: 9000 } })).toBeNull();
        expect(parseSearchCell({ nearby: { ...cell, column: -1 } })).toBeNull();
        expect(parseSearchCell({ nearby: { ...cell, row: 2.01 } })).toBeNull();
        expect(parseSearchCell({ nearby: cell, query: "Austin" })).toBeNull();
        expect(milesBetween(position, cellCenter(cell)) * METERS_PER_MILE + RADIUS_METERS)
            .toBeLessThanOrEqual(NEARBY_PROVIDER_RADIUS);
        expect(searchCell({ lat: 30.2673, lon: -97.7431 })).toEqual(searchCell({ lat: 30.2683, lon: -97.7444 }));
    });

    it("ranks the returned sample from the browser position and excludes results beyond the radius", () => {
        const position = { lat: 30.267321, lon: -97.743012 };
        const candidate = (name: string, lat: number, distanceMiles: number): DiscoveredPlace => ({
            id: name, name, lat, lon: position.lon, distanceMiles,
            category: "library", address: null, website: null, sourceUrl: "https://www.openstreetmap.org/node/9",
        });
        const places = [candidate("far", 30.295, 1), candidate("past radius", 30.34, 2), candidate("near", 30.270, 3)];
        const sorted = rankNearby(places, position);
        expect(sorted.map(({ name }) => name)).toEqual(["near", "far"]);
        expect(sorted[0].distanceMiles).toBeCloseTo(0.185, 2);
        expect(places[0].distanceMiles).toBe(1);
    });

    it("opens provider routing with only the destination", () => {
        const links = directionsLinks({ lat: 30.27008, lon: -97.74297 });
        const google = new URL(links.google);
        const apple = new URL(links.apple);
        expect(google.origin + google.pathname).toBe("https://www.google.com/maps/dir/");
        expect(apple.origin + apple.pathname).toBe("https://maps.apple.com/directions");
        expect([...google.searchParams]).toEqual([["api", "1"], ["destination", "30.27008,-97.74297"]]);
        expect([...apple.searchParams]).toEqual([["destination", "30.27008,-97.74297"]]);
    });
});
