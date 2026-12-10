import argparse
import json
import os
from collections import Counter, defaultdict
from datetime import date

import numpy as np
import requests

# Toronto Open Data CKAN Resource IDs
THEFTS_RESOURCE_ID = "34e4206d-549e-4957-a0da-093d703a1c62"
PARKING_RESOURCE_ID = "e0700d94-0c4d-4058-9354-a4b397c0b249"

WARDS_GEOJSON_URL = (
    "https://ckan0.cf.opendata.inter.prod-toronto.ca/dataset/"
    "5e7a8234-f805-43ac-820f-03d7c360b588/resource/"
    "737b29e0-8329-4260-b6af-21555ab24f28/download/city-wards-data-4326.geojson"
)
CKAN_BASE_URL = "https://ckan0.cf.opendata.inter.prod-toronto.ca/api/3/action/datastore_search"

MONTH_MAP = {
    "January": "01",
    "February": "02",
    "March": "03",
    "April": "04",
    "May": "05",
    "June": "06",
    "July": "07",
    "August": "08",
    "September": "09",
    "October": "10",
    "November": "11",
    "December": "12",
}

# TPS bicycle make normalization map (merges 2-letter/4-letter legacy codes and full names)
BRAND_CODE_MAP = {
    "TR": "Trek",
    "TREK": "Trek",
    "GI": "Giant",
    "GIANT": "Giant",
    "GIAN": "Giant",
    "NO": "Norco",
    "NORCO": "Norco",
    "NORC": "Norco",
    "CC": "CCM",
    "CCM": "CCM",
    "SU": "Supercycle",
    "SUPERCYCLE": "Supercycle",
    "SUPE": "Supercycle",
    "CA": "Cannondale",
    "CANNONDALE": "Cannondale",
    "CANN": "Cannondale",
    "RA": "Raleigh",
    "RALEIGH": "Raleigh",
    "RALE": "Raleigh",
    "SC": "Schwinn",
    "SCHWINN": "Schwinn",
    "SCHW": "Schwinn",
    "SPECIALIZED": "Specialized",
    "SPEC": "Specialized",
    "SP": "Specialized",
    "KO": "Kona",
    "KONA": "Kona",
    "GT": "GT",
    "FJ": "Fuji",
    "FUJI": "Fuji",
    "RM": "Rocky Mountain",
    "ROCKY MOUNTAIN": "Rocky Mountain",
    "EMMO": "Emmo",
    "MA": "Marin",
    "MARIN": "Marin",
    "KH": "KHS",
    "KHS": "KHS",
    "DB": "Diamondback",
    "DIAMONDBACK": "Diamondback",
    "DEVINCI": "Devinci",
    "DEVI": "Devinci",
}

UNRECORDED_BRAND_CODES = {
    "",
    "NONE",
    "UNKNOWN",
    "UK",
    "UNK",
    "UNKN",
    "UNKNOWN MAKE",
    "OT",
    "OTHER",
    "OTHE",
    "ZZZ",
    "NA",
    "N/A",
}

PARKING_TYPE_ORDER = ["Ring", "Rack", "Shelter", "Art Stand", "Other", "Unspecified"]


def dump_minified(path, payload):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(payload, f, separators=(",", ":"), ensure_ascii=False)


def round_coords(obj, decimals=5):
    if isinstance(obj, list):
        if len(obj) == 2 and isinstance(obj[0], (int, float)) and isinstance(obj[1], (int, float)):
            return [round(obj[0], decimals), round(obj[1], decimals)]
        return [round_coords(x, decimals) for x in obj]
    return obj


def slim_wards_geojson(geojson):
    features = []
    for feature in geojson.get("features", []):
        props = feature.get("properties", {})
        features.append({
            "type": "Feature",
            "properties": {
                "AREA_SHORT_CODE": props["AREA_SHORT_CODE"],
                "AREA_NAME": props["AREA_NAME"],
            },
            "geometry": {
                "type": feature["geometry"]["type"],
                "coordinates": round_coords(feature["geometry"]["coordinates"], 5),
            },
        })
    return {"type": "FeatureCollection", "features": features}


