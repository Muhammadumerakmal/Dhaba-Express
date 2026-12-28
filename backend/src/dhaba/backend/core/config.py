"""Application settings loaded from environment variables."""

import os
from typing import Literal

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    """Application configuration with defaults and env variable overrides."""

    # Database
    DATABASE_URL: str = Field(repr=False)
    DATABASE_MIGRATION_URL: SecretStr | None = None
    DATABASE_POOL_SIZE: int = Field(default=5, ge=1)
    DATABASE_MAX_OVERFLOW: int = Field(default=2, ge=0)
    BACKUP_DIRECTORY: str | None = None
    BACKUP_DATABASE_URL: SecretStr | None = None
    BACKUP_RESTORE_DATABASE_URL: SecretStr | None = None
    BACKUP_TIMEOUT_SECONDS: int = Field(default=900, ge=15, le=3600)
    BACKUP_RETENTION_DAYS: int | None = Field(default=None, ge=1, le=3650)

    # Security
    SECRET_KEY: SecretStr = Field(min_length=32)
    ALGORITHM: Literal["HS256"] = "HS256"
    JWT_ISSUER: str = "dhaba-express"
    JWT_AUDIENCE: str = "dhaba-web"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = Field(default=15, gt=0)
    REFRESH_TOKEN_EXPIRE_DAYS: int = Field(default=7, gt=0)
    LOGIN_LOCK_SECONDS: int = Field(default=60, ge=1, le=3600)
    AUTH_REFRESH_COOKIE_ENABLED: bool = False

    # Kitchen
    STOVES: int = Field(default=2, ge=1, le=2)

    # Reduced-scope launch controls. Provider-dependent features are opt-in.
    DELIVERY_ENABLED: bool = False
    WEATHER_ESTIMATES_ENABLED: bool = False

    PAYMENT_SANDBOX_ENABLED: bool = False
    CLOUDINARY_CLOUD_NAME: str | None = Field(default=None, pattern=r"^(?:[A-Za-z0-9_-]+)?$")
    CLOUDINARY_API_KEY: SecretStr | None = None
    CLOUDINARY_API_SECRET: SecretStr | None = None

    @property
    def sandbox_payments(self) -> bool:
        return self.PAYMENT_SANDBOX_ENABLED and os.getenv("VERCEL_ENV") != "production"

    @property
    def image_uploads(self) -> bool:
        return bool(self.CLOUDINARY_CLOUD_NAME and self.CLOUDINARY_API_KEY and
                    self.CLOUDINARY_API_KEY.get_secret_value() and self.CLOUDINARY_API_SECRET and
                    self.CLOUDINARY_API_SECRET.get_secret_value())

    # Weather API (dedicated weather service, configurable)
    WEATHER_URL: str = "https://api.open-meteo.com/v1/forecast"
    WEATHER_API_KEY: str | None = None
    WEATHER_LATITUDE: float = Field(default=24.86, ge=-90, le=90)
    WEATHER_LONGITUDE: float = Field(default=67.01, ge=-180, le=180)

    # Google Maps Platform
    GOOGLE_MAPS_API_KEY: str | None = None
    RESTAURANT_ADDRESS: str | None = None
    GOOGLE_MAPS_DISTANCE_URL: str | None = None

    @property
    def delivery_configured(self) -> bool:
        return bool(self.DELIVERY_ENABLED and (self.GOOGLE_MAPS_API_KEY or "").strip()
                    and (self.RESTAURANT_ADDRESS or "").strip())

    # Rate limiting
    RATE_LIMIT_DEFAULT: str = "60/minute"
    RATE_LIMIT_AUTH: str = "10/minute"
    RATE_LIMIT_SENSITIVE: str = "30/minute"
    RATE_LIMIT_STORAGE_URI: str = "memory://"
    RATE_LIMIT_DATABASE_ENABLED: bool | None = None

    @property
    def database_rate_limits(self) -> bool:
        if self.RATE_LIMIT_DATABASE_ENABLED is not None:
            return self.RATE_LIMIT_DATABASE_ENABLED
        return os.getenv("VERCEL_ENV") == "production" and self.RATE_LIMIT_STORAGE_URI == "memory://"

    # CORS
    CORS_ORIGINS: str = "http://localhost:3000"
    WS_ALLOW_QUERY_TOKEN: bool = False

    @property
    def cors_origins(self) -> list[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip() and origin.strip() != "*"]

    @field_validator("SECRET_KEY")
    @classmethod
    def reject_example_secret(cls, value: SecretStr) -> SecretStr:
        if value.get_secret_value().startswith("change-me"):
            raise ValueError("Configure a deployment-specific secret key")
        return value

    # Notifications (in-app only for V1)
    ENABLE_EMAIL_NOTIFICATIONS: bool = False
    ENABLE_WHATSAPP_NOTIFICATIONS: bool = False
    ENABLE_SMS_NOTIFICATIONS: bool = False

    model_config = {"env_file": ".env", "env_file_encoding": "utf-8", "extra": "ignore",
                    "hide_input_in_errors": True}


settings = Settings()
