# Toronto on Two Wheels 🚲

An interactive, data-driven civic journalism website created for **World Bicycle Day (June 3)** to explore cycling trends, ridership growth, infrastructure gaps, and theft risks in the City of Toronto.

The project is built entirely on public data from the **City of Toronto Open Data Portal** and the **Toronto Police Service**. It is designed for both the general biking community and data enthusiasts who want to scrutinize the source datasets.

---

## Live Demo & Architecture

The application is a single-page web app with zero framework dependencies or build steps, enabling fast loading times and clean execution.

- **Frontend Core**: Semantic HTML5, CSS3 Custom Properties, Vanilla JavaScript (ES6)
- **Data Visualizations**: [Chart.js](https://www.chartjs.org/) via CDN (for trends, hourly, and premises breakdowns)
- **Interactive Maps**: [Leaflet.js](https://leafletjs.com/) via CDN (for Bike Share stations, parking spots, and theft hotspots)
- **Geospatial Processing**: A custom ray-casting Point-in-Polygon (PIP) engine written in pure Python to map theft coordinates to municipal wards without third-party GIS library dependencies.
- **Machine Learning Layer**:
  - *Ridership Forecasting*: Holt's Linear Exponential Smoothing (`statsmodels` / numpy) projecting Bike Share rides.
  - *Theft Risk Engine*: Client-side Naive Bayes classifier computing conditional risk frequencies dynamically.
  - *Anomaly Detection*: A rolling $z$-score threshold filter ($\pm 2\sigma$) flagging historically anomalous theft months.

---

## Project Structure

```
world-bicycle-day/
├── index.html                  # Single-page HTML shell
├── css/
│   └── styles.css              # Custom responsive stylesheet & design tokens
├── js/
│   ├── main.js                 # App coordinator, scroll animations, calculator setup
│   ├── data.js                 # CKAN API fetching & client-side aggregations
│   ├── charts.js               # Chart.js visualization configurations
│   ├── maps.js                 # Leaflet layer setups (GBFS, clustered thefts, ward densities)
│   ├── ml.js                   # Naive Bayes relative risk model
│   └── sources.js              # Reference citation registry
├── data/
│   ├── ridership-summary.json  # Precompiled Bike Share annual totals (2015-2025)
│   └── ml-models.json          # Precomputed ML outputs & geocoded ward aggregations
├── scripts/
│   ├── precompute.py           # Python pipeline to fetch, geocode, and fit ML models
│   └── inspect_wards.py        # Small debugging script for ward GeoJSON properties
├── plan.md                     # Initial research findings & design specifications
└── README.md                   # This document
```

---

## Setup & Running Locally

The app loads datasets live from Toronto Open Data. To bypass browser CORS limits when loading local JSON files, run the app using a local web server.

### 1. Launch the Web Server
No dependencies required. Simply use Python's built-in HTTP server:

```bash
# In the project root directory
python3 -m http.server 8000
```

Then visit [http://localhost:8000](http://localhost:8000) in your web browser.

### 2. (Optional) Re-run ML Precomputation
If you want to pull fresh data from the CKAN API, geocode all theft occurrences to current municipal wards, and fit the ridership forecasting model, re-run the precomputation pipeline:

Using `uv` (fast, isolated package manager):
```bash
# Installs dependencies in an ephemeral venv and runs the script
uv run --with requests --with numpy --with statsmodels python scripts/precompute.py
```

---

## Data Provenance & Methodology

Every metric on the website is verifiable.

| Metric | Source | Resource ID / Feed URL |
|---|---|---|
| **Bicycle Thefts** | Toronto Police Service | CKAN ID: `34e4206d-549e-4957-a0da-093d703a1c62` |
| **Bicycle Parking** | Transportation Services | CKAN ID: `e0700d94-0c4d-4058-9354-a4b397c0b249` |
| **Bike Share Stations** | Toronto Parking Authority | Feed: `https://tor.publicbikesystem.net/ube/gbfs/v1/en/station_information` |
| **Bike Share Availability** | Toronto Parking Authority | Feed: `https://tor.publicbikesystem.net/ube/gbfs/v1/en/station_status` |
| **Municipal Wards** | City Clerk's Office | CKAN ID: `5e7a8234-f805-43ac-820f-03d7c360b588` |
| **Ridership Totals** | Toronto Parking Authority | Sourced from 2025 Year in Review & TPA Business Summaries |

### Key Aggregations & Formulas
1. **Infrastructure Score**:
   $$\text{Gap Score} = \text{Normalized}\left(\frac{\text{Thefts in Ward}}{\text{Parking Racks in Ward}}\right)$$
   A positive score indicates high security relative to incident rates, while negative scores identify capital upgrade priorities.
2. **Naive Bayes Relative Risk**:
   $$P(\text{Theft} \mid \text{Division}, \text{Hour}, \text{Premises}) \propto P(\text{Division} \mid \text{Theft}) \times P(\text{Hour} \mid \text{Theft}) \times P(\text{Premises} \mid \text{Theft})$$
   We normalize this product relative to the average incident likelihood to output a 1-10 relative risk indicator.

---

## Open Government Licensing
All datasets are published under the **Open Government Licence – Ontario** or the **City of Toronto Open Data License**.
This project is an independent civic information dashboard and does not represent the official opinions of the City of Toronto, the Toronto Parking Authority, or the Toronto Police Service.
