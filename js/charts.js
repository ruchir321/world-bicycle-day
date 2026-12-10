// Toronto Cycling Dashboards: Chart.js Rendering Module

const chartInstances = {};

function destroyChart(id) {
  if (chartInstances[id]) {
    chartInstances[id].destroy();
    delete chartInstances[id];
  }
}

function createDiagonalHatchPattern(bgColor, stripeColor) {
  const patternCanvas = document.createElement("canvas");
  patternCanvas.width = 10;
  patternCanvas.height = 10;
  const pctx = patternCanvas.getContext("2d");
  pctx.fillStyle = bgColor;
  pctx.fillRect(0, 0, 10, 10);
  pctx.strokeStyle = stripeColor;
  pctx.lineWidth = 2;
  pctx.beginPath();
  pctx.moveTo(-2, 10);
  pctx.lineTo(10, -2);
  pctx.moveTo(0, 12);
  pctx.lineTo(12, 0);
  pctx.stroke();
  return pctx.createPattern(patternCanvas, "repeat");
}

// 1. Act 2: Bike Share Ridership Growth Chart with Forecast & 80% Confidence Band
function renderRidershipChart(canvasId, historicalData, forecastData) {
  destroyChart(canvasId);
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const ctx = canvas.getContext("2d");

  const histYears = historicalData.map(d => String(d.year));
  const fcYears = (forecastData || []).map(d => String(d.year));
  const allYears = [...histYears, ...fcYears];

  const histTrips = historicalData.map(d => d.trips);
  const lastHistVal = histTrips[histTrips.length - 1];

  const forecastTripsLine = Array(Math.max(0, histTrips.length - 1)).fill(null);
  if (fcYears.length > 0) {
    forecastTripsLine.push(lastHistVal);
    forecastData.forEach(d => forecastTripsLine.push(d.trips));
  }

  const upperCiLine = Array(Math.max(0, histTrips.length - 1)).fill(null);
  const lowerCiLine = Array(Math.max(0, histTrips.length - 1)).fill(null);
  if (fcYears.length > 0) {
    upperCiLine.push(lastHistVal);
    lowerCiLine.push(lastHistVal);
    forecastData.forEach(d => {
      upperCiLine.push(d.upper_ci);
      lowerCiLine.push(d.lower_ci);
    });
  }

  const histTripsLine = [...histTrips, ...Array(fcYears.length).fill(null)];

  chartInstances[canvasId] = new Chart(ctx, {
    type: "line",
    data: {
      labels: allYears,
      datasets: [
        {
          label: "Upper Confidence Bound (80%)",
          data: upperCiLine,
          borderColor: "rgba(0, 112, 54, 0)",
          backgroundColor: "rgba(0, 166, 81, 0.14)",
          fill: "+1",
          pointRadius: 0,
          tension: 0.1
        },
        {
          label: "Lower Confidence Bound (80%)",
          data: lowerCiLine,
          borderColor: "rgba(0, 112, 54, 0)",
          fill: false,
          pointRadius: 0,
          tension: 0.1
        },
        {
          label: "Historical Ridership",
          data: histTripsLine,
          borderColor: "#1a3a5c",
          backgroundColor: "#1a3a5c",
          borderWidth: 3,
          pointRadius: 5,
          pointHoverRadius: 7,
          tension: 0.1,
          fill: false
        },
        {
          label: "Projected Trend (Holt ES)",
          data: forecastTripsLine,
          borderColor: "#007036",
          backgroundColor: "#007036",
          borderWidth: 3,
          borderDash: [6, 5],
          pointRadius: 4,
          tension: 0.1,
          fill: false
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          display: true,
          position: "top",
          labels: {
            filter: item => !item.text.includes("Confidence Bound")
          }
        },
        annotation: {
          annotations: {
            relaunch: {
              type: "line",
              xMin: "2016",
              xMax: "2016",
              borderColor: "rgba(154, 91, 0, 0.7)",
              borderWidth: 1.5,
              borderDash: [3, 3],
              label: {
                content: "TPA Relaunch",
                display: true,
                position: "start",
                color: "#ffffff",
                backgroundColor: "#9a5b00",
                font: { size: 11 }
              }
            },
            covid: {
              type: "line",
              xMin: "2020",
              xMax: "2020",
              borderColor: "rgba(154, 91, 0, 0.7)",
              borderWidth: 1.5,
              borderDash: [3, 3],
              label: {
                content: "2020 Surge",
                display: true,
                position: "start",
                color: "#ffffff",
                backgroundColor: "#9a5b00",
                font: { size: 11 }
              }
            },
            record: {
              type: "line",
              xMin: "2025",
              xMax: "2025",
              borderColor: "rgba(0, 112, 54, 0.8)",
              borderWidth: 1.5,
              borderDash: [3, 3],
              label: {
                content: "7.8M Record",
                display: true,
                position: "end",
                color: "#ffffff",
                backgroundColor: "#007036",
                font: { size: 11 }
              }
            }
          }
        },
        tooltip: {
          callbacks: {
            label: context => {
              const label = context.dataset.label || "";
              if (label.includes("Confidence Bound")) return null;
              if (context.parsed.y !== null) {
                return `${label}: ${context.parsed.y.toLocaleString()} trips`;
              }
              return label;
            }
          }
        }
      },
      scales: {
        y: {
          title: { display: true, text: "Annual Trips" },
          ticks: {
            callback: val => `${(val / 1000000).toFixed(1).replace(/\.0$/, "")}M`
          }
        },
        x: {
          title: { display: true, text: "Year" }
        }
      }
    }
  });
}

