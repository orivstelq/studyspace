import { expect, test } from "@playwright/test";

const tile = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a5rkAAAAASUVORK5CYII=", "base64",
);
const places = Array.from({ length: 24 }, (_, n) => ({
    id: `node/${n + 1}`, name: `Library ${n + 1}`, category: "library", lat: 30.26 + n * 0.002, lon: -97.74,
    distanceMiles: n * 0.1, address: `${n + 1} Main Street`,
    sourceUrl: `https://www.openstreetmap.org/node/${n + 1}`, website: null,
}));

for (const width of [390, 768, 1280, 1440, 1920]) {
    test(`uses the available workspace at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.route("https://tile.openstreetmap.org/**", (route) => route.fulfill({ contentType: "image/png", body: tile }));
        await page.route("**/api/discovery", (route) => route.fulfill({ json: {
            status: "places", city: { id: "node/401", name: "Austin", label: "Austin, Texas", lat: 30.27, lon: -97.74 },
            places, stale: false,
        } }));
        await page.goto("/");
        const header = page.getByRole("banner");
        expect((await header.boundingBox())?.width).toBe(width);
        const brand = header.getByRole("link", { name: "StudySpace home" }).locator("img");
        await expect(brand).toHaveAttribute("src", "/brand/symbol.svg");
        expect(await brand.evaluate((img: HTMLImageElement) => [img.complete, img.naturalWidth > 0])).toEqual([true, true]);
        await expect(page.getByRole("heading", { name: "Find a place to focus." })).toBeVisible();
        await page.getByRole("link", { name: "Explore study spaces" }).click();
        await page.getByLabel("US city and state").fill("Austin, TX");
        await page.getByRole("button", { name: "Find places" }).click();
        await expect(page.getByRole("heading", { name: "Near Austin, Texas" })).toBeVisible();
        const list = page.getByRole("list", { name: "Discovered places" });
        const map = page.getByRole("region", { name: "Map of discovered places" });
        const desktop = width >= 1024;
        if (desktop) {
            await expect(map).toBeVisible();
            const listBox = (await list.boundingBox())!;
            expect(listBox.width).toBeGreaterThanOrEqual(344);
            expect(listBox.width).toBeLessThanOrEqual(440);
            const mapBox = (await map.boundingBox())!;
            expect(mapBox.x).toBeGreaterThan(listBox.x + listBox.width);
            expect(mapBox.width).toBeGreaterThan(width - 540);
            expect(mapBox.y + mapBox.height).toBeLessThanOrEqual(900);
            const pageY = await page.evaluate(() => window.scrollY);
            await list.evaluate((element) => { element.scrollTop = element.scrollHeight; });
            expect(await list.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
            expect(await page.evaluate(() => window.scrollY)).toBe(pageY);
            expect(await map.boundingBox()).toEqual(mapBox);
            await expect(page.getByLabel("US city and state")).toBeInViewport();
        } else {
            await expect(list).toBeVisible();
            await expect(map).toHaveCount(0);
            await page.getByRole("button", { name: "Map", exact: true }).click();
            await expect(map).toBeVisible();
            await expect(list).toBeHidden();
            expect((await map.boundingBox())!.width).toBeGreaterThanOrEqual(width - 72);
            await page.getByRole("button", { name: "List", exact: true }).click();
            await expect(list).toBeVisible();
            await page.evaluate(() => window.scrollTo(0, 520));
            await expect(page.getByRole("group", { name: "Place categories" })).toBeInViewport();
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    });
}

test("serves branded metadata and preserves the bookmark and page gap at small sizes", async ({ page }) => {
    await page.goto("/");
    const links = page.locator('head link[rel="icon"], head link[rel="apple-touch-icon"]');
    const icons = await links.evaluateAll((nodes) => nodes.map((link) => ({
        href: link.getAttribute("href")!, size: link.getAttribute("sizes"),
    })));
    expect(icons.map(({ size }) => size)).toEqual(expect.arrayContaining(["any", "180x180", "192x192", "512x512"]));
    for (const { href } of icons) expect((await page.request.get(href)).ok()).toBe(true);

    const trace = await page.evaluate(async () => {
        const mark = new Image();
        mark.src = "/brand/symbol.svg";
        await mark.decode();
        for (const size of [16, 24, 32, 48, 128]) {
            const canvas = document.createElement("canvas");
            canvas.width = canvas.height = size;
            const context = canvas.getContext("2d")!;
            const width = size * 314 / 423;
            const inset = (size - width) / 2;
            context.drawImage(mark, inset, 0, width, size);
            const alpha = (x: number, y: number) => context.getImageData(Math.floor(x), Math.floor(y), 1, 1).data[3];
            if (alpha(inset + width * 0.3, size * 0.4) < 200 ||
                alpha(inset + width * 0.9, size * 0.4) < 200 ||
                alpha(inset + width * 0.75, size * 0.4) >= 128 ||
                alpha(inset + width * 0.32, size * 0.935) < 200 ||
                alpha(inset + width * 0.65, size * 0.965) > 10) return { size, recognizable: false };
        }
        return { recognizable: true };
    });
    expect(trace).toEqual({ recognizable: true });
});
