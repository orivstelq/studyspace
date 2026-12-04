import "server-only";
import { createHash } from "node:crypto";
import { privateDatabase } from "../../lib/db/private-client";
import { ProviderError, type Provider } from "./provider";

const LEASE_MS = 25_000;
const DAY_MS = 86_400_000;
const COOL_DOWN_MS = { geocode: 1_100, places: 2_000 } as const;

interface CacheRow<T> {
    payload: T;
    fresh: boolean;
}

async function readCache<T>(slot: number, key: string) {
    const rows = await privateDatabase().$queryRaw<CacheRow<T>[]>`
        SELECT "payload", "freshUntil" > clock_timestamp() AS "fresh"
        FROM "CityDiscoveryCache"
        WHERE "slot" = ${slot} AND "key" = ${key} AND "expiresAt" > clock_timestamp()
    `;
    return rows[0];
}

async function claimProvider(key: string) {
    const [row] = await privateDatabase().$queryRaw<{ resetAt: Date }[]>`
        INSERT INTO "RateLimitBucket" ("key", "count", "resetAt", "updatedAt")
        VALUES (${key}, 1, clock_timestamp() + (${LEASE_MS} * INTERVAL '1 millisecond'), clock_timestamp())
        ON CONFLICT ("key") DO UPDATE SET "resetAt" = EXCLUDED."resetAt", "updatedAt" = clock_timestamp()
        WHERE "RateLimitBucket"."resetAt" <= clock_timestamp()
        RETURNING "resetAt"
    `;
    return row?.resetAt;
}

async function releaseProvider(key: string, lease: Date, delayMs: number) {
    // A late completion cannot shorten a lease acquired by another instance.
    await privateDatabase().$executeRaw`
        UPDATE "RateLimitBucket"
        SET "resetAt" = clock_timestamp() + (${delayMs} * INTERVAL '1 millisecond'), "updatedAt" = clock_timestamp()
        WHERE "key" = ${key} AND "resetAt" = ${lease} AND "resetAt" > clock_timestamp()
    `;
}

export async function cachedProvider<T extends unknown[]>(
    provider: Provider,
    identity: string,
    load: () => Promise<T>,
): Promise<{ value: T; stale: boolean }> {
    const key = createHash("sha256").update(`city-discovery:v1:${provider}:${identity}`).digest("hex");
    // Independent, fixed-size caches. A collision replaces only that slot and can never serve another query's data.
    const slot = (parseInt(key.slice(0, 3), 16) % 1024) + (provider === "places" ? 1024 : 0);
    const cached = await readCache<T>(slot, key);
    if (cached?.fresh) return { value: cached.payload, stale: false };

    // The stable key is shared by every application instance using this database, including region and secret changes.
    const providerKey = createHash("sha256").update(`studyspace-discovery-global:${provider}`).digest("hex");
    const lease = await claimProvider(providerKey);
    if (!lease) {
        const updated = await readCache<T>(slot, key);
        if (updated) return { value: updated.payload, stale: !updated.fresh };
        throw new ProviderError(2);
    }

    let delay: number = COOL_DOWN_MS[provider];
    try {
        const updated = await readCache<T>(slot, key);
        if (updated?.fresh) return { value: updated.payload, stale: false };

        const value = await load();
        const freshMs = value.length === 0 ? 60 * 60_000 : provider === "geocode" ? 7 * DAY_MS : DAY_MS;
        const retainMs = value.length === 0 ? freshMs : 30 * DAY_MS;
        await privateDatabase().$executeRaw`
            INSERT INTO "CityDiscoveryCache" ("slot", "key", "payload", "freshUntil", "expiresAt")
            VALUES (${slot}, ${key}, ${JSON.stringify(value)}::jsonb,
                clock_timestamp() + (${freshMs} * INTERVAL '1 millisecond'),
                clock_timestamp() + (${retainMs} * INTERVAL '1 millisecond'))
            ON CONFLICT ("slot") DO UPDATE SET "key" = EXCLUDED."key", "payload" = EXCLUDED."payload",
                "freshUntil" = EXCLUDED."freshUntil", "expiresAt" = EXCLUDED."expiresAt"
        `;
        return { value, stale: false };
    } catch (error) {
        delay = error instanceof ProviderError && error.retryAfter
            ? Math.max(delay, Math.min(error.retryAfter, 86_400) * 1000)
            : 5_000;
        if (cached && error instanceof ProviderError) return { value: cached.payload, stale: true };
        throw error;
    } finally {
        await releaseProvider(providerKey, lease, delay).catch(() => {
            // An unreleased lease still prevents provider traffic until it expires.
            console.error("Could not release the city discovery provider lease.");
        });
    }
}
