// Toronto Cycling Dashboards - Chart.js Rendering Module

let chartInstances = {};

// Helper to destroy previous chart instance before rendering a new one
function destroyChart(id) {
  if (chartInstances[id]) {
    chartInstances[id].destroy();
    delete chartInstances[id];
  }
}

// 1. Act 2: Bike Share Ridership Growth Chart with Forecast & Confidence Intervals
function renderRidershipChart(canvasId, historicalData, forecastData) {
  destroyChart(canvasId);
  const ctx = document.getElementById(canvasId).getContext("2d");
  
  // Combine historical and forecast labels
  const histYears = historicalData.map(d => d.year);
  const fcYears = forecastData.map(d => d.year);
  const allYears = [...histYears, ...fcYears];
  
  // Historical trips
  const histTrips = historicalData.map(d => d.trips);
  
  // For forecast, we want to align it starting from the last historical year (2025)
  // to ensure a continuous line in the chart
  const lastHistVal = histTrips[histTrips.length - 1];
  const lastHistYear = histYears[histYears.length - 1];
  
  const forecastTripsLine = Array(histTrips.length - 1).fill(null);
  forecastTripsLine.push(lastHistVal); // Connect at 2025
  forecastData.forEach(d => forecastTripsLine.push(d.trips));
  
  // Upper/Lower CI lines (for shading)
  const upperCiLine = Array(histTrips.length - 1).fill(null);
  upperCiLine.push(lastHistVal);
  forecastData.forEach(d => upperCiLine.push(d.upper_ci));
  
  const lowerCiLine = Array(histTrips.length - 1).fill(null);
  lowerCiLine.push(lastHistVal);
  forecastData.forEach(d => lowerCiLine.push(d.lower_ci));

  // Extend historical line with nulls for forecast years
  const histTripsLine = [...histTrips, ...Array(fcYears.length).fill(null)];

  chartInstances[canvasId] = new Chart(ctx, {
    type: "line",
    data: {
      labels: allYears,
      datasets: [
        {
          label: "Upper Confidence Bound (80%)",
          data: upperCiLine,
          borderColor: "rgba(0, 166, 81, 0)", // transparent border
          backgroundColor: "rgba(0, 166, 81, 0.1)", // light green tint
          fill: "+1", // Fill down to lower CI
          pointRadius: 0,
          tension: 0.1
        },
        {
          label: "Lower Confidence Bound (80%)",
          data: lowerCiLine,
          borderColor: "rgba(0, 166, 81, 0)",
          fill: false,
          pointRadius: 0,
          tension: 0.1
        },
        {
          label: "Historical Ridership",
          data: histTripsLine,
          borderColor: "#1a3a5c", // Civic Blue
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
          borderColor: "#00a651", // Cycling Green
          backgroundColor: "#00a651",
          borderWidth: 3,
          borderDash: [5, 5],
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
            filter: function(item, chart) {
              // Hide the upper/lower CI labels from the legend
              return !item.text.includes("Confidence Bound");
            }
          }
        },
        annotation: {
          annotations: {
            relaunch: {
              type: "line",
              xMin: "2016",
              xMax: "2016",
              borderColor: "rgba(245, 166, 35, 0.8)",
              borderWidth: 1.5,
              borderDash: [3, 3],
              label: {
                content: "System Relaunch (TPA)",
                display: true,
                position: "start",
                backgroundColor: "rgba(245, 166, 35, 0.85)"
              }
            },
            covid: {
              type: "line",
              xMin: "2020",
              xMax: "2020",
              borderColor: "rgba(245, 166, 35, 0.8)",
              borderWidth: 1.5,
              borderDash: [3, 3],
              label: {
                content: "COVID-19 Boom",
                display: true,
                position: "start",
                backgroundColor: "rgba(245, 166, 35, 0.85)"
              }
            },
            record: {
              type: "line",
              xMin: "2025",
              xMax: "2025",
              borderColor: "rgba(245, 166, 35, 0.8)",
              borderWidth: 1.5,
              borderDash: [3, 3],
              label: {
                content: "7.8M Record Rides",
                display: true,
                position: "end",
                backgroundColor: "rgba(245, 166, 35, 0.85)"
              }
            }
          }
        },
        tooltip: {
          callbacks: {
            label: function(context) {
              let label = context.dataset.label || '';
              if (label.includes("Confidence Bound")) return null;
              if (context.parsed.y !== null) {
                label += `: ${context.parsed.y.toLocaleString()} trips`;
              }
              return label;
            }
          }
        }
      },
      scales: {
        y: {
          title: {
            display: true,
            text: "Annual Trips"
          },
          ticks: {
            callback: function(val) {
              return (val / 1000000) + "M";
            }
          }
        },
        x: {
          title: {
            display: true,
            text: "Year"
          }
        }
      }
    }
  });
}

