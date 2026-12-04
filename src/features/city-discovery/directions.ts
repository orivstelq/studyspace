import type { Coordinates } from "./types";

export function directionsLinks({ lat, lon }: Coordinates) {
    const destination = `${lat},${lon}`;
    const google = new URL("https://www.google.com/maps/dir/");
    google.search = new URLSearchParams({ api: "1", destination }).toString();
    const apple = new URL("https://maps.apple.com/directions");
    apple.search = new URLSearchParams({ destination }).toString();
    return { google: google.href, apple: apple.href };
}
