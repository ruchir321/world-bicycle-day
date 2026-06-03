import os
import json
import numpy as np
import requests
from datetime import datetime
from collections import defaultdict

# CKAN Resource IDs
THEFTS_RESOURCE_ID = "34e4206d-549e-4957-a0da-093d703a1c62"
PARKING_RESOURCE_ID = "e0700d94-0c4d-4058-9354-a4b397c0b249"

WARDS_GEOJSON_URL = "https://ckan0.cf.opendata.inter.prod-toronto.ca/dataset/5e7a8234-f805-43ac-820f-03d7c360b588/resource/737b29e0-8329-4260-b6af-21555ab24f28/download/city-wards-data-4326.geojson"
CKAN_BASE_URL = "https://ckan0.cf.opendata.inter.prod-toronto.ca/api/3/action/datastore_search"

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
    elif geom_type == "MultiPolygon":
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

def fetch_wards():
    print("Downloading City Wards GeoJSON...")
    r = requests.get(WARDS_GEOJSON_URL)
    r.raise_for_status()
    geojson = r.json()
    
    # Save a copy of the raw GeoJSON for the Leaflet map to bypass CORS!
    os.makedirs("data", exist_ok=True)
    with open("data/city-wards.geojson", "w") as f:
        json.dump(geojson, f)
        
    wards = []
    for feature in geojson["features"]:
        props = feature["properties"]
        wards.append({
            "code": props["AREA_SHORT_CODE"],
            "name": props["AREA_NAME"],
            "geometry": feature["geometry"]
        })
    print(f"Loaded {len(wards)} wards.")
    return wards

def fetch_all_ckan_records(resource_id, fields=None):
    records = []
    offset = 0
    limit = 25000
    params = {
        "resource_id": resource_id,
        "limit": limit,
        "offset": offset
    }
    if fields:
        params["fields"] = fields

    while True:
        print(f"Fetching resource {resource_id} (offset={offset})...")
        r = requests.get(CKAN_BASE_URL, params=params)
        r.raise_for_status()
        res = r.json()
        if not res.get("success"):
            print("CKAN error:", res)
            break
        data = res["result"]
        batch = data["records"]
        if not batch:
            break
        records.extend(batch)
        print(f"Retrieved {len(batch)} records (total: {len(records)})")
        if len(batch) < limit or len(records) >= data.get("total", 0):
            break
        offset += limit
        params["offset"] = offset
    return records

def process_ridership_forecast():
    # Historical data from 2015 to 2025
    years = np.array([2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025])
    trips = np.array([665000, 830000, 1500000, 1920000, 2440000, 2900000, 3575000, 4600000, 5700000, 6900000, 7800000])

    print("Fitting ridership growth forecast...")
    try:
        from statsmodels.tsa.api import Holt
        # Holt's linear exponential smoothing
        model = Holt(trips, initialization_method="estimated").fit(smoothing_level=0.6, smoothing_trend=0.2)
        forecast_years = [2026, 2027, 2028]
        forecast_trips = model.forecast(3)
        
        # Calculate residuals and approximate standard error for confidence intervals
        residuals = trips - model.fittedvalues
        se = np.std(residuals)
        # 80% confidence interval multiplier (approx 1.28)
        ci_mult = 1.28
        lower_bounds = forecast_trips - ci_mult * se * np.sqrt(np.arange(1, 4))
        upper_bounds = forecast_trips + ci_mult * se * np.sqrt(np.arange(1, 4))
    except Exception as e:
        print("statsmodels forecasting failed, falling back to numpy regression:", e)
        # Fallback: quadratic regression
        coeffs = np.polyfit(years, trips, 2)
        p = np.poly1d(coeffs)
        forecast_years = [2026, 2027, 2028]
        forecast_trips = p(forecast_years)
        # Residuals
        residuals = trips - p(years)
        se = np.std(residuals)
        lower_bounds = forecast_trips - 1.28 * se
        upper_bounds = forecast_trips + 1.28 * se

    forecast_data = []
    for i, year in enumerate(forecast_years):
        forecast_data.append({
            "year": int(year),
            "trips": round(float(forecast_trips[i])),
            "lower_ci": round(float(lower_bounds[i])),
            "upper_ci": round(float(upper_bounds[i]))
        })
    return forecast_data

