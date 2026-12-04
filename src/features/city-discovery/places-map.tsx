"use client";

import { useEffect, useEffectEvent, useRef } from "react";
import { circleMarker, divIcon, latLngBounds, map, marker, tileLayer, type CircleMarker, type Map as LeafletMap, type Marker } from "leaflet";
import "leaflet/dist/leaflet.css";
import { categoryForMarker, TILE_URL } from "./tiles";
import { OSM_ATTRIBUTION_URL, type Coordinates, type DiscoveredPlace } from "./types";

function mapPoint({ lat, lon }: Coordinates, anchor: number): [number, number] {
    return [lat, anchor + ((lon - anchor + 540) % 360) - 180];
}

function keepPopupVisible(instance: LeafletMap, item: Marker) {
    const popup = item.getPopup()?.getElement()?.getBoundingClientRect();
    if (!popup) return;
    const bounds = instance.getContainer().getBoundingClientRect();
    const padding = 12;
    const x = Math.min(0, popup.left - bounds.left - padding) + Math.max(0, popup.right - bounds.right + padding);
    const y = Math.min(0, popup.top - bounds.top - padding) + Math.max(0, popup.bottom - bounds.bottom + padding);
    if (x || y) instance.panBy([x, y], { animate: false });
}

interface MapPin {
    item: Marker;
    place: DiscoveredPlace;
    anchor: number;
}

