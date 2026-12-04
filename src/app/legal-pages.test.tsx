import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SiteFooter } from "../components/layout/site-footer";
import HomePage from "./page";
import PrivacyPage, { metadata as privacyMetadata } from "./privacy/page";
import TermsPage, { metadata as termsMetadata } from "./terms/page";

describe("public product information", () => {
    it("keeps a keyboard-revealed skip link to the main landmark", () => {
        const layout = readFileSync("src/app/layout.tsx", "utf8");
        expect(layout).toContain('href="#main-content"');
        expect(layout).toContain("sr-only focus:not-sr-only");
        expect(layout).toContain("Skip to content");
    });

    it("describes what location and account information StudySpace uses", () => {
        const html = renderToStaticMarkup(<PrivacyPage />);
        expect(privacyMetadata.title).toBe("Privacy");
        expect(html).toContain("Privacy</h1>");
        for (const disclosure of ["Auth0", "Nominatim", "Overpass", "OpenStreetMap", "Google Maps", "Apple Maps",
            "Vercel", "Neon", "coarse search area", "only in your browser", "no self-service account export or deletion",
            "intake channel"]) {
            expect(html).toContain(disclosure);
        }
    });

    it("links the terms to the privacy information and covers listing limits", () => {
        const html = renderToStaticMarkup(<TermsPage />);
        expect(termsMetadata.title).toBe("Terms of use");
        expect(html).toContain("Terms of use</h1>");
        expect(html).toContain("straight-line");
        expect(html).toContain('href="/privacy"');
        expect(html).toContain("Moderators can reject or hide reviews");
    });

    it("publishes a minimal product footer and removes private project details from the public pages", () => {
        const footer = renderToStaticMarkup(<SiteFooter />);
        expect(footer).toContain('aria-label="Legal"');
        expect([...footer.matchAll(/href="([^"]+)"/g)].map((link) => link[1])).toEqual(["/privacy", "/terms"]);
        const publicContent = [
            footer, renderToStaticMarkup(<HomePage />), renderToStaticMarkup(<TermsPage />),
            renderToStaticMarkup(<PrivacyPage />), JSON.stringify(termsMetadata), JSON.stringify(privacyMetadata),
        ].join(" ");
        expect(publicContent).not.toMatch(/mailto:|[\w.]+@[\w.]+\.\w+|portfolio|r[eé]sum[eé]|engineering draft|student assignment|demonstration|engineering experiment|limited number of users/i);
    });
});
