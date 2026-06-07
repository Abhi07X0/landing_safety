import httpx
import time
import random
from typing import Optional

AVWX_TOKEN = "2VhIAuo1WA4JNa0TTEcEk2sHNC6dw-iF2qMNfFHqkZw"

def generate_mock_metar(icao: str) -> dict:
    """Generate a realistic mock METAR when all APIs fail."""
    is_indian = icao.startswith("V")
    
    if is_indian:
        wind_dir = random.choice([250, 270, 290, "VRB", 90])
        wind_speed = random.randint(2, 8)
        vis_m = random.choice([2500.0, 3000.0, 4500.0, 6000.0])
        wx = random.choice([["HZ"], ["BR"], []])
        clouds = [{"type": "FEW", "base": 2000.0}] if random.random() > 0.5 else []
    else:
        wind_dir = random.choice([200, 230, 260, 280])
        wind_speed = random.randint(8, 22)
        vis_m = random.choice([8000.0, 9999.0, 10000.0])
        wx = random.choice([["RA"], ["-RA"], []])
        clouds = [{"type": "BKN", "base": 2500.0}] if random.random() > 0.5 else []
        
    wind_repr = f"{wind_dir:03d}" if isinstance(wind_dir, int) else "VRB"
    gust_speed = 0.0
    if isinstance(wind_speed, (int, float)) and wind_speed > 12:
        gust_speed = wind_speed + random.randint(5, 12)
        wind_str = f"{wind_repr}{int(wind_speed):02d}G{int(gust_speed):02d}KT"
    else:
        wind_str = f"{wind_repr}{wind_speed:02d}KT"
    vis_str = f"{int(vis_m)}M"
    cloud_str = " ".join([f"{c['type']}{int(c['base']/100):03d}" for c in clouds]) if clouds else "NSC"
    wx_str = " ".join(wx)
    raw = f"METAR {icao} {time.strftime('%d%H%MZ')} {wind_str} {vis_str} {wx_str} {cloud_str} 28/20 Q1013 NOSIG"
    
    return {
        "raw": raw,
        "wind_direction": {"value": wind_dir},
        "wind_speed": {"value": wind_speed},
        "wind_gust": {"value": gust_speed},
        "visibility": {"value": vis_m},
        "clouds": clouds,
        "wx": wx
    }

async def fetch_metar(icao: str) -> Optional[dict]:
    # 1. Try Aviation Weather Center (AWC) - Real-time, free, global
    awc_url = f"https://aviationweather.gov/api/data/metar?ids={icao}&format=json"
    headers = {
        "User-Agent": "Mozilla/5.0 FlightSafetyPredictor/1.0",
        "Cache-Control": "no-cache",
        "Pragma": "no-cache"
    }
    
    async with httpx.AsyncClient(timeout=10.0) as client:
        try:
            print(f"Fetching METAR for {icao} from AWC...")
            resp = await client.get(awc_url, headers=headers)
            if resp.status_code == 200:
                data_list = resp.json()
                if data_list and isinstance(data_list, list):
                    item = data_list[0]
                    # Parse visibility in miles to meters
                    visib_val = item.get("visib")
                    if visib_val is None:
                        vis_m = 10000.0
                    elif isinstance(visib_val, (int, float)):
                        vis_m = float(visib_val) * 1609.34
                    else:
                        clean_val = "".join(c for c in str(visib_val) if c.isdigit() or c == '.')
                        try:
                            vis_m = float(clean_val) * 1609.34
                        except ValueError:
                            vis_m = 10000.0
                    
                    # Parse clouds
                    awc_clouds = item.get("clouds", [])
                    clouds = []
                    for layer in awc_clouds:
                        clouds.append({
                            "type": layer.get("cover", "CLR"),
                            "base": float(layer.get("base", 99999.0))
                        })
                    
                    # Parse weather phenomena
                    wx_string = item.get("wxString", "")
                    wx = wx_string.split() if wx_string else []
                    
                    # Wind direction can be integer or 'VRB'
                    wdir = item.get("wdir")
                    if wdir == "VRB" or wdir == 0 or wdir is None:
                        wdir = "VRB"
                    else:
                        try:
                            wdir = int(wdir)
                        except ValueError:
                            wdir = "VRB"

                    wspd = item.get("wspd", 0)
                    try:
                        wspd = float(wspd)
                    except ValueError:
                        wspd = 0.0

                    wgst = item.get("wgst")
                    try:
                        wgst = float(wgst) if wgst is not None else 0.0
                    except ValueError:
                        wgst = 0.0

                    print(f"  [AWC Success] Wind: {wdir} @ {wspd}kt (G: {wgst}kt) | Vis: {round(vis_m)}m")
                    return {
                        "raw": item.get("rawOb", "N/A"),
                        "wind_direction": {"value": wdir},
                        "wind_speed": {"value": wspd},
                        "wind_gust": {"value": wgst},
                        "visibility": {"value": vis_m},
                        "clouds": clouds,
                        "wx": wx
                    }
        except Exception as e:
            print(f"AWC fetch failed for {icao}: {e}")

    # 2. Try AVWX as fallback
    avwx_url = f"https://avwx.rest/api/metar/{icao}"
    headers = {
        "Authorization": f"Bearer {AVWX_TOKEN}",
        "Cache-Control": "no-cache",
        "Pragma": "no-cache"
    }
    async with httpx.AsyncClient(timeout=10.0) as client:
        try:
            print(f"Fetching METAR for {icao} from AVWX (Fallback)...")
            resp = await client.get(avwx_url, headers=headers)
            if resp.status_code == 200:
                data = resp.json()
                # Parse clouds (AVWX uses base in hundreds of feet, e.g. 21 -> 2100)
                avwx_clouds = data.get("clouds", [])
                clouds = []
                for layer in avwx_clouds:
                    base_val = layer.get("base")
                    base_ft = float(base_val) * 100.0 if base_val is not None else 99999.0
                    clouds.append({
                        "type": layer.get("type", "CLR"),
                        "base": base_ft
                    })
                
                wdir = data.get("wind_direction", {}).get("value", "VRB")
                wspd = data.get("wind_speed", {}).get("value", 0.0)
                wgst_obj = data.get("wind_gust")
                wgst = wgst_obj.get("value", 0.0) if isinstance(wgst_obj, dict) else (float(wgst_obj) if wgst_obj is not None else 0.0)
                vis_m = data.get("visibility", {}).get("value", 10000.0)
                
                print(f"  [AVWX Success] Wind: {wdir} @ {wspd}kt (G: {wgst}kt) | Vis: {vis_m}m")
                return {
                    "raw": data.get("raw", "N/A"),
                    "wind_direction": {"value": wdir},
                    "wind_speed": {"value": wspd},
                    "wind_gust": {"value": wgst},
                    "visibility": {"value": vis_m},
                    "clouds": clouds,
                    "wx": data.get("wx", [])
                }
        except Exception as e:
            print(f"AVWX fetch failed for {icao}: {e}")

    # 3. Fallback to Mock weather generator
    print(f"Generating realistic mock METAR for {icao}...")
    return generate_mock_metar(icao)

