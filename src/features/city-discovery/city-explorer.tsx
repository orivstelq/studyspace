"use client";

import dynamic from "next/dynamic";
import { useMemo, useRef, useState, type FormEvent } from "react";
import {
    DISCOVERY_CATEGORIES, MAX_CITY_LENGTH, OSM_ATTRIBUTION_URL,
    type DiscoveryCategory, type DiscoveryError, type DiscoveryResult, type DiscoveredPlace,
} from "./types";

const PlacesMap = dynamic(() => import("./places-map"), {
    ssr: false,
    loading: () => <p role="status" className="rounded-xl border border-clay bg-white p-5">Loading map…</p>,
});

const suggestions = ["Austin, TX", "Chicago, IL", "Seattle, WA"];
const choices = Object.entries(DISCOVERY_CATEGORIES) as [DiscoveryCategory, string][];
const categoryLabel = { library: "Library", cafe: "Café", coworking: "Coworking" };
const actionClass = "inline-flex min-h-11 items-center rounded-md px-2 font-semibold text-harbor underline-offset-4 hover:underline";
const filterClass = "min-h-11 rounded-md px-3 text-sm font-semibold transition-colors aria-pressed:bg-harbor aria-pressed:text-white hover:bg-linen";

function distanceLabel(distance: number) {
    return distance < 0.1 ? "<0.1 mi" : `${distance.toFixed(1)} mi`;
}