// 2. Act 3: Infrastructure - Bike Parking Racks per Ward
function renderParkingBarChart(canvasId, wardData) {
  destroyChart(canvasId);
  const ctx = document.getElementById(canvasId).getContext("2d");
  
  // Sort wards descending by parking count
  const sortedWards = Object.entries(wardData)
    .map(([code, count]) => ({ code, count }))
    .sort((a, b) => b.count - a.count);
    
  const labels = sortedWards.map(w => `Ward ${w.code}`);
  const data = sortedWards.map(w => w.count);

  chartInstances[canvasId] = new Chart(ctx, {
    type: "bar",
    data: {
      labels: labels,
      datasets: [{
        label: "Bike Racks / Rings",
        data: data,
        backgroundColor: "#1a3a5c", // Civic Blue
        hoverBackgroundColor: "#00a651", // Cycling Green on hover
        borderWidth: 0
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false }
      },
      scales: {
        y: {
          title: {
            display: true,
            text: "Number of Racks"
          }
        },
        x: {
          ticks: {
            autoSkip: false,
            maxRotation: 45,
            minRotation: 45
          }
        }
      }
    }
  });
}

// 3. Act 3: Infrastructure - Parking Asset Type Donut Chart
function renderParkingDonutChart(canvasId, typeData) {
  destroyChart(canvasId);
  const ctx = document.getElementById(canvasId).getContext("2d");
  
  const labels = Object.keys(typeData);
  const data = Object.values(typeData);

  chartInstances[canvasId] = new Chart(ctx, {
    type: "doughnut",
    data: {
      labels: labels,
      datasets: [{
        data: data,
        backgroundColor: ["#1a3a5c", "#00a651", "#f5a623", "#d63031"],
        borderWidth: 1
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: "right"
        }
      },
      cutout: "60%"
    }
  });
}

// 4. Act 3: Infrastructure Gap Index - Diverging Bar Chart
function renderGapChart(canvasId, gapData) {
  destroyChart(canvasId);
  const ctx = document.getElementById(canvasId).getContext("2d");
  
  // Sort by gap score (descending, so positive scores at top, negative scores at bottom)
  // Or ascending (worst gap first)
  const sortedGap = [...gapData].sort((a, b) => a.gap_score - b.gap_score);

  const labels = sortedGap.map(w => `${w.ward_name} (Ward ${w.ward_code})`);
  const scores = sortedGap.map(w => w.gap_score);
  
  // Set background colors depending on positive/negative
  // Green for positive (secure), Red for negative (underserved)
  const bgColors = scores.map(s => s >= 0 ? "rgba(0, 166, 81, 0.85)" : "rgba(214, 48, 49, 0.85)");
  const borderColors = scores.map(s => s >= 0 ? "#00a651" : "#d63031");

  chartInstances[canvasId] = new Chart(ctx, {
    type: "bar",
    data: {
      labels: labels,
      datasets: [{
        label: "Infrastructure Score",
        data: scores,
        backgroundColor: bgColors,
        borderColor: borderColors,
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
            label: function(context) {
              const item = sortedGap[context.dataIndex];
              return [
                `Score: ${item.gap_score}`,
                `Historical Thefts: ${item.thefts}`,
                `Bike Parking Spots: ${item.parking}`,
                `Ratio (Thefts/Parking): ${item.thefts_per_parking}`
              ];
            }
          }
        }
      },
      scales: {
        x: {
          title: {
            display: true,
            text: "Infrastructure Score (← Need More Secure Parking | Well-Served →)"
          },
          min: -5.5,
          max: 5.5,
          grid: {
            drawBorder: true,
            color: function(context) {
              if (context.tick.value === 0) return "#000"; // Black line at zero
              return "rgba(0,0,0,0.1)";
            }
          }
        },
        y: {
          ticks: {
            font: { size: 10 }
          }
        }
      }
    }
  });
}