// 2. Act 3: Bike Parking Racks per Ward (excludes unmapped records from ward bars)
function renderParkingBarChart(canvasId, wardData, gapData) {
  destroyChart(canvasId);
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const ctx = canvas.getContext("2d");

  const wardNames = {};
  (gapData || []).forEach(w => {
    wardNames[w.ward_code] = w.ward_name;
  });

  const sortedWards = Object.entries(wardData || {})
    .filter(([code]) => /^\d{2}$/.test(code))
    .map(([code, count]) => ({ code, count, name: wardNames[code] || `Ward ${code}` }))
    .sort((a, b) => b.count - a.count);

  chartInstances[canvasId] = new Chart(ctx, {
    type: "bar",
    data: {
      labels: sortedWards.map(w => `W${w.code}`),
      datasets: [{
        label: "Public Bike Racks / Rings",
        data: sortedWards.map(w => w.count),
        backgroundColor: sortedWards.map(w =>
          ["10", "11", "13"].includes(w.code) ? "#007036" : "#1a3a5c"
        ),
        hoverBackgroundColor: "#00a651",
        borderWidth: 0
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            title: items => {
              const item = sortedWards[items[0].dataIndex];
              return `Ward ${item.code}: ${item.name}`;
            },
            label: context => `${context.parsed.y.toLocaleString()} locking spots`
          }
        }
      },
      scales: {
        y: {
          title: { display: true, text: "Public Parking Spots" }
        },
        x: {
          ticks: {
            autoSkip: false,
            maxRotation: 45,
            minRotation: 45,
            font: { size: 10 }
          }
        }
      }
    }
  });
}

// 3. Act 3: Parking Asset Type Donut Chart
function renderParkingDonutChart(canvasId, typeData) {
  destroyChart(canvasId);
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const ctx = canvas.getContext("2d");

  const entries = Object.entries(typeData || {});
  const labels = entries.map(([k]) => k);
  const data = entries.map(([, v]) => v);
  const total = data.reduce((a, b) => a + b, 0) || 1;

  chartInstances[canvasId] = new Chart(ctx, {
    type: "doughnut",
    data: {
      labels,
      datasets: [{
        data,
        backgroundColor: ["#1a3a5c", "#9a5b00", "#007036", "#b91c1c", "#475569", "#0284c7"],
        borderWidth: 1
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: "right",
          labels: { boxWidth: 12, font: { size: 11 } }
        },
        tooltip: {
          callbacks: {
            label: ctxItem => {
              const val = ctxItem.parsed;
              const pct = ((val / total) * 100).toFixed(1);
              return `${ctxItem.label}: ${val.toLocaleString()} (${pct}%)`;
            }
          }
        }
      },
      cutout: "60%"
    }
  });
}

