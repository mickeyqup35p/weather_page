#!/usr/bin/env python3
"""
Fetch Taiwan weather and environmental open data from CWA & MOENV,
and output a unified static JSON file at data/weather-data.json.
Designed to run hourly via GitHub Actions (no backend/database needed).
"""

import json
import math
import os
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

TZ_TW = timezone(timedelta(hours=8))
OUTPUT_PATH = os.path.join("data", "weather-data.json")

# Representative Taiwan locations (covering main island + islands + high mountains)
STATIONS = [
    {"id": "taipei", "name": "台北市", "lat": 25.0375, "lon": 121.5637, "region": "北部"},
    {"id": "newtaipei", "name": "新北市", "lat": 25.0123, "lon": 121.4657, "region": "北部"},
    {"id": "keelung", "name": "基隆市", "lat": 25.1276, "lon": 121.7392, "region": "北部"},
    {"id": "taoyuan", "name": "桃園市", "lat": 24.9936, "lon": 121.3010, "region": "北部"},
    {"id": "hsinchu", "name": "新竹市", "lat": 24.8138, "lon": 120.9675, "region": "竹苗"},
    {"id": "miaoli", "name": "苗栗縣", "lat": 24.5602, "lon": 120.8214, "region": "竹苗"},
    {"id": "taichung", "name": "台中市", "lat": 24.1477, "lon": 120.6736, "region": "中部"},
    {"id": "changhua", "name": "彰化縣", "lat": 24.0518, "lon": 120.5161, "region": "中部"},
    {"id": "nantou", "name": "南投縣", "lat": 23.9610, "lon": 120.9719, "region": "中部"},
    {"id": "yushan", "name": "玉山", "lat": 23.4875, "lon": 120.9595, "region": "中部"},
    {"id": "yunlin", "name": "雲林縣", "lat": 23.7092, "lon": 120.4313, "region": "雲嘉南"},
    {"id": "chiayi", "name": "嘉義市", "lat": 23.4801, "lon": 120.4491, "region": "雲嘉南"},
    {"id": "alishan", "name": "阿里山", "lat": 23.5082, "lon": 120.8132, "region": "雲嘉南"},
    {"id": "tainan", "name": "台南市", "lat": 22.9997, "lon": 120.2270, "region": "雲嘉南"},
    {"id": "kaohsiung", "name": "高雄市", "lat": 22.6273, "lon": 120.3014, "region": "高屏"},
    {"id": "pingtung", "name": "屏東縣", "lat": 22.5519, "lon": 120.5487, "region": "高屏"},
    {"id": "hengchun", "name": "恆春", "lat": 22.0039, "lon": 120.7463, "region": "高屏"},
    {"id": "yilan", "name": "宜蘭縣", "lat": 24.7021, "lon": 121.7378, "region": "宜蘭"},
    {"id": "hualien", "name": "花蓮縣", "lat": 23.9872, "lon": 121.6015, "region": "花東"},
    {"id": "taitung", "name": "台東縣", "lat": 22.7583, "lon": 121.1444, "region": "花東"},
    {"id": "penghu", "name": "澎湖縣", "lat": 23.5712, "lon": 119.5793, "region": "離島"},
]


