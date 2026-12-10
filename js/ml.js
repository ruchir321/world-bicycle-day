// Client-side ML logic: Explainable Naive Bayes Theft Risk Calculator v2

const NB_CONSTANTS = {
  NUM_DIVISIONS: 17,
  NUM_HOUR_BUCKETS: 4,
  NUM_PREMISES: 7
};

const HOUR_BUCKET_META = {
  morning: { label: "Morning (6 AM - 12 PM)", sampleHour: 9 },
  afternoon: { label: "Afternoon (12 PM - 6 PM)", sampleHour: 14 },
  evening: { label: "Evening (6 PM - 11 PM)", sampleHour: 20 },
  night: { label: "Overnight (11 PM - 6 AM)", sampleHour: 2 }
};

function getHourBucket(hourInput) {
  const hour = parseInt(hourInput, 10);
  if (isNaN(hour)) return "afternoon";
  if (hour >= 6 && hour < 12) return "morning";
  if (hour >= 12 && hour < 18) return "afternoon";
  if (hour >= 18 && hour < 23) return "evening";
  return "night";
}

function getHourBucketCount(byHour, hourBucket) {
  if (!Array.isArray(byHour)) return 0;
  let sum = 0;
  for (let h = 0; h < 24; h++) {
    if (getHourBucket(h) === hourBucket) {
      sum += byHour[h] || 0;
    }
  }
  return sum;
}

function getNamedDivisionTotal(byDivision) {
  if (!byDivision) return 0;
  return Object.entries(byDivision).reduce((acc, [key, count]) => {
    return key === "NSA" ? acc : acc + count;
  }, 0);
}

function ratioToScore(ratio) {
  if (ratio <= 0.25) return 1;
  if (ratio <= 0.45) return 2;
  if (ratio <= 0.70) return 3;
  if (ratio <= 0.95) return 4;
  if (ratio <= 1.25) return 5;
  if (ratio <= 1.85) return 6;
  if (ratio <= 2.50) return 7;
  if (ratio <= 3.40) return 8;
  if (ratio <= 4.60) return 9;
  return 10;
}

function getPremisesAdvice(premises) {
  switch (premises) {
    case "Outside":
      return [
        "Use a hardened U-lock through the rear triangle and a fixed municipal ring; cable locks are cut in seconds.",
        "Choose a high-visibility post-and-ring rack near regular pedestrian traffic and storefront sightlines."
      ];
    case "Apartment":
      return [
        "Avoid leaving bikes unlocked inside shared parking garages or storage lockers; Apartment incidents make up 24.6% of all thefts.",
        "If using a building bike room, anchor the frame to a fixed steel rail and remove quick-release accessories."
      ];
    case "House":
      return [
        "Bring bicycles inside a locked interior room or secure shed; porch and backyard racks are frequent residential targets.",
        "Anchor bikes to a wall or floor ground anchor inside detached garages."
      ];
    case "Commercial":
      return [
        "Avoid leaving bikes locked outside retail corridors after business hours when storefront surveillance drops.",
        "Register the bicycle serial number with the Toronto Police Service (TPS) bicycle registry."
      ];
    case "Educational":
      return [
        "Campus racks experience predictable class-schedule peaks; use two independent locks (U-lock plus chain) during multi-hour lectures.",
        "Prefer staffed or card-access bike cages where campuses offer them."
      ];
    case "Transit":
      return [
        "Use City of Toronto Bicycle Stations (Union, Nathan Phillips Square, Finch) or TTC station lockers for full-day commutes.",
        "Avoid leaving high-value bikes overnight at open subway entrance rings."
      ];
    case "Other":
    default:
      return [
        "Verify that the anchor point is bolted into concrete and cannot be unbolted or lifted over a sign post.",
        "Record the frame serial number and take a clear photo of the bicycle for insurance and TPS reporting."
      ];
  }
}

