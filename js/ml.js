// Client-side ML logic - Bayesian Risk Calculator (High Performance)

// Bucket hours into 4 categories
function getHourBucket(hourStr) {
  const hour = parseInt(hourStr);
  if (isNaN(hour)) return "afternoon";
  if (hour >= 6 && hour < 12) return "morning";
  if (hour >= 12 && hour < 18) return "afternoon";
  if (hour >= 18 && hour < 23) return "evening";
  return "night";
}

// Sum hourly counts for a specific bucket
function getHourBucketCount(byHour, hourBucket) {
  if (!byHour) return 0;
  let sum = 0;
  for (let h = 0; h < 24; h++) {
    if (getHourBucket(h) === hourBucket) {
      sum += byHour[h] || 0;
    }
  }
  return sum;
}

// Compute relative risk using Naive Bayes frequency ratios (Pre-aggregated)
function calculateTheftRiskScore(thefts, division, hour, premises) {
  const total = thefts.totalCount || 39969;
  if (total === 0) return { score: 1, text: "Low Data", tips: [] };

  const hourBucket = getHourBucket(hour);

  // Retrieve pre-aggregated counts
  const divisionCount = thefts.byDivision[division] || 0;
  const hourBucketCount = getHourBucketCount(thefts.byHour, hourBucket);
  const premisesCount = thefts.byPremises[premises] || 0;

  // Naive Bayes approximation with Laplace smoothing
  // P(Stolen | Div, Hour, Prem) ~ P(Div|Stolen) * P(Hour|Stolen) * P(Prem|Stolen) * P(Stolen)
  // Let's compute a simple relative risk multiplier compared to average theft event
  const pDiv = (divisionCount + 1) / (total + 17); // 17 divisions
  const pHour = (hourBucketCount + 1) / (total + 4); // 4 buckets
  const pPrem = (premisesCount + 1) / (total + 6); // approx 6 premises types

  // Probability product (independent assumption)
  // Higher value = higher density of thefts
  const rawProbabilityProduct = pDiv * pHour * pPrem;

  // Let's normalize this product.
  // Average probability product would be: (1/17) * (1/4) * (1/6) = 0.00245
  const avgProduct = (1 / 17) * (1 / 4) * (1 / 6);
  const ratio = rawProbabilityProduct / avgProduct;

  // Map ratio to a 1 - 10 risk scale
  // ratio of 1.0 (average) -> score of 5
  // ratio of 0.2 (low) -> score of 1 or 2
  // ratio of 3.0+ (very high) -> score of 9 or 10
  let score = 1;
  if (ratio <= 0.2) score = 1;
  else if (ratio <= 0.4) score = 2;
  else if (ratio <= 0.6) score = 3;
  else if (ratio <= 0.8) score = 4;
  else if (ratio <= 1.2) score = 5; // Average
  else if (ratio <= 1.8) score = 6;
  else if (ratio <= 2.4) score = 7;
  else if (ratio <= 3.2) score = 8;
  else if (ratio <= 4.5) score = 9;
  else score = 10;

  // Determine risk level text
  let text = "Moderate Risk";
  let color = "#f5a623"; // Amber
  if (score <= 3) {
    text = "Low Risk";
    color = "#00a651"; // Green
  } else if (score >= 8) {
    text = "High Risk";
    color = "#d63031"; // Red
  }

  // Sourced protection tips based on inputs
  const tips = ["Always lock your frame, not just the front wheel, to a solid object."];
  
  if (premises === "Outside" || premises === "Streets") {
    tips.push("Use a heavy-duty U-Lock or chain lock. Cable locks are easily cut in seconds.");
    tips.push("Lock your bike in a highly visible, well-lit area with foot traffic.");
  } else if (premises === "Apartment" || premises === "Residential") {
    tips.push("Avoid leaving your bike in shared parking garages or lockers overnight; this is a top theft hotspot.");
    tips.push("If using an apartment locker, lock the bike frame to a solid post inside the locker.");
  } else if (premises === "Commercial" || premises === "Office") {
    tips.push("Do not leave your bike in commercial racks after business hours.");
    tips.push("Register your bike serial number with the Toronto Police Service (TPS).");
  }

  if (hourBucket === "night") {
    tips.push("Thefts during late-night hours are less frequent but have a lower recovery rate. Bring your bike indoors if possible.");
  }

  return {
    score: score,
    text: text,
    color: color,
    ratio: ratio.toFixed(2),
    tips: tips,
    debug: {
      divisionCount,
      hourBucketCount,
      premisesCount
    }
  };
}
