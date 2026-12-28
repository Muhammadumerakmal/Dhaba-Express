"""Reuse outbound connections for the lifetime of the API."""

from contextlib import asynccontextmanager
from typing import Annotated

import httpx2
from fastapi import Depends, Request


@asynccontextmanager
async def provider_client(client: httpx2.AsyncClient | None = None):
    if client is not None:
        yield client
    else:
        async with httpx2.AsyncClient(trust_env=False) as temporary:
            yield temporary


def request_client(request: Request) -> httpx2.AsyncClient | None:
    return getattr(request.app.state, "provider_http", None)


ProviderHttp = Annotated[httpx2.AsyncClient | None, Depends(request_client)]
