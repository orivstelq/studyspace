import { expect, test } from "@playwright/test";

test("public navigation, search, and listing details", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Find a place to focus");

    await page.getByRole("link", { name: "Explore study spaces" }).click();
    await expect(page).toHaveURL(/\/explore$/);
    await page.getByLabel("Search spaces").fill("Alkek");
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page.getByRole("link", { name: "Albert B. Alkek Library" })).toBeVisible();

    await page.getByRole("link", { name: "Albert B. Alkek Library" }).click();
    await expect(page).toHaveURL(/\/spaces\/alkek-library$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Albert B. Alkek Library");
    await expect(page.getByRole("heading", { name: "Amenities" })).toBeVisible();
});

test("public pages fit mobile and desktop viewports", async ({ page }) => {
    for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
        await page.setViewportSize(viewport);
        await page.goto("/explore");
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
        expect(overflow).toBe(false);
    }
});

test("invalid filters and missing listings have recoverable error states", async ({ page }) => {
    await page.goto("/explore?page=0");
    await expect(page.getByRole("heading", { name: "These search filters are invalid" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Reset filters" })).toBeVisible();

    await page.goto("/spaces/not-a-published-listing");
    await expect(page.getByRole("heading", { name: "This page is unavailable" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Browse study spaces" })).toBeVisible();
});

test("signed-out private pages offer sign-in without exposing account data", async ({ page }) => {
    await page.goto("/profile");
    const profile = page.locator("#main-content");
    await expect(profile.getByRole("heading", { name: /Sign in to save preferences|Preferences are unavailable/ })).toBeVisible();
    const profileSignIn = profile.getByRole("link", { name: "Sign in" });
    if (await profileSignIn.count()) {
        await expect(page.getByRole("heading", { name: "Sign in to save preferences" })).toBeVisible();
        await expect(profileSignIn).toHaveAttribute("href", "/auth/login?returnTo=/profile");
    } else {
        await expect(page.getByRole("heading", { name: "Preferences are unavailable" })).toBeVisible();
        await expect(profile.getByText("Sign-in is not configured on this installation.")).toBeVisible();
    }
    await expect(page.getByText("Active account")).toHaveCount(0);

    await page.goto("/saved");
    await expect(page.getByRole("heading", { name: "Your collection starts here" })).toBeVisible();
    const saved = page.locator("#main-content");
    const savedSignIn = saved.getByRole("link", { name: "Sign in" });
    if (await savedSignIn.count()) {
        await expect(savedSignIn).toHaveAttribute("href", "/auth/login");
    } else {
        await expect(saved.getByText("Sign-in is currently unavailable on this installation.")).toBeVisible();
    }
});

test("keeps legal navigation, keyboard focus, and reduced motion at mobile size", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#main-content$/);
    const header = page.getByRole("navigation", { name: "Main navigation" });
    await expect(header.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
    await header.getByRole("link", { name: "Explore" }).click();
    await expect(header.getByRole("link", { name: "Explore" })).toHaveAttribute("aria-current", "page");
    const field = page.getByLabel("US city and state");
    await field.focus();
    await page.keyboard.press("Tab");
    const citySearch = page.getByRole("button", { name: "Find places" });
    await expect(citySearch).toBeFocused();
    await page.keyboard.press("Tab");
    const location = page.getByRole("button", { name: "Use my location" });
    await expect(location).toBeFocused();
    expect((await location.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    expect(await location.evaluate((button) => getComputedStyle(button).transitionDuration)).toBe("0s");
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe("auto");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

    const links = page.getByRole("navigation", { name: "Legal" });
    await expect(links.getByRole("link")).toHaveText(["Privacy", "Terms"]);
    await links.getByRole("link", { name: "Terms", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Terms of use" })).toBeVisible();
    await page.getByRole("main").getByRole("link", { name: "Privacy" }).click();
    await expect(page.getByRole("heading", { name: "Privacy", exact: true })).toBeVisible();
    await expect(page.getByRole("main")).not.toContainText(/portfolio|résumé|student assignment|engineering experiment/i);
    await expect(page.locator('a[href^="mailto:"]')).toHaveCount(0);
});

test("uses AA contrast for the main discovery actions and the input boundary", async ({ page }) => {
    await page.goto("/explore");
    async function contrast(target: import("@playwright/test").Locator, property: "color" | "borderTopColor") {
        return target.evaluate((element, foreground) => {
            function luminance(rgb: string) {
                const channels = rgb.match(/[\d.]+/g)!.map((n) => Number(n) / 255);
                const [r, g, b] = channels.map((n) => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4);
                return 0.2126 * r + 0.7152 * g + 0.0722 * b;
            }
            const style = getComputedStyle(element);
            const colors = [luminance(style[foreground]), luminance(style.backgroundColor)].sort((a, b) => b - a);
            return (colors[0] + 0.05) / (colors[1] + 0.05);
        }, property);
    }
    for (const label of ["Find places", "Use my location"]) {
        expect(await contrast(page.getByRole("button", { name: label }), "color")).toBeGreaterThanOrEqual(4.5);
    }
    expect(await contrast(page.getByLabel("US city and state"), "borderTopColor")).toBeGreaterThanOrEqual(3);
});