def point_in_polygon(x, y, poly):
    n = len(poly)
    inside = False
    p1x, p1y = poly[0]
    for i in range(n + 1):
        p2x, p2y = poly[i % n]
        if y > min(p1y, p2y):
            if y <= max(p1y, p2y):
                if x <= max(p1x, p2x):
                    if p1y != p2y:
                        xinters = (y - p1y) * (p2x - p1x) / (p2y - p1y) + p1x
                    if p1x == p2x or x <= xinters:
                        inside = not inside
        p1x, p1y = p2x, p2y
    return inside


def is_point_in_geometry(lng, lat, geometry):
    geom_type = geometry["type"]
    coords = geometry["coordinates"]
    if geom_type == "Polygon":
        if point_in_polygon(lng, lat, coords[0]):
            for hole in coords[1:]:
                if point_in_polygon(lng, lat, hole):
                    return False
            return True
        return False
    if geom_type == "MultiPolygon":
        for poly in coords:
            if point_in_polygon(lng, lat, poly[0]):
                in_hole = False
                for hole in poly[1:]:
                    if point_in_polygon(lng, lat, hole):
                        in_hole = True
                        break
                if not in_hole:
                    return True
        return False
    return False


def normalize_brand(raw_brand):
    cleaned = (raw_brand or "").strip().rstrip("\\").upper()
    if cleaned in UNRECORDED_BRAND_CODES:
        return None
    return BRAND_CODE_MAP.get(cleaned, cleaned.title())


def fetch_wards():
    print("Downloading City Wards GeoJSON...")
    r = requests.get(WARDS_GEOJSON_URL, timeout=30)
    r.raise_for_status()
    geojson = slim_wards_geojson(r.json())
    os.makedirs("data", exist_ok=True)
    dump_minified("data/city-wards.geojson", geojson)
    return extract_wards(geojson)


def extract_wards(geojson):
    wards = []
    for feature in geojson["features"]:
        props = feature["properties"]
        wards.append({
            "code": props["AREA_SHORT_CODE"],
            "name": props["AREA_NAME"],
            "geometry": feature["geometry"],
        })
    return wards


def fetch_all_ckan_records(resource_id, fields=None, max_records=None):
    records = []
    offset = 0
    page_size = 25000

    while True:
        limit = page_size
        if max_records is not None:
            remaining = max_records - len(records)
            if remaining <= 0:
                break
            limit = min(page_size, remaining)

        params = {"resource_id": resource_id, "limit": limit, "offset": offset}
        if fields:
            params["fields"] = fields

        print(f"Fetching resource {resource_id} (offset={offset}, limit={limit})...")
        r = requests.get(CKAN_BASE_URL, params=params, timeout=30)
        r.raise_for_status()
        res = r.json()
        if not res.get("success"):
            raise RuntimeError(f"CKAN API returned error: {res}")
        data = res["result"]
        batch = data["records"]
        if not batch:
            break
        records.extend(batch)
        if len(batch) < limit or len(records) >= data.get("total", 0):
            break
        offset += len(batch)
    return records


def process_ridership_forecast():
    years = np.array([2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025])
    trips = np.array([665000, 830000, 1500000, 1920000, 2440000, 2900000, 3575000, 4600000, 5700000, 6900000, 7800000])
    forecast_years = [2026, 2027, 2028]

    try:
        from statsmodels.tsa.api import Holt

        model = Holt(trips, initialization_method="estimated").fit(smoothing_level=0.6, smoothing_trend=0.2)
        forecast_trips = model.forecast(3)
        residuals = trips - model.fittedvalues
        se = np.std(residuals)
        ci_mult = 1.28
        lower_bounds = forecast_trips - ci_mult * se * np.sqrt(np.arange(1, 4))
        upper_bounds = forecast_trips + ci_mult * se * np.sqrt(np.arange(1, 4))
    except Exception as exc:
        print("statsmodels unavailable, falling back to polynomial trend:", exc)
        coeffs = np.polyfit(years, trips, 2)
        poly = np.poly1d(coeffs)
        forecast_trips = poly(forecast_years)
        residuals = trips - poly(years)
        se = np.std(residuals)
        lower_bounds = forecast_trips - 1.28 * se
        upper_bounds = forecast_trips + 1.28 * se

    return [
        {
            "year": int(year),
            "trips": round(float(forecast_trips[i])),
            "lower_ci": round(float(lower_bounds[i])),
            "upper_ci": round(float(upper_bounds[i])),
        }
        for i, year in enumerate(forecast_years)
    ]


