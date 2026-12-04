"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { directionsLinks } from "./directions";
import { cellCenter, rankNearby, searchCell } from "./geo";
import {
    DISCOVERY_CATEGORIES, MAX_CITY_LENGTH, OSM_ATTRIBUTION_URL,
    type Coordinates, type DiscoveryCategory, type DiscoveryError, type DiscoveryResult, type DiscoveredPlace,
} from "./types";
import "./workspace.css";

const PlacesMap = dynamic(() => import("./places-map"), {
    ssr: false,
    loading: () => <p role="status" className="m-auto p-4 text-sm text-muted">Loading map…</p>,
});

const categories = [["all", "All places"], ...Object.entries(DISCOVERY_CATEGORIES)] as [DiscoveryCategory | "all", string][];
const categoryLabel = { library: "Library", cafe: "Café", coworking: "Coworking" };
const secondaryAction = "inline-flex min-h-11 items-center justify-center rounded-md border border-control bg-white px-3 text-sm font-medium text-harbor transition-colors hover:bg-linen active:bg-clay disabled:opacity-65";
const primaryAction = "inline-flex min-h-11 items-center justify-center rounded-md bg-harbor px-4 text-sm font-semibold text-white transition-colors hover:bg-ink active:bg-ink disabled:opacity-65";
const textAction = "inline-flex min-h-11 items-center rounded-md px-2 text-sm font-medium text-harbor underline-offset-4 hover:underline";
const rowAction = "inline-flex min-h-11 min-w-11 items-center rounded-md px-1.5 text-sm font-medium text-harbor underline-offset-4 hover:underline";
const segment = "min-h-11 rounded-md px-2.5 text-sm font-medium text-harbor transition-colors hover:bg-linen aria-pressed:bg-harbor aria-pressed:text-white";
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

function ResultCard({ place, city, selected, onSelect }: {
    place: DiscoveredPlace; city?: string; selected: boolean; onSelect?: () => void;
}) {
    const directions = directionsLinks(place);
    const distance = place.distanceMiles < 0.1 ? "<0.1 mi" : `${place.distanceMiles.toFixed(1)} mi`;
    return (
        <article className={`min-w-0 border-b border-clay px-3 pt-3 pb-1 transition-colors ${selected
            ? "bg-linen shadow-[inset_3px_0_var(--color-harbor)]" : "hover:bg-paper focus-within:bg-paper"}`}>
            <div className="flex items-start justify-between gap-2">
                <h3 className="min-w-0 leading-snug font-semibold wrap-anywhere">{place.name}</h3>
                <span className="shrink-0 text-sm text-muted tabular-nums">{distance}</span>
            </div>
            <p className="mt-1 text-sm text-muted wrap-anywhere">
                {categoryLabel[place.category]} <span aria-hidden="true">·</span> {place.address ?? (city ? `Near ${city}` : "Street address unavailable")}
            </p>
            <div className="-mx-1.5 mt-1 flex flex-wrap items-center">
                <a className={rowAction + " font-semibold underline"} href={directions.google} aria-label="Directions in Google Maps"
                    target="_blank" rel="noopener noreferrer">Directions</a>
                <a className={rowAction} href={directions.apple} aria-label="Directions in Apple Maps"
                    target="_blank" rel="noopener noreferrer">Apple Maps</a>
                {onSelect && <button type="button" className={rowAction} aria-pressed={selected}
                    aria-label={`Show ${place.name} on map`} onClick={onSelect}>{selected ? "On map" : "Locate"}</button>}
                <a className={rowAction} href={place.sourceUrl} aria-label="OSM source" target="_blank" rel="noopener noreferrer">Source</a>
                {place.website && <a className={rowAction} href={place.website} target="_blank" rel="noopener noreferrer">Website</a>}
            </div>
        </article>
    );
}

const desktopQuery = "(min-width: 64rem)";
function wideWorkspace() {
    return window.matchMedia(desktopQuery).matches;
}
function subscribeToWorkspace(update: () => void) {
    const match = window.matchMedia(desktopQuery);
    match.addEventListener("change", update);
    return () => match.removeEventListener("change", update);
}

