// Main Application Coordinator: Instant Aggregate Render, Explorer Sync, and Explainable Risk Calculator v2

const DIVISION_LABELS = {
  D11: "D11: High Park / Junction",
  D12: "D12: York-Weston",
  D13: "D13: St. Clair / Wychwood",
  D14: "D14: Downtown West / Trinity Bellwoods",
  D22: "D22: Lakeshore / Etobicoke",
  D23: "D23: Rexdale / North Etobicoke",
  D31: "D31: Downsview / York University",
  D32: "D32: Willowdale / North York",
  D33: "D33: Don Mills",
  D41: "D41: Golden Mile / Scarborough",
  D42: "D42: Malvern / North Scarborough",
  D43: "D43: Guildwood / South Scarborough",
  D51: "D51: Downtown East / Regent Park",
  D52: "D52: Bay Street Corridor / University",
  D53: "D53: Midtown / Yonge-Eglinton",
  D54: "D54: East York",
  D55: "D55: The Beaches / Leslieville"
};

document.addEventListener("DOMContentLoaded", async () => {
  setupMobileNav();
  setupPresetButtons();

  try {
    // Phase 1: Load tiny aggregates immediately (<10 KB total) + thefts summary (246 KB)
    const [ridershipData, mlModels, parkingAgg, theftsData] = await Promise.all([
      getRidershipSummary(),
      getMLModels(),
      getBicycleParkingAggregates(),
      getBicycleThefts()
    ]);

    const snapshotDateLabel = formatSnapshotDate(
      (theftsData && theftsData.snapshotDate) ||
        (mlModels && mlModels.snapshotDate) ||
        (parkingAgg && parkingAgg.snapshotDate)
    );

    // Update Hero KPIs & Snapshot Dates immediately (no blocking overlay)
    setText("hero-bikeshare-count", "7.8M");
    setText("hero-parking-count", parkingAgg.totalCount.toLocaleString());
    setText("hero-thefts-count", theftsData.totalCount.toLocaleString());
    setText("data-snapshot-date", snapshotDateLabel);
    setText("sources-snapshot-date", snapshotDateLabel);

    // Act 2: Ridership Forecast Chart
    renderRidershipChart(
      "ridership-growth-chart",
      ridershipData,
      mlModels && mlModels.ridership_forecast ? mlModels.ridership_forecast : []
    );

    // Act 3: Infrastructure Charts & Summary Cards
    const gapData = mlModels && mlModels.infrastructure_gap ? mlModels.infrastructure_gap : [];
    renderParkingBarChart("parking-ward-chart", parkingAgg.byWard, gapData);
    renderParkingDonutChart("parking-type-chart", parkingAgg.byType);

    if (gapData.length > 0) {
      renderGapChart("infra-gap-chart", gapData);

      const sortedByParking = [...gapData].sort((a, b) => b.parking - a.parking);
      const maxWard = sortedByParking[0];
      const minWard = sortedByParking[sortedByParking.length - 1];

      setText("infra-stat-total", parkingAgg.totalCount.toLocaleString());
      setText("infra-stat-max-ward", `Ward ${maxWard.ward_code} (${maxWard.ward_name})`);
      setText("infra-stat-max-val", `${maxWard.parking.toLocaleString()} racks`);
      setText("infra-stat-min-ward", `Ward ${minWard.ward_code} (${minWard.ward_name})`);
      setText("infra-stat-min-val", `${minWard.parking.toLocaleString()} racks`);
    }

    // Act 4: Theft Charts & Stats
    renderTheftYearChart("theft-year-chart", theftsData.byYear);
    renderTheftHourChart("theft-hour-chart", theftsData.byHour);
    renderTheftPremisesChart("theft-premises-chart", theftsData.byPremises);
    renderTheftBrandChart("theft-brand-chart", theftsData.topBrands);

    setText("theft-stat-recovery-rate", `${theftsData.recoveryRate.toFixed(2)}%`);
    setText("theft-stat-recovered-count", theftsData.recoveredCount.toLocaleString());
    setText("theft-stat-stolen-count", theftsData.totalCount.toLocaleString());
    setText("theft-unrecorded-brands", (theftsData.unrecordedBrandCount || 0).toLocaleString());
    setText("theft-mapped-count", (theftsData.mapPoints || []).length.toLocaleString());

    // Render 2014-2025 anomaly table
    if (mlModels && mlModels.theft_anomalies) {
      renderAnomalyTable(mlModels.theft_anomalies);
    }

    // Initialize Explainable Naive Bayes Risk Calculator v2
    initRiskCalculator(theftsData);

    // Sources & Methodology counts
    setText("meta-thefts-count", theftsData.totalCount.toLocaleString());
    setText("meta-parking-count", parkingAgg.totalCount.toLocaleString());

    // Phase 2: Load Ward GeoJSON & boot Unified Interactive Explorer
    const wardsGeoJSON = await getCityWardsGeoJSON();
    await ExplorerController.init({
      wardsGeoJSON,
      infrastructureGap: gapData,
      parkingAggregates: parkingAgg,
      theftsData,
      bikeShare: null
    });

    // Phase 3: Load Live Bike Share GBFS asynchronously without blocking charts/map
    const liveStatusEl = document.getElementById("gbfs-live-status");
    const bikeShare = await getBikeShareLive();
    ExplorerController.updateBikeShareData(bikeShare);

    setText("meta-stations-count", bikeShare.stations.length.toLocaleString());
    if (liveStatusEl) {
      if (bikeShare.isLive && bikeShare.fetchedAt) {
        const t = bikeShare.fetchedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        liveStatusEl.textContent = `Live GBFS (${bikeShare.stations.length} stations, ${t}) | Open Data snapshot: ${snapshotDateLabel}`;
      } else {
        liveStatusEl.textContent = `GBFS Fallback (${bikeShare.stations.length} stations) | Open Data snapshot: ${snapshotDateLabel}`;
      }
    }
  } catch (error) {
    console.error("Error initializing Toronto Cycling dashboard:", error);
    const liveStatusEl = document.getElementById("gbfs-live-status");
    if (liveStatusEl) {
      liveStatusEl.textContent = `Data load error: ${error.message}`;
    }
  }
});

