# World Bicycle Day × Toronto Open Data — Research Notes

> **Date**: June 3, 2026 — **World Bicycle Day** 🚲  
> **Goal**: Build an interactive storytelling website using Toronto Open Data to celebrate cycling in Toronto.

---

## 1. World Bicycle Day — Context

| Detail | Info |
|---|---|
| **Date** | June 3 (annually since 2018) |
| **Declared by** | UN General Assembly, Resolution A/RES/72/272, April 2018 |
| **Champion** | Professor Leszek Sibilski (Polish-American sociologist) |
| **Co-sponsors** | Turkmenistan + 56 countries |
| **First observance** | June 3, 2018 |

### UN Pillars for WBD
- **Sustainability & Environment** — zero-emission transport
- **Health & Well-being** — prevents heart disease, diabetes, obesity
- **Development & Accessibility** — affordable mobility for all
- **Social Inclusion & Peace** — symbol of equality
- **Infrastructure Advocacy** — safer streets, better bike infrastructure

---

## 2. City of Toronto — Cycling Landscape

### 2a. Toronto.ca Cycling Hub
**Source**: [Cycling in Toronto](https://www.toronto.ca/services-payments/streets-parking-transportation/cycling-in-toronto/)

Key sections on the City portal:
- **Cycling Network Map** — interactive map of all bike infrastructure
- **Cycling Network Plan** — 2025-2027 Implementation Program (adopted June 26, 2024)
  - Commits to **100 km of new/upgraded bikeways** + **40 km of renewal projects**
  - Three pillars: **Connect** gaps, **Grow** into new areas, **Renew** existing routes
- **Cycling Safety, Education & Theft Prevention**
- **Cycling & the Law**
- **Cycling Data, Events & Programs** — surveys, datasets, Bike Month
- **Bicycle Parking** — indoor stations, locking rings
- **Cycling & Transit** — TTC/GO integration

### 2b. Bike Month (June 2026)
- Month-long celebration throughout June
- **Bike to Work Day** — June 4, 2026 (group commute to Nathan Phillips Square)
- Community rides, webinars, engagement stations
- Partners: **Cycle Toronto** (cycleto.ca), **bikemonth.ca**

### 2c. 2025 Toronto Cycling Year in Review
- Published at: [2025 Cycling Year in Review PDF](https://www.toronto.ca/wp-content/uploads/2026/03/96e8-2025-Toronto-Cycling-Year-in-Review-FINAL.pdf)
- Covers new/upgraded bikeways, bike parking, Bike Share statistics

### 2d. Bike Share Toronto — Key 2025 Stats
| Metric | Value |
|---|---|
| **Total rides (2025)** | 7.8 million (record) |
| **YoY growth** | +10% vs 2024 |
| **Unique riders** | 373,000 (+40%) |
| **First-time riders** | 231,000 (+39%) |
| **E-bike trips** | 1.51 million |
| **E-bike usage ratio** | 2.5× more than pedal bikes |
| **New stations (2025)** | 180 (largest single-year expansion) |
| **Total system** | 6,850 bikes, 625+ stations, 12,000 docking points |
| **Coverage** | All 25 Toronto wards |
| **Revenue** | $17.1 million (+15% vs plan) |
| **Monthly record** | 1M+ rides in a single month (first ever) |
| **CAGR since 2016** | 29% |
| **New bike lanes (2025)** | 13.1 km (down from 26.7 km in 2024 due to provincial changes) |

---

## 3. Toronto Open Data — Bicycle Datasets Inventory

### 🟢 ACTIVE & HIGH-VALUE DATASETS

#### 3a. Bicycle Thefts (Toronto Police Service)
| Field | Detail |
|---|---|
| **Dataset ID** | `bicycle-thefts` |
| **Records** | **39,969** occurrences since 2014 |
| **Refresh** | Annually |
| **Formats** | CSV, GeoJSON, SHP, GPKG |
| **CKAN Datastore** | ✅ Queryable via API |
| **Resource ID** | `34e4206d-549e-4957-a0da-093d703a1c62` |

**Schema highlights**:
- `OCC_DATE`, `OCC_YEAR`, `OCC_MONTH`, `OCC_DOW`, `OCC_HOUR` — full temporal breakdown
- `DIVISION` — police division
- `LOCATION_TYPE`, `PREMISES_TYPE` — where thefts happen
- `BIKE_MAKE`, `BIKE_MODEL`, `BIKE_TYPE`, `BIKE_SPEED`, `BIKE_COLOUR`, `BIKE_COST`
- `STATUS` — STOLEN / RECOVERED
- `LAT_WGS84`, `LONG_WGS84` — geolocation

> [!TIP]
> **Story angle**: "Where are bikes most stolen? What time of day? Which brands are targeted? What's the recovery rate?"

---

#### 3b. Street Furniture — Bicycle Parking (Locking Rings)
| Field | Detail |
|---|---|
| **Dataset ID** | `street-furniture-bicycle-parking` |
| **Records** | **17,137** parking racks/rings |
| **Refresh** | Daily |
| **Formats** | CSV, GeoJSON, SHP, GPKG |
| **CKAN Datastore** | ✅ Queryable |
| **Resource ID** | `e0700d94-0c4d-4058-9354-a4b397c0b249` |

**Schema highlights**:
- `ADDRESSSTREET`, `WARD`, `BIA`
- `ASSETTYPE` — Rack, Ring
- `STATUS` — Existing, Temporarily Removed
- `geometry` — Point coordinates

> [!TIP]
> **Story angle**: "Are there enough bike parking spots near transit? Which wards have the most/least infrastructure?"

---

#### 3c. Bike Share Toronto (Real-time Station Data)
| Field | Detail |
|---|---|
| **Dataset ID** | `bike-share-toronto` |
| **Formats** | JSON (GBFS feed) |
| **Refresh** | Real-time |
| **System size** | 6,850 bikes, 625 stations, 12,000 docks |

**Resources**:
- `bike-share-json` — station data
- `bike-share-gbfs` — General Bikeshare Feed Specification
- GBFS documentation → [github.com/NABSA/gbfs](https://github.com/NABSA/gbfs)

> [!TIP]
> **Story angle**: "See where Bike Share stations are and their current availability. How has coverage expanded across all 25 wards?"

---

#### 3d. Bike Share Toronto Ridership Data (Historical)
| Field | Detail |
|---|---|
| **Dataset ID** | `bike-share-toronto-ridership-data` |
| **Records** | Millions of anonymized trips (2014–2026) |
| **Refresh** | Monthly |
| **Formats** | ZIP (monthly CSV) per year |

**Trip-level fields**: Trip ID, Duration, Start/End Station, Start/End Time, Bike ID, User Type

**Available years**: 2014-2015 (XLSX), 2016 (XLSX), 2017-2026 (ZIP)

> [!IMPORTANT]
> These files are **very large** (100-300MB per year ZIP). For the website, we should use pre-aggregated summaries or sample data rather than loading raw trip files.

> [!TIP]
> **Story angle**: "How has ridership grown year over year? Visualize the explosive growth from ~300K trips to 7.8M."

---

#### 3e. Bicycle Parking — Indoor Bike Stations
| Field | Detail |
|---|---|
| **Dataset ID** | `bicycle-parking-bike-stations-indoor` |
| **Records** | **5** indoor bike stations |
| **Refresh** | Daily |
| **Formats** | CSV, GeoJSON, SHP, GPKG |

---

#### 3f. Cycling Network (Map Data)
| Field | Detail |
|---|---|
| **Dataset ID** | `cycling-network` (found in CKAN search) |
| **Content** | Cycle tracks, bicycle lanes, contra-flow lanes, multi-use trails, shared connections |
| **Formats** | GeoJSON, SHP, CSV, GPKG |

---

### 🟡 SUPPLEMENTARY DATASETS

| Dataset | ID | Records | Notes |
|---|---|---|---|
| **Bicycle Shops** | `bicycle-shops` | 98 | ⚠️ Retired (2019) but data still available |
| **Bicycle Counts** (legacy) | `bicycle-counts` | N/A | ⚠️ Retired — replaced by Traffic Counts - Cycling |
| **Traffic Counts - Cycling** | (found in search) | Various | Permanent counters + multi-modal intersection counts |
| **E-Bike Survey Results** | `e-bike-survey-response-results` | 1 file | 2013 survey — useful for historical context |
| **Bloor Street Bike Lanes Feedback** | `bloor-street-bike-lanes-feedback-survey` | 14,078 responses | Landmark pilot project evaluation |
| **Toronto Dashboard Key Indicators** | `toronto-s-dashboard-key-indicators` | 8,797 | City-wide KPIs (includes cycling metrics) |

---

## 4. Recommended Website Architecture — Civic Journalism Approach

### Narrative Arc: "Toronto on Two Wheels"

The website should tell a data-driven story in 5 acts, framed as a civic journalism piece for World Bicycle Day:

---

### 🎬 Act 1: "Why We Ride" — The Opening
- World Bicycle Day context (UN, June 3, 2026)
- Toronto's cycling identity — fastest growing mode of transport
- Hero stats: 7.8M Bike Share trips, 17,137 parking spots, 100 km new bikeways planned
- Animated hero section with cycling imagery

### 📊 Act 2: "The Boom" — Bike Share Growth Dashboard
- **Interactive chart**: Ridership growth 2014 → 2025 (300K → 7.8M)
- **Key milestones**: First 1M-month, all 25 wards covered, e-bike revolution
- **Station map**: Where Bike Share stations are (GBFS data)
- Revenue and expansion stats

### 🗺️ Act 3: "The Network" — Infrastructure Story
- **Map visualization**: Cycling network (cycle tracks, bike lanes, trails)
- **Parking density**: 17,137 bike parking racks by ward
- Cycling Network Plan 2025-2027 commitments
- Gap analysis: Which areas still lack infrastructure?

### 🔒 Act 4: "The Dark Side" — Bicycle Theft Analysis
- **Interactive dashboard** pulling from the 39,969-record theft dataset
  - Thefts by year, month, day of week, hour
  - Top stolen bike brands and types
  - Recovery rate analysis
  - Hotspot map (geospatial)
  - Where thefts happen (premises type breakdown)
- Theft prevention tips from City of Toronto

### 📋 Act 5: "The Road Ahead" — Summary & Call to Action
- Summary report card for Toronto cycling
- What the data tells us about gaps and needs
- Links to Bike Month 2026 events
- Call to action: ride today, lock smart, advocate for infrastructure
- Link to Toronto Open Data portal

---

### Technical Data Strategy

| Data Source | Approach |
|---|---|
| **Bicycle Thefts** | Query CKAN Datastore API directly (39K records manageable with pagination/aggregation) |
| **Bicycle Parking** | Query CKAN Datastore API (17K records with geo) |
| **Bike Share Stations** | Fetch GBFS JSON feed |
| **Bike Share Ridership Growth** | Use pre-compiled summary stats (too large for raw) |
| **Cycling Network** | Use GeoJSON for map overlay |

> [!IMPORTANT]
> All datasets are from **Toronto Open Data (open.toronto.ca)** via the CKAN API. The website should include proper attribution: "Data source: City of Toronto Open Data Portal" with links.

---

## 5. External Links Reviewed

| Source | URL | Content |
|---|---|---|
| City of Toronto — Cycling Hub | [toronto.ca/cycling](https://www.toronto.ca/services-payments/streets-parking-transportation/cycling-in-toronto/) | Main cycling portal with 9 sub-sections |
| Cycling Network Plan | [toronto.ca/cycling-network-plan](https://www.toronto.ca/services-payments/streets-parking-transportation/cycling-in-toronto/cycle-track-projects/cycling-network-plan/) | 2025-2027 program details, maps, council decisions |
| Bike Month | [bikemonth.ca](https://bikemonth.ca) | June 2026 events calendar |
| Cycle Toronto | [cycleto.ca](https://www.cycleto.ca) | Advocacy org, Bike to Work Day (June 4) |
| Toronto Open Data | [open.toronto.ca](https://open.toronto.ca) | 24+ bicycle-related datasets |
| 2025 Year in Review | [PDF](https://www.toronto.ca/wp-content/uploads/2026/03/96e8-2025-Toronto-Cycling-Year-in-Review-FINAL.pdf) | Official summary of 2025 cycling achievements |
| TPS Bicycle Thefts Dashboard | [data.torontopolice.on.ca](https://data.torontopolice.on.ca/pages/c78364ab031747359fa8afb78febdd3d) | Police dashboard for bicycle thefts |
| GBFS Spec | [github.com/NABSA/gbfs](https://github.com/NABSA/gbfs) | Bike share data standard documentation |
