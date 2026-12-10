# Toronto on Two Wheels

An interactive civic data dashboard built for **World Bicycle Day (June 3)** examining Bike Share ridership growth, ward parking disparities, live Bike Share station availability, and bicycle theft risk across the City of Toronto.

- **Live Demo:** [ruchir321.github.io/world-bicycle-day](https://ruchir321.github.io/world-bicycle-day/)
- **Portfolio Case Study:** [ruchir321.github.io/projects/world-bicycle-day](https://ruchir321.github.io/projects/world-bicycle-day/)

## Verified Snapshot Metrics (June 3, 2026)

| Metric | Verified Value | Source |
| --- | --- | --- |
| Bike Share annual trips (2025) | 7,800,000 | Toronto Parking Authority 2025 Review |
| Public bicycle racks and rings | 17,137 (16,830 active; 9 unmapped to ward) | City of Toronto Street Furniture CKAN |
| Downtown core share (Wards 10, 11, 13) | 61.0% (10,450 of 17,137) | Precomputed ward aggregation |
| Reported bicycle thefts (TPS snapshot) | 39,969 (2014-2025 full years + 105 in 2026 YTD + 59 pre-2014) | Toronto Police Service CKAN |
| Police recovery rate | 1.00% (401 recovered) | Toronto Police Service CKAN |
| Afternoon peak share (12 PM to 6 PM, hours 12-17) | 32.5% (12,985 thefts) | Toronto Police Service CKAN |
| Residential + Outside share | 68.1% (27,236 thefts: Outside 11,750, Apartment 9,818, House 5,668) | Toronto Police Service CKAN |
| Mapped 2024-2025 theft hotspots | 4,811 intersection-offset points | Toronto Police Service CKAN |
| Top 5 stolen named brands (cleaned codes) | Giant (3,189), Trek (2,949), Norco (1,761), CCM (1,363), Supercycle (1,285) | Normalized TPS `BIKE_MAKE` (16,564 unrecorded excluded) |

## Architecture and Pipeline

The site runs as a static single-page web application using vanilla JavaScript, Leaflet, and Chart.js (pinned versions with SHA-384 SRI hashes). Heavy municipal datasets are precomputed and minified in Python so the initial page loads quickly while live Bike Share availability loads asynchronously from the public GBFS feed.

- **Precomputation pipeline (`scripts/precompute.py`)**:
  - Fetches City Wards GeoJSON, TPS Bicycle Thefts, and Street Furniture Bicycle Parking from the Toronto Open Data CKAN API (with `--offline-rebuild` support for deterministic local rebuilds).
  - Performs pure-Python ray-casting point-in-polygon joins to map thefts to all 25 municipal wards and compute the Infrastructure Gap Score.
  - Normalizes legacy TPS make codes (`TR` + `TREK` -> `Trek`, `GI` + `GIANT` -> `Giant`, `NO` + `NORCO` -> `Norco`, `CC` + `CCM` -> `CCM`, `SU` + `SUPERCYCLE` -> `Supercycle`) and separates unrecorded make codes (`OT`, `OTHER`, `UK`, `UNKNOWN MAKE`).
  - Fits Holt's Linear Exponential Smoothing for 2026-2028 Bike Share ridership projections with an 80% confidence interval.
  - Detects 2014-2025 monthly theft anomalies via deseasonalized rolling 12-month z-scores (+/-2.0 sigma).
  - Splits municipal parking into a 401-byte `data/parking-aggregates.json` for instant rendering and a 429 KB `data/parking-points.json` loaded lazily when the user enables individual racks or zooms to street level.
- **Interactive Frontend**:
  - **Unified Toronto Cycling Explorer**: Toggle ward shading (Gap Score, Rack Count, Theft Density), live Bike Share GBFS stations (filterable by e-bikes, empty docks, or availability), 2024-2025 theft hotspots with a live hour-of-day scrubber (`00:00-23:00`) and premises filter, lazy-loaded public racks, and a synchronized Ward Inspector drawer.
  - **Explainable Naive Bayes Risk Calculator v2**: Computes Laplace-smoothed lift ratios across 17 named TPS divisions (excluding 128 NSA records), 4 hour buckets, and 7 premises types, displaying 3-factor lift bars and a one-click safer-option comparison.

## Project Structure

```text
world-bicycle-day/
├── index.html                    # Semantic single-page layout with pinned SRI CDN assets
├── css/
│   └── styles.css                # Responsive layout, WCAG AA palette, mobile nav, reduced motion
├── js/
│   ├── data.js                   # Snapshot loaders, lazy parking-points loader, live GBFS client
│   ├── charts.js                 # Chart.js visualizations and hatched 2026 YTD bar renderer
│   ├── maps.js                   # Unified ExplorerController, hour scrubber, Ward Inspector
│   ├── ml.js                     # Explainable Naive Bayes risk model and safer-option search
│   └── main.js                   # App coordinator, mobile nav toggle, calculator bindings
├── data/
│   ├── city-wards.geojson        # Minified 25-ward boundaries (5-decimal precision)
│   ├── ml-models.json            # Ridership forecast, 2014-2025 anomalies, ward gap scores
│   ├── parking-aggregates.json   # Compact ward and asset-type parking totals (401 B)
│   ├── parking-points.json       # Lazy-loaded compact [lon, lat, typeIdx, wardNum] array (429 KB)
│   ├── ridership-summary.json    # Annual Bike Share trips (2015-2025) with source links
│   └── thefts-summary.json       # Cleaned theft aggregates and compact 2024-2025 map points
├── scripts/
│   └── precompute.py             # Live CKAN + offline rebuild pipeline
└── README.md
```

## Running Locally

Serve the repository over HTTP (required for local `fetch()` requests):

```bash
python3 -m http.server 8000
```

Open [http://localhost:8000](http://localhost:8000) in your browser.

### Rebuilding Precomputed Data

Using `uv`:

```bash
# Offline rebuild and minification from existing local data/
uv run --with numpy python3 scripts/precompute.py --offline-rebuild --snapshot-date 2026-06-03

# Full live refresh from Toronto Open Data CKAN
uv run --with requests --with numpy --with statsmodels python3 scripts/precompute.py
```

## Licensing

All municipal datasets are published under the **Open Government Licence (Ontario)** and the **City of Toronto Open Data License**. This project is an independent civic dashboard and is unaffiliated with the City of Toronto, the Toronto Parking Authority, or the Toronto Police Service.