function setText(id, value) {
  const el = document.getElementById(id);
  if (el) el.textContent = value;
}

function setupMobileNav() {
  const toggleBtn = document.getElementById("nav-toggle");
  const nav = document.getElementById("primary-nav");
  if (!toggleBtn || !nav) return;

  function setMenuOpen(isOpen) {
    nav.classList.toggle("is-open", isOpen);
    toggleBtn.setAttribute("aria-expanded", String(isOpen));
  }

  toggleBtn.addEventListener("click", () => {
    const currentlyOpen = nav.classList.contains("is-open");
    setMenuOpen(!currentlyOpen);
  });

  nav.querySelectorAll("a").forEach(link => {
    link.addEventListener("click", () => {
      if (window.innerWidth < 768) {
        setMenuOpen(false);
      }
    });
  });

  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && nav.classList.contains("is-open")) {
      setMenuOpen(false);
      toggleBtn.focus();
    }
  });
}

function setupPresetButtons() {
  document.querySelectorAll("[data-explorer-preset]").forEach(btn => {
    btn.addEventListener("click", () => {
      const preset = btn.getAttribute("data-explorer-preset");
      if (typeof ExplorerController !== "undefined" && ExplorerController.applyPreset) {
        ExplorerController.applyPreset(preset);
      }
    });
  });
}

function renderAnomalyTable(anomalies) {
  const container = document.getElementById("theft-anomalies-list");
  if (!container) return;

  if (!anomalies || anomalies.length === 0) {
    container.innerHTML = '<tr><td colspan="5" class="text-center">No 2014-2025 anomalies found.</td></tr>';
    return;
  }

  // Show most notable/recent anomalies (latest 8 in reverse chronological order)
  const displayList = [...anomalies].reverse().slice(0, 8);
  container.innerHTML = displayList
    .map(a => {
      const isHigh = a.sigma > 0;
      const badgeClass = isHigh ? "badge-danger" : "badge-success";
      const direction = isHigh ? "Surge" : "Drop";

      const [year, month] = a.month.split("-");
      const dateObj = new Date(Date.UTC(parseInt(year, 10), parseInt(month, 10) - 1, 1));
      const monthName = dateObj.toLocaleString("en-US", {
        month: "long",
        year: "numeric",
        timeZone: "UTC"
      });

      return `
        <tr>
          <td class="cell-strong">${monthName}</td>
          <td>${a.count.toLocaleString()}</td>
          <td>${a.expected.toLocaleString()}</td>
          <td><span class="badge ${badgeClass}">${direction} (${a.sigma > 0 ? "+" : ""}${a.sigma}&sigma;)</span></td>
          <td class="cell-muted">${a.label || "Seasonal outlier"}</td>
        </tr>
      `;
    })
    .join("");
}

