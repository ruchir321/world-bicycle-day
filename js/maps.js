// Toronto Cycling Interactive Maps - Leaflet.js rendering module

let mapInstances = {};

function initMap(mapId, center = [43.6532, -79.3832], zoom = 12) {
  if (mapInstances[mapId]) {
    mapInstances[mapId].remove();
  }
  
  const map = L.map(mapId, {
    scrollWheelZoom: false // Prevent accidental zoom on page scroll
  }).setView(center, zoom);
  
  // Enable scroll zoom on map click
  map.on("click", () => {
    map.scrollWheelZoom.enable();
  });
  map.on("mouseout", () => {
    map.scrollWheelZoom.disable();
  });

  // Clean, minimalistic tiles (CartoDB Positron) - fits the City of Toronto theme perfectly
  L.tileLayer("https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png", {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
    subdomains: 'abcd',
    maxZoom: 20
  }).addTo(map);

  mapInstances[mapId] = map;
  return map;
}

// 1. Act 2: Bike Share Stations Map (Live from GBFS)
async function renderBikeShareMap(mapId, stations) {
  const map = initMap(mapId, [43.6532, -79.3832], 12);
  
  // Create a marker cluster group for stations
  const markers = L.markerClusterGroup({
    showCoverageOnHover: false,
    maxClusterRadius: 40
  });

  // Try to fetch live status to show real-time bike counts
  let stationStatusMap = {};
  try {
    const res = await fetch("https://tor.publicbikesystem.net/ube/gbfs/v1/en/station_status");
    if (res.ok) {
      const json = await res.json();
      json.data.stations.forEach(s => {
        stationStatusMap[s.station_id] = {
          bikes: s.num_bikes_available,
          docks: s.num_docks_available,
          ebikes: s.num_ebikes_available || 0
        };
      });
    }
  } catch (err) {
    console.warn("Could not fetch live station status:", err);
  }

  stations.forEach(station => {
    const lat = parseFloat(station.lat || station.latitude);
    const lon = parseFloat(station.lon || station.longitude || station.lng);
    if (isNaN(lat) || isNaN(lon)) return;

    const status = stationStatusMap[station.station_id] || {
      bikes: "N/A",
      docks: "N/A",
      ebikes: "N/A"
    };

    const capacity = station.capacity || 20;
    
    // Choose marker color based on availability (Green > 5, Yellow 1-5, Red 0)
    let markerColor = "#00a651"; // Green
    if (status.bikes === 0) markerColor = "#d63031"; // Red
    else if (status.bikes !== "N/A" && status.bikes <= 5) markerColor = "#f5a623"; // Yellow

    const customMarker = L.divIcon({
      className: "custom-bike-marker",
      html: `<div style="background-color: ${markerColor}; width: 12px; height: 12px; border-radius: 50%; border: 2px solid white; box-shadow: 0 0 4px rgba(0,0,0,0.3);"></div>`,
      iconSize: [12, 12]
    });

    const popupContent = `
      <div style="font-family: 'Inter', sans-serif; min-width: 180px;">
        <h4 style="margin: 0 0 6px 0; font-family: 'Space Grotesk', sans-serif; font-size: 14px; color: #1a3a5c;">${station.name}</h4>
        <p style="margin: 0 0 4px 0; font-size: 12px;"><b>Total Capacity</b>: ${capacity} docks</p>
        <hr style="margin: 6px 0; border: none; border-top: 1px solid #eee;">
        <div style="display: flex; justify-content: space-between; font-size: 12px; margin-bottom: 2px;">
          <span>🚲 Available Bikes:</span>
          <span style="font-weight: bold; color: ${status.bikes === 0 ? '#d63031' : '#2e7d32'}">${status.bikes}</span>
        </div>
        <div style="display: flex; justify-content: space-between; font-size: 12px; margin-bottom: 2px;">
          <span>⚡ Available E-Bikes:</span>
          <span style="font-weight: bold; color: #0288d1">${status.ebikes}</span>
        </div>
        <div style="display: flex; justify-content: space-between; font-size: 12px;">
          <span>🔓 Empty Docks:</span>
          <span style="font-weight: bold; color: #555;">${status.docks}</span>
        </div>
      </div>
    `;

    const marker = L.marker([lat, lon], { icon: customMarker }).bindPopup(popupContent);
    markers.addLayer(marker);
  });

  map.addLayer(markers);
}

