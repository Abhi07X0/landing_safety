from fastapi import FastAPI, Query
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from airport_data import load_airports, search_by_city
from weather_service import fetch_metar, fetch_taf_forecast
from wind_calculator import compute_wind_components
from risk_engine import compute_risk_score, parse_visibility, parse_ceiling, parse_weather
import time

app = FastAPI(title="Flight Safety Predictor")
app.mount("/static", StaticFiles(directory="../frontend"), name="static")

@app.get("/")
async def root():
    return FileResponse("../frontend/index.html")

@app.get("/api/airports")
async def get_airports(city: str = Query("")):
    if not city or city == 'a':
        return load_airports()
    return search_by_city(city)

@app.get("/api/risk")
async def get_risk(
    icao: str = Query(...),
    aircraft: str = Query("B737"),
    hours: int = Query(0),
    sandbox: bool = Query(False),
    wind_speed: float = Query(None),
    wind_gust: float = Query(None),
    wind_dir: str = Query(None),
    visibility: float = Query(None),
    ceiling: float = Query(None),
    weather: str = Query(None)
):
    airports = load_airports()
    airport = next((a for a in airports if a["icao"] == icao), None)
    if not airport:
        return {"error": "Airport not found"}
    
    runway = max(airport["runways"], key=lambda r: r["length_ft"])
    
    if sandbox:
        wx_list = weather.split(",") if weather else []
        wdir_val = wind_dir
        if wind_dir and wind_dir.isdigit():
            wdir_val = int(wind_dir)
        elif not wind_dir:
            wdir_val = "VRB"
            
        metar = {
            "raw": f"[SANDBOX] Override: Wind {wind_dir}@{wind_speed}kt (G{wind_gust}kt), Vis {visibility}m, Ceil {ceiling}ft, Wx {weather}",
            "wind_direction": {"value": wdir_val},
            "wind_speed": {"value": wind_speed if wind_speed is not None else 0.0},
            "wind_gust": {"value": wind_gust if wind_gust is not None else (wind_speed if wind_speed is not None else 0.0)},
            "visibility": {"value": visibility if visibility is not None else 10000.0},
            "clouds": [{"type": "OVC", "base": ceiling}] if ceiling is not None and ceiling < 9999 else [],
            "wx": wx_list
        }
    elif hours > 0:
        metar = await fetch_taf_forecast(icao, hours)
        if not metar:
            return {"error": "Failed to fetch TAF forecast"}
    else:
        metar = await fetch_metar(icao)
        if not metar:
            return {"error": "Failed to fetch METAR"}
    
    wind_dir_val = metar.get("wind_direction", {}).get("value")
    wind_speed_val = metar.get("wind_speed", {}).get("value")
    wind_gust_val = metar.get("wind_gust", {}).get("value", wind_speed_val)
    
    wind = compute_wind_components(wind_dir_val, wind_speed_val, runway["heading"], wind_gust=wind_gust_val)
    vis = parse_visibility(metar)
    ceil = parse_ceiling(metar)
    wx = parse_weather(metar)
    risk = compute_risk_score(wind, vis, ceil, wx, aircraft_type=aircraft, runway_length=runway["length_ft"])
    risk["factor_details"]["wind_direction_value"] = wind_dir_val
    
    print(f"\n{'='*50}")
    print(f"RISK ANALYSIS for {icao} at {time.strftime('%Y-%m-%d %H:%M:%S')} (Aircraft: {aircraft})")
    print(f"  Wind: {wind_dir_val}° @ {wind_speed_val}kt -> Crosswind: {wind['crosswind']}kt, Tailwind: {wind['tailwind']}kt")
    print(f"  Visibility: {vis}m | Ceiling: {ceil}ft | Weather: {wx} | Runway length: {runway['length_ft']}ft")
    print(f"  RISK: {risk['risk_percentage']}% ({risk['category']})")
    print(f"{'='*50}\n")
    
    return {
        "icao": icao, "airport": airport["name"], "city": airport["city"],
        "country": airport["country"], "runway": {"ident": runway["ident"], "heading": runway["heading"], "length_ft": runway["length_ft"]},
        "metar_raw": metar.get("raw", "N/A"), "wind_components": wind,
        "visibility_m": round(vis, 0), "ceiling_ft": ceil, "weather_phenomena": wx, "risk": risk
    }