// 4. Act 3: Infrastructure Gap Index (Diverging Bar Chart)
function renderGapChart(canvasId, gapData) {
  destroyChart(canvasId);
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const ctx = canvas.getContext("2d");

  const sortedGap = [...(gapData || [])].sort((a, b) => a.gap_score - b.gap_score);
  const labels = sortedGap.map(w => `${w.ward_name} (W${w.ward_code})`);
  const scores = sortedGap.map(w => w.gap_score);

  chartInstances[canvasId] = new Chart(ctx, {
    type: "bar",
    data: {
      labels,
      datasets: [{
        label: "Infrastructure Gap Score",
        data: scores,
        backgroundColor: scores.map(s => (s >= 0 ? "rgba(0, 112, 54, 0.85)" : "rgba(185, 28, 28, 0.85)")),
        borderColor: scores.map(s => (s >= 0 ? "#007036" : "#b91c1c")),
        borderWidth: 1
      }]
    },
    options: {
      indexAxis: "y",
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: context => {
              const item = sortedGap[context.dataIndex];
              return [
                `Gap Score: ${item.gap_score}`,
                `Historical Thefts: ${item.thefts.toLocaleString()}`,
                `Public Racks: ${item.parking.toLocaleString()}`,
                `Thefts per Rack: ${item.thefts_per_parking}`
              ];
            }
          }
        }
      },
      scales: {
        x: {
          title: {
            display: true,
            text: "Gap Score (Negative = Underserved | Positive = Well-Served)"
          },
          min: -5.5,
          max: 5.5,
          grid: {
            color: context => (context.tick.value === 0 ? "#1e293b" : "rgba(0,0,0,0.08)")
          }
        },
        y: {
          ticks: { font: { size: 10 } }
        }
      }
    }
  });
}

// 5. Act 4: Annual Thefts (2014-2025 full years + hatched partial 2026 YTD)
function renderTheftYearChart(canvasId, yearData) {
  destroyChart(canvasId);
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const ctx = canvas.getContext("2d");

  const fullYears = Object.keys(yearData || {})
    .filter(y => /^\d{4}$/.test(y) && parseInt(y, 10) >= 2014 && parseInt(y, 10) <= 2025)
    .sort();
  const has2026 = Boolean(yearData && yearData["2026"]);
  const displayYears = has2026 ? [...fullYears, "2026"] : fullYears;
  const labels = displayYears.map(y => (y === "2026" ? "2026 YTD" : y));
  const counts = displayYears.map(y => yearData[y]);

  const hatch2026 = createDiagonalHatchPattern("rgba(100, 116, 139, 0.25)", "#475569");
  const bgColors = displayYears.map(y => {
    if (y === "2026") return hatch2026;
    if (y === "2020") return "#9a5b00";
    return "#1a3a5c";
  });
  const borderColors = displayYears.map(y => (y === "2026" ? "#475569" : "transparent"));
  const borderWidths = displayYears.map(y => (y === "2026" ? 1.5 : 0));

  const annotations = {
    peak2020: {
      type: "label",
      xValue: "2020",
      yValue: (yearData["2020"] || 3919) + 260,
      content: "2020 boom: 3,919",
      color: "#9a5b00",
      font: { size: 11, weight: "bold" }
    }
  };
  if (has2026) {
    annotations.partial2026 = {
      type: "label",
      xValue: "2026 YTD",
      yValue: (yearData["2026"] || 105) + 320,
      content: `Partial YTD (${yearData["2026"]})`,
      color: "#475569",
      font: { size: 10, weight: "bold" }
    };
  }

  chartInstances[canvasId] = new Chart(ctx, {
    type: "bar",
    data: {
      labels,
      datasets: [{
        label: "Reported Thefts",
        data: counts,
        backgroundColor: bgColors,
        borderColor: borderColors,
        borderWidth: borderWidths
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        annotation: { annotations },
        tooltip: {
          callbacks: {
            label: context => `${context.parsed.y.toLocaleString()} reported thefts`,
            afterBody: items => {
              const lbl = items[0].label;
              if (lbl === "2020") return "\nLockdown dip in May, followed by July-August surge.";
              if (lbl === "2026 YTD") return "\nPartial year through Q1 2026 (June 3 snapshot).";
              return "";
            }
          }
        }
      },
      scales: {
        y: {
          beginAtZero: true,
          suggestedMax: 4500,
          title: { display: true, text: "Reported Stolen Bikes" }
        },
        x: {
          title: { display: true, text: "Occurrence Year (Standardized TPS Era)" }
        }
      }
    }
  });
}

// 6. Act 4: Thefts by Hour of Day (aligns red peak window with 12 PM - 6 PM, hours 12..17 = 32.5%)
function renderTheftHourChart(canvasId, hourData) {
  destroyChart(canvasId);
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const ctx = canvas.getContext("2d");

  const total = (hourData || []).reduce((a, b) => a + b, 0) || 1;
  const labels = Array.from({ length: 24 }, (_, i) => {
    if (i === 0) return "12 AM";
    if (i === 12) return "12 PM";
    return i > 12 ? `${i - 12} PM` : `${i} AM`;
  });

  // Peak afternoon window: 12:00 through 17:59 (hours 12..17 = 32.5% of thefts)
  const bgColors = hourData.map((_, h) =>
    h >= 12 && h <= 17 ? "rgba(185, 28, 28, 0.78)" : "rgba(26, 58, 92, 0.72)"
  );

  chartInstances[canvasId] = new Chart(ctx, {
    type: "polarArea",
    data: {
      labels,
      datasets: [{
        data: hourData,
        backgroundColor: bgColors,
        borderColor: "#ffffff",
        borderWidth: 1
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: ctxItem => {
              const count = ctxItem.parsed.r;
              const pct = ((count / total) * 100).toFixed(1);
              return `${ctxItem.label}: ${count.toLocaleString()} thefts (${pct}%)`;
            }
          }
        }
      },
      scales: {
        r: {
          ticks: { display: false },
          grid: { color: "rgba(0,0,0,0.06)" }
        }
      }
    }
  });
}