// 2. Act 3: Bike Parking Map
// Implements the high-performance strategy: Ward boundaries at low zoom, details at high zoom (>= 14)
async function renderBikeParkingMap(mapId, parkingData, wardScores) {
  const map = initMap(mapId, [43.6532, -79.3832], 12);
  
  // Load the local copy of the Ward Boundaries GeoJSON to bypass browser CORS
  let wardsGeoJSON = null;
  try {
    const res = await fetch("data/city-wards.geojson");
    if (res.ok) {
      wardsGeoJSON = await res.json();
    }
  } catch (err) {
    console.error("Could not fetch ward boundaries for parking map:", err);
  }

  // Create layer groups for toggling
  const wardLayerGroup = L.layerGroup().addTo(map);
  const detailMarkerGroup = L.markerClusterGroup({
    showCoverageOnHover: false,
    maxClusterRadius: 50,
    disableClusteringAtZoom: 16
  });

  // Pre-process individual parking points
  parkingData.raw.forEach(p => {
    let lat, lon;
    if (p.geometry) {
      try {
        const geom = typeof p.geometry === "string" ? JSON.parse(p.geometry) : p.geometry;
        if (geom && geom.coordinates) {
          lon = geom.coordinates[0];
          lat = geom.coordinates[1];
        }
      } catch (e) {}
    }
    
    if (lat && lon) {
      const type = p.ASSETTYPE || "Parking Spot";
      const status = p.STATUS || "Existing";
      
      const customMarker = L.divIcon({
        className: "custom-parking-marker",
        html: `<div style="background-color: #1a3a5c; width: 8px; height: 8px; border-radius: 50%; border: 1px solid white;"></div>`,
        iconSize: [8, 8]
      });

      const marker = L.marker([lat, lon], { icon: customMarker }).bindPopup(`
        <div style="font-family: 'Inter', sans-serif;">
          <h4 style="margin: 0 0 4px 0; font-size: 13px; color: #1a3a5c;">${type} Parking</h4>
          <p style="margin: 0; font-size: 11px;"><b>Street:</b> ${p.ADDRESSNUMBERTEXT || ""} ${p.ADDRESSSTREET || "Toronto"}</p>
          <p style="margin: 2px 0 0 0; font-size: 11px;"><b>Status:</b> ${status}</p>
          <p style="margin: 2px 0 0 0; font-size: 11px;"><b>Ward:</b> ${p.WARD || "N/A"}</p>
        </div>
      `);
      detailMarkerGroup.addLayer(marker);
    }
  });

  // Render ward polygons if we have the boundaries GeoJSON
  if (wardsGeoJSON) {
    // Map parking counts per ward code
    const counts = parkingData.byWard || {};
    
    // Find max count to normalize choropleth coloring
    const maxCount = Math.max(...Object.values(counts));

    // Color function based on density
    function getWardColor(count) {
      return count > 1500 ? "#004d1c" :
             count > 1000 ? "#00802f" :
             count > 500  ? "#00b341" :
             count > 200  ? "#33cc66" :
             count > 50   ? "#80ffaa" :
                            "#e6ffec";
    }

    L.geoJSON(wardsGeoJSON, {
      style: function(feature) {
        const code = feature.properties.AREA_SHORT_CODE;
        const count = counts[code] || 0;
        return {
          fillColor: getWardColor(count),
          weight: 1.5,
          opacity: 1,
          color: "#fff",
          fillOpacity: 0.65
        };
      },
      onEachFeature: function(feature, layer) {
        const code = feature.properties.AREA_SHORT_CODE;
        const name = feature.properties.AREA_NAME;
        const count = counts[code] || 0;
        const score = wardScores ? (wardScores.find(w => w.ward_code === code)?.gap_score || "N/A") : "N/A";
        
        layer.bindTooltip(`
          <div style="font-family: 'Inter', sans-serif; font-size: 12px; padding: 2px;">
            <b>${name} (Ward ${code})</b><br>
            🚲 Racks: ${count.toLocaleString()}<br>
            🔒 Infrastructure Score: ${score}
          </div>
        `, { sticky: true });
      }
    }).addTo(wardLayerGroup);
  }

  // Handle zoom changes to toggle between ward view and detailed markers
  function handleZoomToggle() {
    const currentZoom = map.getZoom();
    if (currentZoom >= 14) {
      if (map.hasLayer(wardLayerGroup)) {
        map.removeLayer(wardLayerGroup);
      }
      if (!map.hasLayer(detailMarkerGroup)) {
        map.addLayer(detailMarkerGroup);
      }
    } else {
      if (!map.hasLayer(wardLayerGroup)) {
        map.addLayer(wardLayerGroup);
      }
      if (map.hasLayer(detailMarkerGroup)) {
        map.removeLayer(detailMarkerGroup);
      }
    }
  }

  map.on("zoomend", handleZoomToggle);
  handleZoomToggle(); // Init state

  // Add control toggle in corner
  const controls = {
    "Ward Summary": wardLayerGroup,
    "Individual Racks": detailMarkerGroup
  };
  L.control.layers(null, controls, { collapsed: false, position: "topright" }).addTo(map);
}