def compute_deseasonalized_anomalies(month_counts):
    """Detect monthly anomalies in standardized TPS reporting (2014-2025).

    Subtracts each calendar month's 2014-2025 mean to remove predictable winter/summer
    seasonality, then flags months exceeding +/-2.0 standard deviations from the
    trailing 12-month residual mean.
    """
    sorted_months = sorted(
        m for m in month_counts.keys()
        if m[:4].isdigit() and 2014 <= int(m[:4]) <= 2025
    )
    if len(sorted_months) < 24:
        return []

    by_calendar_month = defaultdict(list)
    for m_str in sorted_months:
        by_calendar_month[m_str[5:7]].append(month_counts[m_str])

    cal_means = {mm: float(np.mean(vals)) for mm, vals in by_calendar_month.items()}
    residuals = [month_counts[m] - cal_means[m[5:7]] for m in sorted_months]

    anomalies = []
    window = 12
    for i in range(window, len(sorted_months)):
        sub = residuals[i - window : i]
        mean_res = float(np.mean(sub))
        std_res = float(np.std(sub))
        if std_res <= 0:
            continue

        dev = (residuals[i] - mean_res) / std_res
        if abs(dev) > 2.0:
            month_str = sorted_months[i]
            count = int(month_counts[month_str])
            expected = round(cal_means[month_str[5:7]] + mean_res, 1)

            if month_str == "2020-05" and dev < 0:
                label = "First COVID-19 lockdown dip"
            elif "2020-07" <= month_str <= "2020-08" and dev > 0:
                label = "Summer 2020 bike boom surge"
            elif month_str >= "2024-06" and dev < 0:
                label = "Sustained post-2020 summer decline"
            elif dev > 2.0:
                label = f"Above seasonal trend (+{round(dev, 1)}σ)"
            else:
                label = f"Below seasonal trend ({round(dev, 1)}σ)"

            anomalies.append({
                "month": month_str,
                "count": count,
                "expected": expected,
                "sigma": round(float(dev), 2),
                "label": label,
            })

    return anomalies


def process_thefts_data(thefts, snapshot_date):
    by_year = defaultdict(int)
    by_hour = [0] * 24
    by_premises = defaultdict(int)
    by_brand = Counter()
    by_division = defaultdict(int)
    month_counts = defaultdict(int)
    recovered_count = 0
    unrecorded_brand_count = 0
    map_points = []

    for t in thefts:
        year = t.get("OCC_YEAR")
        month = t.get("OCC_MONTH")
        hour_str = t.get("OCC_HOUR")
        premises = t.get("PREMISES_TYPE")
        brand = t.get("BIKE_MAKE")
        status = t.get("STATUS")
        lat = t.get("LAT_WGS84")
        lng = t.get("LONG_WGS84")
        division = t.get("DIVISION")

        if year:
            year_str = str(year)
            by_year[year_str] += 1
            if month in MONTH_MAP and year_str.isdigit():
                month_counts[f"{year_str}-{MONTH_MAP[month]}"] += 1

        hour_val = -1
        if hour_str is not None and hour_str != "":
            try:
                hour_val = int(hour_str)
                if 0 <= hour_val < 24:
                    by_hour[hour_val] += 1
            except ValueError:
                hour_val = -1

        if premises:
            by_premises[premises] += 1

        normalized_brand = normalize_brand(brand)
        if normalized_brand is None:
            unrecorded_brand_count += 1
        else:
            by_brand[normalized_brand] += 1

        if division:
            by_division[division] += 1

        if status == "RECOVERED":
            recovered_count += 1

        if str(year) in ("2024", "2025") and lat and lng:
            try:
                plat = round(float(lat), 5)
                plng = round(float(lng), 5)
                if plat != 0 and plng != 0:
                    map_points.append([
                        plng,
                        plat,
                        hour_val,
                        premises or "Unknown",
                        normalized_brand or "Unrecorded",
                        1 if status == "RECOVERED" else 0,
                        int(year),
                    ])
            except ValueError:
                pass

    top_brands_list = [{"brand": k, "count": v} for k, v in by_brand.most_common(10)]
    anomalies = compute_deseasonalized_anomalies(month_counts)
    total_count = len(thefts)

    thefts_summary = {
        "snapshotDate": snapshot_date,
        "byYear": dict(sorted(by_year.items())),
        "byHour": by_hour,
        "byPremises": dict(by_premises),
        "byDivision": dict(sorted(by_division.items())),
        "topBrands": top_brands_list,
        "unrecordedBrandCount": unrecorded_brand_count,
        "totalCount": total_count,
        "recoveredCount": recovered_count,
        "recoveryRate": (recovered_count / total_count) * 100 if total_count > 0 else 0.0,
        "mapPointsSchema": ["lon", "lat", "hour", "premises", "brand", "recovered", "year"],
        "mapPoints": map_points,
    }
    return thefts_summary, anomalies


