# 0015 – Polaren trips are read from iCloud with CloudKit JS

2026-09 · Accepted

## Context

Polaren, an iOS app for Polestar owners, already keeps every trip in
SwiftData with CloudKit sync on (container `iCloud.hventer.Polaren-V3`).
Users of the explorer otherwise have to export a Journey Log CSV from the
Polestar app and drop it in. We want a signed-in Polaren user to see their
trips without that step, and the first version must not need a new iOS
release.

## Decision

- The browser loads Apple's CloudKit JS from `cdn.apple-cloudkit.com`,
  signs the user in with their Apple ID (Apple's own button, API-token auth)
  and reads their **private** database directly. There is no server of our
  own; the data goes Apple → browser.
- It reads what SwiftData already mirrors: `CD_TripRecord` records in the
  `com.apple.coredata.cloudkit.zone` zone, fetched incrementally with
  `fetchRecordZoneChanges` and a sync token (`PolarenCloudSync`).
- `PolarenTripMapper` turns each record into a Journey Log export row
  (kilometres) and runs it through the normal `processRawRows`, so the rest
  of the app sees iCloud as one more source named `iCloud (Polaren)`. Merged
  children and trips gone from the Polestar server are hidden, as in the iOS
  app; unsynced category and note edits (`pending*`) win over the server copy.
- The iCloud source is placed first and replaced on every sync, so its
  categories and notes win over the same trips in the saved snapshot
  (the merger keeps the first copy, [ADR-0013](./0013-journey-persistence.md)).
- The sync token and a compact copy of the trip records (no route
  polylines) are cached in `localStorage` per Apple user, cleared on sign-out
  and by "delete everything".
- The feature is off unless `VITE_CLOUDKIT_API_TOKEN` is set at build time;
  without it the app is exactly the file explorer. Builds on Vercel use the
  root base path; GitHub Pages keeps `/polestar-journey-log-explorer/`.

## Consequences

- No change to the iOS app or a backend; read-only by design.
- The `CD_` record layout is an Apple implementation detail of SwiftData,
  not a published schema. A model change in Polaren (or in SwiftData) can
  break the mapper; it reads every field defensively and is covered by
  unit tests with record doubles, but must be checked against a real account.
- The CloudKit schema has to be deployed to production in CloudKit Console
  and the API token must list each web origin (production and preview
  domains). The private database cannot be queried by ad-hoc indexes, which
  is why the zone-changes API is used rather than `performQuery`.
- Polaren stores no state of charge per trip, so SOC columns are empty for
  iCloud trips; merging an official export alongside fills them where the
  same trip appears in both (the export must come first for that).
- Trips deleted in Polaren after a sync remain in the browser's saved
  snapshot until the user deletes saved data.
- Section 9 of the architecture ("no network calls with user data") now has
  an explicit, opt-in exception: Apple's CloudKit endpoints, after sign-in.

## Alternatives considered

- **Server-to-server CloudKit keys on Vercel functions.** Server keys reach
  only the public database, not a user's private data.
- **Exporting trips from the app to a shared/public zone or our own API.**
  Needs an iOS release and a backend holding user location history; possible
  for a later version (with write-back and SOC), not for v1.
- **Sign in with Apple (OAuth) alone.** It proves identity but grants no
  access to iCloud data.
