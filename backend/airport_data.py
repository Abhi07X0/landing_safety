import json
from pathlib import Path

DATA_PATH = Path(__file__).parent / "data" / "airports.json"

def load_airports():
    with open(DATA_PATH, "r", encoding="utf-8") as f:
        return json.load(f)

def search_by_city(city: str) -> list:
    city_lower = city.lower()
    airports = load_airports()
    return [a for a in airports if city_lower in a["city"].lower()]