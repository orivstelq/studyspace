"use client";

import { useEffect, useEffectEvent, useRef } from "react";
import { circleMarker, divIcon, latLngBounds, map, marker, tileLayer, type Marker } from "leaflet";
import "leaflet/dist/leaflet.css";
import { categoryForMarker, TILE_URL } from "./tiles";
import { OSM_ATTRIBUTION_URL, type Coordinates, type DiscoveredPlace } from "./types";

export default function PlacesMap({ places, selected, approximatePosition, onSelect, onTilesUnavailable }: {
    places: DiscoveredPlace[];
    selected: string | null;
    approximatePosition?: Coordinates;
    onSelect: (id: string) => void;
    onTilesUnavailable: () => void;
}) {
    const element = useRef<HTMLDivElement>(null);
    const markers = useRef(new Map<string, Marker>());
    const select = useEffectEvent(onSelect);
    const tilesUnavailable = useEffectEvent(onTilesUnavailable);

    useEffect(() => {
        if (!element.current || !places.length) return;
        const container = element.current;
        const instance = map(container, { scrollWheelZoom: false, zoomAnimation: false, fadeAnimation: false, markerZoomAnimation: false });
        const activeMarkers = markers.current;
        const tiles = tileLayer(TILE_URL, {
            maxZoom: 19,
            minZoom: 2,
            attribution: `© <a href="${OSM_ATTRIBUTION_URL}">OpenStreetMap</a> contributors`,
        });
        let loadedTiles = 0;
        tiles.on("loading", () => { loadedTiles = 0; });
        tiles.on("tileload", () => { loadedTiles++; });
        tiles.on("load", () => {
            if (loadedTiles === 0 && !container.querySelector(".leaflet-tile-loaded")) tilesUnavailable();
        });
        const timeout = window.setTimeout(() => {
            if (!container.querySelector(".leaflet-tile-loaded")) tilesUnavailable();
        }, 8_000);
        tiles.addTo(instance);
        const anchor = approximatePosition?.lon ?? places[0].lon;
        const mapPoint = ({ lat, lon }: Coordinates): [number, number] => [
            lat, anchor + ((lon - anchor + 540) % 360) - 180,
        ];
        const bounds = latLngBounds(places.map(mapPoint));
        if (approximatePosition) {
            const position = mapPoint(approximatePosition);
            bounds.extend(position);
            circleMarker(position, {
                radius: 7, fillColor: "#3f5f86", fillOpacity: 1, color: "#fff", weight: 2,
            }).addTo(instance).bindTooltip("Your approximate location");
        }
        instance.fitBounds(bounds, { padding: [28, 28], maxZoom: 15 });

        for (const place of places) {
            const pin = divIcon({
                className: `studyspace-map-pin studyspace-map-pin--${place.category}`,
                html: `<span aria-hidden="true">${categoryForMarker[place.category]}</span>`,
                iconSize: [44, 44],
            });
            const caption = document.createElement("span");
            caption.textContent = place.name;
            const item = marker(mapPoint(place), { icon: pin, title: place.name })
                .addTo(instance).bindPopup(caption, { autoPan: true });
            item.getElement()?.setAttribute("aria-label", place.name);
            item.on("click", () => select(place.id));
            activeMarkers.set(place.id, item);
        }
        const resizeObserver = new ResizeObserver(() => instance.invalidateSize({ pan: false }));
        resizeObserver.observe(container);

        return () => {
            window.clearTimeout(timeout);
            resizeObserver.disconnect();
            instance.remove();
            activeMarkers.clear();
        };
    }, [places, approximatePosition]);

    useEffect(() => {
        for (const [id, item] of markers.current) {
            const active = id === selected;
            item.getElement()?.classList.toggle("studyspace-map-pin--selected", active);
            item.setZIndexOffset(active ? 1000 : 0);
            if (active) item.openPopup();
            else item.closePopup();
        }
    }, [places, selected, approximatePosition]);

    return (
        <div className="overflow-hidden rounded-lg border border-clay bg-white">
            <div ref={element} role="region" aria-label="Map of discovered places"
                className="studyspace-places-map isolate z-0 h-[min(52vh,22rem)] min-h-56 w-full bg-linen lg:h-[min(65vh,36rem)]" />
            <div className="flex flex-wrap items-center gap-x-3 border-t border-clay px-3 text-sm text-muted">
                {approximatePosition && <span className="inline-flex items-center gap-2 py-2">
                    <span aria-hidden="true" className="size-2.5 rounded-full bg-harbor" /> Your approximate location
                </span>}
                <a href="https://www.openstreetmap.org/fixthemap" className="ml-auto inline-flex min-h-11 items-center underline underline-offset-4">Report a map issue</a>
            </div>
        </div>
    );
}
