// Unified Interactive Toronto Cycling Explorer (Leaflet.js)

const ExplorerController = (() => {
  let map = null;
  let choroplethLayer = null;
  let bikeShareCluster = null;
  let theftCluster = null;
  let parkingCluster = null;

  let state = {
    choroplethMode: "gap", // "gap" | "parking" | "thefts" | "off"
    showBikeShare: true,
    bikeShareFilter: "all", // "all" | "ebikes" | "docks" | "available"
    showThefts: true,
    theftAllHours: true,
    theftHour: 17,
    theftPremises: "all",
    showParkingRacks: false,
    parkingLoaded: false,
    selectedWardCode: "10"
  };

  let dataRef = {
    wardsGeoJSON: null,
    wardMetricsByCode: {},
    parkingAggregates: null,
    theftsData: null,
    bikeShare: null
  };

  let wardLayerByCode = {};

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function setLocalLoading(visible, message = "Loading map layer...") {
    const el = document.getElementById("explorer-local-loader");
    const msgEl = document.getElementById("explorer-loader-text");
    if (!el) return;
    if (msgEl && message) msgEl.textContent = message;
    el.hidden = !visible;
  }

  function formatHourRange(hour) {
    const h = parseInt(hour, 10);
    const pad = n => String(n).padStart(2, "0");
    return `${pad(h)}:00 - ${pad(h)}:59`;
  }

  function formatHour12(hour) {
    const h = parseInt(hour, 10);
    if (h === 0) return "12:00 AM";
    if (h === 12) return "12:00 PM";
    return h > 12 ? `${h - 12}:00 PM` : `${h}:00 AM`;
  }

  function getChoroplethColor(mode, metrics) {
    if (!metrics) return "#cbd5e1";
    if (mode === "gap") {
      const s = metrics.gap_score;
      if (s === null || s === undefined) return "#cbd5e1";
      if (s <= -2.0) return "#991b1b";
      if (s < 0) return "#dc2626";
      if (s < 2.0) return "#f59e0b";
      if (s < 4.0) return "#4ade80";
      return "#007036";
    }
    if (mode === "parking") {
      const c = metrics.parking || 0;
      if (c > 2000) return "#004d24";
      if (c > 1000) return "#007036";
      if (c > 400) return "#16a34a";
      if (c > 100) return "#4ade80";
      if (c > 20) return "#bbf7d0";
      return "#f1f5f9";
    }
    if (mode === "thefts") {
      const t = metrics.thefts || 0;
      if (t > 5000) return "#7f1d1d";
      if (t > 2000) return "#b91c1c";
      if (t > 1000) return "#ef4444";
      if (t > 500) return "#fb923c";
      if (t > 250) return "#fde68a";
      return "#fef9c3";
    }
    return "transparent";
  }

  function renderChoropleth() {
    if (!map || !dataRef.wardsGeoJSON) return;

    if (choroplethLayer) {
      map.removeLayer(choroplethLayer);
      choroplethLayer = null;
    }
    wardLayerByCode = {};

    if (state.choroplethMode === "off") {
      updateLegend();
      return;
    }

    choroplethLayer = L.geoJSON(dataRef.wardsGeoJSON, {
      style: feature => {
        const code = feature.properties.AREA_SHORT_CODE;
        const metrics = dataRef.wardMetricsByCode[code];
        const isSelected = code === state.selectedWardCode;
        return {
          fillColor: getChoroplethColor(state.choroplethMode, metrics),
          weight: isSelected ? 3 : 1.25,
          opacity: 1,
          color: isSelected ? "#0d1b2a" : "#ffffff",
          fillOpacity: isSelected ? 0.72 : 0.56
        };
      },
      onEachFeature: (feature, layer) => {
        const code = feature.properties.AREA_SHORT_CODE;
        const name = feature.properties.AREA_NAME;
        const metrics = dataRef.wardMetricsByCode[code] || {};
        const scoreVal = metrics.gap_score ?? "N/A";
        const theftsVal = (metrics.thefts ?? 0).toLocaleString();
        const racksVal = (metrics.parking ?? 0).toLocaleString();

        wardLayerByCode[code] = layer;

        layer.bindTooltip(
          `<div class="map-tooltip">
            <strong>Ward ${escapeHtml(code)}: ${escapeHtml(name)}</strong><br>
            Thefts: ${theftsVal} &middot; Racks: ${racksVal}<br>
            Gap Score: ${escapeHtml(scoreVal)}
          </div>`,
          { sticky: true }
        );

        layer.on("click", () => {
          selectWard(code, false);
        });
      }
    }).addTo(map);

    choroplethLayer.bringToBack();
    updateLegend();
  }

  function renderBikeShareLayer() {
    if (!map) return;
    if (bikeShareCluster) {
      map.removeLayer(bikeShareCluster);
      bikeShareCluster = null;
    }

    const readout = document.getElementById("explorer-bikeshare-count");
    if (!state.showBikeShare || !dataRef.bikeShare) {
      if (readout) readout.textContent = "Layer hidden";
      updateLegend();
      return;
    }

    const stations = dataRef.bikeShare.stations || [];
    const filtered = stations.filter(s => {
      if (state.bikeShareFilter === "ebikes") return (s.ebikes ?? 0) > 0;
      if (state.bikeShareFilter === "docks") return (s.docks ?? 0) > 0;
      if (state.bikeShareFilter === "available") return (s.bikes ?? 0) >= 5;
      return true;
    });

    bikeShareCluster = L.markerClusterGroup({
      showCoverageOnHover: false,
      maxClusterRadius: 42
    });

    filtered.forEach(station => {
      let markerColor = "#007036";
      if (station.bikes === 0) markerColor = "#b91c1c";
      else if (station.bikes !== null && station.bikes <= 5) markerColor = "#d97706";

      const icon = L.divIcon({
        className: "custom-bike-marker",
        html: `<span class="marker-dot-bike" style="background-color:${markerColor};"></span>`,
        iconSize: [12, 12]
      });

      const bikesText = station.bikes ?? "N/A";
      const ebikesText = station.ebikes ?? "N/A";
      const docksText = station.docks ?? "N/A";

      const popup = `
        <div class="map-popup">
          <h4>${escapeHtml(station.name)}</h4>
          <p class="map-popup-sub">Capacity: ${escapeHtml(station.capacity)} docks</p>
          <div class="map-popup-row"><span>Available Bikes</span><strong>${escapeHtml(bikesText)}</strong></div>
          <div class="map-popup-row"><span>Available E-Bikes</span><strong>${escapeHtml(ebikesText)}</strong></div>
          <div class="map-popup-row"><span>Empty Docks</span><strong>${escapeHtml(docksText)}</strong></div>
        </div>
      `;

      bikeShareCluster.addLayer(L.marker([station.lat, station.lon], { icon }).bindPopup(popup));
    });

    map.addLayer(bikeShareCluster);
    if (readout) {
      const liveTag = dataRef.bikeShare.isLive ? "Live GBFS" : "Fallback";
      readout.textContent = `${filtered.length.toLocaleString()} of ${stations.length.toLocaleString()} stations (${liveTag})`;
    }
    updateLegend();
  }

  function renderTheftHotspotsLayer() {
    if (!map) return;
    if (theftCluster) {
      map.removeLayer(theftCluster);
      theftCluster = null;
    }

    const readout = document.getElementById("explorer-theft-count");
    const points = (dataRef.theftsData && dataRef.theftsData.mapPoints) || [];

    if (!state.showThefts) {
      if (readout) readout.textContent = "Layer hidden";
      updateLegend();
      return;
    }

    const filtered = points.filter(pt => {
      // Compact array format: [lon, lat, hour, premises, brand, recovered, year]
      const hour = pt[2];
      const premises = pt[3];
      if (!state.theftAllHours && hour !== state.theftHour) return false;
      if (state.theftPremises !== "all" && premises !== state.theftPremises) return false;
      return true;
    });

    theftCluster = L.markerClusterGroup({
      showCoverageOnHover: false,
      maxClusterRadius: 48,
      chunkedLoading: true,
      iconCreateFunction: cluster => {
        const count = cluster.getChildCount();
        let cls = " theft-cluster-small";
        if (count > 100) cls = " theft-cluster-large";
        else if (count > 20) cls = " theft-cluster-medium";
        return new L.DivIcon({
          html: `<div><span>${count}</span></div>`,
          className: "marker-cluster" + cls,
          iconSize: new L.Point(40, 40)
        });
      }
    });

    const markers = [];
    for (let i = 0; i < filtered.length; i++) {
      const [lon, lat, hour, premises, brand, recovered, year] = filtered[i];
      if (!lat || !lon) continue;

      const icon = L.divIcon({
        className: "custom-theft-marker",
        html: `<span class="marker-dot-theft"></span>`,
        iconSize: [8, 8]
      });

      const statusText = recovered === 1 ? "RECOVERED" : "STOLEN";
      const statusClass = recovered === 1 ? "status-recovered" : "status-stolen";
      const timeLabel = hour >= 0 ? formatHour12(hour) : "Unknown";

      const popup = `
        <div class="map-popup">
          <h4 class="popup-title-theft">Bicycle Theft (${escapeHtml(year)})</h4>
          <div class="map-popup-row"><span>Make</span><strong>${escapeHtml(brand)}</strong></div>
          <div class="map-popup-row"><span>Premises</span><strong>${escapeHtml(premises)}</strong></div>
          <div class="map-popup-row"><span>Time</span><strong>${escapeHtml(timeLabel)}</strong></div>
          <div class="map-popup-row"><span>Status</span><strong class="${statusClass}">${statusText}</strong></div>
          <p class="map-popup-note">Offset to nearest intersection per TPS privacy policy.</p>
        </div>
      `;

      markers.push(L.marker([lat, lon], { icon }).bindPopup(popup));
    }

    theftCluster.addLayers(markers);
    map.addLayer(theftCluster);

    if (readout) {
      const hourDesc = state.theftAllHours ? "all hours" : formatHourRange(state.theftHour);
      const premDesc = state.theftPremises === "all" ? "all premises" : state.theftPremises;
      readout.textContent = `Showing ${filtered.length.toLocaleString()} of ${points.length.toLocaleString()} thefts (${hourDesc}, ${premDesc})`;
    }
    updateLegend();
  }

  async function ensureParkingPointsLayer() {
    if (!map) return;
    const statusEl = document.getElementById("explorer-parking-status");

    if (!state.showParkingRacks) {
      if (parkingCluster && map.hasLayer(parkingCluster)) {
        map.removeLayer(parkingCluster);
      }
      if (statusEl) {
        statusEl.textContent = state.parkingLoaded
          ? "17,137 racks loaded (layer hidden)"
          : "Lazy-loaded on toggle or zoom >= 15 (429 KB)";
      }
      updateLegend();
      return;
    }

    if (parkingCluster) {
      if (!map.hasLayer(parkingCluster)) map.addLayer(parkingCluster);
      if (statusEl) statusEl.textContent = "Showing 17,137 municipal racks/rings";
      updateLegend();
      return;
    }

    setLocalLoading(true, "Lazy-loading 17,137 bike parking locations...");
    if (statusEl) statusEl.textContent = "Loading 17,137 rack coordinates...";

    try {
      const payload = await getBicycleParkingPoints();
      const typeNames = payload.typeNames || [];
      const points = payload.points || [];

      parkingCluster = L.markerClusterGroup({
        showCoverageOnHover: false,
        maxClusterRadius: 50,
        disableClusteringAtZoom: 17,
        chunkedLoading: true
      });

      const markers = [];
      for (let i = 0; i < points.length; i++) {
        const [lon, lat, typeIdx, wardNum] = points[i];
        const typeLabel = typeNames[typeIdx] || "Unspecified";
        const wardLabel = wardNum > 0 ? `Ward ${String(wardNum).padStart(2, "0")}` : "Unmapped";

        const icon = L.divIcon({
          className: "custom-parking-marker",
          html: `<span class="marker-dot-parking"></span>`,
          iconSize: [8, 8]
        });

        const popup = `
          <div class="map-popup">
            <h4>Public Bike ${escapeHtml(typeLabel)}</h4>
            <div class="map-popup-row"><span>Asset Type</span><strong>${escapeHtml(typeLabel)}</strong></div>
            <div class="map-popup-row"><span>Ward</span><strong>${escapeHtml(wardLabel)}</strong></div>
          </div>
        `;
        markers.push(L.marker([lat, lon], { icon }).bindPopup(popup));
      }

      parkingCluster.addLayers(markers);
      state.parkingLoaded = true;

      if (state.showParkingRacks) {
        map.addLayer(parkingCluster);
        if (statusEl) statusEl.textContent = `Showing ${points.length.toLocaleString()} municipal racks/rings`;
      }
    } catch (error) {
      console.error("Failed to lazy-load parking points:", error);
      if (statusEl) statusEl.textContent = "Could not load rack points. Try again.";
      const toggle = document.getElementById("layer-parking-racks");
      if (toggle) toggle.checked = false;
      state.showParkingRacks = false;
    } finally {
      setLocalLoading(false);
      updateLegend();
    }
  }

  function updateWardInspector(wardCode) {
    const metrics = dataRef.wardMetricsByCode[wardCode];
    if (!metrics) return;

    const titleEl = document.getElementById("inspector-ward-title");
    const theftsEl = document.getElementById("inspector-ward-thefts");
    const racksEl = document.getElementById("inspector-ward-racks");
    const ratioEl = document.getElementById("inspector-ward-ratio");
    const gapEl = document.getElementById("inspector-ward-gap");
    const badgeEl = document.getElementById("inspector-ward-badge");
    const selectEl = document.getElementById("inspector-ward-select");

    if (selectEl && selectEl.value !== wardCode) {
      selectEl.value = wardCode;
    }
    if (titleEl) titleEl.textContent = `Ward ${metrics.ward_code}: ${metrics.ward_name}`;
    if (theftsEl) theftsEl.textContent = (metrics.thefts ?? 0).toLocaleString();
    if (racksEl) racksEl.textContent = (metrics.parking ?? 0).toLocaleString();
    if (ratioEl) {
      ratioEl.textContent =
        metrics.parking === 0
          ? `${metrics.thefts} (0 racks)`
          : `${metrics.thefts_per_parking} thefts/rack`;
    }

    const score = metrics.gap_score ?? "N/A";
    if (gapEl) {
      gapEl.textContent = typeof score === "number" ? score.toFixed(2) : String(score);
      gapEl.className = "inspector-metric-val " + (typeof score === "number" && score < 0 ? "val-danger" : "val-success");
    }

    if (badgeEl) {
      if (typeof score === "number" && score < 0) {
        badgeEl.textContent = "Capital Priority (Underserved)";
        badgeEl.className = "badge badge-danger";
      } else if (typeof score === "number" && score < 3.0) {
        badgeEl.textContent = "Moderate Supply";
        badgeEl.className = "badge badge-amber";
      } else {
        badgeEl.textContent = "Well-Served Core/Inner Ward";
        badgeEl.className = "badge badge-success";
      }
    }
  }

  function selectWard(wardCode, zoomToWard = false) {
    state.selectedWardCode = wardCode;
    updateWardInspector(wardCode);
    renderChoropleth();

    if (zoomToWard && map && wardLayerByCode[wardCode]) {
      const bounds = wardLayerByCode[wardCode].getBounds();
      if (bounds && bounds.isValid()) {
        map.fitBounds(bounds, { padding: [30, 30], maxZoom: 14 });
      }
    }
  }

  function updateLegend() {
    const legendEl = document.getElementById("explorer-legend");
    if (!legendEl) return;

    const parts = [];
    if (state.choroplethMode === "gap") {
      parts.push(`<span class="legend-item"><span class="legend-swatch" style="background:#991b1b;"></span>Gap &le; -2 (Severe)</span>`);
      parts.push(`<span class="legend-item"><span class="legend-swatch" style="background:#dc2626;"></span>Gap &lt; 0 (Deficit)</span>`);
      parts.push(`<span class="legend-item"><span class="legend-swatch" style="background:#f59e0b;"></span>0 to 2</span>`);
      parts.push(`<span class="legend-item"><span class="legend-swatch" style="background:#007036;"></span>Gap &ge; 4 (Well-Served)</span>`);
    } else if (state.choroplethMode === "parking") {
      parts.push(`<span class="legend-item"><span class="legend-swatch" style="background:#f1f5f9;"></span>&le; 20 racks</span>`);
      parts.push(`<span class="legend-item"><span class="legend-swatch" style="background:#4ade80;"></span>101-400</span>`);
      parts.push(`<span class="legend-item"><span class="legend-swatch" style="background:#007036;"></span>1,001-2,000</span>`);
      parts.push(`<span class="legend-item"><span class="legend-swatch" style="background:#004d24;"></span>2,000+ racks</span>`);
    } else if (state.choroplethMode === "thefts") {
      parts.push(`<span class="legend-item"><span class="legend-swatch" style="background:#fef9c3;"></span>&le; 250 thefts</span>`);
      parts.push(`<span class="legend-item"><span class="legend-swatch" style="background:#fb923c;"></span>501-1,000</span>`);
      parts.push(`<span class="legend-item"><span class="legend-swatch" style="background:#b91c1c;"></span>2,001-5,000</span>`);
      parts.push(`<span class="legend-item"><span class="legend-swatch" style="background:#7f1d1d;"></span>5,000+ thefts</span>`);
    }

    if (state.showBikeShare) {
      parts.push(`<span class="legend-item"><span class="legend-dot" style="background:#007036;"></span>Bike Share (&ge;6 bikes)</span>`);
      parts.push(`<span class="legend-item"><span class="legend-dot" style="background:#d97706;"></span>1-5 bikes</span>`);
    }
    if (state.showThefts) {
      parts.push(`<span class="legend-item"><span class="legend-dot" style="background:#b91c1c;"></span>2024-2025 Theft</span>`);
    }
    if (state.showParkingRacks) {
      parts.push(`<span class="legend-item"><span class="legend-dot" style="background:#1a3a5c;"></span>Public Rack/Ring</span>`);
    }

    legendEl.innerHTML = parts.join("");
  }

  function bindControls() {
    // Choropleth segmented buttons
    const modeButtons = document.querySelectorAll("[data-choropleth-mode]");
    modeButtons.forEach(btn => {
      btn.addEventListener("click", () => {
        state.choroplethMode = btn.getAttribute("data-choropleth-mode");
        modeButtons.forEach(b => {
          const active = b === btn;
          b.classList.toggle("is-active", active);
          b.setAttribute("aria-pressed", String(active));
        });
        renderChoropleth();
      });
    });

    // Bike Share layer toggle + sub-filter
    const bsToggle = document.getElementById("layer-bikeshare");
    const bsFilter = document.getElementById("bikeshare-filter");
    if (bsToggle) {
      bsToggle.addEventListener("change", () => {
        state.showBikeShare = bsToggle.checked;
        if (bsFilter) bsFilter.disabled = !state.showBikeShare;
        renderBikeShareLayer();
      });
    }
    if (bsFilter) {
      bsFilter.addEventListener("change", () => {
        state.bikeShareFilter = bsFilter.value;
        if (!state.showBikeShare && bsToggle) {
          state.showBikeShare = true;
          bsToggle.checked = true;
        }
        renderBikeShareLayer();
      });
    }

    // Theft layer toggle + Hour-of-Day Scrubber + Premises Filter
    const theftToggle = document.getElementById("layer-thefts");
    const allHoursCheck = document.getElementById("theft-hour-all");
    const hourSlider = document.getElementById("theft-hour-slider");
    const hourOutput = document.getElementById("theft-hour-readout");
    const premisesSelect = document.getElementById("theft-premises-filter");

    function syncHourReadout() {
      if (!hourOutput) return;
      hourOutput.textContent = state.theftAllHours
        ? "All Hours (00:00 - 23:59)"
        : formatHourRange(state.theftHour);
    }

    if (theftToggle) {
      theftToggle.addEventListener("change", () => {
        state.showThefts = theftToggle.checked;
        renderTheftHotspotsLayer();
      });
    }

    if (allHoursCheck) {
      allHoursCheck.addEventListener("change", () => {
        state.theftAllHours = allHoursCheck.checked;
        syncHourReadout();
        renderTheftHotspotsLayer();
      });
    }

    if (hourSlider) {
      hourSlider.addEventListener("input", () => {
        state.theftHour = parseInt(hourSlider.value, 10);
        state.theftAllHours = false;
        if (allHoursCheck) allHoursCheck.checked = false;
        if (!state.showThefts && theftToggle) {
          state.showThefts = true;
          theftToggle.checked = true;
        }
        syncHourReadout();
        renderTheftHotspotsLayer();
      });
    }

    if (premisesSelect) {
      premisesSelect.addEventListener("change", () => {
        state.theftPremises = premisesSelect.value;
        if (!state.showThefts && theftToggle) {
          state.showThefts = true;
          theftToggle.checked = true;
        }
        renderTheftHotspotsLayer();
      });
    }

    // Parking Racks lazy-load toggle
    const parkingToggle = document.getElementById("layer-parking-racks");
    if (parkingToggle) {
      parkingToggle.addEventListener("change", () => {
        state.showParkingRacks = parkingToggle.checked;
        ensureParkingPointsLayer();
      });
    }

    // Synchronized Ward Inspector dropdown + zoom button
    const wardSelect = document.getElementById("inspector-ward-select");
    if (wardSelect) {
      wardSelect.addEventListener("change", () => {
        selectWard(wardSelect.value, false);
      });
    }

    const zoomWardBtn = document.getElementById("inspector-zoom-ward");
    if (zoomWardBtn) {
      zoomWardBtn.addEventListener("click", () => {
        selectWard(state.selectedWardCode, true);
      });
    }

    // Reset view button
    const resetBtn = document.getElementById("explorer-reset-view");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        if (map) map.setView([43.6532, -79.3832], 12);
      });
    }

    syncHourReadout();
  }

  function applyPreset(presetName) {
    const modeButtons = document.querySelectorAll("[data-choropleth-mode]");
    const bsToggle = document.getElementById("layer-bikeshare");
    const bsFilter = document.getElementById("bikeshare-filter");
    const theftToggle = document.getElementById("layer-thefts");
    const parkingToggle = document.getElementById("layer-parking-racks");

    function setMode(mode) {
      state.choroplethMode = mode;
      modeButtons.forEach(b => {
        const active = b.getAttribute("data-choropleth-mode") === mode;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-pressed", String(active));
      });
      renderChoropleth();
    }

    if (presetName === "bikeshare") {
      setMode("off");
      state.showBikeShare = true;
      state.showThefts = false;
      state.showParkingRacks = false;
      if (bsToggle) bsToggle.checked = true;
      if (bsFilter) bsFilter.disabled = false;
      if (theftToggle) theftToggle.checked = false;
      if (parkingToggle) parkingToggle.checked = false;
      renderBikeShareLayer();
      renderTheftHotspotsLayer();
      ensureParkingPointsLayer();
    } else if (presetName === "parking") {
      setMode("parking");
      state.showBikeShare = false;
      state.showThefts = false;
      state.showParkingRacks = true;
      if (bsToggle) bsToggle.checked = false;
      if (bsFilter) bsFilter.disabled = true;
      if (theftToggle) theftToggle.checked = false;
      if (parkingToggle) parkingToggle.checked = true;
      renderBikeShareLayer();
      renderTheftHotspotsLayer();
      ensureParkingPointsLayer();
    } else if (presetName === "thefts") {
      setMode("thefts");
      state.showBikeShare = false;
      state.showThefts = true;
      state.showParkingRacks = false;
      if (bsToggle) bsToggle.checked = false;
      if (bsFilter) bsFilter.disabled = true;
      if (theftToggle) theftToggle.checked = true;
      if (parkingToggle) parkingToggle.checked = false;
      renderBikeShareLayer();
      renderTheftHotspotsLayer();
      ensureParkingPointsLayer();
    }

    const section = document.getElementById("explorer");
    if (section) {
      section.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  async function init({ wardsGeoJSON, infrastructureGap, parkingAggregates, theftsData, bikeShare }) {
    dataRef.wardsGeoJSON = wardsGeoJSON;
    dataRef.parkingAggregates = parkingAggregates;
    dataRef.theftsData = theftsData;
    dataRef.bikeShare = bikeShare;

    dataRef.wardMetricsByCode = {};
    (infrastructureGap || []).forEach(w => {
      dataRef.wardMetricsByCode[w.ward_code] = w;
    });

    // Populate ward dropdown sorted by ward number
    const wardSelect = document.getElementById("inspector-ward-select");
    if (wardSelect) {
      const sorted = [...(infrastructureGap || [])].sort((a, b) =>
        a.ward_code.localeCompare(b.ward_code)
      );
      wardSelect.innerHTML = "";
      sorted.forEach(w => {
        const opt = new Option(`Ward ${w.ward_code}: ${w.ward_name}`, w.ward_code);
        if (w.ward_code === state.selectedWardCode) opt.selected = true;
        wardSelect.add(opt);
      });
    }

    // Populate premises filter
    const premisesSelect = document.getElementById("theft-premises-filter");
    if (premisesSelect && theftsData && theftsData.byPremises) {
      premisesSelect.innerHTML = '<option value="all">All Premises (4,811)</option>';
      Object.keys(theftsData.byPremises)
        .sort()
        .forEach(p => {
          premisesSelect.add(new Option(p, p));
        });
    }

    if (map) {
      map.remove();
    }

    map = L.map("toronto-explorer-map", {
      scrollWheelZoom: false
    }).setView([43.6532, -79.3832], 12);

    map.on("click", () => map.scrollWheelZoom.enable());
    map.on("mouseout", () => map.scrollWheelZoom.disable());

    L.tileLayer("https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png", {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions" target="_blank" rel="noopener noreferrer">CARTO</a>',
      subdomains: "abcd",
      maxZoom: 20
    }).addTo(map);

    // Automatically lazy-load individual racks when zooming in closely in parking choropleth mode
    map.on("zoomend", () => {
      if (map.getZoom() >= 15 && state.choroplethMode === "parking" && !state.showParkingRacks) {
        state.showParkingRacks = true;
        const toggle = document.getElementById("layer-parking-racks");
        if (toggle) toggle.checked = true;
        ensureParkingPointsLayer();
      }
    });

    bindControls();
    updateWardInspector(state.selectedWardCode);
    renderChoropleth();
    renderBikeShareLayer();
    renderTheftHotspotsLayer();
    ensureParkingPointsLayer();
  }

  function updateBikeShareData(bikeShare) {
    dataRef.bikeShare = bikeShare;
    renderBikeShareLayer();
  }

  return {
    init,
    updateBikeShareData,
    selectWard,
    applyPreset
  };
})();