def process_thefts_data(thefts):
    print("Compiling thefts summary statistics and map data...")
    byYear = defaultdict(int)
    byHour = [0] * 24
    byPremises = defaultdict(int)
    byBrand = defaultdict(int)
    byDivision = defaultdict(int)
    recovered_count = 0
    stolen_count = 0
    map_points = []

    # Mapping month names to 2-digit numbers for sorting
    month_map = {
        "January": "01", "February": "02", "March": "03", "April": "04",
        "May": "05", "June": "06", "July": "07", "August": "08",
        "September": "09", "October": "10", "November": "11", "December": "12"
    }

    month_counts = defaultdict(int)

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
            byYear[str(year)] += 1
            if month:
                m_num = month_map.get(month, "01")
                month_counts[f"{year}-{m_num}"] += 1

        if hour_str is not None and hour_str != "":
            try:
                hour = int(hour_str)
                if 0 <= hour < 24:
                    byHour[hour] += 1
            except ValueError:
                pass

        if premises:
            byPremises[premises] += 1

        if brand:
            brand_clean = brand.strip().upper()
            if brand_clean and brand_clean not in ["NONE", "UNKNOWN"]:
                byBrand[brand_clean] += 1

        if division:
            byDivision[division] += 1

        if status == "RECOVERED":
            recovered_count += 1
        elif status == "STOLEN":
            stolen_count += 1

        # Keep map points for 2024 and 2025 to optimize size (about 8,000 points)
        if year in ["2024", "2025", 2024, 2025] and lat and lng:
            try:
                plat = float(lat)
                plng = float(lng)
                if plat != 0 and plng != 0:
                    map_points.append({
                        "LAT_WGS84": plat,
                        "LONG_WGS84": plng,
                        "BIKE_MAKE": brand,
                        "PREMISES_TYPE": premises,
                        "OCC_HOUR": hour_str,
                        "STATUS": status,
                        "OCC_YEAR": int(year)
                    })
            except ValueError:
                pass

    # Sort brands
    top_brands = sorted(byBrand.items(), key=lambda x: x[1], reverse=True)[:10]
    top_brands_list = [{"brand": k, "count": v} for k, v in top_brands]

    # Roll mean anomalies on monthly count
    sorted_months = sorted(month_counts.keys())
    counts = [month_counts[m] for m in sorted_months]
    window = 12
    anomalies = []

    for i in range(len(counts)):
        if i < window:
            sub = counts[0:i+1]
        else:
            sub = counts[i-window+1:i+1]
        
        mean = np.mean(sub)
        std = np.std(sub) if len(sub) > 1 else 0

        if i >= 6 and std > 0:
            count = counts[i]
            dev = (count - mean) / std
            if abs(dev) > 2.0:
                month_str = sorted_months[i]
                label = ""
                if "2020-04" <= month_str <= "2020-07" and dev < 0:
                    label = "First COVID lockdowns (unusually low thefts)"
                elif "2020-08" <= month_str <= "2020-10" and dev > 0:
                    label = "Late summer bike boom spike"
                elif dev > 2.0:
                    label = f"Significant surge (+{round(dev,1)}σ)"
                elif dev < -2.0:
                    label = f"Significant drop ({round(dev,1)}σ)"

                anomalies.append({
                    "month": month_str,
                    "count": int(count),
                    "expected": round(float(mean), 1),
                    "sigma": round(float(dev), 2),
                    "label": label
                })

    thefts_summary = {
        "byYear": byYear,
        "byHour": byHour,
        "byPremises": byPremises,
        "byDivision": byDivision,
        "topBrands": top_brands_list,
        "totalCount": len(thefts),
        "recoveredCount": recovered_count,
        "recoveryRate": (recovered_count / len(thefts)) * 100 if len(thefts) > 0 else 0.0,
        "mapPoints": map_points
    }
    
    return thefts_summary, anomalies