function ResultCard({ place, city, selected, mapVisible, onSelect }: {
    place: DiscoveredPlace; city: string; selected: boolean; mapVisible: boolean; onSelect: () => void;
}) {
    const directions = new URL("https://www.google.com/maps/dir/");
    directions.search = new URLSearchParams({ api: "1", destination: `${place.lat},${place.lon}` }).toString();

    return (
        <article className={`flex min-w-0 flex-col rounded-xl border bg-white px-5 pt-5 pb-2 transition-colors ${selected
            ? "border-harbor ring-1 ring-harbor"
            : "border-clay/80 hover:border-harbor/70"}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="rounded-md bg-[#edf1f5] px-2.5 py-1 text-xs font-semibold text-harbor">
                    {categoryLabel[place.category]}
                </span>
                <p className="text-xs font-medium text-muted">{distanceLabel(place.distanceMiles)} from center</p>
            </div>
            <h3 className="mt-3 text-xl leading-tight font-semibold tracking-tight wrap-anywhere">{place.name}</h3>
            <p className="mt-2 grow text-sm text-muted wrap-anywhere">{place.address ?? `Near ${city}`}</p>
            <div className="mt-4 -mx-2 flex flex-wrap border-t border-clay/60 text-sm">
                <a className={actionClass} href={directions.href} target="_blank" rel="noopener noreferrer">Directions</a>
                <a className={actionClass} href={place.sourceUrl} target="_blank" rel="noopener noreferrer">OSM source</a>
                {place.website && <a className={actionClass} href={place.website} target="_blank" rel="noopener noreferrer">Website</a>}
                {mapVisible && <button type="button" className={actionClass} aria-pressed={selected}
                    aria-label={`Show ${place.name} on map`} onClick={onSelect}>{selected ? "On map" : "Locate on map"}</button>}
            </div>
        </article>
    );
}

export function CityExplorer() {
    const [query, setQuery] = useState("");
    const [submitted, setSubmitted] = useState("");
    const [result, setResult] = useState<DiscoveryResult | DiscoveryError | null>(null);
    const [pending, setPending] = useState(false);
    const [category, setCategory] = useState<DiscoveryCategory | "all">("all");
    const [mapVisible, setMapVisible] = useState(false);
    const [mapFailed, setMapFailed] = useState(false);
    const [selected, setSelected] = useState<string | null>(null);
    const requestInProgress = useRef(false);
    const resultsRef = useRef<HTMLDivElement>(null);
    const selectionQuery = useRef("");

    async function search(value: string, cityId?: string) {
        if (!value.trim() || requestInProgress.current) return;
        requestInProgress.current = true;
        selectionQuery.current = value;
        setQuery(value);
        setSubmitted(value.trim());
        setPending(true);
        setResult(null);
        setCategory("all");
        setSelected(null);
        setMapFailed(false);
        try {
            const response = await fetch("/api/discovery", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ query: value, selected: cityId }),
                signal: AbortSignal.timeout(18_000),
            });
            setResult(await response.json() as DiscoveryResult | DiscoveryError);
        } catch {
            setResult({ status: "unavailable" });
        } finally {
            setPending(false);
            requestInProgress.current = false;
        }
    }

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        void search(query);
    }

    const found = result?.status === "places" ? result : null;
    const places = useMemo(() => {
        if (!found) return [];
        return category === "all" ? found.places : found.places.filter((place) => place.category === category);
    }, [found, category]);
    const showMap = mapVisible && !mapFailed && places.length > 0;

    function selectFromMap(id: string) {
        setSelected(id);
        if (window.matchMedia("(min-width: 64rem)").matches) {
            resultsRef.current?.querySelector(`[data-place="${id}"]`)?.scrollIntoView({ block: "nearest", behavior: "instant" });
        }
    }

    return (
        <section aria-labelledby="city-search-heading">
            <div className="overflow-hidden rounded-2xl border border-[#ccd6e1] bg-[#eef2f6]">
                <div className="grid gap-4 p-5 sm:gap-6 sm:p-8 lg:grid-cols-[1fr_auto] lg:items-end lg:gap-10">
                    <form aria-label="Find places by city" onSubmit={submit}>
                        <h2 id="city-search-heading" className="text-xl font-semibold tracking-tight">Search by city</h2>
                        <label htmlFor="discovery-city" className="mt-4 block text-sm font-medium text-ink">US city and state</label>
                        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                            <input
                                id="discovery-city" type="search" value={query} required maxLength={MAX_CITY_LENGTH}
                                placeholder="e.g. Austin, TX" aria-describedby="city-search-help"
                                onChange={(event) => setQuery(event.target.value)}
                                className="min-h-12 min-w-0 flex-1 rounded-lg border border-[#aab9c9] bg-white px-4 text-ink placeholder:text-muted"
                            />
                            <button type="submit" disabled={pending}
                                className="min-h-12 rounded-lg bg-harbor px-6 font-semibold whitespace-nowrap text-white transition-colors hover:bg-ink disabled:opacity-70">
                                {pending ? "Searching…" : "Find places"}
                            </button>
                        </div>
                        <p id="city-search-help" className="mt-2 text-sm text-muted">Add a state to narrow down cities with the same name.</p>
                    </form>
                    <div className="lg:border-l lg:border-[#ccd6e1] lg:pl-7 lg:pb-1">
                        <p className="text-sm font-medium text-muted">Try a city</p>
                        <div className="mt-1 flex flex-wrap gap-2">
                            {suggestions.map((city) => (
                                <button key={city} type="button" disabled={pending} onClick={() => void search(city)}
                                    className="min-h-11 rounded-lg border border-[#aab9c9] bg-white px-2 text-sm font-semibold text-harbor transition-colors hover:bg-linen disabled:opacity-70 sm:px-3">
                                    {city}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            </div>

            <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 px-1 text-sm text-muted">
                <p>Place data © <a className="underline underline-offset-4" href={OSM_ATTRIBUTION_URL}>OpenStreetMap contributors</a></p>
                <a className="inline-flex min-h-11 items-center font-semibold text-harbor underline-offset-4 hover:underline"
                    href="#published-directory">Browse San Marcos listings ↓</a>
            </div>

            {pending && <p role="status" className="mt-4 rounded-xl border border-clay bg-white p-6">Looking for places near {submitted}…</p>}
            {result?.status === "choose-city" && (
                <div className="mt-4 rounded-xl border border-clay bg-white p-6" role="status">
                    <h2 className="text-xl font-semibold">Which city did you mean?</h2>
                    <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                        {result.cities.map((city) => (
                            <li key={city.id}>
                                <button type="button" className="min-h-11 w-full rounded-md border border-clay px-3 py-2 text-left font-medium text-harbor hover:bg-paper"
                                    onClick={() => void search(selectionQuery.current, city.id)}>{city.label}</button>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
            {result?.status === "city-not-found" && (
                <div role="status" className="mt-4 rounded-xl border border-clay bg-white p-6">
                    <h2 className="text-xl font-semibold">We couldn’t find {submitted}</h2>
                    <p className="mt-2 text-muted">Check the spelling or enter a city and state, such as Portland, OR.</p>
                </div>
            )}
            {(result?.status === "invalid" || result?.status === "busy" || result?.status === "unavailable") && (
                <div role="alert" className="mt-4 rounded-xl border border-clay bg-white p-6">
                    <h2 className="text-xl font-semibold">{result.status === "invalid" ? "Check the city and state" : "City search is temporarily unavailable"}</h2>
                    <p className="mt-2 text-muted">{result.status === "invalid"
                        ? "Enter a US city with an optional state after a comma, such as Austin, TX."
                        : result.status === "busy" ? "The search service is busy. Wait a moment and try again."
                            : "Try again shortly, or browse the published directory below."}</p>
                </div>
            )}

            {found && (
                <section className="mt-7" aria-labelledby="discovered-heading">
                    <div className="flex flex-wrap items-end justify-between gap-4 border-b border-clay/70 pb-4">
                        <div>
                            <h2 id="discovered-heading" className="text-2xl font-semibold tracking-tight sm:text-3xl">Near {found.city.label}</h2>
                            <p className="mt-1 text-sm text-muted">OpenStreetMap listings · Within 5 miles of the city center · Community-mapped</p>
                        </div>
                        {found.places.length > 0 && !mapFailed && (
                            <button type="button" onClick={() => setMapVisible(!mapVisible)}
                                className="min-h-11 rounded-lg border border-clay bg-white px-4 text-sm font-semibold text-harbor transition-colors hover:bg-linen">
                                {mapVisible ? "Hide map" : "Show map"}
                            </button>
                        )}
                    </div>
                    {found.stale && <p role="status" className="mt-3 rounded-md bg-linen px-4 py-3 text-sm">Showing previously fetched results while the live service is unavailable.</p>}
                    {mapFailed && <p role="status" className="mt-3 rounded-md bg-linen px-4 py-3 text-sm">Map tiles are unavailable. The list and directions are still available.</p>}
                    {found.places.length > 0 && (
                        <div role="group" aria-label="Place categories" className="-ml-2 mt-3 flex flex-wrap gap-1">
                            <button type="button" aria-pressed={category === "all"} className={filterClass}
                                onClick={() => { setCategory("all"); setSelected(null); }}>All places</button>
                            {choices.map(([key, name]) => (
                                <button key={key} type="button" aria-pressed={category === key} className={filterClass}
                                    onClick={() => { setCategory(key); setSelected(null); }}>{name}</button>
                            ))}
                        </div>
                    )}
                    <p role="status" className="mt-3 mb-3 text-sm font-medium text-muted">{places.length} {places.length === 1 ? "place" : "places"} found</p>
                    {places.length === 0 ? (
                        <div className="rounded-xl border border-clay bg-white p-6">
                            <h3 className="text-xl font-semibold">{found.places.length ? "No places in this category" : "No mapped study places nearby"}</h3>
                            <p className="mt-2 text-muted">{found.places.length ? "Choose another category or view all places." : "Try a nearby city or browse the San Marcos directory below."}</p>
                        </div>
                    ) : (
                        <div className={showMap ? "grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]" : ""}>
                            {showMap && (
                                <div className="lg:sticky lg:top-4 lg:col-start-2 lg:row-start-1">
                                    <PlacesMap places={places} selected={selected} onSelect={selectFromMap} onTilesUnavailable={() => setMapFailed(true)} />
                                </div>
                            )}
                            <div ref={resultsRef} className={showMap ? "grid gap-3 lg:col-start-1 lg:row-start-1 lg:max-h-[70vh] lg:overflow-y-auto lg:p-1"
                                : "grid gap-3 sm:grid-cols-2 lg:grid-cols-3"}>
                                {places.map((place) => (
                                    <div key={place.id} data-place={place.id} className="grid min-w-0">
                                        <ResultCard place={place} city={found.city.name} selected={selected === place.id}
                                            mapVisible={showMap} onSelect={() => setSelected(place.id)} />
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                    <p className="mt-4 text-sm text-muted">Saved and reviews are available for listings in the StudySpace directory.</p>
                </section>
            )}
        </section>
    );
}
