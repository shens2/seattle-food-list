# Raw Google Exports (Local Only)

Drop your Google Maps / Takeout export files in this folder when ready. Everything in this directory (except this README) is ignored by Git so personal location data is never committed.

## Supported Files (Once Exported)
- `Timeline.json` (Android) or `location-history.json` (iOS) — exported directly from your phone's Google Maps Timeline settings
- `Saved/*.csv` — from Google Takeout (`Saved` lists)
- `MyActivity.json` — from Google Takeout (`My Activity → Maps`, optional candidate pool)
- `Maps (your places)/*.json` — from Google Takeout (starred places / reviews, optional)

Once your files are here, we'll run an import/dedupe script to filter to **Greater Seattle** and merge your picks with your hand-curated restaurants and boba shops.
