THRESHOLDS = {
    "crosswind": 20,
    "tailwind": 10,
    "visibility": 800,
    "ceiling": 200,
    "weather_penalty": {
        "TS": 0.25, "TSRA": 0.30, "+TSRA": 0.35,
        "+RA": 0.20, "RA": 0.10, "SN": 0.20,
        "BLSN": 0.30, "FG": 0.25, "FZFG": 0.30,
        "DS": 0.25, "SS": 0.25, "DU": 0.15,
        "SA": 0.15, "HZ": 0.05, "BR": 0.05,
        "FU": 0.10, "VA": 0.40, "SQ": 0.30,
        "FC": 0.40, "GR": 0.30, "GS": 0.20
    }
}

def parse_visibility(metar: dict) -> float:
    vis = metar.get("visibility", {})
    if isinstance(vis, dict):
        value = vis.get("value")
        if value is not None:
            try:
                return float(value)
            except (ValueError, TypeError):
                return 10000.0
    return 10000.0

def parse_ceiling(metar: dict) -> float:
    clouds = metar.get("clouds", [])
    min_ceil = 99999.0
    for layer in clouds:
        if layer.get("type") in ("BKN", "OVC"):
            base = layer.get("base")
            if base is not None:
                try:
                    min_ceil = min(min_ceil, float(base))
                except (ValueError, TypeError):
                    continue
    return 9999.0 if min_ceil == 99999.0 else min_ceil


def parse_weather(metar: dict) -> list:
    wx = metar.get("wx", [])
    if isinstance(wx, list):
        return [w for w in wx if isinstance(w, str)]
    return []

AIRCRAFT_LIMITS = {
    "C172": {
        "name": "Cessna 172",
        "min_runway_ft": 1500,
        "crosswind": 15,
        "tailwind": 5,
        "visibility": 800,
        "ceiling": 500
    },
    "B737": {
        "name": "Boeing 737",
        "min_runway_ft": 6000,
        "crosswind": 25,
        "tailwind": 10,
        "visibility": 550,
        "ceiling": 200
    },
    "A380": {
        "name": "Airbus A380",
        "min_runway_ft": 8500,
        "crosswind": 30,
        "tailwind": 10,
        "visibility": 550,
        "ceiling": 200
    }
}

def compute_risk_score(wind: dict, vis_m: float, ceiling_ft: float, weather_codes: list, aircraft_type: str = "B737", runway_length: float = 10000.0) -> dict:
    limits = AIRCRAFT_LIMITS.get(aircraft_type, AIRCRAFT_LIMITS["B737"])
    
    # Adjusted weights to accommodate runway length
    weights = {
        "crosswind": 30,
        "tailwind": 15,
        "visibility": 20,
        "ceiling": 10,
        "weather": 10,
        "runway": 15
    }
    
    factors = {
        "crosswind": 0.0,
        "tailwind": 0.0,
        "visibility": 0.0,
        "ceiling": 0.0,
        "weather": 0.0,
        "runway": 0.0
    }

    # Crosswind
    cw = wind.get("crosswind", 0.0)
    cw_gust = wind.get("gust_crosswind", cw)
    effective_cw = max(cw, cw_gust)
    cw_limit = limits["crosswind"]
    if effective_cw > cw_limit:
        factors["crosswind"] = min(1.0, (effective_cw - cw_limit) / 15.0)

    # Tailwind
    tw = wind.get("tailwind", 0.0)
    tw_gust = wind.get("gust_tailwind", tw)
    effective_tw = max(tw, tw_gust)
    tw_limit = limits["tailwind"]
    if effective_tw > tw_limit:
        factors["tailwind"] = min(1.0, (effective_tw - tw_limit) / 10.0)

    # Visibility
    vis_limit = limits["visibility"]
    if vis_m < vis_limit:
        factors["visibility"] = min(1.0, (vis_limit - vis_m) / vis_limit)

    # Ceiling
    ceil_limit = limits["ceiling"]
    if ceiling_ft < ceil_limit:
        factors["ceiling"] = min(1.0, (ceil_limit - ceiling_ft) / ceil_limit)

    # Weather codes
    weather_risk = sum(THRESHOLDS["weather_penalty"].get(c, 0.0) for c in weather_codes)
    factors["weather"] = min(1.0, weather_risk)

    # Runway Length
    min_len = limits["min_runway_ft"]
    warnings = []
    if runway_length < min_len:
        factors["runway"] = 1.0
        warnings.append(f"Runway length ({runway_length} ft) is insufficient for {limits['name']} (requires min {min_len} ft)")
    else:
        if runway_length < min_len * 1.15:
            factors["runway"] = (min_len * 1.15 - runway_length) / (min_len * 0.15)
        else:
            factors["runway"] = 0.0

    # Gust Spread warning
    gust_spread = max(0.0, wind.get("gust_value", 0.0) - wind.get("wind_speed", 0.0))
    if gust_spread >= 10.0:
        warnings.append(f"Significant wind gusts reported (Gust Spread: {round(gust_spread)} kt). Expect turbulence and wind shear.")

    # Total Score
    total = sum(factors[k] * weights[k] for k in factors)
    
    if runway_length < min_len:
        cat = "Critical"
        total = max(total, 76.0) # Insufficient runway length is auto-critical
    else:
        cat = "Low" if total <= 25 else "Medium" if total <= 50 else "High" if total <= 75 else "Critical"

    return {
        "risk_percentage": round(total, 1),
        "category": cat,
        "warnings": warnings,
        "factors": {k: round(factors[k] * weights[k], 1) for k in factors},
        "factor_details": {
            "crosswind_value": cw, "crosswind_limit": cw_limit,
            "tailwind_value": tw, "tailwind_limit": tw_limit,
            "wind_gust_value": wind.get("gust_value", 0.0),
            "wind_speed_value": wind.get("wind_speed", 0.0),
            "visibility_value": vis_m, "visibility_limit": vis_limit,
            "ceiling_value": ceiling_ft, "ceiling_limit": ceil_limit,
            "weather_codes": weather_codes, "weather_penalty_total": round(weather_risk, 2),
            "runway_length_value": runway_length, "runway_length_limit": min_len
        }
    }