def process_parking_data(parking_rows, snapshot_date):
    by_ward = {f"{w:02d}": 0 for w in range(1, 26)}
    unmapped_count = 0
    by_type = defaultdict(int)
    active_count = 0

    type_names = list(PARKING_TYPE_ORDER)
    type_to_idx = {name: idx for idx, name in enumerate(type_names)}
    points = []

    for row in parking_rows:
        raw_ward = row.get("WARD")
        if raw_ward is not None and str(raw_ward).strip().isdigit():
            ward_num = int(str(raw_ward).strip())
            ward_code = f"{ward_num:02d}"
            by_ward[ward_code] = by_ward.get(ward_code, 0) + 1
        else:
            ward_num = 0
            unmapped_count += 1

        raw_type = row.get("ASSETTYPE")
        asset_type = "Unspecified" if (not raw_type or str(raw_type).strip() in ("", "None")) else str(raw_type).strip()
        by_type[asset_type] += 1
        if asset_type not in type_to_idx:
            type_to_idx[asset_type] = len(type_names)
            type_names.append(asset_type)

        if row.get("STATUS") == "Existing":
            active_count += 1

        geom = row.get("geometry")
        lon, lat = None, None
        if geom:
            try:
                g = json.loads(geom) if isinstance(geom, str) else geom
                if g and "coordinates" in g and len(g["coordinates"]) >= 2:
                    lon = round(float(g["coordinates"][0]), 5)
                    lat = round(float(g["coordinates"][1]), 5)
            except Exception:
                pass

        if lon is not None and lat is not None:
            points.append([lon, lat, type_to_idx[asset_type], ward_num])

    aggregates = {
        "snapshotDate": snapshot_date,
        "totalCount": len(parking_rows),
        "activeCount": active_count,
        "unmappedCount": unmapped_count,
        "byWard": dict(sorted(by_ward.items())),
        "byType": dict(sorted(by_type.items(), key=lambda x: x[1], reverse=True)),
    }
    point_payload = {
        "snapshotDate": snapshot_date,
        "typeNames": type_names,
        "points": points,
    }
    return aggregates, point_payload


def process_infrastructure_gap(wards, thefts, parking_aggregates):
    thefts_by_ward = defaultdict(int)
    for t in thefts:
        lng = t.get("LONG_WGS84")
        lat = t.get("LAT_WGS84")
        if lng is None or lat is None or lng == 0 or lat == 0:
            continue
        for w in wards:
            if is_point_in_geometry(lng, lat, w["geometry"]):
                thefts_by_ward[w["code"]] += 1
                break

    parking_by_ward = parking_aggregates["byWard"]
    ratios = {}
    for w in wards:
        code = w["code"]
        t_count = thefts_by_ward[code]
        p_count = parking_by_ward.get(code, 0)
        ratios[code] = t_count / p_count if p_count > 0 else float(t_count)

    max_ratio = max(ratios.values()) if ratios else 1.0
    mean_ratio = float(np.mean(list(ratios.values()))) if ratios else 1.0

    gap_scores = []
    for w in wards:
        code = w["code"]
        t_count = thefts_by_ward[code]
        p_count = parking_by_ward.get(code, 0)
        ratio = ratios[code]

        if ratio > mean_ratio:
            score = -5.0 * (ratio - mean_ratio) / (max_ratio - mean_ratio) if max_ratio > mean_ratio else -5.0
        else:
            score = 5.0 * (1.0 - ratio / mean_ratio) if mean_ratio > 0 else 0.0

        gap_scores.append({
            "ward_code": code,
            "ward_name": w["name"],
            "thefts": int(t_count),
            "parking": int(p_count),
            "thefts_per_parking": round(float(ratio), 2),
            "gap_score": round(float(score), 2),
        })

    gap_scores.sort(key=lambda x: x["gap_score"])
    return gap_scores


