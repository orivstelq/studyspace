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

test.beforeEach(async ({ page }) => {
    await page.route(tiles, (route) => route.fulfill({ contentType: "image/png", body: tile }));
});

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
        expect(tileRequests).toBe(0);
        await page.getByRole("button", { name: "Find places" }).click();
        await expect(page.getByRole("heading", { name: "Near Austin, Texas" })).toBeVisible();
        const library = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Austin Central Library" }) });
        await expect(library.getByRole("link", { name: "OSM source" })).toHaveAttribute("href", /node\/10$/);
        await expect(library.getByRole("link", { name: "Directions in Google Maps" })).toHaveAttribute("href", /destination=30\.27%2C-97\.74/);
        if (viewport.width < 1024) {
            expect(tileRequests).toBe(0);
            await page.getByRole("button", { name: "Map", exact: true }).click();
        }
        const map = page.getByRole("region", { name: "Map of discovered places" });
        await expect(map.getByRole("link", { name: "OpenStreetMap", exact: true })).toBeVisible();
        const marker = map.getByRole("button", { name: "Austin Central Library" });
        await marker.click();
        await expect(map.locator(".leaflet-popup")).toContainText("Austin Central Library");
        if (viewport.width >= 1024) {
            await expect(library.getByRole("button", { name: "Show Austin Central Library on map" })).toHaveAttribute("aria-pressed", "true");
        } else {
            await expect(library.getByRole("link", { name: "Directions in Apple Maps" })).toBeVisible();
        }
        await map.evaluate((element) => { element.dataset.originalMap = "true"; });
        const cafePin = map.getByRole("button", { name: "Test Café" });
        const beforeFilter = await cafePin.evaluate((element) => getComputedStyle(element).transform);
        await page.getByRole("button", { name: "Cafés", exact: true }).click();
        await expect(map).toHaveAttribute("data-original-map", "true");
        expect(await cafePin.evaluate((element) => getComputedStyle(element).transform)).toBe(beforeFilter);
        await expect(marker).toHaveCount(0);
        await expect(library).toHaveCount(0);
        if (viewport.width >= 1024) {
            await page.getByRole("button", { name: "Show Test Café on map" }).click();
        } else {
            await page.getByRole("button", { name: "List", exact: true }).click();
            await expect(map).toBeHidden();
            const locate = page.getByRole("button", { name: "Show Test Café on map" });
            await locate.focus();
            await locate.press("Enter");
            await expect(map).toHaveAttribute("data-original-map", "true");
        }
        const popup = map.locator(".leaflet-popup");
        await expect(popup).toContainText("Test Café");
        const mapBox = (await map.boundingBox())!;
        const popupBox = (await popup.boundingBox())!;
        expect(popupBox.x).toBeGreaterThan(mapBox.x);
        expect(popupBox.x + popupBox.width).toBeLessThan(mapBox.x + mapBox.width);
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
    await expect(page.getByRole("heading", { name: "No mapped places found nearby" })).toBeVisible();
    await search("Springfield");
    await expect(page.getByRole("heading", { name: "Which city did you mean?" })).toBeVisible();
    await page.getByRole("button", { name: "Springfield, Illinois" }).click();
    await expect(page.getByRole("heading", { name: "Near Springfield, Illinois" })).toBeVisible();
    await expect(page.getByText("Map tiles are unavailable.", { exact: false })).toBeVisible();
    await expect(page.getByRole("region", { name: "Map of discovered places" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Austin Central Library" })).toBeVisible();
});

type LocationMock = "allowed" | "denied" | "unsupported" | "timeout" | "unavailable" | "outside-us" | "pending";
async function mockLocation(page: import("@playwright/test").Page, behavior: LocationMock) {
    await page.addInitScript((mode) => {
        const scope = window as Window & { locationRequests?: number; resumeLocation?: () => void };
        scope.locationRequests = 0;
        const position = { coords: {
            latitude: mode === "outside-us" ? 49.282765 : 30.289151,
            longitude: mode === "outside-us" ? -123.120188 : -97.750301,
        } };
        Object.defineProperty(navigator, "geolocation", {
            configurable: true,
            value: mode === "unsupported" ? undefined : {
                getCurrentPosition: (success: (position: object) => void, error: (error: { code: number }) => void) => {
                    scope.locationRequests = (scope.locationRequests ?? 0) + 1;
                    if (mode === "denied") return error({ code: 1 });
                    if (mode === "timeout") return error({ code: 3 });
                    if (mode === "unavailable") return error({ code: 2 });
                    if (mode === "pending") { scope.resumeLocation = () => success(position); return; }
                    success(position);
                },
            },
        });
    }, behavior);
}

test("requests permission on demand, ranks nearby places, and keeps the precise position in browser memory", async ({ page }) => {
    await page.context().grantPermissions(["geolocation"]);
    await page.context().setGeolocation({ latitude: 30.289151, longitude: -97.750301 });
    await page.addInitScript(() => {
        let requests = 0;
        const geolocation = navigator.geolocation;
        const getPosition = geolocation.getCurrentPosition.bind(geolocation);
        Reflect.set(window, "locationRequests", 0);
        geolocation.getCurrentPosition = (...args: Parameters<Geolocation["getCurrentPosition"]>) => {
            Reflect.set(window, "locationRequests", ++requests);
            getPosition(...args);
        };
    });
    const searches: unknown[] = [];
    await page.route(api, async (route) => {
        const payload = route.request().postDataJSON();
        searches.push(payload);
        if (payload.query) return route.fulfill({ json: found });
        return route.fulfill({ json: { status: "nearby-places", places, stale: true } });
    });
    await page.route(tiles, (route) => route.fulfill({ contentType: "image/png", body: tile }));
    const response = await page.goto("/explore");
    expect(response?.headers()["permissions-policy"]).toBe("camera=(), microphone=(), geolocation=(self)");
    expect(await page.evaluate(() => Reflect.get(window, "locationRequests"))).toBe(0);
    await page.getByRole("button", { name: "Use my location" }).click();
    await expect(page.getByRole("heading", { name: "Nearby places" })).toBeVisible();
    expect(await page.evaluate(() => Reflect.get(window, "locationRequests"))).toBe(1);
    expect(searches).toEqual([{ nearby: { row: 6014, column: 4112 } }]);
    const results = page.getByRole("region", { name: "Nearby places" });
    await expect(results.getByRole("heading", { level: 3 })).toHaveText(["Test Café", "Austin Central Library"]);
    await expect(results.getByRole("status").filter({ hasText: "previously fetched" })).toBeVisible();
    await expect(results.getByText("<0.1 mi", { exact: true })).toBeVisible();
    expect(page.url()).not.toMatch(/30\.289151|97\.750301|6014|4112/);
    expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, document.cookie])))
        .not.toMatch(/30\.289151|97\.750301|6014|4112/);

    const map = page.getByRole("region", { name: "Map of discovered places" });
    await expect(page.getByText("Your approximate location")).toBeVisible();
    await map.getByRole("button", { name: "Test Café" }).click();
    await expect(map.locator(".leaflet-popup")).toContainText("Test Café");

    await page.getByLabel("US city and state").fill("Austin, TX");
    await page.getByRole("button", { name: "Find places" }).click();
    await expect(page.getByRole("heading", { name: "Near Austin, Texas" })).toBeVisible();
    await expect(page.getByText("Your approximate location")).toHaveCount(0);
    expect(searches[1]).toEqual({ query: "Austin, TX" });

    await page.getByRole("button", { name: "Use my location" }).click();
    await expect(page.getByRole("heading", { name: "Nearby places" })).toBeVisible();
    await page.getByRole("button", { name: "Clear nearby results" }).click();
    await expect(page.getByRole("heading", { name: "Nearby places" })).toHaveCount(0);
    await expect(page.getByLabel("US city and state")).toHaveValue("Austin, TX");
});