function initRiskCalculator(theftsData) {
  const divSelect = document.getElementById("calc-division");
  const hourSelect = document.getElementById("calc-hour");
  const premSelect = document.getElementById("calc-premises");
  if (!divSelect || !hourSelect || !premSelect) return;

  // Exclude "NSA" from named division dropdown; report unspecified count transparently
  const nsaCount = (theftsData.byDivision && theftsData.byDivision.NSA) || 0;
  setText("calc-nsa-note", `${nsaCount.toLocaleString()} unspecified (NSA) records excluded from division list.`);

  const sortedDivisions = Object.keys(theftsData.byDivision || {})
    .filter(d => d !== "NSA")
    .sort();

  divSelect.innerHTML = "";
  sortedDivisions.forEach(d => {
    const opt = new Option(DIVISION_LABELS[d] || `${d} Division`, d);
    if (d === "D14") opt.selected = true;
    divSelect.add(opt);
  });

  hourSelect.innerHTML = "";
  for (let h = 0; h < 24; h++) {
    const label =
      h === 0
        ? "12:00 AM (Midnight)"
        : h === 12
          ? "12:00 PM (Noon)"
          : h > 12
            ? `${h - 12}:00 PM`
            : `${h}:00 AM`;
    const opt = new Option(label, String(h));
    if (h === 17) opt.selected = true;
    hourSelect.add(opt);
  }

  const sortedPremises = Object.keys(theftsData.byPremises || {}).sort();
  premSelect.innerHTML = "";
  sortedPremises.forEach(p => {
    const opt = new Option(p, p);
    if (p === "Outside") opt.selected = true;
    premSelect.add(opt);
  });

  let currentSaferSuggestion = null;

  function renderFactorBars(factors) {
    const container = document.getElementById("risk-factors-bars");
    if (!container) return;

    // Normalize bar width against max 3.5x lift for readable visual scale
    container.innerHTML = factors
      .map(f => {
        const widthPct = Math.min(100, Math.max(8, Math.round((f.lift / 3.5) * 100)));
        const isElevated = f.lift >= 1.15;
        const isLower = f.lift <= 0.85;
        const barClass = isElevated ? "factor-bar-high" : isLower ? "factor-bar-low" : "factor-bar-neutral";
        const tag = isElevated ? "Above avg" : isLower ? "Below avg" : "Near avg";

        return `
          <div class="factor-row">
            <div class="factor-header">
              <span class="factor-name">${f.label}</span>
              <span class="factor-metric">${f.lift.toFixed(2)}x (${f.sharePct.toFixed(1)}% share &middot; ${tag})</span>
            </div>
            <div class="factor-track">
              <div class="factor-fill ${barClass}" style="width: ${widthPct}%;"></div>
            </div>
          </div>
        `;
      })
      .join("");
  }

  function renderSaferPreview(currentRes, division, hour, premises) {
    const box = document.getElementById("safer-option-box");
    const textEl = document.getElementById("safer-option-text");
    const applyBtn = document.getElementById("safer-option-apply");
    if (!box || !textEl || !applyBtn) return;

    currentSaferSuggestion = findSaferOption(theftsData, division, hour, premises);

    if (!currentSaferSuggestion || currentSaferSuggestion.scoreDelta === 0) {
      textEl.textContent =
        "Your current selection is already at the lowest historical risk band for this police division.";
      applyBtn.hidden = true;
      return;
    }

    const s = currentSaferSuggestion;
    const deltaLabel = `${s.scoreDelta} pts`;
    textEl.textContent =
      `Switching to ${s.premises} during ${s.hourLabel} in ${division} lowers risk from ${currentRes.score}/10 to ${s.result.score}/10 (${deltaLabel}, ${s.pctReduction}% lower historical concentration).`;
    applyBtn.hidden = false;
  }

  function updateRisk() {
    const div = divSelect.value;
    const hour = hourSelect.value;
    const prem = premSelect.value;

    const result = calculateTheftRiskScore(theftsData, div, hour, prem);

    const scoreValEl = document.getElementById("risk-score-value");
    const scoreTextEl = document.getElementById("risk-score-text");
    const ratioEl = document.getElementById("risk-ratio-text");
    const fillEl = document.getElementById("risk-gauge-fill");

    if (scoreValEl) scoreValEl.textContent = `${result.score}/10`;
    if (scoreTextEl) {
      scoreTextEl.textContent = result.text;
      scoreTextEl.style.color = result.color;
    }
    if (ratioEl) {
      ratioEl.textContent = `Combined lift: ${result.ratioText}x citywide baseline`;
    }
    if (fillEl) {
      fillEl.style.width = `${result.score * 10}%`;
      fillEl.style.backgroundColor = result.color;
    }

    renderFactorBars(result.factors);
    renderSaferPreview(result, div, hour, prem);

    const tipsList = document.getElementById("risk-tips-list");
    if (tipsList) {
      tipsList.innerHTML = result.tips.map(tip => `<li>${tip}</li>`).join("");
    }
  }

  const applyBtn = document.getElementById("safer-option-apply");
  if (applyBtn) {
    applyBtn.addEventListener("click", () => {
      if (!currentSaferSuggestion) return;
      premSelect.value = currentSaferSuggestion.premises;
      hourSelect.value = String(currentSaferSuggestion.hour);
      updateRisk();
    });
  }

  divSelect.addEventListener("change", updateRisk);
  hourSelect.addEventListener("change", updateRisk);
  premSelect.addEventListener("change", updateRisk);

  updateRisk();
}