def rebuild_offline(snapshot_date, enrich_from_ckan_limit=None):
    """Rebuild and minify split JSON artifacts from local data/ without breaking verified counts."""
    print("Running offline rebuild from local data/ snapshot...")

    # 1. Minify city-wards.geojson
    with open("data/city-wards.geojson", encoding="utf-8") as f:
        wards_geo = slim_wards_geojson(json.load(f))
    dump_minified("data/city-wards.geojson", wards_geo)

    # 2. Fix ridership-summary.json URL and minify
    with open("data/ridership-summary.json", encoding="utf-8") as f:
        ridership = json.load(f)
    for row in ridership:
        if "url" in row and "open.toronto.ca/wp-content/" in row["url"]:
            row["url"] = row["url"].replace("open.toronto.ca/wp-content/", "www.toronto.ca/wp-content/")
    dump_minified("data/ridership-summary.json", ridership)

    # 3. Split parking-summary.json into parking-aggregates.json + parking-points.json
    if os.path.exists("data/parking-summary.json"):
        with open("data/parking-summary.json", encoding="utf-8") as f:
            parking_legacy = json.load(f)
        aggregates, point_payload = process_parking_data(parking_legacy["raw"], snapshot_date)
        # Preserve exact verified counts from snapshot
        aggregates["totalCount"] = parking_legacy["totalCount"]
        aggregates["activeCount"] = parking_legacy["activeCount"]
        dump_minified("data/parking-aggregates.json", aggregates)
        dump_minified("data/parking-points.json", point_payload)
    else:
        with open("data/parking-aggregates.json", encoding="utf-8") as f:
            aggregates = json.load(f)
        aggregates["snapshotDate"] = snapshot_date
        dump_minified("data/parking-aggregates.json", aggregates)

    # 4. Compact thefts-summary.json while keeping exact verified counts
    with open("data/thefts-summary.json", encoding="utf-8") as f:
        thefts_snap = json.load(f)

    # Compact mapPoints if currently stored as dicts
    raw_mp = thefts_snap.get("mapPoints", [])
    compact_mp = []
    for p in raw_mp:
        if isinstance(p, list):
            compact_mp.append(p)
        else:
            hour_raw = p.get("OCC_HOUR")
            hour_val = int(hour_raw) if (hour_raw is not None and str(hour_raw).isdigit()) else -1
            norm_brand = normalize_brand(p.get("BIKE_MAKE")) or "Unrecorded"
            compact_mp.append([
                round(float(p["LONG_WGS84"]), 5),
                round(float(p["LAT_WGS84"]), 5),
                hour_val,
                p.get("PREMISES_TYPE") or "Unknown",
                norm_brand,
                1 if p.get("STATUS") == "RECOVERED" else 0,
                int(p.get("OCC_YEAR", 2024)),
            ])

    anomalies = None
    if enrich_from_ckan_limit:
        print(f"Enriching cleaned topBrands and 2014-2025 anomalies from exact first {enrich_from_ckan_limit} CKAN records...")
        ckan_slice = fetch_all_ckan_records(
            THEFTS_RESOURCE_ID,
            fields="OCC_YEAR,OCC_MONTH,BIKE_MAKE",
            max_records=enrich_from_ckan_limit,
        )
        brand_counts = Counter()
        unrecorded = 0
        month_counts = defaultdict(int)
        for rec in ckan_slice:
            norm = normalize_brand(rec.get("BIKE_MAKE"))
            if norm is None:
                unrecorded += 1
            else:
                brand_counts[norm] += 1
            y = str(rec.get("OCC_YEAR", ""))
            m = rec.get("OCC_MONTH")
            if y.isdigit() and 2014 <= int(y) <= 2025 and m in MONTH_MAP:
                month_counts[f"{y}-{MONTH_MAP[m]}"] += 1

        top_brands = [{"brand": k, "count": v} for k, v in brand_counts.most_common(10)]
        unrecorded_brand_count = unrecorded
        anomalies = compute_deseasonalized_anomalies(month_counts)
    else:
        # Offline fallback: clean existing topBrands entries directly
        merged = Counter()
        unrecorded_brand_count = thefts_snap.get("unrecordedBrandCount", 0)
        for item in thefts_snap.get("topBrands", []):
            norm = normalize_brand(item["brand"])
            if norm is None:
                unrecorded_brand_count += item["count"]
            else:
                merged[norm] += item["count"]
        top_brands = [{"brand": k, "count": v} for k, v in merged.most_common(10)]

    thefts_out = {
        "snapshotDate": snapshot_date,
        "byYear": dict(sorted(thefts_snap["byYear"].items())),
        "byHour": thefts_snap["byHour"],
        "byPremises": thefts_snap["byPremises"],
        "byDivision": dict(sorted(thefts_snap["byDivision"].items())),
        "topBrands": top_brands,
        "unrecordedBrandCount": unrecorded_brand_count,
        "totalCount": thefts_snap["totalCount"],
        "recoveredCount": thefts_snap["recoveredCount"],
        "recoveryRate": thefts_snap["recoveryRate"],
        "mapPointsSchema": ["lon", "lat", "hour", "premises", "brand", "recovered", "year"],
        "mapPoints": compact_mp,
    }
    dump_minified("data/thefts-summary.json", thefts_out)

    # 5. Update ml-models.json
    with open("data/ml-models.json", encoding="utf-8") as f:
        ml = json.load(f)

    ml_out = {
        "snapshotDate": snapshot_date,
        "anomalyWindow": "2014-2025",
        "anomalyMethod": "Deseasonalized rolling 12-month z-score (+/-2.0 sigma)",
        "ridership_forecast": ml["ridership_forecast"],
        "theft_anomalies": anomalies if anomalies is not None else [
            a for a in ml.get("theft_anomalies", [])
            if a.get("month", "")[:4].isdigit() and 2014 <= int(a["month"][:4]) <= 2025
        ],
        "infrastructure_gap": ml["infrastructure_gap"],
    }
    dump_minified("data/ml-models.json", ml_out)
    print("Offline rebuild completed.")


