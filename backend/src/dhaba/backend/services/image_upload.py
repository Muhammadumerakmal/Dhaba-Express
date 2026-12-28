"""Validate and normalize catalog images before signing a Cloudinary upload."""

from hashlib import sha256
from io import BytesIO
from time import time
from uuid import UUID, uuid4

import httpx2
from fastapi import HTTPException
from PIL import Image, ImageOps, UnidentifiedImageError

from dhaba.backend.core.config import settings
from dhaba.backend.core.provider_http import provider_client

MAX_UPLOAD_BYTES = 2 * 1024 * 1024
ALLOWED_CONTENT_TYPES = {"image/jpeg": "JPEG", "image/png": "PNG", "image/webp": "WEBP"}


def normalize_image(data: bytes, content_type: str) -> bytes:
    try:
        with Image.open(BytesIO(data), formats=[ALLOWED_CONTENT_TYPES[content_type]]) as image:
            if image.width * image.height > 16_000_000 or getattr(image, "n_frames", 1) != 1:
                raise ValueError("Image dimensions or animation are unsupported")
            image = ImageOps.exif_transpose(image)
            image.thumbnail((1600, 1600))
            output = BytesIO()
            image.convert("RGB").save(output, format="WEBP", quality=85)
            return output.getvalue()
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError):
        raise HTTPException(status_code=422, detail="Upload a valid still JPEG, PNG or WebP image under 16 megapixels") from None


async def upload_food_image(food_id: UUID, data: bytes, client: httpx2.AsyncClient | None) -> str:
    cloud = settings.CLOUDINARY_CLOUD_NAME
    key = settings.CLOUDINARY_API_KEY
    secret = settings.CLOUDINARY_API_SECRET
    if not cloud or not key or not secret or not settings.image_uploads:
        raise HTTPException(status_code=503, detail="Image uploads are unavailable")
    public_id = f"dhaba/menu/{food_id}/{uuid4().hex}"
    timestamp = str(int(time()))
    signed = sha256(f"public_id={public_id}&timestamp={timestamp}{secret.get_secret_value()}".encode()).hexdigest()
    try:
        async with provider_client(client) as http:
            response = await http.post(
                f"https://api.cloudinary.com/v1_1/{cloud}/image/upload", timeout=10,
                data={"public_id": public_id, "timestamp": timestamp, "signature": signed,
                      "api_key": key.get_secret_value()},
                files={"file": ("dish.webp", data, "image/webp")},
            )
            response.raise_for_status()
            asset = response.json()
            version = asset["version"]
            if asset["public_id"] != public_id or type(version) is not int or version <= 0:
                raise ValueError("Unexpected upload response")
    except (httpx2.HTTPError, KeyError, ValueError, TypeError):
        raise HTTPException(status_code=502, detail="The image provider did not confirm this upload") from None
    return f"https://res.cloudinary.com/{cloud}/image/upload/f_auto,q_auto,w_1600,c_limit/v{version}/{public_id}.webp"