// 7. Act 4: Thefts by Premises Type (Horizontal Bar)
function renderTheftPremisesChart(canvasId, premisesData) {
  destroyChart(canvasId);
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const ctx = canvas.getContext("2d");

  const sortedPremises = Object.entries(premisesData || {}).sort((a, b) => b[1] - a[1]);
  const total = sortedPremises.reduce((sum, [, count]) => sum + count, 0) || 1;

  chartInstances[canvasId] = new Chart(ctx, {
    type: "bar",
    data: {
      labels: sortedPremises.map(p => p[0]),
      datasets: [{
        label: "Reported Thefts",
        data: sortedPremises.map(p => p[1]),
        backgroundColor: sortedPremises.map(([name]) =>
          ["Outside", "Apartment", "House"].includes(name) ? "#b91c1c" : "#1a3a5c"
        ),
        borderWidth: 0
      }]
    },
    options: {
      indexAxis: "y",
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: ctxItem => {
              const count = ctxItem.parsed.x;
              const pct = ((count / total) * 100).toFixed(1);
              return `${count.toLocaleString()} thefts (${pct}%)`;
            }
          }
        }
      },
      scales: {
        x: {
          title: { display: true, text: "Reported Thefts" }
        }
      }
    }
  });
}

// 8. Act 4: Top 10 Named Stolen Bike Brands (cleaned TPS codes)
function renderTheftBrandChart(canvasId, topBrands) {
  destroyChart(canvasId);
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const ctx = canvas.getContext("2d");

  const list = topBrands || [];

  chartInstances[canvasId] = new Chart(ctx, {
    type: "bar",
    data: {
      labels: list.map(b => b.brand),
      datasets: [{
        label: "Reported Thefts",
        data: list.map(b => b.count),
        backgroundColor: "#1a3a5c",
        hoverBackgroundColor: "#b91c1c",
        borderWidth: 0
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: ctxItem => `${ctxItem.parsed.y.toLocaleString()} reported thefts`
          }
        }
      },
      scales: {
        y: {
          beginAtZero: true,
          title: { display: true, text: "Reported Thefts" }
        },
        x: {
          ticks: {
            maxRotation: 40,
            minRotation: 40
          }
        }
      }
    }
  });
}
