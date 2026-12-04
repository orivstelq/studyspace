
import type { Metadata } from "next";
import Link from "next/link";
import { parseDirectoryParams } from "@/features/discovery/directory-params";
import { Suspense } from "react";
import { headers } from "next/headers";
import { connection } from "next/server";

import { CityExplorer } from "@/features/city-discovery/city-explorer";
import { ExploreDirectory } from "@/features/discovery/explore-directory";
import { mapDatabaseSpace } from "@/features/discovery/map-record";
import { listPublishedSpaces } from "@/features/discovery/repository";
import { clientAddress, enforceRateLimit, RATE_LIMITS } from "@/lib/security/rate-limit";

export const metadata: Metadata = {
    title: "Explore",
    description:
        "Discover libraries, cafés, and coworking spaces across US cities, and browse StudySpace’s published directory.",
};

async function PublishedSpacesDirectory({ searchParams }: Pick<PageProps<"/explore">, "searchParams">) {
    await connection();
    const filters = parseDirectoryParams(await searchParams);
    if (!filters) {
        return (
            <div className="rounded-2xl border border-clay bg-white p-6">
                <h2 className="text-xl font-semibold">These search filters are invalid</h2>
                <Link href="/explore" className="mt-4 inline-block font-semibold text-harbor underline">Reset filters</Link>
            </div>
        );
    }

    const requestHeaders = await headers();
    let unavailableMessage: string | null = null;
    try {
        const limit = await enforceRateLimit(RATE_LIMITS.publicSearch, clientAddress(requestHeaders));
        if (!limit.allowed) unavailableMessage = "Too many searches. Try again shortly.";
    } catch (error) {
        console.error("Explore rate limiter failed:", error instanceof Error ? error.name : "Unknown error");
        unavailableMessage = "Search is temporarily unavailable. Try again.";
    }
    if (unavailableMessage) return <SearchUnavailable message={unavailableMessage} />;

    const { spaces, hasNext } = await listPublishedSpaces(filters);
    return <ExploreDirectory spaces={spaces.map(mapDatabaseSpace)} filters={filters} hasNext={hasNext} />;
}

function SearchUnavailable({ message }: { message: string }) {
    return (
        <div role="alert" className="rounded-2xl border border-clay bg-white p-6">
            <h2 className="text-xl font-semibold">Search unavailable</h2>
            <p className="mt-3 text-muted">{message}</p>
        </div>
    );
}

export default function ExplorePage({ searchParams }: PageProps<"/explore">) {
    return (
        <main id="main-content" className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-8 sm:py-8">
            <div className="mb-5 max-w-2xl">
                <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Explore study spaces</h1>
                <p className="mt-2 max-w-xl text-[15px] leading-6 text-muted">
                    Find libraries, cafés, and coworking spaces near a US city or your current location.
                </p>
            </div>

            <CityExplorer />

            <section id="published-directory" aria-labelledby="published-heading" className="mt-8 scroll-mt-6 border-t border-clay pt-6">
                <h2 id="published-heading" className="text-2xl font-semibold tracking-tight sm:text-3xl">StudySpace directory</h2>
                <p className="mt-1 mb-5 text-sm text-muted">Published listings in San Marcos, Texas, with available source and amenity details.</p>
                <Suspense
                    fallback={
                        <div
                            role="status"
                            className="rounded-lg border border-clay bg-white p-4 text-muted"
                        >
                            Loading study spaces…
                        </div>
                    }
                >
                    <PublishedSpacesDirectory searchParams={searchParams} />
                </Suspense>
            </section>
        </main>
    );
}
