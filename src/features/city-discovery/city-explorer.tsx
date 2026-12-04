"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { directionsLinks } from "./directions";
import { cellCenter, rankNearby, searchCell } from "./geo";
import {
    DISCOVERY_CATEGORIES, MAX_CITY_LENGTH, OSM_ATTRIBUTION_URL,
    type Coordinates, type DiscoveryCategory, type DiscoveryError, type DiscoveryResult, type DiscoveredPlace,
} from "./types";

const PlacesMap = dynamic(() => import("./places-map"), {
    ssr: false,
    loading: () => <p role="status" className="rounded-lg border border-clay bg-white p-4">Loading map…</p>,
});

const categories = [["all", "All places"], ...Object.entries(DISCOVERY_CATEGORIES)] as [DiscoveryCategory | "all", string][];
const categoryLabel = { library: "Library", cafe: "Café", coworking: "Coworking" };
const secondaryAction = "inline-flex min-h-11 items-center justify-center rounded-md border border-control bg-white px-3 text-sm font-medium text-harbor transition-colors hover:bg-linen active:bg-clay disabled:opacity-65";
const primaryAction = "inline-flex min-h-11 items-center justify-center rounded-md bg-harbor px-4 text-sm font-semibold text-white transition-colors hover:bg-ink active:bg-ink disabled:opacity-65";
const textAction = "inline-flex min-h-11 items-center rounded-md px-2 text-sm font-medium text-harbor underline-offset-4 hover:underline";
const segment = "min-h-11 rounded-md px-2.5 text-sm font-medium text-harbor transition-colors hover:bg-linen aria-pressed:bg-harbor aria-pressed:text-white sm:px-3";
const manualFallback = "You can still search by city.";
type CityResult = Exclude<DiscoveryResult, { status: "nearby-places" }>;
type NearbyResult = Extract<DiscoveryResult, { status: "nearby-places" }> & { approximatePosition: Coordinates };
type SearchResponse = DiscoveryResult | DiscoveryError;

async function fetchDiscovery(body: object, signal: AbortSignal): Promise<SearchResponse> {
    const response = await fetch("/api/discovery", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.any([signal, AbortSignal.timeout(18_000)]),
    });
    return await response.json() as SearchResponse;
}

function ResultCard({ place, city, selected, mapVisible, onSelect }: {
    place: DiscoveredPlace; city?: string; selected: boolean; mapVisible: boolean; onSelect: () => void;
}) {
    const directions = directionsLinks(place);
    const distance = place.distanceMiles < 0.1 ? "<0.1 mi" : `${place.distanceMiles.toFixed(1)} mi`;
    return (
        <article className={`min-w-0 rounded-lg border bg-white px-4 pt-3 pb-1 ${selected ? "border-harbor ring-1 ring-harbor" : "border-clay"}`}>
            <div className="flex flex-wrap justify-between gap-x-3 text-sm text-muted">
                <span>{categoryLabel[place.category]}</span>
                <span className="tabular-nums">{distance}</span>
            </div>
            <h3 className="mt-1 text-lg leading-snug font-semibold tracking-tight wrap-anywhere">{place.name}</h3>
            <p className="mt-1 text-sm text-muted wrap-anywhere">{place.address ?? (city ? `Near ${city} · Address unavailable` : "Street address unavailable")}</p>
            <div className="mt-3 flex flex-wrap items-center gap-x-1 border-t border-clay pt-1">
                <a className={textAction + " font-semibold underline"} href={directions.google} aria-label="Directions in Google Maps"
                    target="_blank" rel="noopener noreferrer">Directions</a>
                <a className={textAction} href={directions.apple} aria-label="Directions in Apple Maps"
                    target="_blank" rel="noopener noreferrer">Apple Maps</a>
                <a className={textAction} href={place.sourceUrl} target="_blank" rel="noopener noreferrer">OSM source</a>
                {place.website && <a className={textAction} href={place.website} target="_blank" rel="noopener noreferrer">Website</a>}
                {mapVisible && <button type="button" className={textAction} aria-pressed={selected}
                    aria-label={`Show ${place.name} on map`} onClick={onSelect}>{selected ? "Selected on map" : "Locate on map"}</button>}
            </div>
        </article>
    );
}

