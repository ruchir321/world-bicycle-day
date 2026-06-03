// Toronto Open Data Local Loading Module (Bypasses CORS restrictions)

const BIKE_SHARE_GBFS_URL = "https://tor.publicbikesystem.net/ube/gbfs/v1/en/station_information";

// Cache object to prevent duplicate fetches
const DataCache = {
  thefts: null,
  parking: null,
  gbfs: null,
  ridership: null,
  mlModels: null
};

// Fetch historical Bike Share ridership summary (local JSON)
async function getRidershipSummary() {
  if (DataCache.ridership) return DataCache.ridership;
  try {
    const response = await fetch("data/ridership-summary.json");
    if (!response.ok) throw new Error("Failed to load ridership summary");
    DataCache.ridership = await response.json();
    return DataCache.ridership;
  } catch (error) {
    console.error("Error reading ridership-summary.json:", error);
    // Return hardcoded fallback in case file load fails
    return [
      { "year": 2015, "trips": 665000 },
      { "year": 2016, "trips": 830000 },
      { "year": 2017, "trips": 1500000 },
      { "year": 2018, "trips": 1920000 },
      { "year": 2019, "trips": 2440000 },
      { "year": 2020, "trips": 2900000 },
      { "year": 2021, "trips": 3575000 },
      { "year": 2022, "trips": 4600000 },
      { "year": 2023, "trips": 5700000 },
      { "year": 2024, "trips": 6900000 },
      { "year": 2025, "trips": 7800000 }
    ];
  }
}

// Fetch precomputed ML models and metadata (local JSON)
async function getMLModels() {
  if (DataCache.mlModels) return DataCache.mlModels;
  try {
    const response = await fetch("data/ml-models.json");
    if (!response.ok) throw new Error("Failed to load ML models");
    DataCache.mlModels = await response.json();
    return DataCache.mlModels;
  } catch (error) {
    console.error("Error loading ml-models.json:", error);
    return null;
  }
}

// Fetch live Bike Share stations from GBFS feed (with CORS fallback)
async function getBikeShareStations() {
  if (DataCache.gbfs) return DataCache.gbfs;
  try {
    const response = await fetch(BIKE_SHARE_GBFS_URL);
    if (!response.ok) throw new Error(`GBFS HTTP error! status: ${response.status}`);
    const json = await response.json();
    DataCache.gbfs = json.data.stations;
    return DataCache.gbfs;
  } catch (error) {
    console.warn("Failed to fetch live Bike Share GBFS feed, falling back to simulated station coordinates:", error);
    // Fallback: Return central stations for visual mapping
    return [
      { "station_id": "7000", "name": "Fort York Blvd / Garrison Rd", "lat": 43.63983, "lon": -79.40108, "capacity": 35 },
      { "station_id": "7001", "name": "Wellesley St E / Yonge St", "lat": 43.66542, "lon": -79.38246, "capacity": 23 },
      { "station_id": "7002", "name": "Union Station", "lat": 43.64564, "lon": -79.38032, "capacity": 50 },
      { "station_id": "7003", "name": "Queens Quay W / Lower Simcoe St", "lat": 43.63912, "lon": -79.38268, "capacity": 40 },
      { "station_id": "7004", "name": "Nathan Phillips Square (Bay St)", "lat": 43.65326, "lon": -79.38245, "capacity": 30 },
      { "station_id": "7005", "name": "University Ave / College St", "lat": 43.65964, "lon": -79.39023, "capacity": 25 },
      { "station_id": "7006", "name": "Spadina Ave / Bloor St W", "lat": 43.66723, "lon": -79.40428, "capacity": 19 },
      { "station_id": "7007", "name": "Bathurst St / Dundas St W", "lat": 43.65287, "lon": -79.40612, "capacity": 15 },
      { "station_id": "7008", "name": "Broadview Ave / Danforth Ave", "lat": 43.67754, "lon": -79.35824, "capacity": 21 }
    ];
  }
}

// Fetch pre-compiled bicycle thefts statistics
async function getBicycleThefts() {
  if (DataCache.thefts) return DataCache.thefts;
  try {
    const response = await fetch("data/thefts-summary.json");
    if (!response.ok) throw new Error("Failed to load thefts summary");
    DataCache.thefts = await response.json();
    return DataCache.thefts;
  } catch (error) {
    console.error("Error reading thefts-summary.json:", error);
    throw error;
  }
}

// Fetch pre-compiled bicycle parking statistics
async function getBicycleParking() {
  if (DataCache.parking) return DataCache.parking;
  try {
    const response = await fetch("data/parking-summary.json");
    if (!response.ok) throw new Error("Failed to load parking summary");
    DataCache.parking = await response.json();
    return DataCache.parking;
  } catch (error) {
    console.error("Error reading parking-summary.json:", error);
    throw error;
  }
}