def process_parking_data(parking):
    print("Compiling parking summary statistics and map data...")
    byWard = defaultdict(int)
    byType = defaultdict(int)
    activeCount = 0
    map_points = []

    for p in parking:
        ward = p.get("WARD")
        asset = p.get("ASSETTYPE")
        status = p.get("STATUS")
        geom = p.get("geometry")

        if ward:
            ward_code = str(ward).zfill(2)
            byWard[ward_code] += 1

        if asset:
            byType[asset] += 1

        if status == "Existing":
            activeCount += 1

        lat, lon = None, None
        if geom:
            try:
                g = json.loads(geom) if isinstance(geom, str) else geom
                if g and "coordinates" in g:
                    lon = g["coordinates"][0]
                    lat = g["coordinates"][1]
            except Exception:
                pass

        if lat and lon:
            map_points.append({
                "geometry": {"type": "Point", "coordinates": [lon, lat]},
                "ASSETTYPE": asset,
                "STATUS": status,
                "WARD": ward,
                "ADDRESSNUMBERTEXT": p.get("ADDRESSNUMBERTEXT", ""),
                "ADDRESSSTREET": p.get("ADDRESSSTREET", "")
            })

    parking_summary = {
        "raw": map_points,
        "byWard": byWard,
        "byType": byType,
        "totalCount": len(parking),
        "activeCount": activeCount
    }
    return parking_summary

def process_infrastructure_gap(wards, thefts, parking_summary):
    print("Calculating Infrastructure Gap Index...")
    thefts_by_ward = defaultdict(int)
    
    for i, t in enumerate(thefts):
        lng = t.get("LONG_WGS84")
        lat = t.get("LAT_WGS84")
        if lng is None or lat is None or lng == 0 or lat == 0:
            continue

        # Find ward
        for w in wards:
            if is_point_in_geometry(lng, lat, w["geometry"]):
                thefts_by_ward[w["code"]] += 1
                break

    parking_by_ward = parking_summary["byWard"]
    
    ratios = {}
    for w in wards:
        code = w["code"]
        t_count = thefts_by_ward[code]
        p_count = parking_by_ward[code]
        ratio = t_count / p_count if p_count > 0 else t_count
        ratios[code] = ratio

    max_ratio = max(ratios.values()) if ratios else 1.0
    mean_ratio = np.mean(list(ratios.values())) if ratios else 1.0

    gap_scores = []
    for w in wards:
        code = w["code"]
        name = w["name"]
        t_count = thefts_by_ward[code]
        p_count = parking_by_ward[code]
        ratio = ratios[code]

        if ratio > mean_ratio:
            score = -5.0 * (ratio - mean_ratio) / (max_ratio - mean_ratio) if max_ratio > mean_ratio else -5.0
        else:
            score = 5.0 * (1.0 - ratio / mean_ratio) if mean_ratio > 0 else 0.0

        gap_scores.append({
            "ward_code": code,
            "ward_name": name,
            "thefts": int(t_count),
            "parking": int(p_count),
            "thefts_per_parking": round(float(ratio), 2),
            "gap_score": round(float(score), 2)
        })

    gap_scores.sort(key=lambda x: x["gap_score"])
    return gap_scores

def main():
    print("Starting ML precomputation script...")
    os.makedirs("data", exist_ok=True)
    
    # 1. Fetch Wards
    wards = fetch_wards()

    # 2. Fetch Parking
    parking = fetch_all_ckan_records(PARKING_RESOURCE_ID, fields="WARD,ASSETTYPE,STATUS,geometry,ADDRESSNUMBERTEXT,ADDRESSSTREET")

    # 3. Fetch Thefts
    thefts = fetch_all_ckan_records(THEFTS_RESOURCE_ID, fields="OCC_YEAR,OCC_MONTH,OCC_DOW,OCC_HOUR,PREMISES_TYPE,BIKE_MAKE,STATUS,LONG_WGS84,LAT_WGS84,DIVISION")

    # 4. Perform Data transforms
    parking_summary = process_parking_data(parking)
    thefts_summary, anomalies = process_thefts_data(thefts)
    
    ridership_forecast = process_ridership_forecast()
    gap_analysis = process_infrastructure_gap(wards, thefts, parking_summary)

    # 5. Output static summaries
    print("Saving summary files...")
    
    with open("data/thefts-summary.json", "w") as f:
        json.dump(thefts_summary, f, indent=2)
        
    with open("data/parking-summary.json", "w") as f:
        json.dump(parking_summary, f, indent=2)

    output_ml = {
        "ridership_forecast": ridership_forecast,
        "theft_anomalies": anomalies,
        "infrastructure_gap": gap_analysis,
        "last_updated": datetime.now().strftime("%B %d, %Y at %I:%M %p")
    }
    
    with open("data/ml-models.json", "w") as f:
        json.dump(output_ml, f, indent=2)
        
    print("All static data compilation completed successfully!")

if __name__ == "__main__":
    main()