export function CityExplorer() {
    const [query, setQuery] = useState("");
    const [submitted, setSubmitted] = useState("");
    const [result, setResult] = useState<CityResult | NearbyResult | DiscoveryError | null>(null);
    const [pending, setPending] = useState<"city" | "position" | "nearby" | null>(null);
    const [locationMessage, setLocationMessage] = useState("");
    const [category, setCategory] = useState<DiscoveryCategory | "all">("all");
    const [mapVisible, setMapVisible] = useState(false);
    const [mapFailed, setMapFailed] = useState(false);
    const [selected, setSelected] = useState<string | null>(null);
    const activeRequest = useRef<AbortController | null>(null);
    const resultsRef = useRef<HTMLDivElement>(null);

    useEffect(() => () => activeRequest.current?.abort(), []);

    function resetResultsView() {
        setCategory("all");
        setSelected(null);
        setMapFailed(false);
    }

    function finish(request: AbortController) {
        if (activeRequest.current !== request) return;
        activeRequest.current = null;
        setPending(null);
    }

    function cancelLocation() {
        activeRequest.current?.abort();
        activeRequest.current = null;
        setPending(null);
        setLocationMessage("");
    }

    async function searchCity(value: string, cityId?: string) {
        if (!value.trim()) return;
        cancelLocation();
        const request = new AbortController();
        activeRequest.current = request;
        setSubmitted(value.trim());
        setPending("city");
        setResult(null);
        resetResultsView();
        try {
            const response = await fetchDiscovery({ query: value, selected: cityId }, request.signal);
            if (!request.signal.aborted && response.status !== "nearby-places") setResult(response);
        } catch {
            if (!request.signal.aborted) setResult({ status: "unavailable" });
        } finally {
            finish(request);
        }
    }

    async function searchNearby(position: Coordinates, request: AbortController) {
        try {
            const { inUnitedStates } = await import("./us-boundary");
            if (request.signal.aborted) return;
            if (!inUnitedStates(position)) {
                setLocationMessage(`Nearby search is available in the 50 US states and Washington, DC. ${manualFallback}`);
                return;
            }
            const nearby = searchCell(position);
            const response = await fetchDiscovery({ nearby }, request.signal);
            if (request.signal.aborted) return;
            if (response.status !== "nearby-places") {
                setLocationMessage(response.status === "busy"
                    ? `Nearby search is busy. Try again shortly. ${manualFallback}`
                    : `Nearby search is temporarily unavailable. ${manualFallback}`);
                return;
            }
            setResult({ ...response, places: rankNearby(response.places, position), approximatePosition: cellCenter(nearby) });
            resetResultsView();
        } catch {
            if (!request.signal.aborted) setLocationMessage(`Nearby search is temporarily unavailable. ${manualFallback}`);
        } finally {
            finish(request);
        }
    }

    function useLocation() {
        cancelLocation();
        const geolocation = navigator.geolocation;
        if (!geolocation) {
            setLocationMessage(`This browser doesn’t support location access. ${manualFallback}`);
            return;
        }
        const request = new AbortController();
        activeRequest.current = request;
        setPending("position");
        geolocation.getCurrentPosition(({ coords }) => {
            if (request.signal.aborted) return;
            setPending("nearby");
            // The position is held only for this request's local validation and distance calculation.
            void searchNearby({ lat: coords.latitude, lon: coords.longitude }, request);
        }, ({ code }) => {
            if (request.signal.aborted) return;
            const message = code === 1 ? "Location access was denied."
                : code === 3 ? "Getting your location timed out." : "Your position is unavailable.";
            setLocationMessage(`${message} ${manualFallback}`);
            finish(request);
        }, { enableHighAccuracy: false, timeout: 10_000, maximumAge: 0 });
    }

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        void searchCity(query);
    }

    const found = result?.status === "places" || result?.status === "nearby-places" ? result : null;
    const nearby = found?.status === "nearby-places" ? found : null;
    const city = found?.status === "places" ? found.city : undefined;
    const places = useMemo(() => {
        if (!found) return [];
        return category === "all" ? found.places : found.places.filter((place) => place.category === category);
    }, [found, category]);
    const showMap = mapVisible && !mapFailed && places.length > 0;
    const locationPending = pending === "position" || pending === "nearby";

    function selectFromMap(id: string) {
        setSelected(id);
        if (window.matchMedia("(min-width: 64rem)").matches) {
            resultsRef.current?.querySelector(`[data-place="${id}"]`)?.scrollIntoView({ block: "nearest", behavior: "instant" });
        }
    }

    return (
        <section aria-label="Discover places">
            <div className="rounded-lg border border-clay bg-white p-4 sm:p-5">
                <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
                    <form aria-label="Find places by city" className="min-w-0 grow basis-80" onSubmit={submit}>
                        <label htmlFor="discovery-city" className="block text-sm font-semibold">US city and state</label>
                        <div className="mt-2 flex gap-2">
                            <input id="discovery-city" type="search" value={query} required maxLength={MAX_CITY_LENGTH}
                                placeholder="e.g. Austin, TX"
                                onChange={(event) => setQuery(event.target.value)}
                                className="min-h-11 min-w-0 flex-1 rounded-md border border-control bg-white px-3 text-ink placeholder:text-muted"
                            />
                            <button type="submit" disabled={pending === "city"} className={primaryAction + " shrink-0 whitespace-nowrap"}>
                                Find places
                            </button>
                        </div>
                    </form>
                    <div className="flex flex-wrap items-center gap-1">
                        <button type="button" disabled={locationPending} className={secondaryAction} onClick={useLocation}>Use my location</button>
                        {locationPending && <button type="button" className={textAction} onClick={cancelLocation}>Cancel</button>}
                        {nearby && !locationPending && <button type="button" className={textAction} onClick={() => {
                            cancelLocation();
                            setResult(null);
                            resetResultsView();
                        }}>Clear nearby results</button>}
                    </div>
                </div>
                <p className="mt-2 text-sm text-muted">Location is optional. Your device ranks nearby results using your position.</p>
                {locationMessage && <p role="status" className="mt-3 border-t border-clay pt-3 text-sm">{locationMessage}</p>}
            </div>

            <div className="mt-1 flex flex-wrap items-center justify-between gap-x-4 text-sm text-muted">
                <p className="py-2">Place data © <a className="underline underline-offset-4" href={OSM_ATTRIBUTION_URL}>OpenStreetMap contributors</a></p>
                <a className="inline-flex min-h-11 items-center font-medium text-harbor underline-offset-4 hover:underline"
                    href="#published-directory">Browse San Marcos listings</a>
            </div>

            {pending && <p role="status" className="mt-3 rounded-lg border border-clay bg-white p-4">
                {pending === "city" ? `Looking for places near ${submitted}…` : pending === "position"
                    ? "Waiting for your location…" : "Looking for nearby places…"}
            </p>}
            {result?.status === "choose-city" && (
                <div className="mt-3 rounded-lg border border-clay bg-white p-4">
                    <h2 className="text-lg font-semibold" aria-live="polite">Which city did you mean?</h2>
                    <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                        {result.cities.map((match) => (
                            <li key={match.id}>
                                <button type="button" className={secondaryAction + " w-full justify-start"}
                                    onClick={() => { setQuery(submitted); void searchCity(submitted, match.id); }}>{match.label}</button>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
            {result?.status === "city-not-found" && (
                <div role="status" className="mt-3 rounded-lg border border-clay bg-white p-4">
                    <h2 className="text-lg font-semibold">We couldn’t find {submitted}</h2>
                    <p className="mt-1 text-sm text-muted">Check the spelling or enter a city and state, such as Portland, OR.</p>
                </div>
            )}
            {(result?.status === "invalid" || result?.status === "busy" || result?.status === "unavailable") && (
                <div role="alert" className="mt-3 rounded-lg border border-clay bg-white p-4">
                    <h2 className="text-lg font-semibold">{result.status === "invalid" ? "Check the city and state" : "City search is temporarily unavailable"}</h2>
                    <p className="mt-1 text-sm text-muted">{result.status === "invalid"
                        ? "Enter a US city with an optional state after a comma, such as Austin, TX."
                        : result.status === "busy" ? "The search service is busy. Wait a moment and try again."
                            : "Try again shortly, or browse the published directory below."}</p>
                </div>
            )}

            {found && (
                <section className="mt-5" aria-labelledby="discovered-heading">
                    <div className="border-b border-clay pb-3">
                        <h2 id="discovered-heading" className="text-2xl font-semibold tracking-tight">{nearby ? "Nearby places" : `Near ${city?.label}`}</h2>
                        <p className="mt-1 text-sm text-muted">Community-mapped places · Straight-line distances from {nearby ? "your device’s location" : "the city center"}</p>
                    </div>
                    {found.stale && <p role="status" className="mt-3 rounded-md bg-linen px-4 py-3 text-sm">Showing previously fetched results while the live service is unavailable.</p>}
                    {mapFailed && <p role="status" className="mt-3 rounded-md bg-linen px-4 py-3 text-sm">Map tiles are unavailable. The list and directions are still available.</p>}
                    {found.places.length > 0 && (
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                            <div role="group" aria-label="Place categories" className="flex flex-wrap gap-1">
                                {categories.map(([key, name]) => (
                                    <button key={key} type="button" aria-pressed={category === key} className={segment}
                                        onClick={() => { setCategory(key); setSelected(null); }}>{name}</button>
                                ))}
                            </div>
                            <div className="flex w-full items-center justify-between gap-3 sm:w-auto">
                                <p role="status" className="text-sm font-medium text-muted tabular-nums">
                                    {places.length} {places.length === 1 ? "place" : "places"} found
                                </p>
                                {!mapFailed && (
                                    <div role="group" aria-label="Results view" className="inline-flex gap-1 rounded-lg border border-control bg-white p-0.5">
                                        <button type="button" className={segment} aria-pressed={!mapVisible} onClick={() => setMapVisible(false)}>List</button>
                                        <button type="button" className={segment} aria-pressed={mapVisible} onClick={() => setMapVisible(true)}>Map</button>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                    {places.length === 0 ? (
                        <div role={found.places.length ? undefined : "status"} className="mt-3 rounded-lg border border-clay bg-white p-4">
                            <h3 className="text-lg font-semibold">{found.places.length ? "No places in this category" : "No mapped places found nearby"}</h3>
                            <p className="mt-1 text-sm text-muted">{found.places.length ? "Choose another category or view all places." : "Try a city search or browse the San Marcos directory below."}</p>
                        </div>
                    ) : (
                        <div className={showMap ? "mt-3 grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]" : "mt-3"}>
                            {showMap && (
                                <div className="lg:col-start-2 lg:row-start-1">
                                    <PlacesMap places={places} selected={selected} approximatePosition={nearby?.approximatePosition}
                                        onSelect={selectFromMap} onTilesUnavailable={() => setMapFailed(true)} />
                                    {selected && (
                                        <div className="mt-2 lg:hidden">
                                            {places.filter((place) => place.id === selected).map((place) => (
                                                <ResultCard key={place.id} place={place} city={city?.name} selected mapVisible={false}
                                                    onSelect={() => setSelected(place.id)} />
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}
                            <div ref={resultsRef} className={showMap
                                ? "hidden gap-2 lg:col-start-1 lg:row-start-1 lg:grid lg:max-h-[min(70vh,40rem)] lg:overflow-y-auto lg:p-1"
                                : "grid gap-2 sm:grid-cols-2"}>
                                {places.map((place) => (
                                    <div key={place.id} data-place={place.id} className="min-w-0">
                                        <ResultCard place={place} city={city?.name} selected={selected === place.id}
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