// 5. Act 4: Theft Analysis - Thefts by Year with Anomaly Highlights
function renderTheftYearChart(canvasId, yearData, anomalies) {
  destroyChart(canvasId);
  const ctx = document.getElementById(canvasId).getContext("2d");
  
  // Years sorted
  const years = Object.keys(yearData).sort();
  const counts = years.map(y => yearData[y]);
  
  // Check if any year contains an anomaly.
  // Wait, anomalies are monthly. If a year contains an anomalous month, we can flag it.
  const bgColors = years.map(y => {
    // If it's a dip year like 2021/2022 or spikes
    if (y === "2020") return "#f5a623"; // Highlight pandemic year
    return "#1a3a5c"; // Standard Civic Blue
  });

  chartInstances[canvasId] = new Chart(ctx, {
    type: "bar",
    data: {
      labels: years,
      datasets: [{
        label: "Reported Thefts",
        data: counts,
        backgroundColor: bgColors,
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
            afterBody: function(context) {
              const year = context[0].label;
              if (year === "2020") {
                return "\nPandemic Impact: lockdown dip, followed by late summer bicycle boom.";
              }
              return "";
            }
          }
        }
      },
      scales: {
        y: {
          title: {
            display: true,
            text: "Number of Stolen Bikes"
          }
        },
        x: {
          title: {
            display: true,
            text: "Year"
          }
        }
      }
    }
  });
}

// 6. Act 4: Theft Analysis - Thefts by Hour (Polar Area)
function renderTheftHourChart(canvasId, hourData) {
  destroyChart(canvasId);
  const ctx = document.getElementById(canvasId).getContext("2d");
  
  const labels = Array(24).fill(0).map((_, i) => {
    if (i === 0) return "12 AM";
    if (i === 12) return "12 PM";
    return i > 12 ? `${i - 12} PM` : `${i} AM`;
  });

  // Highlight peak hours: 12 PM - 6 PM (index 12 to 18)
  const bgColors = hourData.map((_, h) => {
    if (h >= 12 && h <= 19) return "rgba(214, 48, 49, 0.75)"; // Highlight red for peak risk
    return "rgba(26, 58, 92, 0.75)"; // Civic Blue
  });

  chartInstances[canvasId] = new Chart(ctx, {
    type: "polarArea",
    data: {
      labels: labels,
      datasets: [{
        data: hourData,
        backgroundColor: bgColors,
        borderWidth: 1
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false }
      },
      scales: {
        r: {
          ticks: { display: false },
          grid: { color: "rgba(0,0,0,0.05)" }
        }
      }
    }
  });
}

// 7. Act 4: Theft Analysis - Thefts by Premises Type (Horizontal Bar)
function renderTheftPremisesChart(canvasId, premisesData) {
  destroyChart(canvasId);
  const ctx = document.getElementById(canvasId).getContext("2d");
  
  const sortedPremises = Object.entries(premisesData)
    .sort((a, b) => b[1] - a[1]);
    
  const labels = sortedPremises.map(p => p[0]);
  const data = sortedPremises.map(p => p[1]);

  chartInstances[canvasId] = new Chart(ctx, {
    type: "bar",
    data: {
      labels: labels,
      datasets: [{
        label: "Thefts",
        data: data,
        backgroundColor: "#d63031", // Alert red
        borderWidth: 0
      }]
    },
    options: {
      indexAxis: "y",
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false }
      },
      scales: {
        x: {
          title: {
            display: true,
            text: "Reported Thefts"
          }
        }
      }
    }
  });
}

// 8. Act 4: Theft Analysis - Top Stolen Brands (Bar Chart)
function renderTheftBrandChart(canvasId, topBrands) {
  destroyChart(canvasId);
  const ctx = document.getElementById(canvasId).getContext("2d");
  
  const labels = topBrands.map(b => b.brand);
  const data = topBrands.map(b => b.count);

  chartInstances[canvasId] = new Chart(ctx, {
    type: "bar",
    data: {
      labels: labels,
      datasets: [{
        label: "Thefts",
        data: data,
        backgroundColor: "#1a3a5c", // Civic Blue
        hoverBackgroundColor: "#d63031", // Turn red on hover
        borderWidth: 0
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false }
      },
      scales: {
        y: {
          title: {
            display: true,
            text: "Reported Thefts"
          }
        },
        x: {
          ticks: {
            maxRotation: 45,
            minRotation: 45
          }
        }
      }
    }
  });
}
