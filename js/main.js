// Main Application Coordinator - Page Setup, Event Listeners, and Dashboard Aggregation

document.addEventListener("DOMContentLoaded", async () => {
  showLoadingStatus("Initializing application...");
  
  try {
    // 1. Fetch static summary data and precomputed ML models
    showLoadingStatus("Loading precompiled ridership and ML models...");
    const ridershipData = await getRidershipSummary();
    const mlModels = await getMLModels();

    if (!mlModels) {
      console.warn("ML Models file not found. Precomputed features might degrade.");
    }

    // 2. Fetch live datasets in parallel
    showLoadingStatus("Fetching live datasets from Toronto Open Data CKAN API (this may take a few seconds)...");
    
    // We run parallel fetches for maximum speed
    const [theftsData, parkingData, stations] = await Promise.all([
      getBicycleThefts(),
      getBicycleParking(),
      getBikeShareStations()
    ]);

    showLoadingStatus("Aggregating data and building maps...");

    // 3. Update Hero Counters & Freshness Badge
    document.getElementById("hero-bikeshare-count").textContent = "7.8M";
    animateCounter("hero-parking-count", parkingData.totalCount);
    animateCounter("hero-thefts-count", theftsData.totalCount);
    
    const timestamp = new Date().toLocaleString();
    document.getElementById("data-freshness-timestamp").textContent = timestamp;
    document.getElementById("sources-freshness-timestamp").textContent = timestamp;

    // 4. Render All Dashboards & Charts
    
    // Act 2: Ridership
    if (mlModels && mlModels.ridership_forecast) {
      renderRidershipChart("ridership-growth-chart", ridershipData, mlModels.ridership_forecast);
    } else {
      // Fallback: render without forecast line
      renderRidershipChart("ridership-growth-chart", ridershipData, []);
    }
    await renderBikeShareMap("bikeshare-stations-map", stations);

    // Act 3: Infrastructure
    renderParkingBarChart("parking-ward-chart", parkingData.byWard);
    renderParkingDonutChart("parking-type-chart", parkingData.byType);
    
    if (mlModels && mlModels.infrastructure_gap) {
      renderGapChart("infra-gap-chart", mlModels.infrastructure_gap);
      await renderBikeParkingMap("parking-locations-map", parkingData, mlModels.infrastructure_gap);
      
      // Update infrastructure stats cards
      const sortedGap = [...mlModels.infrastructure_gap].sort((a, b) => b.parking - a.parking);
      document.getElementById("infra-stat-total").textContent = parkingData.totalCount.toLocaleString();
      document.getElementById("infra-stat-max-ward").textContent = `Ward ${sortedGap[0].ward_code} (${sortedGap[0].ward_name})`;
      document.getElementById("infra-stat-max-val").textContent = `${sortedGap[0].parking.toLocaleString()} racks`;
      document.getElementById("infra-stat-min-ward").textContent = `Ward ${sortedGap[sortedGap.length - 1].ward_code} (${sortedGap[sortedGap.length - 1].ward_name})`;
      document.getElementById("infra-stat-min-val").textContent = `${sortedGap[sortedGap.length - 1].parking.toLocaleString()} racks`;
    } else {
      await renderBikeParkingMap("parking-locations-map", parkingData, null);
    }

    // Act 4: Thefts
    renderTheftYearChart("theft-year-chart", theftsData.byYear, mlModels ? mlModels.theft_anomalies : []);
    renderTheftHourChart("theft-hour-chart", theftsData.byHour);
    renderTheftPremisesChart("theft-premises-chart", theftsData.byPremises);
    renderTheftBrandChart("theft-brand-chart", theftsData.topBrands);
    renderTheftMap("thefts-hotspot-map", theftsData);

    // Update theft stats card
    document.getElementById("theft-stat-recovery-rate").textContent = `${theftsData.recoveryRate.toFixed(1)}%`;
    document.getElementById("theft-stat-recovered-count").textContent = theftsData.recoveredCount.toLocaleString();
    document.getElementById("theft-stat-stolen-count").textContent = theftsData.totalCount.toLocaleString();

    // Render anomaly list table
    if (mlModels && mlModels.theft_anomalies) {
      renderAnomalyTable(mlModels.theft_anomalies);
    }

    // 5. Initialize Interactive ML Risk Calculator
    initRiskCalculator(theftsData);

    // 6. Fill out the Sources & Methodology Details
    document.getElementById("meta-thefts-count").textContent = theftsData.totalCount.toLocaleString();
    document.getElementById("meta-parking-count").textContent = parkingData.totalCount.toLocaleString();
    document.getElementById("meta-stations-count").textContent = stations.length.toLocaleString();

    // 7. Setup page scroll fade-in animations
    setupScrollAnimations();

    // Hide Loading Overlay
    document.getElementById("loading-overlay").style.display = "none";
  } catch (error) {
    console.error("Critical error in initialization:", error);
    showLoadingStatus(`Error loading application data: ${error.message}. Please reload.`, true);
  }
});

// Loading Overlay Helpers
function showLoadingStatus(message, isError = false) {
  const statusEl = document.getElementById("loading-status");
  if (statusEl) {
    statusEl.innerHTML = isError 
      ? `<span style="color: #d63031; font-weight: bold;">${message}</span>` 
      : message;
  }
}

// Animate counter from 0 to target
function animateCounter(id, targetVal) {
  const el = document.getElementById(id);
  if (!el) return;
  
  let start = 0;
  const duration = 1500; // ms
  const stepTime = Math.max(Math.floor(duration / 100), 15);
  const stepVal = Math.ceil(targetVal / (duration / stepTime));

  const timer = setInterval(() => {
    start += stepVal;
    if (start >= targetVal) {
      el.textContent = targetVal.toLocaleString();
      clearInterval(timer);
    } else {
      el.textContent = start.toLocaleString();
    }
  }, stepTime);
}

