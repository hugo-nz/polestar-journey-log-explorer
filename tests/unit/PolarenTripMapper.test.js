import { describe, it, expect } from 'vitest';
import {
    toEpochMs, isMergedChild, isVisibleTrip, recordToRow, recordsToSource, ICLOUD_SOURCE_NAME,
} from '../../app/src/services/icloud/PolarenTripMapper.js';
import { formatJourneyDate } from '../../app/src/utils/journeyDate.js';

// Shaped like a CloudKit JS record for a SwiftData TripRecord
const trip = (fields = {}, extra = {}) => ({
    recordName: extra.recordName ?? `rec-${fields.tripId ?? 't1'}`,
    recordType: 'CD_TripRecord',
    ...extra,
    fields: Object.fromEntries(Object.entries({
        tripId: 't1',
        tripStartTime: 1767254400, // seconds
        tripEndTime: 1767256200,
        distanceKm: 12.3456,
        energyKWh: 2.1,
        startOdometer: 1000,
        endOdometer: 1012,
        startLatitude: 57.7,
        startLongitude: 11.97,
        endLatitude: 57.71,
        endLongitude: 11.94,
        sourceAddress: 'Home',
        destinationAddress: 'Work',
        tripType: 'SINGLE',
        ...fields,
    }).map(([k, value]) => [`CD_${k}`, { value, type: typeof value === 'number' ? 'NUMBER_DOUBLE' : 'STRING' }])),
});

describe('toEpochMs', () => {
    it('treats small values as seconds and large ones as milliseconds', () => {
        expect(toEpochMs(1767254400)).toBe(1767254400000);
        expect(toEpochMs(1767254400000)).toBe(1767254400000);
        expect(toEpochMs(0)).toBeNull();
        expect(toEpochMs(undefined)).toBeNull();
    });
});

describe('isVisibleTrip', () => {
    it('keeps ordinary and merged-parent trips', () => {
        expect(isVisibleTrip(trip())).toBe(true);
        expect(isVisibleTrip(trip({ mergedParent: 't1' }))).toBe(true);
    });

    it('hides merged children, trips gone from the server and deleted records', () => {
        expect(isMergedChild(trip({ mergedParent: 'parent-9' }))).toBe(true);
        expect(isVisibleTrip(trip({ mergedParent: 'parent-9' }))).toBe(false);
        expect(isVisibleTrip(trip({ missingFromServer: 1 }))).toBe(false);
        expect(isVisibleTrip(trip({ missingFromServer: 0 }))).toBe(true);
        expect(isVisibleTrip(trip({}, { deleted: true }))).toBe(false);
        expect(isVisibleTrip(trip({}, { recordType: 'CD_Vehicle' }))).toBe(false);
    });
});

describe('recordToRow', () => {
    it('writes an export-format row in kilometres', () => {
        const row = recordToRow(trip());
        expect(row['Start Date']).toBe(formatJourneyDate(new Date(1767254400000)));
        expect(row['End Date']).toBe(formatJourneyDate(new Date(1767256200000)));
        expect(row['Distance in KM']).toBe(12.346);
        expect(row['Start Address']).toBe('Home');
        expect(row['SOC Source']).toBe('');
        expect(row.Category).toBe('Uncategorized');
    });

    it('prefers unsynced edits over the server copy', () => {
        const row = recordToRow(trip({ serverCategory: 'Business', pendingCategory: 'Private', serverNote: 'old', pendingNote: 'new' }));
        expect(row.Category).toBe('Private');
        expect(row.Comments).toBe('new');
        const server = recordToRow(trip({ serverCategory: 'Business', serverNote: 'old' }));
        expect(server.Category).toBe('Business');
        expect(server.Comments).toBe('old');
    });

    it('lets an emptied pending note clear the server note', () => {
        expect(recordToRow(trip({ serverNote: 'old', pendingNote: '' })).Comments).toBe('');
    });

    it('falls back to the odometer delta and blanks 0,0 coordinates', () => {
        const row = recordToRow(trip({ distanceKm: 0, startLatitude: 0, startLongitude: 0 }));
        expect(row['Distance in KM']).toBe(12);
        expect(row['Start Latitude']).toBe('');
        expect(row['Start Longitude']).toBe('');
        expect(row['End Latitude']).toBe(57.71);
    });
});

describe('recordsToSource', () => {
    it('produces a parsed, chronological source of visible trips only', () => {
        const source = recordsToSource([
            trip({ tripId: 'b', tripStartTime: 1767340800, tripEndTime: 1767342600 }),
            trip({ tripId: 'a' }),
            trip({ tripId: 'c', mergedParent: 'b' }),
            trip({ tripId: 'd', distanceKm: 0, startOdometer: 5, endOdometer: 5 }),
        ]);
        expect(source.fileName).toBe(ICLOUD_SOURCE_NAME);
        expect(source.icloud).toBe(true);
        expect(source.distanceUnit).toBe('km');
        expect(source.data).toHaveLength(2);
        expect(source.data[0].startTs).toBeLessThan(source.data[1].startTs);
    });
});