def run_live_pipeline(snapshot_date):
    print("Running full live CKAN precomputation pipeline...")
    os.makedirs("data", exist_ok=True)

    wards = fetch_wards()
    parking = fetch_all_ckan_records(
        PARKING_RESOURCE_ID,
        fields="WARD,ASSETTYPE,STATUS,geometry",
    )
    thefts = fetch_all_ckan_records(
        THEFTS_RESOURCE_ID,
        fields="OCC_YEAR,OCC_MONTH,OCC_HOUR,PREMISES_TYPE,BIKE_MAKE,STATUS,LONG_WGS84,LAT_WGS84,DIVISION",
    )

    parking_aggregates, parking_points = process_parking_data(parking, snapshot_date)
    thefts_summary, anomalies = process_thefts_data(thefts, snapshot_date)
    ridership_forecast = process_ridership_forecast()
    gap_analysis = process_infrastructure_gap(wards, thefts, parking_aggregates)

    dump_minified("data/thefts-summary.json", thefts_summary)
    dump_minified("data/parking-aggregates.json", parking_aggregates)
    dump_minified("data/parking-points.json", parking_points)
    dump_minified(
        "data/ml-models.json",
        {
            "snapshotDate": snapshot_date,
            "anomalyWindow": "2014-2025",
            "anomalyMethod": "Deseasonalized rolling 12-month z-score (+/-2.0 sigma)",
            "ridership_forecast": ridership_forecast,
            "theft_anomalies": anomalies,
            "infrastructure_gap": gap_analysis,
        },
    )
    print("Live precomputation completed.")


def main():
    parser = argparse.ArgumentParser(description="Precompute Toronto cycling datasets for static hosting.")
    parser.add_argument(
        "--offline-rebuild",
        action="store_true",
        help="Rebuild and minify split JSON files from local data/ without full CKAN download.",
    )
    parser.add_argument(
        "--enrich-snapshot-limit",
        type=int,
        default=None,
        help="Optional CKAN record cap for enriching brand and monthly anomaly series on the verified snapshot.",
    )
    parser.add_argument(
        "--snapshot-date",
        default=date.today().isoformat(),
        help="ISO snapshot date string (YYYY-MM-DD).",
    )
    args = parser.parse_args()

    if args.offline_rebuild:
        rebuild_offline(args.snapshot_date, enrich_from_ckan_limit=args.enrich_snapshot_limit)
    else:
        run_live_pipeline(args.snapshot_date)


if __name__ == "__main__":
    main()
