
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { FavoriteButton } from "@/features/favorites/favorite-button";
import { hasFavorite } from "@/features/favorites/query";
import { getAuthClient, getAuthIdentity } from "@/lib/auth/auth";
import { privateDatabase } from "@/lib/db/private-client";

import { publicSourceUrl, sourceLabels } from "@/features/discovery/provenance";
import { mapDatabaseSpace } from "@/features/discovery/map-record";
import { getPublishedSpaceBySlug } from "@/features/discovery/repository";
import { CommunityReviews } from "@/features/reviews/community-reviews";

interface PageProps {
    params: Promise<{ slug: string }>;
}

// Keep metadata non-indexable until our listing verification
// and public metadata strategy are complete.
export const metadata: Metadata = {
    title: "Study Space Details",
    description: "Details about a published study space.",
    robots: {
        index: false,
        follow: false,
    },
};

async function FavoriteControl({ id, slug, name }: { id: string; slug: string; name: string }) {
    if (!getAuthClient()) return null;
    let identity: Awaited<ReturnType<typeof getAuthIdentity>>;
    let saved: boolean;

    try {
        identity = await getAuthIdentity();
        saved = identity ? await hasFavorite(privateDatabase(), identity, id) : false;
    } catch (error) {
        console.error("Saved state unavailable:", error instanceof Error ? error.name : "Unknown error");
        return <p className="text-sm text-muted">Saving is temporarily unavailable.</p>;
    }

    if (!identity) {
        return <a href="/auth/login" className="inline-flex min-h-11 items-center font-semibold text-harbor underline">Sign in to save</a>;
    }
    return <FavoriteButton slug={slug} name={name} saved={saved} />;
}

async function SpaceDetailsContent({
    params,
}: PageProps) {
    const { slug } = await params;

    const record = await getPublishedSpaceBySlug(slug);

    if (!record) {
        notFound();
    }

    const space = mapDatabaseSpace(record);
    const sourceUrl = publicSourceUrl(record.sourceUrl);

    return (
        <main id="main-content" className="app-gutters mx-auto w-full max-w-[76rem] py-6 wrap-anywhere sm:py-8">
            <Link
                href="/explore"
                className="inline-flex min-h-11 items-center text-sm font-medium text-harbor hover:underline"
            >
                ← Back to Explore
            </Link>

            <div className="mt-4">
                <span className="rounded-full bg-linen px-3 py-2 text-xs font-semibold capitalize text-harbor">
                    {space.category}
                </span>

                <h1 className="mt-6 text-4xl font-semibold tracking-tight sm:text-5xl">
                    {space.name}
                </h1>

                <p className="mt-4 text-muted">
                    {[record.address, space.city, space.region].filter(Boolean).join(", ")}
                </p>
                <div className="mt-4">
                    <Suspense fallback={null}>
                        <FavoriteControl id={space.id} slug={space.slug} name={space.name} />
                    </Suspense>
                </div>
            </div>

            <div className="mt-6 grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_minmax(15rem,.48fr)]">
                <section className="rounded-lg border border-clay bg-white p-5 sm:p-6">
                    <h2 className="text-xl font-semibold">
                        About this space
                    </h2>

                    <p className="mt-3 max-w-[66ch] leading-7 text-muted">
                        {space.description}
                    </p>

                    <h2 className="mt-6 text-xl font-semibold">
                        Amenities
                    </h2>

                    {space.amenities.length > 0 ? (
                        <ul className="mt-5 flex flex-wrap gap-3">
                            {space.amenities.map((amenity) => (
                                <li
                                    key={amenity}
                                    className="rounded-full bg-linen px-4 py-2 text-sm capitalize text-ink"
                                >
                                    {amenity.replaceAll("-", " ")}
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <p className="mt-5 text-muted">
                            No amenities have been listed yet.
                        </p>
                    )}
                </section>

                <aside className="self-start rounded-lg border border-clay bg-white p-5">
                    <h2 className="text-lg font-semibold">
                        Listing information
                    </h2>

                    <p className="mt-4 text-sm leading-7 text-muted">
                        Source checks cover the details shown here. Check the listing source for current hours and access rules.
                    </p>

                    <p className="mt-5 text-xs font-semibold uppercase tracking-wider text-harbor">
                        Source
                    </p>
                    <p className="mt-1 text-sm text-ink">
                        {sourceUrl ? (
                            <a href={sourceUrl} rel="noreferrer" className="text-harbor underline underline-offset-4">
                                {sourceLabels[record.sourceType]}
                            </a>
                        ) : sourceLabels[record.sourceType]}
                    </p>
                    <p className="mt-5 text-xs font-semibold uppercase tracking-wider text-harbor">
                        Last source check
                    </p>
                    <p className="mt-1 text-sm text-ink">
                        {space.verifiedAt ? (
                            <time dateTime={space.verifiedAt}>
                                {new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" }).format(new Date(space.verifiedAt))}
                            </time>
                        ) : "Not yet verified"}
                    </p>
                </aside>
            </div>
            <Suspense fallback={<p role="status" className="mt-10 text-muted">Loading community reviews…</p>}>
                <CommunityReviews studySpaceId={space.id} slug={space.slug} />
            </Suspense>
        </main>
    );
}

export default function SpaceDetailsPage({
    params,
}: PageProps) {
    return (
        <Suspense
            fallback={
                <main
                    id="main-content"
                    role="status"
                    className="app-gutters mx-auto w-full max-w-[76rem] py-8 text-muted"
                >
                    Loading study space details…
                </main>
            }
        >
            <SpaceDetailsContent params={params} />
        </Suspense>
    );
}
