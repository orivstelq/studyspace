import { MAX_CITY_LENGTH } from "./types";

export const OSM_ID = /^(node|way|relation)\/[1-9]\d{0,17}$/u;
const CITY_PART = /^[\p{L}\p{M}\d][\p{L}\p{M}\d .'’\u02BB-]*$/u;

const US_STATES = Object.fromEntries<string>([
    "AL:Alabama", "AK:Alaska", "AZ:Arizona", "AR:Arkansas", "CA:California", "CO:Colorado",
    "CT:Connecticut", "DE:Delaware", "DC:District of Columbia", "FL:Florida", "GA:Georgia",
    "HI:Hawaii", "ID:Idaho", "IL:Illinois", "IN:Indiana", "IA:Iowa", "KS:Kansas", "KY:Kentucky",
    "LA:Louisiana", "ME:Maine", "MD:Maryland", "MA:Massachusetts", "MI:Michigan", "MN:Minnesota",
    "MS:Mississippi", "MO:Missouri", "MT:Montana", "NE:Nebraska", "NV:Nevada", "NH:New Hampshire",
    "NJ:New Jersey", "NM:New Mexico", "NY:New York", "NC:North Carolina", "ND:North Dakota",
    "OH:Ohio", "OK:Oklahoma", "OR:Oregon", "PA:Pennsylvania", "RI:Rhode Island", "SC:South Carolina",
    "SD:South Dakota", "TN:Tennessee", "TX:Texas", "UT:Utah", "VT:Vermont", "VA:Virginia",
    "WA:Washington", "WV:West Virginia", "WI:Wisconsin", "WY:Wyoming",
].map((entry) => entry.split(":") as [string, string]));

export function parseCitySearch(body: unknown) {
    if (typeof body !== "object" || body === null || !("query" in body)) return null;
    const { query } = body;
    const selected = "selected" in body ? body.selected : undefined;
    if (typeof query !== "string" || query.length > MAX_CITY_LENGTH || /\p{C}/u.test(query) ||
        (selected !== undefined && (typeof selected !== "string" || !OSM_ID.test(selected)))) return null;

    const [city, state, ...extra] = query.normalize("NFC").split(",").map((part) => part.trim().replace(/ +/g, " "));
    if (!CITY_PART.test(city) || !/\p{L}/u.test(city) || extra.length) return null;

    const region = state === undefined ? undefined : Object.values(US_STATES)
        .find((name) => name.toLowerCase() === state.toLowerCase()) ??
        (Object.hasOwn(US_STATES, state.toUpperCase()) ? US_STATES[state.toUpperCase()] : undefined);
    if (state !== undefined && !region) return null;

    return { city, region, selected };
}

export type CitySearch = NonNullable<ReturnType<typeof parseCitySearch>>;