for (const { mode, feedback } of [
    { mode: "denied", feedback: "Location access was denied." },
    { mode: "unsupported", feedback: "This browser doesn’t support location access." },
    { mode: "timeout", feedback: "Getting your location timed out." },
    { mode: "unavailable", feedback: "Your position is unavailable." },
    { mode: "outside-us", feedback: "Nearby search is available in the 50 US states and Washington, DC." },
] as const) {
    test(`keeps manual city search available after location is ${mode}`, async ({ page }) => {
        await mockLocation(page, mode);
        let searches = 0;
        await page.route(api, (route) => {
            searches++;
            return route.fulfill({ json: found });
        });
        await page.goto("/explore");
        await page.getByRole("button", { name: "Use my location" }).click();
        await expect(page.getByRole("status").filter({ hasText: feedback })).toBeVisible();
        expect(searches).toBe(0);
        await page.getByLabel("US city and state").fill("Austin, TX");
        await page.getByRole("button", { name: "Find places" }).click();
        await expect(page.getByRole("heading", { name: "Near Austin, Texas" })).toBeVisible();
        expect(searches).toBe(1);
    });
}

test("discards an old permission response after switching to a city search", async ({ page }) => {
    await mockLocation(page, "pending");
    const searches: unknown[] = [];
    await page.route(api, (route) => {
        searches.push(route.request().postDataJSON());
        return route.fulfill({ json: found });
    });
    await page.goto("/explore");
    await page.getByRole("button", { name: "Use my location" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Waiting for your location" })).toBeVisible();
    await page.getByLabel("US city and state").fill("Austin, TX");
    await page.getByRole("button", { name: "Find places" }).click();
    await expect(page.getByRole("heading", { name: "Near Austin, Texas" })).toBeVisible();
    await page.evaluate(() => Reflect.get(window, "resumeLocation")());
    await expect(page.getByText("Waiting for your location", { exact: false })).toHaveCount(0);
    expect(searches).toEqual([{ query: "Austin, TX" }]);
});

test("retains city results if the nearby provider is unavailable", async ({ page }) => {
    await mockLocation(page, "allowed");
    await page.route(api, (route) => route.request().postDataJSON().query
        ? route.fulfill({ json: found })
        : route.fulfill({ status: 503, json: { status: "unavailable" } }));
    await page.goto("/explore");
    await page.getByLabel("US city and state").fill("Austin, TX");
    await page.getByRole("button", { name: "Find places" }).click();
    await expect(page.getByRole("heading", { name: "Near Austin, Texas" })).toBeVisible();
    await page.getByRole("button", { name: "Use my location" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Nearby search is temporarily unavailable" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Near Austin, Texas" })).toBeVisible();
});