// 3. Act 4: Theft Hotspots Map (Only showing thefts from 2024-2025 for performance)
function renderTheftMap(mapId, theftsData) {
  const map = initMap(mapId, [43.6532, -79.3832], 12);
  
  const markers = L.markerClusterGroup({
    showCoverageOnHover: false,
    maxClusterRadius: 50,
    iconCreateFunction: function(cluster) {
      const childCount = cluster.getChildCount();
      let c = ' theft-cluster-small';
      if (childCount > 100) {
        c = ' theft-cluster-large';
      } else if (childCount > 20) {
        c = ' theft-cluster-medium';
      }

      return new L.DivIcon({ 
        html: `<div><span>${childCount}</span></div>`, 
        className: 'marker-cluster' + c, 
        iconSize: new L.Point(40, 40) 
      });
    }
  });

  // Use pre-filtered mapPoints (2024-2025) to optimize loading speed
  const currentThefts = theftsData.mapPoints || [];

  currentThefts.forEach(t => {
    const lat = parseFloat(t.LAT_WGS84);
    const lon = parseFloat(t.LONG_WGS84);
    if (isNaN(lat) || isNaN(lon) || lat === 0 || lon === 0) return;

    const brand = t.BIKE_MAKE || "Unknown";
    const premises = t.PREMISES_TYPE || "Unknown";
    const hour = t.OCC_HOUR || "Unknown";
    const status = t.STATUS || "Stolen";

    const customMarker = L.divIcon({
      className: "custom-theft-marker",
      html: `<div style="background-color: #d63031; width: 8px; height: 8px; border-radius: 50%; border: 1px solid white;"></div>`,
      iconSize: [8, 8]
    });

    const popupContent = `
      <div style="font-family: 'Inter', sans-serif; font-size: 12px; min-width: 150px;">
        <h4 style="margin: 0 0 4px 0; font-family: 'Space Grotesk', sans-serif; font-size: 13px; color: #d63031;">Bicycle Theft</h4>
        <p style="margin: 0 0 2px 0;"><b>Make:</b> ${brand.toUpperCase()}</p>
        <p style="margin: 0 0 2px 0;"><b>Premises:</b> ${premises}</p>
        <p style="margin: 0 0 2px 0;"><b>Time:</b> ${hour}:00h</p>
        <p style="margin: 0 0 2px 0;"><b>Status:</b> <span style="color: ${status === 'RECOVERED' ? 'green' : 'red'}; font-weight: bold;">${status}</span></p>
        <div style="margin-top: 6px; font-size: 9px; color: #777; border-top: 1px solid #eee; padding-top: 4px;">
          *Location offset to nearest intersection per TPS policy.
        </div>
      </div>
    `;

    const marker = L.marker([lat, lon], { icon: customMarker }).bindPopup(popupContent);
    markers.addLayer(marker);
  });

  map.addLayer(markers);
}
