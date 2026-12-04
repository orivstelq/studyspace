import type { Metadata } from "next";
import { PolicyPage, PolicySection } from "../../components/legal/policy-section";

export const metadata: Metadata = {
    title: "Privacy",
    description: "How StudySpace handles location, account, and community information.",
};

export default function PrivacyPage() {
    return (
        <PolicyPage title="Privacy" intro="This page explains what information StudySpace uses when you search for places, sign in, or contribute to the directory.">
            <PolicySection id="search-and-location" title="Search and location">
                <p>
                    Search by city without sharing your device location. StudySpace sends the city and state you enter to
                    OpenStreetMap’s Nominatim service and queries an Overpass service for places near the city center.
                </p>
                <p>
                    If you choose Use my location, your browser asks for permission. StudySpace uses the position temporarily
                    on your device to estimate distances. The app sends a coarse search area to StudySpace, and StudySpace uses
                    the area’s center to look up places through Overpass. The precise position is used only in your browser.
                    StudySpace caches search results for reuse across searches. You can change location access in your browser settings.
                </p>
                <p>
                    Opening the map loads tiles directly from OpenStreetMap, which receives the tile requests and your device’s
                    network address. Tile requests can indicate the area on screen. Directions links share the selected place’s
                    coordinates with Google Maps or Apple Maps. The chosen provider handles your route and any location permission
                    it needs under its own privacy practices.
                </p>
            </PolicySection>

            <PolicySection id="accounts" title="Sign-in and account data">
                <p>
                    Auth0 handles sign-in and provides a verified account identifier and profile information. StudySpace uses an
                    internal identifier to associate saved listings and study preferences with your account. StudySpace uses your
                    name or email address as an account label and stores session information, including when a session expires.
                </p>
                <p>
                    Cookies help complete sign-in and keep your session active. A StudySpace session can last up to eight hours.
                    Account labels, saved listings, and preferences are private to your account.
                </p>
            </PolicySection>

            <PolicySection id="contributions" title="Reviews, reports, and moderation">
                <p>
                    StudySpace stores submitted ratings and review text, the listing, moderation status, and relevant dates.
                    Approved reviews display the rating, text, and publication date without showing the account label.
                    New and edited reviews are private while they are under review.
                </p>
                <p>
                    Reports include a target, reason, and any details you submit. Authorized moderators can view reports and
                    review submissions. StudySpace keeps records of actions taken by moderators.
                </p>
            </PolicySection>

            <PolicySection id="services" title="Hosting and operational data">
                <p>
                    Vercel hosts StudySpace and Neon hosts its database. StudySpace uses rate limits to protect searches and
                    account actions. Rate-limit records use hashes of account or client identifiers. Hosting, authentication,
                    database, and mapping providers may also maintain operational records for the requests they handle.
                </p>
            </PolicySection>

            <PolicySection id="account-data-requests" title="Retention and account-data requests">
                <p>
                    Signing out ends your session. You can remove saved listings, change preferences, or withdraw your reviews.
                    Withdrawn reviews leave public view. Session, review, report, and moderation records can remain stored
                    after sign-out, session expiry, or review withdrawal.
                </p>
                <p>
                    StudySpace currently has no self-service account export or deletion. A dedicated intake channel for
                    account-data and privacy requests is currently unavailable.
                </p>
            </PolicySection>
        </PolicyPage>
    );
}