// Anomaly Table rendering
function renderAnomalyTable(anomalies) {
  const container = document.getElementById("theft-anomalies-list");
  if (!container) return;

  if (anomalies.length === 0) {
    container.innerHTML = "<tr><td colspan='4' class='text-center'>No anomalies found.</td></tr>";
    return;
  }

  // Take latest 5 anomalies for display in dashboard
  const displayAnomalies = [...anomalies].reverse().slice(0, 5);

  let html = "";
  displayAnomalies.forEach(a => {
    const isHigh = a.sigma > 0;
    const badgeClass = isHigh ? "badge-danger" : "badge-success";
    const indicator = isHigh ? "📈 High Surge" : "📉 Unusual Drop";
    
    // Convert YYYY-MM to nice Month Name YYYY
    const [year, month] = a.month.split("-");
    const dateObj = new Date(year, parseInt(month) - 1, 1);
    const monthName = dateObj.toLocaleString("en-US", { month: "long", year: "numeric" });

    html += `
      <tr>
        <td class="font-semibold">${monthName}</td>
        <td>${a.count.toLocaleString()} thefts</td>
        <td><span class="badge ${badgeClass}">${indicator} (${a.sigma > 0 ? "+" : ""}${a.sigma}σ)</span></td>
        <td class="text-sm text-gray-600">${a.label || "Statistical fluctuation"}</td>
      </tr>
    `;
  });
  container.innerHTML = html;
}

// Initialize Interactive ML Risk Calculator
function initRiskCalculator(theftsData) {
  const divSelect = document.getElementById("calc-division");
  const hourSelect = document.getElementById("calc-hour");
  const premSelect = document.getElementById("calc-premises");

  // Populate Divisions dynamically from pre-aggregated keys
  const sortedDivisions = Object.keys(theftsData.byDivision || {}).sort();
  
  // Clear and add options
  divSelect.innerHTML = "";
  sortedDivisions.forEach(d => {
    // Add descriptive division labels for context
    const divisionLabels = {
      "D11": "D11 - High Park / Junction",
      "D12": "D12 - York-Weston",
      "D13": "D13 - St. Clair / Wychwood",
      "D14": "D14 - Downtown West / Trinity Bellwoods",
      "D22": "D22 - Lakeshore / Etobicoke",
      "D23": "D23 - Rexdale / North Etobicoke",
      "D31": "D31 - Downsview / York University",
      "D32": "D32 - Willowdale / North York",
      "D33": "D33 - Don Mills",
      "D41": "D41 - Golden Mile / Scarborough",
      "D42": "D42 - Malvern / North Scarborough",
      "D43": "D43 - Guildwood / South Scarborough",
      "D51": "D51 - Downtown East / Regent Park",
      "D52": "D52 - Bay Street Corridor / University",
      "D53": "D53 - Midtown / Yonge-Eglinton",
      "D54": "D54 - East York",
      "D55": "D55 - The Beaches / Leslieville"
    };
    const label = divisionLabels[d] || `${d} Division`;
    const opt = new Option(label, d);
    if (d === "D14") opt.selected = true; // Default
    divSelect.add(opt);
  });

  // Populate Hours
  hourSelect.innerHTML = "";
  for (let h = 0; h < 24; h++) {
    const label = h === 0 ? "12:00 AM (Midnight)" :
                  h === 12 ? "12:00 PM (Noon)" :
                  h > 12 ? `${h - 12}:00 PM` : `${h}:00 AM`;
    const opt = new Option(label, h);
    if (h === 18) opt.selected = true; // Default 6pm
    hourSelect.add(opt);
  }

  // Populate Premises dynamically from pre-aggregated keys
  const sortedPremises = Object.keys(theftsData.byPremises || {}).sort();
  premSelect.innerHTML = "";
  sortedPremises.forEach(p => {
    const opt = new Option(p, p);
    if (p === "Outside") opt.selected = true; // Default
    premSelect.add(opt);
  });

  // Risk Calculation trigger function
  function updateRisk() {
    const div = divSelect.value;
    const hour = hourSelect.value;
    const prem = premSelect.value;

    const result = calculateTheftRiskScore(theftsData, div, hour, prem);

    // Update gauge UI
    const scoreValEl = document.getElementById("risk-score-value");
    const scoreTextEl = document.getElementById("risk-score-text");
    const fillEl = document.getElementById("risk-gauge-fill");
    
    scoreValEl.textContent = `${result.score}/10`;
    scoreTextEl.textContent = result.text;
    scoreTextEl.style.color = result.color;

    // Fill gauge bar
    fillEl.style.width = `${result.score * 10}%`;
    fillEl.style.backgroundColor = result.color;

    // Update tips
    const tipsList = document.getElementById("risk-tips-list");
    tipsList.innerHTML = result.tips.map(tip => `<li>${tip}</li>`).join("");
  }

  // Bind change events
  divSelect.addEventListener("change", updateRisk);
  hourSelect.addEventListener("change", updateRisk);
  premSelect.addEventListener("change", updateRisk);

  // Initial calculation run
  updateRisk();
}

// Fade-in scroll animations setup
function setupScrollAnimations() {
  const sections = document.querySelectorAll(".animate-on-scroll");
  
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add("visible");
        observer.unobserve(entry.target); // Trigger only once
      }
    });
  }, {
    threshold: 0.1
  });

  sections.forEach(section => {
    observer.observe(section);
  });
}
