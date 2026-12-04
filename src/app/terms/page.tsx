import type { Metadata } from "next";
import Link from "next/link";
import { PolicyPage, PolicySection } from "../../components/legal/policy-section";

export const metadata: Metadata = {
    title: "Terms of use",
    description: "Terms for using StudySpace, its listings, and its community features.",
};

export default function TermsPage() {
    return (
        <PolicyPage title="Terms of use" intro="StudySpace helps you find libraries, cafés, and coworking spaces across the United States.">
            <PolicySection id="listings" title="Listings and directions">
                <p>
                    The StudySpace directory and community-mapped OpenStreetMap results are labeled in Explore. Place information
                    can be incomplete or change over time. Check hours, access, and amenities with the place before visiting.
                </p>
                <p>
                    Distances in StudySpace are straight-line estimates. OpenStreetMap provides the map, and Google Maps and
                    Apple Maps provide external directions under their own terms and privacy practices.
                </p>
            </PolicySection>

            <PolicySection id="accounts" title="Accounts and appropriate use">
                <p>
                    You can browse without signing in. When you use a StudySpace account, keep your sign-in credentials
                    secure and use your own account. Use the app in a way that respects other people’s safety and privacy.
                    Avoid impersonation, spam, and attempts to bypass access controls or interfere with the service.
                </p>
            </PolicySection>

            <PolicySection id="contributions" title="Reviews, reports, and moderation">
                <p>
                    Share relevant, honest reviews based on your experience. Keep private information out of submissions and
                    use reporting tools for genuine listing or review issues.
                </p>
                <p>
                    New and edited reviews need approval before they appear publicly. You can withdraw your own review.
                    Moderators can reject or hide reviews and review reports.
                </p>
            </PolicySection>

            <PolicySection id="availability" title="Availability and changes">
                <p>
                    Features and listings can change. Geographic search, map tiles, or sign-in may be temporarily
                    unavailable, including when a third-party provider is unavailable.
                </p>
            </PolicySection>

            <PolicySection id="privacy" title="Privacy">
                <p>
                    See <Link href="/privacy">Privacy</Link> for details about location, cookies, sign-in, and account information.
                </p>
            </PolicySection>
        </PolicyPage>
    );
}
