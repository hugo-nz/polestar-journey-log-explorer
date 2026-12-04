import { describe, it, expect } from 'vitest';
import {
    PolarenCloudSync, MemorySyncCache, LocalStorageSyncCache, clearAllSyncCaches, COREDATA_ZONE, SYNC_CACHE_PREFIX,
} from '../../app/src/services/icloud/PolarenCloudSync.js';

const rec = (name, fields = {}, extra = {}) => ({
    recordName: name,
    recordType: 'CD_TripRecord',
    fields: Object.fromEntries(Object.entries({ tripId: name, distanceKm: 1, ...fields }).map(([k, value]) => [`CD_${k}`, { value }])),
    ...extra,
});

// A CloudKit JS database double that replays scripted pages and records the requests it saw
const fakeDatabase = (pages) => {
    const calls = [];
    return {
        calls,
        async fetchRecordZoneChanges(args) {
            calls.push(args);
            const page = pages.shift();
            if (page instanceof Error || page?.ckErrorCode) throw page;
            return page;
        },
    };
};
const page = (records, { token = 'tok', more = false } = {}) => ({ zones: [{ zoneID: { zoneName: COREDATA_ZONE }, records, syncToken: token, moreComing: more }] });

describe('PolarenCloudSync', () => {
    it('pages through the Core Data zone and keeps trip records only', async () => {
        const db = fakeDatabase([
            page([rec('a'), { recordName: 'v', recordType: 'CD_Vehicle', fields: {} }], { token: 't1', more: true }),
            page([rec('b')], { token: 't2' }),
        ]);
        const cache = new MemorySyncCache();
        const { records, changed } = await new PolarenCloudSync({ database: db, cache }).sync();
        expect(records.map((r) => r.recordName)).toEqual(['a', 'b']);
        expect(changed).toBe(true);
        expect(db.calls[0]).toEqual({ zoneID: { zoneName: COREDATA_ZONE } });
        expect(db.calls[1].syncToken).toBe('t1');
        expect(cache.value.syncToken).toBe('t2');
    });

    it('continues from the cached token and applies deletions', async () => {
        const cache = new MemorySyncCache({ syncToken: 'old', records: [rec('a'), rec('b')] });
        const db = fakeDatabase([page([{ recordName: 'a', deleted: true }, rec('c')], { token: 'new' })]);
        const { records } = await new PolarenCloudSync({ database: db, cache }).sync();
        expect(db.calls[0].syncToken).toBe('old');
        expect(records.map((r) => r.recordName).sort()).toEqual(['b', 'c']);
        expect(cache.value.syncToken).toBe('new');
    });

    it('reports no change when nothing came back', async () => {
        const cache = new MemorySyncCache({ syncToken: 'old', records: [rec('a')] });
        const { changed } = await new PolarenCloudSync({ database: fakeDatabase([page([])]), cache }).sync();
        expect(changed).toBe(false);
    });

    it('drops fields the explorer never reads, such as route polylines', async () => {
        const cache = new MemorySyncCache();
        await new PolarenCloudSync({ database: fakeDatabase([page([rec('a', { routeData: 'x'.repeat(1000) })])]), cache }).sync();
        expect(cache.value.records[0].fields.CD_routeData).toBeUndefined();
        expect(cache.value.records[0].fields.CD_distanceKm).toEqual({ value: 1 });
    });

    it('starts over when the cached token has expired', async () => {
        const cache = new MemorySyncCache({ syncToken: 'stale', records: [rec('gone')] });
        const db = fakeDatabase([{ ckErrorCode: 'CHANGE_TOKEN_EXPIRED' }, page([rec('a')])]);
        const { records } = await new PolarenCloudSync({ database: db, cache }).sync();
        expect(db.calls[1].syncToken).toBeUndefined();
        expect(records.map((r) => r.recordName)).toEqual(['a']);
    });

    it('explains a missing zone in plain words', async () => {
        const db = fakeDatabase([{ zones: [{ zoneID: { zoneName: COREDATA_ZONE }, serverErrorCode: 'ZONE_NOT_FOUND' }] }]);
        await expect(new PolarenCloudSync({ database: db, cache: new MemorySyncCache() }).sync())
            .rejects.toMatchObject({ code: 'ZONE_NOT_FOUND', message: expect.stringMatching(/No Polaren data/) });
    });
});

describe('LocalStorageSyncCache', () => {
    const memoryStorage = () => {
        const map = new Map();
        return {
            get length() { return map.size; },
            key: (i) => [...map.keys()][i] ?? null,
            getItem: (k) => (map.has(k) ? map.get(k) : null),
            setItem: (k, v) => map.set(k, String(v)),
            removeItem: (k) => map.delete(k),
        };
    };

    it('stores per user and is wiped by clearAllSyncCaches', async () => {
        const storage = memoryStorage();
        storage.setItem('other', 'keep');
        await new LocalStorageSyncCache('alice', storage).save({ syncToken: 'a' });
        await new LocalStorageSyncCache('bob', storage).save({ syncToken: 'b' });
        expect(await new LocalStorageSyncCache('alice', storage).load()).toEqual({ syncToken: 'a' });
        expect(storage.getItem(`${SYNC_CACHE_PREFIX}bob`)).toContain('"b"');
        clearAllSyncCaches(storage);
        expect(await new LocalStorageSyncCache('alice', storage).load()).toBeNull();
        expect(storage.getItem('other')).toBe('keep');
    });
});