@app.get("/api/dual-risk")
async def dual_risk(
    takeoff: str = Query(...),
    landing: str = Query(...),
    aircraft: str = Query("B737"),
    hours: int = Query(0),
    sandbox: bool = Query(False),
    # Takeoff Sandbox Overrides
    t_wind_speed: float = Query(None),
    t_wind_gust: float = Query(None),
    t_wind_dir: str = Query(None),
    t_vis: float = Query(None),
    t_ceil: float = Query(None),
    t_wx: str = Query(None),
    # Landing Sandbox Overrides
    l_wind_speed: float = Query(None),
    l_wind_gust: float = Query(None),
    l_wind_dir: str = Query(None),
    l_vis: float = Query(None),
    l_ceil: float = Query(None),
    l_wx: str = Query(None)
):
    results = {}
    for key, icao, speed, gust, wdir, visib, ceiling, wx_str in [
        ("takeoff", takeoff, t_wind_speed, t_wind_gust, t_wind_dir, t_vis, t_ceil, t_wx),
        ("landing", landing, l_wind_speed, l_wind_gust, l_wind_dir, l_vis, l_ceil, l_wx)
    ]:
        airports = load_airports()
        airport = next((a for a in airports if a["icao"] == icao), None)
        if not airport:
            results[key] = {"error": f"Airport {icao} not found"}
            continue
        
        runway = max(airport["runways"], key=lambda r: r["length_ft"])
        
        if sandbox:
            wx_list = wx_str.split(",") if wx_str else []
            wdir_val = wdir
            if wdir and wdir.isdigit():
                wdir_val = int(wdir)
            elif not wdir:
                wdir_val = "VRB"
            metar = {
                "raw": f"[SANDBOX] Override: Wind {wdir}@{speed}kt (G{gust}kt), Vis {visib}m, Ceil {ceiling}ft, Wx {wx_str}",
                "wind_direction": {"value": wdir_val},
                "wind_speed": {"value": speed if speed is not None else 0.0},
                "wind_gust": {"value": gust if gust is not None else (speed if speed is not None else 0.0)},
                "visibility": {"value": visib if visib is not None else 10000.0},
                "clouds": [{"type": "OVC", "base": ceiling}] if ceiling is not None and ceiling < 9999 else [],
                "wx": wx_list
            }
        elif hours > 0:
            metar = await fetch_taf_forecast(icao, hours)
            if not metar:
                results[key] = {"error": f"Failed to fetch TAF for {icao}"}
                continue
        else:
            metar = await fetch_metar(icao)
            if not metar:
                results[key] = {"error": f"Failed to fetch METAR for {icao}"}
                continue
        
        wind_dir_val = metar.get("wind_direction", {}).get("value")
        wind_speed_val = metar.get("wind_speed", {}).get("value")
        wind_gust_val = metar.get("wind_gust", {}).get("value", wind_speed_val)
        
        wind = compute_wind_components(wind_dir_val, wind_speed_val, runway["heading"], wind_gust=wind_gust_val)
        vis = parse_visibility(metar)
        ceil = parse_ceiling(metar)
        wx = parse_weather(metar)
        risk = compute_risk_score(wind, vis, ceil, wx, aircraft_type=aircraft, runway_length=runway["length_ft"])
        risk["factor_details"]["wind_direction_value"] = wind_dir_val
        
        print(f"  [{key.upper()}] {icao}: {wind['crosswind']}kt xwind, {vis}m vis -> {risk['risk_percentage']}%")
        
        results[key] = {
            "icao": icao, "airport": airport["name"], "city": airport["city"],
            "runway": {"ident": runway["ident"], "heading": runway["heading"], "length_ft": runway["length_ft"]},
            "metar_raw": metar.get("raw", "N/A"), "wind_components": wind,
            "visibility_m": round(vis, 0), "ceiling_ft": ceil,
            "weather_phenomena": wx, "risk": risk
        }
    return results

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="127.0.0.1", port=8001, reload=False)