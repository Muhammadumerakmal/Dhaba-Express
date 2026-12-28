"""Reduced-scope launch flags fail closed without provider traffic or fees."""

import pytest
from fastapi import HTTPException

from dhaba.backend.core.config import settings
from dhaba.backend.services.delivery import DeliveryService
from dhaba.backend.services.weather import WeatherService


@pytest.mark.asyncio
async def test_disabled_delivery_rejects_quote_before_provider_or_database(monkeypatch):
    monkeypatch.setattr(settings, "DELIVERY_ENABLED", False)
    with pytest.raises(HTTPException) as error:
        await DeliveryService(None).quote_address("1 Test Street")
    assert error.value.status_code == 503
    assert "Pickup is available" in error.value.detail


@pytest.mark.asyncio
async def test_disabled_weather_makes_no_provider_request(monkeypatch):
    monkeypatch.setattr(settings, "WEATHER_ESTIMATES_ENABLED", False)

    def forbidden_client(**_kwargs):
        raise AssertionError("weather provider must not be contacted while disabled")

    import dhaba.backend.services.weather as weather_module
    monkeypatch.setattr(weather_module.httpx2, "AsyncClient", forbidden_client)
    assert await WeatherService().get_delivery_estimate() is None


@pytest.mark.asyncio
async def test_public_configuration_reports_launch_flags(client, monkeypatch):
    monkeypatch.setattr(settings, "DELIVERY_ENABLED", False)
    monkeypatch.setattr(settings, "WEATHER_ESTIMATES_ENABLED", False)
    response = await client.get("/api/v1/config/features")
    assert response.status_code == 200
    assert response.json() == {"delivery_enabled": False, "weather_estimates_enabled": False}
    compatibility_response = await client.get("/config/features")
    assert compatibility_response.status_code == 200
    assert compatibility_response.json() == response.json()

    monkeypatch.setattr(settings, "DELIVERY_ENABLED", True)
    monkeypatch.setattr(settings, "GOOGLE_MAPS_API_KEY", "")
    monkeypatch.setattr(settings, "RESTAURANT_ADDRESS", "Restaurant")
    response = await client.get("/api/v1/config/features")
    assert response.json()["delivery_enabled"] is False

    monkeypatch.setattr(settings, "GOOGLE_MAPS_API_KEY", "test-key")
    response = await client.get("/api/v1/config/features")
    assert response.json()["delivery_enabled"] is True


@pytest.mark.asyncio
async def test_weather_endpoint_reports_disabled_without_fallback(client, monkeypatch):
    monkeypatch.setattr(settings, "WEATHER_ESTIMATES_ENABLED", False)
    response = await client.get("/api/v1/weather/estimate")
    assert response.status_code == 503
    assert response.json()["detail"] == "Weather estimates are disabled for this launch."
