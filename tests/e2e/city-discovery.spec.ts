import { expect, test } from "@playwright/test";

const api = "**/api/discovery";
const tiles = "https://tile.openstreetmap.org/**";
const city = { id: "relation/1", name: "Austin", label: "Austin, Texas", lat: 30.27, lon: -97.74 };
const places = [
    {
        id: "node/10", name: "Austin Central Library", category: "library", lat: 30.27, lon: -97.74,
        distanceMiles: 0, address: "710 W César Chávez Street", sourceUrl: "https://www.openstreetmap.org/node/10", website: null,
    },
    {
        id: "node/20", name: "Test Café", category: "cafe", lat: 30.29, lon: -97.75,
        distanceMiles: 1.5, address: null, sourceUrl: "https://www.openstreetmap.org/node/20", website: null,
    },
];
const found = { status: "places", city, places, stale: false };
const tile = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a5rkAAAAASUVORK5CYII=", "base64",
);

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    test(`looks up a city and synchronizes result cards and map at ${viewport.width}px`, async ({ page }) => {
        await page.setViewportSize(viewport);
        let searches = 0;
        let tileRequests = 0;
        await page.route(api, async (route) => {
            searches++;
            expect(route.request().method()).toBe("POST");
            expect(route.request().postDataJSON()).toEqual({ query: "Austin, TX" });
            await route.fulfill({ json: found });
        });
        await page.route(tiles, (route) => {
            tileRequests++;
            return route.fulfill({ contentType: "image/png", body: tile });
        });
        await page.goto("/explore");
        await page.getByLabel("US city and state").fill("Austin, TX");
        expect(searches).toBe(0);
        await page.getByRole("button", { name: "Find places" }).click();
        await expect(page.getByRole("heading", { name: "Near Austin, Texas" })).toBeVisible();
        const library = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Austin Central Library" }) });
        await expect(library.getByRole("link", { name: "OSM source" })).toHaveAttribute("href", /node\/10$/);
        await expect(library.getByRole("link", { name: "Directions" })).toHaveAttribute("href", /destination=30\.27%2C-97\.74/);
        expect(tileRequests).toBe(0);
        await page.getByRole("button", { name: "Show map" }).click();
        const map = page.getByRole("region", { name: "Map of discovered places" });
        await expect(map.getByRole("link", { name: "OpenStreetMap", exact: true })).toBeVisible();
        const marker = map.getByRole("button", { name: "Austin Central Library" });
        await marker.click();
        await expect(map.locator(".leaflet-popup")).toContainText("Austin Central Library");
        await expect(library.getByRole("button", { name: "Show Austin Central Library on map" })).toHaveAttribute("aria-pressed", "true");
        await page.getByRole("button", { name: "Cafés", exact: true }).click();
        await expect(marker).toHaveCount(0);
        await expect(library).toHaveCount(0);
        await page.getByRole("button", { name: "Show Test Café on map" }).click();
        await expect(map.locator(".leaflet-popup")).toContainText("Test Café");
        expect(searches).toBe(1);
        expect(tileRequests).toBeGreaterThan(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);
        await expect(page.getByRole("link", { name: "Albert B. Alkek Library" })).toBeVisible();
    });
}

test("offers city disambiguation, no-result states, provider recovery, and list-only fallback", async ({ page }) => {
    const preferredCity = { ...city, name: "Springfield", label: "Springfield, Illinois" };
    await page.route(api, async (route) => {
        const { query, selected } = route.request().postDataJSON();
        if (query === "Missing") return route.fulfill({ json: { status: "city-not-found" } });
        if (query === "Busy") return route.fulfill({ status: 503, json: { status: "unavailable" } });
        if (query === "Tiny") return route.fulfill({ json: { ...found, places: [] } });
        if (!selected) return route.fulfill({
            json: { status: "choose-city", cities: [preferredCity, { ...city, id: "relation/2", label: "Springfield, Missouri" }] },
        });
        expect(selected).toBe(preferredCity.id);
        return route.fulfill({ json: { ...found, city: preferredCity } });
    });
    await page.route(tiles, (route) => route.abort());
    await page.goto("/explore");

    async function search(query: string) {
        await page.getByLabel("US city and state").fill(query);
        await page.getByRole("button", { name: "Find places" }).click();
    }

    await search("Missing");
    await expect(page.getByRole("heading", { name: "We couldn’t find Missing" })).toBeVisible();
    await search("Busy");
    await expect(page.getByRole("alert").filter({ hasText: "City search is temporarily unavailable" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Albert B. Alkek Library" })).toBeVisible();
    await search("Tiny");
    await expect(page.getByRole("heading", { name: "No mapped study places nearby" })).toBeVisible();
    await search("Springfield");
    await expect(page.getByRole("heading", { name: "Which city did you mean?" })).toBeVisible();
    await page.getByRole("button", { name: "Springfield, Illinois" }).click();
    await expect(page.getByRole("heading", { name: "Near Springfield, Illinois" })).toBeVisible();
    await page.getByRole("button", { name: "Show map" }).click();
    await expect(page.getByText("Map tiles are unavailable.", { exact: false })).toBeVisible();
    await expect(page.getByRole("region", { name: "Map of discovered places" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Austin Central Library" })).toBeVisible();
});
