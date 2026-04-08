"""Bridge Python-side events into the Labframe web product."""

from __future__ import annotations

import os
from typing import Any, Dict

import requests


def _ingest_url() -> str | None:
    return os.getenv("LABFRAME_INTERNAL_INGEST_URL")


def _headers() -> Dict[str, str]:
    headers = {"Content-Type": "application/json"}
    secret = os.getenv("LABFRAME_INTERNAL_SERVICE_SECRET")
    if secret:
        headers["Authorization"] = f"Bearer {secret}"
    return headers


def publish_run_event(
    run_payload: Dict[str, Any],
    event_type: str = "run.updated",
    workspace_id: str | None = None,
) -> bool:
    ingest_url = _ingest_url()
    if not ingest_url:
        return False

    payload = {
        "type": event_type,
        "workspaceId": workspace_id or os.getenv("LABFRAME_DEFAULT_WORKSPACE_ID"),
        "payload": run_payload,
    }

    try:
        response = requests.post(
            ingest_url,
            headers=_headers(),
            json=payload,
            timeout=10,
        )
        response.raise_for_status()
        return True
    except Exception as exc:
        print(f"[Labframe bridge] failed to publish run event: {exc}")
        return False


def publish_connector_event(
    connector_payload: Dict[str, Any],
    workspace_id: str | None = None,
) -> bool:
    ingest_url = _ingest_url()
    if not ingest_url:
        return False

    payload = {
        "type": "connector.event",
        "workspaceId": workspace_id or os.getenv("LABFRAME_DEFAULT_WORKSPACE_ID"),
        "payload": connector_payload,
    }

    try:
        response = requests.post(
            ingest_url,
            headers=_headers(),
            json=payload,
            timeout=10,
        )
        response.raise_for_status()
        return True
    except Exception as exc:
        print(f"[Labframe bridge] failed to publish connector event: {exc}")
        return False
