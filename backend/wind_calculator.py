import math

def compute_wind_components(wind_dir, wind_speed, runway_heading: float, wind_gust = None) -> dict:
    # Safely convert wind speed
    try:
        if wind_speed is None:
            speed = 0.0
        else:
            speed = float(wind_speed)
    except (TypeError, ValueError):
        speed = 0.0

    # Safely convert wind gust
    try:
        if wind_gust is None:
            gust = speed
        else:
            gust = max(speed, float(wind_gust))
    except (TypeError, ValueError):
        gust = speed

    # Safely convert wind direction
    # If wind is variable (VRB) or calm, crosswind and tailwind components are 0.
    is_variable = False
    dir_val = 0.0
    try:
        if wind_dir is None:
            is_variable = True
        elif isinstance(wind_dir, str) and (wind_dir.upper() == "VRB" or not wind_dir.strip().isdigit()):
            is_variable = True
        else:
            dir_val = float(wind_dir)
    except (TypeError, ValueError):
        is_variable = True

    if is_variable or speed == 0:
        return {
            "crosswind": 0.0,
            "headwind": round(speed, 1),
            "tailwind": 0.0,
            "gust_crosswind": 0.0,
            "gust_headwind": round(gust, 1),
            "gust_tailwind": 0.0,
            "wind_speed": round(speed, 1),
            "gust_value": round(gust, 1)
        }

    # Standard aviation formulas:
    # Headwind = wind_speed * cos(wind_dir - runway_heading)
    # Crosswind = wind_speed * sin(wind_dir - runway_heading)
    angle_diff = math.radians(dir_val - runway_heading)
    crosswind = speed * math.sin(angle_diff)
    headwind = speed * math.cos(angle_diff)
    
    gust_crosswind = gust * math.sin(angle_diff)
    gust_headwind = gust * math.cos(angle_diff)

    tailwind = -headwind if headwind < 0 else 0.0
    headwind = max(0.0, headwind)
    
    gust_tailwind = -gust_headwind if gust_headwind < 0 else 0.0
    gust_headwind = max(0.0, gust_headwind)

    return {
        "crosswind": round(abs(crosswind), 1),
        "headwind": round(headwind, 1),
        "tailwind": round(tailwind, 1),
        "gust_crosswind": round(abs(gust_crosswind), 1),
        "gust_headwind": round(gust_headwind, 1),
        "gust_tailwind": round(gust_tailwind, 1),
        "wind_speed": round(speed, 1),
        "gust_value": round(gust, 1)
    }