"""Weather service - delivery estimate with fallback."""

import logging
from math import isfinite

import httpx2

from dhaba.backend.core.config import settings
from dhaba.backend.core.provider_http import provider_client

logger = logging.getLogger(__name__)


class WeatherService:
    """Weather-based delivery estimate service.

    Business rules:
    - Rain: 50-minute estimate
    - No rain: 30-minute estimate
    - API unavailable: 30-minute default + warning log
    - Weather failure must never stop order processing
    """

    def __init__(self, client: httpx2.AsyncClient | None = None):
        self.client = client
        self.weather_url = settings.WEATHER_URL
        self.api_key = settings.WEATHER_API_KEY

    async def get_delivery_estimate(self, lat: float | None = None, lng: float | None = None) -> dict | None:
        """Get delivery time estimate based on weather.

        Returns 50 minutes if raining, 30 minutes otherwise.
        Falls back to 30 minutes if API fails.
        """
        if not settings.WEATHER_ESTIMATES_ENABLED:
            return None

        try:
            async with provider_client(self.client) as client:
                params = {
                    "latitude": settings.WEATHER_LATITUDE if lat is None else lat,
                    "longitude": settings.WEATHER_LONGITUDE if lng is None else lng,
                    "current": "precipitation",
                }
                if self.api_key:
                    params["apikey"] = self.api_key

                response = await client.get(self.weather_url, params=params, timeout=5.0)
                response.raise_for_status()
                data = response.json()

                # Check if raining based on precipitation data
                current = data["current"]
                precipitation = current["precipitation"]
                if type(precipitation) not in (int, float) or not isfinite(precipitation) or precipitation < 0:
                    raise ValueError("Invalid precipitation measurement")

                if precipitation and precipitation > 0:
                    return {
                        "estimated_minutes": 50,
                        "weather": "rain",
                        "temperature": current.get("temperature"),
                        "source": "weather_api",
                    }
                else:
                    return {
                        "estimated_minutes": 30,
                        "weather": "no_rain",
                        "temperature": current.get("temperature"),
                        "source": "weather_api",
                    }

        except (httpx2.HTTPError, ValueError, TypeError, KeyError, AttributeError):
            logger.warning("Weather API unavailable, using 30-minute fallback")
            return {
                "estimated_minutes": 30,
                "weather": "api_unavailable",
                "temperature": None,
                "source": "fallback",
            }
