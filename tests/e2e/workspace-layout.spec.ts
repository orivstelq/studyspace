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
        const lockup = header.getByRole("link", { name: "StudySpace home" });
        await expect(lockup).toHaveText("StudySpace");
        const brand = lockup.locator("img");
        await expect(brand).toHaveAttribute("src", "/brand/symbol.svg");
        expect(await brand.evaluate(async (img: HTMLImageElement) => {
            await img.decode();
            return img.naturalWidth > img.naturalHeight;
        })).toBe(true);
        await expect(page.getByRole("heading", { name: "Find a place to focus." })).toBeVisible();
        const heroMark = page.getByRole("main").locator('img[src="/brand/symbol.svg"]');
        if (width >= 768) {
            await expect(heroMark).toBeVisible();
            expect(await heroMark.evaluate(async (img: HTMLImageElement) => {
                await img.decode();
                return img.naturalWidth > img.naturalHeight;
            })).toBe(true);
        } else {
            await expect(heroMark).toBeHidden();
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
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

test("serves the open book, transparent pages, and blue bookmark at small sizes", async ({ page }) => {
    await page.goto("/");
    const links = page.locator('head link[rel="icon"], head link[rel="apple-touch-icon"]');
    const icons = await links.evaluateAll((nodes) => nodes.map((link) => ({
        href: link.getAttribute("href")!, size: link.getAttribute("sizes"),
    })));
    expect(icons.map(({ size }) => size)).toEqual(expect.arrayContaining(["any", "180x180", "192x192", "512x512"]));
    for (const { href } of icons) expect((await page.request.get(href)).ok()).toBe(true);

    for (const variant of ["", "-dark", "-ink", "-white"]) {
        const response = await page.request.get(`/brand/logo${variant}.svg`);
        expect(response.ok()).toBe(true);
        expect(await response.text()).toMatch(/<text[^>]+font-family="[^"]+system-ui[^"]*"[^>]*>StudySpace<\/text>/);
    }

    const favicon = icons.find(({ size }) => size === "any");
    expect(favicon).toBeDefined();
    const trace = await page.evaluate(async ({ favicon, pngs }) => {
        const aspect = 176 / 244;
        const marks = [
            { href: "/brand/symbol.svg", left: 0, top: (1 - aspect) / 2, width: 1, height: aspect },
            { href: favicon, left: 1.125 / 48, top: 7.5 / 48, width: 45.75 / 48, height: 33 / 48 },
            ...pngs.map((href) => ({ href, left: 0.1, top: (1 - 0.8 * aspect) / 2, width: 0.8, height: 0.8 * aspect })),
        ];
        for (const [index, { href, left, top, width, height }] of marks.entries()) {
            const mark = new Image();
            mark.src = href;
            await mark.decode();
            for (const size of index < 2 ? [16, 24, 32, 48, 128] : [mark.naturalWidth]) {
                const canvas = document.createElement("canvas");
                canvas.width = canvas.height = size;
                const context = canvas.getContext("2d")!;
                const imageHeight = size * mark.naturalHeight / mark.naturalWidth;
                context.drawImage(mark, 0, (size - imageHeight) / 2, size, imageHeight);
                const pixel = (x: number, y: number) => context.getImageData(
                    Math.floor((left + x * width) * size), Math.floor((top + y * height) * size), 1, 1,
                ).data;
                const [spineR, spineG, spineB, spineAlpha] = pixel(0.49, 0.6);
                const [bookmarkR, , bookmarkB, bookmarkAlpha] = pixel(0.76, 0.22);
                const pageA = pixel(0.27, 0.55);
                const pageB = pixel(0.74, 0.55);
                const pageColor = (sample: Uint8ClampedArray) => index < 2 ? sample[3] < 15 : sample[0] > 250;
                if (spineAlpha < 180 || Math.max(spineR, spineG, spineB) > 120 ||
                    bookmarkAlpha < 180 || bookmarkB - bookmarkR < 55 ||
                    !pageColor(pageA) || !pageColor(pageB)) return { href, size, recognizable: false };
            }
        }
        return { recognizable: true };
    }, { favicon: favicon!.href, pngs: icons.filter(({ size }) => size !== "any").map(({ href }) => href) });
    expect(trace).toEqual({ recognizable: true });
});
