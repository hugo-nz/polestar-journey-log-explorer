import { TRIP_RECORD_TYPE } from './PolarenTripMapper.js';

/**
 * Incremental, read-only sync of Polaren's trips from the signed-in user's
 * private iCloud database. SwiftData mirrors its store into the Core Data
 * CloudKit zone; this reads that zone's changes with a sync token, keeps the
 * trip records it has seen in a cache and returns the current set.
 *
 * `database` is a CloudKit JS database (or a test double exposing
 * `fetchRecordZoneChanges`); `cache` is any { load, save, clear } adapter.
 */
export const COREDATA_ZONE = 'com.apple.coredata.cloudkit.zone';
const MAX_PAGES = 500;

/** Fields the mapper reads; everything else (route polylines, sync bookkeeping) is dropped from the cache. */
const KEPT_FIELDS = [
    'tripId', 'tripStartTime', 'tripEndTime', 'startLatitude', 'startLongitude', 'endLatitude', 'endLongitude',
    'distanceKm', 'startOdometer', 'endOdometer', 'energyKWh', 'sourceAddress', 'destinationAddress', 'tripType',
    'mergedParent', 'serverCategory', 'serverNote', 'pendingCategory', 'pendingNote', 'missingFromServer', 'vin',
].map((f) => `CD_${f}`);

const compact = (record) => ({
    recordName: record.recordName,
    recordType: record.recordType,
    fields: Object.fromEntries(KEPT_FIELDS.filter((k) => record.fields?.[k]).map((k) => [k, { value: record.fields[k].value }])),
});

const errorCode = (error) => error?.ckErrorCode ?? error?.serverErrorCode ?? error?.code;

export class CloudSyncError extends Error {
    constructor(message, code) {
        super(message);
        this.name = 'CloudSyncError';
        this.code = code;
    }
}

const friendly = (error) => {
    const code = errorCode(error);
    if (code === 'ZONE_NOT_FOUND') return new CloudSyncError('No Polaren data was found in this iCloud account. Open Polaren on your iPhone with iCloud sync on, then try again.', code);
    if (code === 'AUTHENTICATION_REQUIRED' || code === 'AUTHENTICATION_FAILED') return new CloudSyncError('Your Apple sign-in has expired. Sign in again.', code);
    if (code === 'NOT_AUTHENTICATED') return new CloudSyncError('Sign in with Apple to read your Polaren trips.', code);
    return new CloudSyncError(error?.reason || error?.message || 'iCloud did not respond. Try again in a moment.', code);
};

export class PolarenCloudSync {
    constructor({ database, cache, zoneName = COREDATA_ZONE }) {
        this.database = database;
        this.cache = cache;
        this.zoneName = zoneName;
    }

    /** Fetch every change since the cached token; returns { records, changed }. */
    async sync() {
        const cached = (await this.cache.load()) ?? null;
        try {
            return await this.#pull(cached);
        } catch (error) {
            if (cached?.syncToken && errorCode(error) === 'CHANGE_TOKEN_EXPIRED') {
                await this.cache.clear();
                return this.#pull(null);
            }
            throw error instanceof CloudSyncError ? error : friendly(error);
        }
    }

    async #pull(cached) {
        const records = new Map((cached?.records ?? []).map((r) => [r.recordName, r]));
        let syncToken = cached?.syncToken;
        let changed = !cached;

        for (let page = 0; page < MAX_PAGES; page++) {
            const zoneID = { zoneName: this.zoneName };
            const response = await this.database.fetchRecordZoneChanges({ zoneID, ...(syncToken ? { syncToken } : {}) });
            if (response?.hasErrors) throw response.errors?.[0] ?? new Error('iCloud returned an error');
            const zone = response?.zones?.[0];
            if (!zone) throw new Error('iCloud returned no zone');
            if (zone.errors?.length) throw zone.errors[0];
            if (zone.serverErrorCode || zone.ckErrorCode) throw zone;

            for (const record of zone.records ?? []) {
                if (record.deleted) {
                    changed = records.delete(record.recordName) || changed;
                } else if (record.recordType === TRIP_RECORD_TYPE) {
                    records.set(record.recordName, compact(record));
                    changed = true;
                }
            }
            syncToken = zone.syncToken ?? syncToken;
            if (!zone.moreComing) break;
        }

        const list = [...records.values()];
        await this.cache.save({ syncToken, records: list });
        return { records: list, changed };
    }
}

/** Cache adapters. Keyed per Apple user so a second account on the same browser never sees the first one's trips. */
export class MemorySyncCache {
    constructor(initial = null) { this.value = initial; }
    async load() { return this.value; }
    async save(value) { this.value = value; }
    async clear() { this.value = null; }
}

export const SYNC_CACHE_PREFIX = 'polestar-journey-explorer:icloud:';

export class LocalStorageSyncCache {
    constructor(userKey, storage = globalThis.localStorage) {
        this.key = `${SYNC_CACHE_PREFIX}${userKey}`;
        this.storage = storage;
    }

    async load() {
        try {
            const raw = this.storage?.getItem(this.key);
            return raw ? JSON.parse(raw) : null;
        } catch {
            return null;
        }
    }

    async save(value) {
        try {
            this.storage?.setItem(this.key, JSON.stringify(value));
        } catch {
            // Quota or private mode: the next sync simply starts from scratch
        }
    }

    async clear() {
        try { this.storage?.removeItem(this.key); } catch { /* storage unavailable */ }
    }
}

/** Remove every cached iCloud sync (used on sign-out and "delete everything"). */
export const clearAllSyncCaches = (storage = globalThis.localStorage) => {
    try {
        const keys = [];
        for (let i = 0; i < storage.length; i++) {
            const k = storage.key(i);
            if (k?.startsWith(SYNC_CACHE_PREFIX)) keys.push(k);
        }
        keys.forEach((k) => storage.removeItem(k));
    } catch { /* storage unavailable */ }
};