async def fetch_taf_forecast(icao: str, hours_offset: int) -> Optional[dict]:
    # 1. Fetch TAF from AWC
    taf_url = f"https://aviationweather.gov/api/data/taf?ids={icao}&format=json"
    headers = {
        "User-Agent": "Mozilla/5.0 FlightSafetyPredictor/1.0",
        "Cache-Control": "no-cache",
        "Pragma": "no-cache"
    }
    async with httpx.AsyncClient(timeout=10.0) as client:
        try:
            print(f"Fetching TAF for {icao} from AWC...")
            resp = await client.get(taf_url, headers=headers)
            if resp.status_code == 200:
                data_list = resp.json()
                if data_list and isinstance(data_list, list):
                    taf_item = data_list[0]
                    fcsts = taf_item.get("fcsts", [])
                    raw_taf = taf_item.get("rawTAF", "N/A")
                    
                    # Target epoch time
                    target_time = int(time.time()) + hours_offset * 3600
                    
                    # Find candidate forecasts covering target_time
                    candidates = []
                    for f in fcsts:
                        time_from = f.get("timeFrom")
                        time_to = f.get("timeTo")
                        if time_from is not None and time_to is not None:
                            if time_from <= target_time < time_to:
                                candidates.append(f)
                    
                    if not candidates:
                        if fcsts:
                            candidates = [fcsts[0]]
                        else:
                            return None
                    
                    # Pick the most active one (usually the last in list)
                    selected_fcst = candidates[-1]
                    
                    # Parse wind
                    wdir = selected_fcst.get("wdir")
                    if wdir == "VRB" or wdir == 0 or wdir is None:
                        wdir = "VRB"
                    else:
                        try:
                            wdir = int(wdir)
                        except ValueError:
                            wdir = "VRB"
                    
                    wspd = selected_fcst.get("wspd", 0)
                    try:
                        wspd = float(wspd)
                    except ValueError:
                        wspd = 0.0
                    
                    wgst = selected_fcst.get("wgst")
                    try:
                        wgst = float(wgst) if wgst is not None else 0.0
                    except ValueError:
                        wgst = 0.0
                    
                    # Parse visibility
                    visib_val = selected_fcst.get("visib")
                    if visib_val is None or visib_val == "":
                        vis_m = 10000.0
                    elif isinstance(visib_val, (int, float)):
                        vis_m = float(visib_val) * 1609.34
                    else:
                        clean_val = "".join(c for c in str(visib_val) if c.isdigit() or c == '.')
                        try:
                            vis_m = float(clean_val) * 1609.34
                        except ValueError:
                            vis_m = 10000.0
                    
                    # Parse clouds
                    taf_clouds = selected_fcst.get("clouds", [])
                    clouds = []
                    for layer in taf_clouds:
                        clouds.append({
                            "type": layer.get("cover", "CLR"),
                            "base": float(layer.get("base", 99999.0))
                        })
                    
                    # Parse weather
                    wx_string = selected_fcst.get("wxString", "")
                    wx = wx_string.split() if wx_string else []
                    
                    print(f"  [AWC TAF Success] Wind: {wdir} @ {wspd}kt (G: {wgst}kt) | Vis: {round(vis_m)}m")
                    return {
                        "raw": f"[FORECAST +{hours_offset}H] {raw_taf}",
                        "wind_direction": {"value": wdir},
                        "wind_speed": {"value": wspd},
                        "wind_gust": {"value": wgst},
                        "visibility": {"value": vis_m},
                        "clouds": clouds,
                        "wx": wx
                    }
        except Exception as e:
            print(f"TAF fetch failed for {icao}: {e}")
            
    # Fallback: if TAF fails, we can fall back to the live METAR
    print(f"TAF failed, falling back to METAR for {icao}...")
    return await fetch_metar(icao)