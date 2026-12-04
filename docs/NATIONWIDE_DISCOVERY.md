# StudySpace v1.1 staging rollout

City search sends explicit submissions to Nominatim and requests a bounded sample of named libraries, cafés, and coworking spaces from the [Dresel North America Overpass endpoint](https://ovp.dresel.systems/en/) using a city-centered bounding box. StudySpace filters those results to 8 km from the city center. Results show straight-line distance. OpenStreetMap places use their OSM element type and ID, appear with their original source, and are read-only. Saved and reviews currently reference published listing IDs. Persisting outside places would need a separate verified provider-identity write path and authorization review.

Review the [public Nominatim usage policy](https://operations.osmfoundation.org/policies/nominatim/) and [OpenStreetMap tile policy](https://operations.osmfoundation.org/policies/tiles/) before enabling discovery. Searches are user-initiated, with no autocomplete, polling, prefetching, or bulk requests. All instances using the same database share a database-clock lease. The geocoder waits at least 1.1 seconds after a request finishes, and Overpass has a separate 2-second cooldown. An interrupted operation leaves its 25-second lease in place. Keep only one independently backed StudySpace environment enabled against the public geocoder at a time so the combined deployment follows the application-wide limit. Providers can be switched through server-side configuration.

The cache uses up to 1,024 slots per provider. Geocoding results are fresh for seven days, and place results for one day. An empty result is cached for one hour. Existing nonempty results can be served during outages for up to 30 days from retrieval. The configured private runtime role can select, insert, and update cache rows. The public runtime role has no cache privileges.

## After approval

1. Check out the reviewed commit and confirm the staging database, PostgreSQL version, and recovery point. Run the [Phase 17 staging procedure](STAGING.md) from its exact approved Phase 17 checkout if its migrations are still pending. From the v1.1 checkout, compare staging migration history against the committed files. The only pending migration should be `20261204000000_add_city_discovery_cache`.
2. With the approved direct staging migration-owner connection in a local administration shell, run `npx prisma migrate deploy` and then `npx prisma migrate status`. Confirm that `studyspace_saved` has only SELECT, INSERT, and UPDATE on `public."CityDiscoveryCache"` and `studyspace_app` has no privileges on it. Keep the direct owner connection out of Vercel.
3. In Vercel’s staging environment, preserve the existing runtime database, Auth0, and rate-limit settings. Set `DISCOVERY_USER_AGENT` to an identifying StudySpace version and monitored contact. If staging has an existing `DISCOVERY_OVERPASS_URL` override, remove it to use the default North America endpoint or set it to a verified alternative. Both provider URLs remain configurable over HTTPS. Use the exact reviewed commit for an approved manual staging deployment. The feature branch is excluded from automatic Git deployments.
4. In staging, submit one city search at a time and repeat one to check the cache. Check a same-name city, both map and list on mobile and desktop, OpenStreetMap attribution, and an existing San Marcos listing. Run the authenticated Playwright suite with staging-local Auth0 states for two test users and a moderator to cover the OAuth session and existing private features. Use mocked providers for automated discovery tests.
5. If rollback is needed, restore the previous Vercel deployment. The additive cache table can remain in place. Removing `DISCOVERY_USER_AGENT` and redeploying disables provider requests while keeping the published directory available.

## Nearby search

Nearby discovery is opt-in. The browser uses the precise position to check US scope, filter to
8 km, and sort returned places by straight-line distance. It sends two integer indices for a
0.02° grid cell in the existing discovery POST. The provider receives a bounding box around
the cell center. A 1.6 km margin covers the maximum displacement from the center. The cache
uses the grid cell and shares Overpass limits and fallback with city search. The position
marker represents the cell center. No exact device coordinates enter the request, cache, or URL.

The offline scope check uses the [US Census 2024 cartographic state boundaries, 1:5,000,000](https://www.census.gov/geographies/mapping-files/time-series/geo/cartographic-boundary.html).
`us-boundary.json` includes the union of the 50 states and DC, with topology-preserving
simplification at 0.004° and coordinates rounded to four decimal places. The flat rings are
longitude/latitude pairs, with an exterior ring followed by any holes. The boundary is
generalized, so near a shoreline or border, manual city search is available if location is
outside the mapped boundary. Overpass returns a bounded sample of places.