export function CityExplorer() {
    const [query, setQuery] = useState("");
    const [submitted, setSubmitted] = useState("");
    const [result, setResult] = useState<CityResult | NearbyResult | DiscoveryError | null>(null);
    const [pending, setPending] = useState<"city" | "position" | "nearby" | null>(null);
    const [locationMessage, setLocationMessage] = useState("");
    const [category, setCategory] = useState<DiscoveryCategory | "all">("all");
    const [mobileMap, setMobileMap] = useState(false);
    const [mapOpened, setMapOpened] = useState(false);
    const [mapFailed, setMapFailed] = useState(false);
    const [selected, setSelected] = useState<string | null>(null);
    const activeRequest = useRef<AbortController | null>(null);
    const resultsRef = useRef<HTMLUListElement>(null);
    const mapPanel = useRef<HTMLElement>(null);
    const desktop = useSyncExternalStore(subscribeToWorkspace, wideWorkspace, () => false);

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
    const showMap = !mapFailed && places.length > 0 && (desktop || mobileMap);
    const mountMap = !mapFailed && Boolean(found?.places.length) && (desktop || mapOpened);
    const locationPending = pending === "position" || pending === "nearby";
    const selectedPlace = places.find((place) => place.id === selected);

    function selectFromMap(id: string) {
        setSelected(id);
        if (desktop) {
            resultsRef.current?.querySelector(`[data-place="${id}"]`)?.scrollIntoView({
                block: "nearest", inline: "nearest", behavior: "instant",
            });
        }
    }

    function selectFromList(id: string) {
        setSelected(id);
        if (!desktop) {
            setMobileMap(true);
            setMapOpened(true);
            requestAnimationFrame(() => {
                mapPanel.current?.focus({ preventScroll: true });
                mapPanel.current?.scrollIntoView({ block: "nearest", behavior: "instant" });
            });
        }
    }

    return (
        <section className="discovery-workspace app-gutters" aria-label="Discover places">
            <div className="discovery-sidebar">
                <div className="discovery-search">
                    <h1 className="text-2xl font-semibold tracking-tight">Explore study spaces</h1>
                    <form aria-label="Find places by city" className="mt-3" onSubmit={submit}>
                        <label htmlFor="discovery-city" className="block text-sm font-medium">US city and state</label>
                        <div className="mt-1.5 flex gap-2">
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
                    <div className="mt-2 flex flex-wrap items-center gap-1">
                        <button type="button" disabled={locationPending} className={secondaryAction}
                            aria-describedby="location-help" onClick={useLocation}>Use my location</button>
                        <p id="location-help" className="sr-only">Location is optional.</p>
                        {locationPending && <button type="button" className={textAction} onClick={cancelLocation}>Cancel</button>}
                        {nearby && !locationPending && <button type="button" className={textAction} onClick={() => {
                            cancelLocation();
                            setResult(null);
                            resetResultsView();
                        }}>Clear nearby results</button>}
                        <a className="ml-auto inline-flex min-h-11 items-center text-sm font-medium text-harbor underline-offset-4 hover:underline"
                            href="#published-directory">Browse San Marcos listings</a>
                    </div>
                    {locationMessage && <p role="status" className="mt-2 border-t border-clay pt-2 text-sm">{locationMessage}</p>}
                </div>

                {pending && <p role="status" className="mx-3 border-t border-clay px-1 py-3 text-sm">
                    {pending === "city" ? `Looking for places near ${submitted}…` : pending === "position"
                        ? "Waiting for your location…" : "Looking for nearby places…"}
                </p>}
                {result?.status === "choose-city" && (
                    <div className="discovery-message">
                        <h2 className="text-lg font-semibold" aria-live="polite">Which city did you mean?</h2>
                        <ul className="mt-2 grid gap-2">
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
                    <div role="status" className="discovery-message">
                        <h2 className="text-lg font-semibold">We couldn’t find {submitted}</h2>
                        <p className="mt-1 text-sm text-muted">Check the spelling or enter a city and state, such as Portland, OR.</p>
                    </div>
                )}
                {(result?.status === "invalid" || result?.status === "busy" || result?.status === "unavailable") && (
                    <div role="alert" className="discovery-message">
                        <h2 className="text-lg font-semibold">{result.status === "invalid" ? "Check the city and state" : "City search is temporarily unavailable"}</h2>
                        <p className="mt-1 text-sm text-muted">{result.status === "invalid"
                            ? "Enter a US city with an optional state after a comma, such as Austin, TX."
                            : result.status === "busy" ? "The search service is busy. Wait a moment and try again."
                                : "Try again shortly, or browse the published directory below."}</p>
                    </div>
                )}

                {found && (
                    <section className="discovery-results" aria-labelledby="discovered-heading">
                        <div className="discovery-results-heading">
                            <h2 id="discovered-heading" className="text-lg font-semibold tracking-tight">{nearby ? "Nearby places" : `Near ${city?.label}`}</h2>
                            <p className="mt-1 text-sm text-muted">Community-mapped places · Straight-line distances from {nearby ? "your device’s location" : "the city center"}</p>
                            {found.stale && <p role="status" className="mt-2 rounded-md bg-linen px-2 py-2 text-sm">Showing previously fetched results while the live service is unavailable.</p>}
                            {mapFailed && <p role="status" className="mt-2 rounded-md bg-linen px-2 py-2 text-sm">Map tiles are unavailable. The list and directions are still available.</p>}
                        </div>
                        {found.places.length > 0 && (
                            <div className="discovery-toolbar">
                                <div role="group" aria-label="Place categories" className="-mx-1 flex flex-wrap gap-0.5">
                                    {categories.map(([key, name]) => (
                                        <button key={key} type="button" aria-pressed={category === key}
                                            className={segment}
                                            onClick={() => { setCategory(key); setSelected(null); }}>{name}</button>
                                    ))}
                                </div>
                                <div className="mt-1 flex items-center justify-between gap-2">
                                    <p role="status" className="text-sm font-medium text-muted tabular-nums">
                                        {places.length} {places.length === 1 ? "place" : "places"} found
                                    </p>
                                    {!mapFailed && (
                                        <div role="group" aria-label="Results view" className="inline-flex gap-1 rounded-md border border-control bg-white p-0.5 lg:hidden">
                                            <button type="button" className={segment} aria-pressed={!mobileMap} onClick={() => setMobileMap(false)}>List</button>
                                            <button type="button" className={segment} aria-pressed={mobileMap} onClick={() => { setMapOpened(true); setMobileMap(true); }}>Map</button>
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}
                        {places.length === 0 ? (
                            <div role={found.places.length ? undefined : "status"} className="discovery-message">
                                <h3 className="font-semibold">{found.places.length ? "No places in this category" : "No mapped places found nearby"}</h3>
                                <p className="mt-1 text-sm text-muted">{found.places.length ? "Choose another category or view all places." : "Try a city search or browse the San Marcos directory below."}</p>
                            </div>
                        ) : (
                            <ul ref={resultsRef} aria-label="Discovered places"
                                className={`discovery-list ${showMap && mobileMap ? "hidden lg:block" : ""}`}>
                                {places.map((place) => (
                                    <li key={place.id} data-place={place.id}>
                                        <ResultCard place={place} city={city?.name} selected={selected === place.id}
                                            onSelect={mapFailed ? undefined : () => selectFromList(place.id)} />
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                )}
                <div className={`discovery-credits ${showMap && mobileMap ? "hidden lg:block" : ""}`}>
                    <p>Place data © <a className="underline underline-offset-4" href={OSM_ATTRIBUTION_URL}>OpenStreetMap contributors</a></p>
                    {found && <p className="mt-1">Saved and reviews are available for listings in the StudySpace directory.</p>}
                </div>
            </div>

            <section ref={mapPanel} aria-label="Map view" tabIndex={-1}
                className={`discovery-map-panel ${showMap ? "flex" : "hidden lg:flex"}`}>
                {mountMap && found && (
                    <div className={`discovery-map-body ${showMap ? "flex" : "hidden"}`}>
                        <PlacesMap places={places} framePlaces={found.places} selected={selected}
                            approximatePosition={nearby?.approximatePosition} onSelect={selectFromMap}
                            onTilesUnavailable={() => setMapFailed(true)} />
                    </div>
                )}
                {!showMap && (
                    <div className="m-auto max-w-[32ch] p-6 text-center text-sm text-muted">
                        <h2 className="mb-1 text-base font-semibold text-ink">Map</h2>
                        <p>{mapFailed ? "Map tiles are temporarily unavailable."
                            : pending ? "Looking for places…"
                                : found ? "Places in your results will appear here."
                                    : "Search a US city or use your location to see places on the map."}</p>
                    </div>
                )}
                {showMap && selectedPlace && (
                    <div className="mt-2 rounded-md border border-clay bg-white lg:hidden">
                        <ResultCard place={selectedPlace} city={city?.name} selected />
                    </div>
                )}
            </section>
        </section>
    );
}