function calculateTheftRiskScore(thefts, division, hour, premises) {
  const total = thefts.totalCount || 39969;
  if (total === 0) {
    return {
      score: 1,
      text: "Insufficient Data",
      color: "#007036",
      ratio: 1,
      ratioText: "1.00",
      factors: [],
      tips: []
    };
  }

  const hourBucket = getHourBucket(hour);
  const namedDivisionTotal = getNamedDivisionTotal(thefts.byDivision) || total;

  const divisionCount = (thefts.byDivision && thefts.byDivision[division]) || 0;
  const hourBucketCount = getHourBucketCount(thefts.byHour, hourBucket);
  const premisesCount = (thefts.byPremises && thefts.byPremises[premises]) || 0;

  // Laplace-smoothed conditional probabilities with exact category cardinalities
  const pDiv = (divisionCount + 1) / (namedDivisionTotal + NB_CONSTANTS.NUM_DIVISIONS);
  const pHour = (hourBucketCount + 1) / (total + NB_CONSTANTS.NUM_HOUR_BUCKETS);
  const pPrem = (premisesCount + 1) / (total + NB_CONSTANTS.NUM_PREMISES);

  // Relative lift of each factor compared to uniform baseline
  const divisionLift = pDiv * NB_CONSTANTS.NUM_DIVISIONS;
  const hourLift = pHour * NB_CONSTANTS.NUM_HOUR_BUCKETS;
  const premisesLift = pPrem * NB_CONSTANTS.NUM_PREMISES;

  const ratio = divisionLift * hourLift * premisesLift;
  const score = ratioToScore(ratio);

  // WCAG AA compliant text/meter colors on light surfaces
  let text = "Moderate Risk";
  let color = "#9a5b00";
  if (score <= 3) {
    text = "Low Risk";
    color = "#007036";
  } else if (score >= 8) {
    text = "High Risk";
    color = "#b91c1c";
  }

  const tips = [
    "Lock both the bicycle frame and a wheel to a solid fixed municipal ring or rack."
  ].concat(getPremisesAdvice(premises));

  if (hourBucket === "afternoon") {
    tips.push("The 12 PM to 6 PM afternoon window accounts for 32.5% of all reported thefts; stay vigilant during midday errands.");
  } else if (hourBucket === "night") {
    tips.push("Overnight thefts occur less frequently in total volume, yet unattended overnight lockups remain vulnerable to power tools.");
  }

  const factors = [
    {
      key: "division",
      label: `Division (${division})`,
      count: divisionCount,
      lift: divisionLift,
      sharePct: (divisionCount / namedDivisionTotal) * 100
    },
    {
      key: "hour",
      label: HOUR_BUCKET_META[hourBucket].label,
      count: hourBucketCount,
      lift: hourLift,
      sharePct: (hourBucketCount / total) * 100
    },
    {
      key: "premises",
      label: `Premises (${premises})`,
      count: premisesCount,
      lift: premisesLift,
      sharePct: (premisesCount / total) * 100
    }
  ];

  return {
    score,
    text,
    color,
    ratio,
    ratioText: ratio.toFixed(2),
    hourBucket,
    factors,
    tips,
    debug: {
      divisionCount,
      hourBucketCount,
      premisesCount,
      namedDivisionTotal
    }
  };
}

// Evaluate safer actionable time/premises alternatives within the same police division
function findSaferOption(thefts, division, hour, premises) {
  const current = calculateTheftRiskScore(thefts, division, hour, premises);
  const actionablePremises = ["Transit", "Educational", "Commercial", "House", "Apartment", "Outside"].filter(
    p => thefts.byPremises && thefts.byPremises[p] > 0
  );
  const candidateBuckets = ["morning", "afternoon", "evening", "night"];

  let best = null;
  actionablePremises.forEach(candPrem => {
    candidateBuckets.forEach(candBucket => {
      const candHour = HOUR_BUCKET_META[candBucket].sampleHour;
      if (candPrem === premises && candBucket === current.hourBucket) return;
      const evalRes = calculateTheftRiskScore(thefts, division, candHour, candPrem);
      if (evalRes.ratio < current.ratio) {
        if (!best || evalRes.ratio < best.result.ratio) {
          best = {
            premises: candPrem,
            hour: candHour,
            hourBucket: candBucket,
            hourLabel: HOUR_BUCKET_META[candBucket].label,
            result: evalRes
          };
        }
      }
    });
  });

  if (!best) return null;

  const scoreDelta = best.result.score - current.score;
  const pctReduction = Math.round((1 - best.result.ratio / current.ratio) * 100);
  return {
    ...best,
    scoreDelta,
    pctReduction
  };
}
