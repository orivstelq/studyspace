"use client";

import { useEffect, useEffectEvent, useRef } from "react";
import { divIcon, latLngBounds, map, marker, tileLayer, type Marker } from "leaflet";
import "leaflet/dist/leaflet.css";
import { categoryForMarker, TILE_URL } from "./tiles";
import { OSM_ATTRIBUTION_URL, type DiscoveredPlace } from "./types";

export default function PlacesMap({ places, selected, onSelect, onTilesUnavailable }: {
    places: DiscoveredPlace[];
    selected: string | null;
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
        const instance = map(container, { scrollWheelZoom: false, zoomAnimation: false, fadeAnimation: false });
        const activeMarkers = markers.current;
        const tiles = tileLayer(TILE_URL, {
            maxZoom: 19,
            minZoom: 2,
            noWrap: true,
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

        for (const place of places) {
            const pin = divIcon({
                className: `studyspace-map-pin studyspace-map-pin--${place.category}`,
                html: categoryForMarker[place.category],
                iconSize: [30, 30],
            });
            const caption = document.createElement("span");
            caption.textContent = place.name;
            const item = marker([place.lat, place.lon], { icon: pin, title: place.name })
                .addTo(instance).bindPopup(caption, { autoPan: true });
            item.getElement()?.setAttribute("aria-label", place.name);
            item.on("click", () => select(place.id));
            activeMarkers.set(place.id, item);
        }
        instance.fitBounds(latLngBounds(places.map(({ lat, lon }) => [lat, lon])), { padding: [28, 28], maxZoom: 15 });
        const resizeObserver = new ResizeObserver(() => instance.invalidateSize({ pan: false }));
        resizeObserver.observe(container);

        return () => {
            window.clearTimeout(timeout);
            resizeObserver.disconnect();
            instance.remove();
            activeMarkers.clear();
        };
    }, [places]);

    useEffect(() => {
        for (const [id, item] of markers.current) {
            const active = id === selected;
            item.getElement()?.classList.toggle("studyspace-map-pin--selected", active);
            item.setZIndexOffset(active ? 1000 : 0);
            if (active) item.openPopup();
            else item.closePopup();
        }
    }, [places, selected]);

    return (
        <div className="overflow-hidden rounded-xl border border-clay bg-white">
            <div ref={element} role="region" aria-label="Map of discovered places"
                className="isolate z-0 h-[20rem] w-full bg-[#e8edf0] lg:h-[min(65vh,36rem)]" />
            <div className="flex justify-end border-t border-clay/60 px-4 py-2 text-xs text-muted">
                <a href="https://www.openstreetmap.org/fixthemap" className="underline underline-offset-4">Report a map issue</a>
            </div>
        </div>
    );
}