export default function PlacesMap({ places, framePlaces, selected, approximatePosition, onSelect, onTilesUnavailable }: {
    places: DiscoveredPlace[];
    framePlaces: DiscoveredPlace[];
    selected: string | null;
    approximatePosition?: Coordinates;
    onSelect: (id: string) => void;
    onTilesUnavailable: () => void;
}) {
    const element = useRef<HTMLDivElement>(null);
    const mapInstance = useRef<LeafletMap | null>(null);
    const pins = useRef(new Map<string, MapPin>());
    const fittedFrame = useRef<DiscoveredPlace[] | null>(null);
    const positionPin = useRef<CircleMarker | null>(null);
    const anchor = approximatePosition?.lon ?? framePlaces[0]?.lon ?? 0;
    const tilesUnavailable = useEffectEvent(onTilesUnavailable);

    const selectPin = useEffectEvent((place: DiscoveredPlace, item: Marker, instance: LeafletMap) => {
        const location = item.getLatLng();
        const pixel = instance.latLngToLayerPoint(location);
        const overlaps = [...pins.current.values()].some(({ item: nearby }) => nearby !== item &&
            !nearby.getLatLng().equals(location) && instance.latLngToLayerPoint(nearby.getLatLng()).distanceTo(pixel) < 34);
        if (overlaps && instance.getZoom() < 17) {
            instance.setZoomAround(location, Math.min(17, instance.getZoom() + 2), { animate: false });
        }
        onSelect(place.id);
    });

    const fitSearch = useEffectEvent(() => {
        const instance = mapInstance.current;
        if (!instance || !element.current?.clientWidth || !framePlaces.length || fittedFrame.current === framePlaces) return;
        fittedFrame.current = framePlaces;
        const bounds = latLngBounds(framePlaces.map((place) => mapPoint(place, anchor)));
        positionPin.current?.remove();
        positionPin.current = null;
        if (approximatePosition) {
            const position = mapPoint(approximatePosition, anchor);
            bounds.extend(position);
            positionPin.current = circleMarker(position, {
                radius: 7, fillColor: "#3f5f86", fillOpacity: 1, color: "#fff", weight: 2,
            }).addTo(instance).bindTooltip("Your approximate location");
        }
        instance.fitBounds(bounds, { padding: [28, 28], maxZoom: 15, animate: false });
    });

    const updateSelection = useEffectEvent(() => {
        const instance = mapInstance.current;
        if (!instance || !element.current?.clientWidth) return;
        for (const [id, { item }] of pins.current) {
            const active = id === selected;
            item.getElement()?.classList.toggle("studyspace-map-pin--selected", active);
            item.getElement()?.setAttribute("aria-pressed", String(active));
            item.setZIndexOffset(active ? 1000 : 0);
            if (active) {
                if (!item.isPopupOpen()) item.openPopup();
                keepPopupVisible(instance, item);
            } else {
                item.closePopup();
            }
        }
    });

    useEffect(() => {
        const container = element.current;
        if (!container) return;
        const instance = map(container, {
            scrollWheelZoom: false, zoomAnimation: false, fadeAnimation: false, markerZoomAnimation: false,
        });
        mapInstance.current = instance;
        const activePins = pins.current;
        const tiles = tileLayer(TILE_URL, {
            maxZoom: 19,
            minZoom: 2,
            attribution: `© <a href="${OSM_ATTRIBUTION_URL}">OpenStreetMap</a> contributors`,
        });
        let timeout: number | undefined;
        const tileVisible = () => container.querySelector(".leaflet-tile-loaded");
        function clearTileTimeout() {
            window.clearTimeout(timeout);
            timeout = undefined;
        }
        const checkTiles = () => {
            if (container.clientWidth && !tileVisible()) tilesUnavailable();
        };
        const watchTiles = () => {
            if (!timeout && container.clientWidth && !tileVisible()) {
                timeout = window.setTimeout(() => {
                    timeout = undefined;
                    checkTiles();
                }, 8_000);
            }
        };
        tiles.on("loading", watchTiles);
        tiles.on("tileload", clearTileTimeout);
        tiles.on("load", () => { clearTileTimeout(); checkTiles(); });
        tiles.addTo(instance);
        const resizeObserver = new ResizeObserver(() => {
            if (!container.clientWidth || !container.clientHeight) return;
            instance.invalidateSize({ pan: false, animate: false });
            fitSearch();
            updateSelection();
            watchTiles();
        });
        resizeObserver.observe(container);

        return () => {
            clearTileTimeout();
            resizeObserver.disconnect();
            instance.remove();
            activePins.clear();
            fittedFrame.current = null;
            positionPin.current = null;
            mapInstance.current = null;
        };
    }, []);

    // Fit new searches, but leave the user's viewport alone when results are filtered or selected.
    useEffect(() => {
        fitSearch();
    }, [framePlaces, approximatePosition]);

    useEffect(() => {
        const instance = mapInstance.current;
        if (!instance) return;
        const current = new Map(places.map((place) => [place.id, place]));
        for (const [id, pin] of pins.current) {
            if (current.get(id) !== pin.place || anchor !== pin.anchor) {
                pin.item.remove();
                pins.current.delete(id);
            }
        }
        for (const place of places) {
            if (pins.current.has(place.id)) continue;
            const icon = divIcon({
                className: `studyspace-map-pin studyspace-map-pin--${place.category}`,
                html: `<span aria-hidden="true">${categoryForMarker[place.category]}</span>`,
                iconSize: [44, 44],
            });
            const caption = document.createElement("span");
            caption.textContent = place.name;
            const item = marker(mapPoint(place, anchor), { icon, title: place.name })
                .addTo(instance).bindPopup(caption, { autoPan: false, maxWidth: 200 });
            // A hidden mobile map may not have been fitted yet, so its icon can be created later.
            function labelMarker() {
                item.getElement()?.setAttribute("aria-label", place.name);
            }
            labelMarker();
            item.on("add", labelMarker);
            item.on("click", () => selectPin(place, item, instance));
            pins.current.set(place.id, { item, place, anchor });
        }
    }, [places, anchor]);

    useEffect(() => {
        updateSelection();
    }, [places, selected, anchor]);

    return (
        <div className="flex h-full min-h-0 w-full flex-col overflow-hidden rounded-lg border border-clay bg-white">
            <div ref={element} role="region" aria-label="Map of discovered places"
                className="studyspace-places-map isolate z-0 min-h-0 w-full flex-1 bg-linen" />
            <div className="flex shrink-0 flex-wrap items-center gap-x-3 border-t border-clay px-3 text-sm text-muted">
                {approximatePosition && <span className="inline-flex items-center gap-2 py-2">
                    <span aria-hidden="true" className="size-2.5 rounded-full bg-harbor" /> Your approximate location
                </span>}
                <a href="https://www.openstreetmap.org/fixthemap" className="ml-auto inline-flex min-h-11 items-center underline underline-offset-4">Report a map issue</a>
            </div>
        </div>
    );
}
