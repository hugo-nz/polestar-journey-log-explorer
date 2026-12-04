import { exportHeaders } from '../export/JourneyLogWriter.js';
import { processRawRows } from '../../utils/dataParser.js';
import { formatJourneyDate } from '../../utils/journeyDate.js';

/**
 * Maps Polaren's trips, as SwiftData mirrors them into CloudKit, onto the
 * Journey Log export format so the rest of the explorer treats iCloud as
 * one more export file.
 *
 * SwiftData stores each `TripRecord` model as a `CD_TripRecord` record whose
 * fields carry a `CD_` prefix. That layout is an Apple implementation detail
 * rather than a published schema, so every read here is defensive.
 */
export const TRIP_RECORD_TYPE = 'CD_TripRecord';
export const ICLOUD_SOURCE_NAME = 'iCloud (Polaren)';

/** Raw field value, accepting `tripId` or `CD_tripId`. */
export const fieldValue = (record, name) => {
    const fields = record?.fields ?? {};
    const field = fields[`CD_${name}`] ?? fields[name];
    return field && typeof field === 'object' && 'value' in field ? field.value : undefined;
};

const text = (value) => (value === null || value === undefined ? '' : String(value).trim());

const number = (value) => {
    const n = typeof value === 'number' ? value : parseFloat(value);
    return Number.isFinite(n) ? n : 0;
};

/** SwiftData Bools arrive as Int64 0/1. */
const bool = (value) => value === true || value === 1 || value === '1' || String(value).toLowerCase() === 'true';

/** Polestar trip times are epoch seconds or milliseconds depending on the API path. */
export const toEpochMs = (value) => {
    const n = number(value);
    if (n <= 0) return null;
    return n > 1e11 ? n : n * 1000;
};

/** Mirrors TripRecord.isMergedChild in the iOS app. */
export const isMergedChild = (record) => {
    const parent = text(fieldValue(record, 'mergedParent'));
    if (!parent || ['true', 'false', 'null'].includes(parent.toLowerCase())) return false;
    return parent !== text(fieldValue(record, 'tripId'));
};

/** Trips the explorer should show: real, not folded into a merged trip, still on the server. */
export const isVisibleTrip = (record) =>
    !record?.deleted
    && (!record?.recordType || record.recordType === TRIP_RECORD_TYPE)
    && !isMergedChild(record)
    && !bool(fieldValue(record, 'missingFromServer'));

const coord = (lat, lng) => {
    const a = number(lat);
    const b = number(lng);
    return a === 0 && b === 0 ? ['', ''] : [a, b];
};

const distanceKm = (record) => {
    const d = number(fieldValue(record, 'distanceKm'));
    if (d > 0) return d;
    const start = number(fieldValue(record, 'startOdometer'));
    const end = number(fieldValue(record, 'endOdometer'));
    return end >= start ? end - start : 0;
};

/** One export-format row (kilometre headers) for a CD_TripRecord. */
export const recordToRow = (record) => {
    const h = exportHeaders('km');
    const start = toEpochMs(fieldValue(record, 'tripStartTime'));
    const end = toEpochMs(fieldValue(record, 'tripEndTime'));
    const [startLat, startLng] = coord(fieldValue(record, 'startLatitude'), fieldValue(record, 'startLongitude'));
    const [endLat, endLng] = coord(fieldValue(record, 'endLatitude'), fieldValue(record, 'endLongitude'));
    const category = text(fieldValue(record, 'pendingCategory')) || text(fieldValue(record, 'serverCategory')) || 'Uncategorized';
    const pendingNote = fieldValue(record, 'pendingNote');
    const note = pendingNote === null || pendingNote === undefined ? text(fieldValue(record, 'serverNote')) : text(pendingNote);

    return {
        [h[0]]: start ? formatJourneyDate(new Date(start)) : '',
        [h[1]]: end ? formatJourneyDate(new Date(end)) : '',
        [h[2]]: text(fieldValue(record, 'sourceAddress')),
        [h[3]]: text(fieldValue(record, 'destinationAddress')),
        [h[4]]: Math.round(distanceKm(record) * 1000) / 1000,
        [h[5]]: number(fieldValue(record, 'energyKWh')),
        [h[6]]: category,
        [h[7]]: startLat,
        [h[8]]: startLng,
        [h[9]]: endLat,
        [h[10]]: endLng,
        [h[11]]: number(fieldValue(record, 'startOdometer')),
        [h[12]]: number(fieldValue(record, 'endOdometer')),
        [h[13]]: text(fieldValue(record, 'tripType')) || 'SINGLE',
        // Polaren does not store state of charge per trip
        [h[14]]: '',
        [h[15]]: '',
        [h[16]]: note,
    };
};

/** A parsed source, shaped like a dropped export file, from CD_TripRecord records. */
export const recordsToSource = (records) => {
    const rows = records.filter(isVisibleTrip).map(recordToRow);
    const parsed = processRawRows(rows, exportHeaders('km'));
    return { ...parsed, fileName: ICLOUD_SOURCE_NAME, icloud: true };
};