def fetch_json(url, timeout=25):
    req = urllib.request.Request(url, headers={"User-Agent": "TaiwanWeather3D/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def load_existing():
    if os.path.exists(OUTPUT_PATH):
        try:
            with open(OUTPUT_PATH, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            pass
    return None


def try_fetch_cwa_forecast(api_key):
    """Fetch 3-day county forecast (F-D0047-089) from CWA."""
    if not api_key:
        return None
    url = (
        "https://opendata.cwa.gov.tw/api/v1/rest/datastore/F-D0047-089"
        f"?Authorization={urllib.parse.quote(api_key)}&format=JSON"
    )
    try:
        data = fetch_json(url)
        if data.get("success") == "true":
            return data
    except Exception as e:
        print(f"CWA forecast fetch warning: {e}")
    return None


def try_fetch_moenv_aqi(api_key):
    """Fetch hourly AQI observations (aqx_p_432) and 3-day forecast (aqf_p_01) from MOENV."""
    if not api_key:
        return None, None
    obs = None
    fcst = None
    try:
        obs_url = f"https://data.moenv.gov.tw/api/v2/aqx_p_432?api_key={urllib.parse.quote(api_key)}&limit=100&format=JSON"
        obs = fetch_json(obs_url)
    except Exception as e:
        print(f"MOENV AQI obs fetch warning: {e}")
    try:
        fcst_url = f"https://data.moenv.gov.tw/api/v2/aqf_p_01?api_key={urllib.parse.quote(api_key)}&limit=50&format=JSON"
        fcst = fetch_json(fcst_url)
    except Exception as e:
        print(f"MOENV AQI forecast fetch warning: {e}")
    return obs, fcst


def try_fetch_moenv_uv(api_key):
    """Fetch UV observations (uv_p_01) from MOENV."""
    if not api_key:
        return None
    try:
        url = f"https://data.moenv.gov.tw/api/v2/uv_p_01?api_key={urllib.parse.quote(api_key)}&limit=50&format=JSON"
        return fetch_json(url)
    except Exception as e:
        print(f"MOENV UV fetch warning: {e}")
    return None


def generate_baseline_data(now):
    """
    Generate physically realistic baseline/fallback data for all 4 modes
    when API keys are absent or specific endpoints are unavailable.
    """
    base_hour = now.replace(minute=0, second=0, microsecond=0)

    # 1. Rainfall & Temperature: 25 steps (now + 72h every 3h)
    weather_times = [base_hour + timedelta(hours=3 * i) for i in range(25)]
    rainfall_frames = []
    temp_frames = []

    for step_idx, t in enumerate(weather_times):
        hour = t.hour
        # Diurnal temperature wave peaking at 14:00, lowest at 05:00
        diurnal = math.sin((hour - 8) / 24.0 * 2 * math.pi) * 3.8
        rain_band_lat = 25.1 - (step_idx * 0.08)  # slow northeast monsoon / frontal band

        r_vals = []
        t_vals = []
        for s in STATIONS:
            lat, lon = s["lat"], s["lon"]
            # Temperature: warmer in south, cooler in north & mountains
            base_temp = 20.5 + (25.2 - lat) * 1.45
            if s["id"] == "yushan":
                base_temp -= 16.5
            elif s["id"] == "alishan":
                base_temp -= 9.5
            elif s["id"] == "nantou":
                base_temp -= 2.0

            temp = round(base_temp + diurnal + math.sin(step_idx * 0.4 + lon) * 0.8, 1)
            t_vals.append(temp)

            # Rainfall: northeast windward (Keelung, Yilan, Taipei) + moving band
            dist_band = abs(lat - (24.5 + math.sin(step_idx * 0.25) * 0.9))
            windward = 1.0 if (lon > 121.4 and lat > 24.2) else 0.35
            rain_raw = max(0.0, (1.8 - dist_band * 1.6) * 12.0 * windward + math.sin(step_idx * 0.7 + lat * 2) * 3.5)
            # Keep some areas dry
            if rain_raw < 1.2:
                rain_raw = 0.0
            r_vals.append(round(rain_raw, 1))

        rainfall_frames.append({"time": t.isoformat(), "type": "forecast", "values": r_vals})
        temp_frames.append({"time": t.isoformat(), "type": "forecast", "values": t_vals})

    # 2. AQI: 24h past hourly + 3 daily forecasts = 27 steps
    aqi_frames = []
    for i in range(-23, 1):
        t = base_hour + timedelta(hours=i)
        vals = []
        for s in STATIONS:
            # Western plains (高屏, 雲嘉南, 中部) slightly higher AQI than eastern Taiwan
            base_aqi = 32
            if s["region"] in ("高屏", "雲嘉南"):
                base_aqi = 74
            elif s["region"] == "中部":
                base_aqi = 62
            elif s["region"] in ("北部", "竹苗"):
                base_aqi = 48
            elif s["region"] in ("花東", "宜蘭"):
                base_aqi = 24
            rush_hour = 12 * math.exp(-((t.hour - 9) ** 2) / 10.0) + 14 * math.exp(-((t.hour - 19) ** 2) / 12.0)
            val = max(12, min(180, round(base_aqi + rush_hour + math.sin(i * 0.3 + s["lon"] * 3) * 8)))
            vals.append(val)
        aqi_frames.append({"time": t.isoformat(), "type": "observation", "values": vals})

    for d in range(1, 4):
        t = (base_hour + timedelta(days=d)).replace(hour=12)
        vals = []
        for s in STATIONS:
            base_aqi = 68 if s["region"] in ("高屏", "雲嘉南") else (52 if s["region"] == "中部" else 36)
            if s["region"] in ("花東", "宜蘭"):
                base_aqi = 25
            vals.append(max(15, round(base_aqi + math.sin(d + s["lat"]) * 10)))
        aqi_frames.append({"time": t.isoformat(), "type": "forecast", "values": vals})

    # 3. UV Index: 24h past hourly + 3 daily max forecasts = 27 steps
    uv_frames = []
    for i in range(-23, 1):
        t = base_hour + timedelta(hours=i)
        vals = []
        for s in STATIONS:
            # Solar elevation roughly 06:00 - 18:00
            if 6 <= t.hour <= 18:
                solar = math.sin((t.hour - 6) / 12.0 * math.pi)
                lat_factor = 1.0 + (25.2 - s["lat"]) * 0.08
                elev_factor = 1.25 if s["id"] in ("yushan", "alishan") else 1.0
                uv = round(max(0.0, solar * 8.5 * lat_factor * elev_factor), 1)
            else:
                uv = 0.0
            vals.append(uv)
        uv_frames.append({"time": t.isoformat(), "type": "observation", "values": vals})

    for d in range(1, 4):
        t = (base_hour + timedelta(days=d)).replace(hour=12)
        vals = []
        for s in STATIONS:
            lat_factor = 1.0 + (25.2 - s["lat"]) * 0.09
            elev_factor = 1.25 if s["id"] in ("yushan", "alishan") else 1.0
            uv = round(7.5 * lat_factor * elev_factor + math.cos(d + s["lon"]) * 0.8, 1)
            vals.append(max(1.0, uv))
        uv_frames.append({"time": t.isoformat(), "type": "forecast", "values": vals})

    return {
        "updatedAt": now.isoformat(),
        "source": "demo-baseline",
        "stations": STATIONS,
        "modes": {
            "rainfall": {"unit": "mm", "frames": rainfall_frames},
            "temperature": {"unit": "°C", "frames": temp_frames},
            "aqi": {"unit": "AQI", "frames": aqi_frames},
            "uv": {"unit": "UVI", "frames": uv_frames},
        },
    }


def main():
    now = datetime.now(TZ_TW)
    cwa_key = os.environ.get("CWA_API_KEY", "").strip()
    moenv_key = os.environ.get("MOENV_API_KEY", "").strip()

    dataset = generate_baseline_data(now)
    sources_used = []

    # Overlay live CWA forecast if key is provided
    cwa_data = try_fetch_cwa_forecast(cwa_key)
    if cwa_data:
        try:
            locations = cwa_data.get("records", {}).get("Locations", [{}])[0].get("Location", [])
            if locations:
                sources_used.append("CWA")
                # Map county names to station indices
                name_map = {s["name"][:2]: idx for idx, s in enumerate(STATIONS)}
                for loc in locations:
                    loc_name = loc.get("LocationName", "")[:2]
                    if loc_name not in name_map:
                        continue
                    s_idx = name_map[loc_name]
                    for elem in loc.get("WeatherElement", []):
                        ename = elem.get("ElementName", "")
                        times = elem.get("Time", [])
                        if ename == "溫度":
                            for f_idx, t_entry in enumerate(times[: len(dataset["modes"]["temperature"]["frames"])]):
                                val = t_entry.get("ElementValue", [{}])[0].get("Temperature")
                                if val is not None:
                                    dataset["modes"]["temperature"]["frames"][f_idx]["values"][s_idx] = float(val)
                        elif "降雨機率" in ename:
                            for f_idx, t_entry in enumerate(times[: len(dataset["modes"]["rainfall"]["frames"])]):
                                val = t_entry.get("ElementValue", [{}])[0].get("ProbabilityOfPrecipitation")
                                if val is not None and val != "-":
                                    # Convert PoP (%) to estimated mm/3h for visualization if actual QPF isn't present
                                    pop = float(val)
                                    est_mm = round((pop / 100.0) ** 1.6 * 25.0, 1) if pop >= 20 else 0.0
                                    dataset["modes"]["rainfall"]["frames"][f_idx]["values"][s_idx] = est_mm
        except Exception as e:
            print(f"Error parsing CWA data: {e}")

    # Overlay live MOENV AQI & UV if key is provided
    def extract_records(payload):
        if isinstance(payload, list):
            return payload
        if isinstance(payload, dict):
            return payload.get("records") or []
        return []

    aqi_obs, aqi_fcst = try_fetch_moenv_aqi(moenv_key)
    aqi_records = extract_records(aqi_obs)
    if aqi_records:
        sources_used.append("MOENV-AQI")
        # Update the latest observation frame (index 23) with nearest station AQI
        latest_frame = dataset["modes"]["aqi"]["frames"][23]["values"]
        for s_idx, s in enumerate(STATIONS):
            best_dist = 999.0
            best_aqi = None
            for rec in aqi_records:
                try:
                    rlat = float(rec.get("latitude", 0))
                    rlon = float(rec.get("longitude", 0))
                    raqi = int(rec.get("aqi", -1))
                    if raqi < 0:
                        continue
                    d = (rlat - s["lat"]) ** 2 + (rlon - s["lon"]) ** 2
                    if d < best_dist:
                        best_dist = d
                        best_aqi = raqi
                except Exception:
                    continue
            if best_aqi is not None:
                latest_frame[s_idx] = best_aqi

    uv_obs = try_fetch_moenv_uv(moenv_key)
    uv_records = extract_records(uv_obs)
    if uv_records:
        sources_used.append("MOENV-UV")
        latest_uv = dataset["modes"]["uv"]["frames"][23]["values"]
        for s_idx, s in enumerate(STATIONS):
            for rec in uv_records:
                county = rec.get("county", "").replace("臺", "台")[:2]
                if county and county == s["name"][:2]:
                    try:
                        uvi = float(rec.get("uvi", -1))
                        if uvi >= 0:
                            latest_uv[s_idx] = round(uvi, 1)
                    except Exception:
                        pass

    if sources_used:
        dataset["source"] = "+".join(sources_used)

    os.makedirs("data", exist_ok=True)
    with open(OUTPUT_PATH, "w", encoding="utf-8") as f:
        json.dump(dataset, f, ensure_ascii=False, separators=(",", ":"))
    print(f"Wrote {OUTPUT_PATH} (source={dataset['source']}, updatedAt={dataset['updatedAt']})")


if __name__ == "__main__":
    main()
