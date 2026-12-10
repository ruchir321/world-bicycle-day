// Toronto Open Data loading module (precomputed snapshots + live Bike Share GBFS)

const BIKE_SHARE_INFO_URL = "https://tor.publicbikesystem.net/ube/gbfs/v1/en/station_information";
const BIKE_SHARE_STATUS_URL = "https://tor.publicbikesystem.net/ube/gbfs/v1/en/station_status";

const DataCache = {
  thefts: null,
  parkingAggregates: null,
  parkingPoints: null,
  parkingPointsPromise: null,
  wardsGeoJSON: null,
  gbfs: null,
  ridership: null,
  mlModels: null
};

const FALLBACK_STATIONS = [
  { station_id: "7000", name: "Fort York Blvd / Garrison Rd", lat: 43.63983, lon: -79.40108, capacity: 35, bikes: null, ebikes: null, docks: null },
  { station_id: "7001", name: "Wellesley St E / Yonge St", lat: 43.66542, lon: -79.38246, capacity: 23, bikes: null, ebikes: null, docks: null },
  { station_id: "7002", name: "Union Station", lat: 43.64564, lon: -79.38032, capacity: 50, bikes: null, ebikes: null, docks: null },
  { station_id: "7003", name: "Queens Quay W / Lower Simcoe St", lat: 43.63912, lon: -79.38268, capacity: 40, bikes: null, ebikes: null, docks: null },
  { station_id: "7004", name: "Nathan Phillips Square (Bay St)", lat: 43.65326, lon: -79.38245, capacity: 30, bikes: null, ebikes: null, docks: null },
  { station_id: "7005", name: "University Ave / College St", lat: 43.65964, lon: -79.39023, capacity: 25, bikes: null, ebikes: null, docks: null },
  { station_id: "7006", name: "Spadina Ave / Bloor St W", lat: 43.66723, lon: -79.40428, capacity: 19, bikes: null, ebikes: null, docks: null },
  { station_id: "7007", name: "Bathurst St / Dundas St W", lat: 43.65287, lon: -79.40612, capacity: 15, bikes: null, ebikes: null, docks: null },
  { station_id: "7008", name: "Broadview Ave / Danforth Ave", lat: 43.67754, lon: -79.35824, capacity: 21, bikes: null, ebikes: null, docks: null }
];

function formatSnapshotDate(isoDate) {
  if (!isoDate || typeof isoDate !== "string") return "June 3, 2026";
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10) - 1;
  const day = parseInt(parts[2], 10);
  if (isNaN(year) || isNaN(month) || isNaN(day)) return isoDate;
  const dateObj = new Date(Date.UTC(year, month, day));
  return dateObj.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC"
  });
}

async function getRidershipSummary() {
  if (DataCache.ridership) return DataCache.ridership;
  try {
    const response = await fetch("data/ridership-summary.json");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    DataCache.ridership = await response.json();
    return DataCache.ridership;
  } catch (error) {
    console.error("Error reading ridership-summary.json:", error);
    return [
      { year: 2015, trips: 665000 },
      { year: 2016, trips: 830000 },
      { year: 2017, trips: 1500000 },
      { year: 2018, trips: 1920000 },
      { year: 2019, trips: 2440000 },
      { year: 2020, trips: 2900000 },
      { year: 2021, trips: 3575000 },
      { year: 2022, trips: 4600000 },
      { year: 2023, trips: 5700000 },
      { year: 2024, trips: 6900000 },
      { year: 2025, trips: 7800000 }
    ];
  }
}

async function getMLModels() {
  if (DataCache.mlModels) return DataCache.mlModels;
  try {
    const response = await fetch("data/ml-models.json");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    DataCache.mlModels = await response.json();
    return DataCache.mlModels;
  } catch (error) {
    console.error("Error loading ml-models.json:", error);
    return null;
  }
}

async function getBicycleParkingAggregates() {
  if (DataCache.parkingAggregates) return DataCache.parkingAggregates;
  const response = await fetch("data/parking-aggregates.json");
  if (!response.ok) throw new Error(`Failed to load parking-aggregates.json (${response.status})`);
  DataCache.parkingAggregates = await response.json();
  return DataCache.parkingAggregates;
}

// Lazy-loaded only when the user enables individual racks or zooms into rack level
async function getBicycleParkingPoints() {
  if (DataCache.parkingPoints) return DataCache.parkingPoints;
  if (DataCache.parkingPointsPromise) return DataCache.parkingPointsPromise;

  DataCache.parkingPointsPromise = fetch("data/parking-points.json")
    .then(response => {
      if (!response.ok) throw new Error(`Failed to load parking-points.json (${response.status})`);
      return response.json();
    })
    .then(data => {
      DataCache.parkingPoints = data;
      return data;
    })
    .catch(error => {
      DataCache.parkingPointsPromise = null;
      throw error;
    });

  return DataCache.parkingPointsPromise;
}

async function getCityWardsGeoJSON() {
  if (DataCache.wardsGeoJSON) return DataCache.wardsGeoJSON;
  const response = await fetch("data/city-wards.geojson");
  if (!response.ok) throw new Error(`Failed to load city-wards.geojson (${response.status})`);
  DataCache.wardsGeoJSON = await response.json();
  return DataCache.wardsGeoJSON;
}

async function getBicycleThefts() {
  if (DataCache.thefts) return DataCache.thefts;
  const response = await fetch("data/thefts-summary.json");
  if (!response.ok) throw new Error(`Failed to load thefts-summary.json (${response.status})`);
  DataCache.thefts = await response.json();
  return DataCache.thefts;
}

// Fetch live Bike Share station locations and real-time availability from GBFS
async function getBikeShareLive() {
  if (DataCache.gbfs) return DataCache.gbfs;
  try {
    const [infoRes, statusRes] = await Promise.all([
      fetch(BIKE_SHARE_INFO_URL),
      fetch(BIKE_SHARE_STATUS_URL)
    ]);
    if (!infoRes.ok) throw new Error(`GBFS info HTTP ${infoRes.status}`);

    const infoJson = await infoRes.json();
    const statusMap = {};
    if (statusRes.ok) {
      const statusJson = await statusRes.json();
      const statusStations = (statusJson.data && statusJson.data.stations) || [];
      statusStations.forEach(s => {
        statusMap[s.station_id] = {
          bikes: typeof s.num_bikes_available === "number" ? s.num_bikes_available : 0,
          docks: typeof s.num_docks_available === "number" ? s.num_docks_available : 0,
          ebikes: typeof s.num_ebikes_available === "number" ? s.num_ebikes_available : 0
        };
      });
    }

    const rawStations = (infoJson.data && infoJson.data.stations) || [];
    const merged = rawStations
      .map(s => {
        const lat = parseFloat(s.lat);
        const lon = parseFloat(s.lon);
        if (isNaN(lat) || isNaN(lon)) return null;
        const st = statusMap[s.station_id] || { bikes: null, docks: null, ebikes: null };
        return {
          station_id: s.station_id,
          name: s.name || "Bike Share Station",
          lat,
          lon,
          capacity: s.capacity || 0,
          bikes: st.bikes,
          docks: st.docks,
          ebikes: st.ebikes
        };
      })
      .filter(Boolean);

    DataCache.gbfs = {
      stations: merged,
      isLive: true,
      fetchedAt: new Date()
    };
    return DataCache.gbfs;
  } catch (error) {
    console.warn("Live Bike Share GBFS feed unavailable; using fallback central stations.", error);
    DataCache.gbfs = {
      stations: FALLBACK_STATIONS,
      isLive: false,
      fetchedAt: null
    };
    return DataCache.gbfs;
  }
}
