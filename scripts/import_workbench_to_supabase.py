#!/usr/bin/env python3
"""Import the legacy filesystem-backed workbench into Supabase."""

from __future__ import annotations

import json
import os
import pathlib
import sys
import uuid
from dataclasses import dataclass
from typing import Any

import requests


REPO_ROOT = pathlib.Path(__file__).resolve().parent.parent
WORKBENCH_ROOT = REPO_ROOT / "workbench" / "experiments"


def slugify(value: str) -> str:
    return "-".join(
        part for part in "".join(ch.lower() if ch.isalnum() else "-" for ch in value).split("-") if part
    )


@dataclass
class SupabaseImporter:
    url: str
    service_role_key: str
    workspace_id: str

    def headers(self, extra: dict[str, str] | None = None) -> dict[str, str]:
        headers = {
            "apikey": self.service_role_key,
            "Authorization": f"Bearer {self.service_role_key}",
        }
        if extra:
            headers.update(extra)
        return headers

    def table_url(self, table_name: str) -> str:
        return f"{self.url}/rest/v1/{table_name}"

    def insert(self, table_name: str, payload: dict[str, Any]) -> dict[str, Any]:
        response = requests.post(
            self.table_url(table_name),
            headers=self.headers(
                {
                    "Content-Type": "application/json",
                    "Prefer": "return=representation,resolution=merge-duplicates",
                }
            ),
            data=json.dumps(payload),
            timeout=30,
        )
        response.raise_for_status()
        body = response.json()
        return body[0] if isinstance(body, list) and body else payload

    def upsert(self, table_name: str, payload: dict[str, Any], conflict: str) -> None:
        response = requests.post(
            f"{self.table_url(table_name)}?on_conflict={conflict}",
            headers=self.headers(
                {
                    "Content-Type": "application/json",
                    "Prefer": "resolution=merge-duplicates,return=minimal",
                }
            ),
            data=json.dumps(payload),
            timeout=30,
        )
        response.raise_for_status()

    def upload_file(self, bucket: str, object_path: str, local_path: pathlib.Path) -> None:
        with local_path.open("rb") as handle:
            response = requests.post(
                f"{self.url}/storage/v1/object/{bucket}/{object_path}",
                headers=self.headers(
                    {
                        "x-upsert": "true",
                        "Content-Type": "application/octet-stream",
                    }
                ),
                data=handle.read(),
                timeout=60,
            )
        response.raise_for_status()


def load_json(path: pathlib.Path) -> dict[str, Any] | None:
    try:
        return json.loads(path.read_text())
    except Exception:
        return None


def iter_experiment_types() -> list[pathlib.Path]:
    return [
        path
        for path in WORKBENCH_ROOT.iterdir()
        if path.is_dir() and path.name != "projects"
    ]


def import_legacy_workspace(importer: SupabaseImporter) -> None:
    importer.upsert(
        "workspaces",
        {
            "id": importer.workspace_id,
            "name": "Imported Legacy Lab",
            "slug": "imported-legacy-lab",
            "domain": "Imported workbench workspace",
            "description": "Created by scripts/import_workbench_to_supabase.py",
            "onboarding_complete": True,
        },
        "slug",
    )


def import_experiments(importer: SupabaseImporter) -> dict[str, str]:
    mapping: dict[str, str] = {}

    for experiment_dir in iter_experiment_types():
      experiment_meta = load_json(experiment_dir / "experiment_type.json") or {}
      experiment_name = experiment_meta.get("name") or experiment_dir.name
      experiment_id = str(uuid.uuid4())
      mapping[experiment_dir.name] = experiment_id
      importer.upsert(
          "experiments",
          {
              "id": experiment_id,
              "workspace_id": importer.workspace_id,
              "name": experiment_name,
              "slug": slugify(experiment_name),
              "experiment_type": experiment_dir.name,
              "description": experiment_meta.get("description", ""),
              "protocol_summary": experiment_meta.get("notes", ""),
              "status": "active",
              "metadata": {"legacy_source": str(experiment_dir.relative_to(REPO_ROOT))},
          },
          "workspace_id,slug",
      )

    return mapping


def import_runs(importer: SupabaseImporter, experiment_mapping: dict[str, str]) -> None:
    for experiment_dir in iter_experiment_types():
        runs_dir = experiment_dir / "runs"
        if not runs_dir.exists():
            continue

        for run_dir in runs_dir.iterdir():
            if not run_dir.is_dir():
                continue

            run_data = load_json(run_dir / "run.json")
            if not run_data:
                continue

            run_id = run_data.get("run_id") or str(uuid.uuid4())
            importer.upsert(
                "runs",
                {
                    "id": run_id,
                    "workspace_id": importer.workspace_id,
                    "experiment_id": experiment_mapping.get(experiment_dir.name),
                    "experiment_type": experiment_dir.name,
                    "title": f"{experiment_dir.name} run",
                    "source": "legacy",
                    "status": "completed",
                    "notes": run_data.get("notes", ""),
                    "params": run_data.get("params", {}),
                    "results": run_data.get("results", {}),
                    "tags": run_data.get("tags", []),
                    "project_id": run_data.get("project_id"),
                    "parent_run_id": run_data.get("parent_run_id"),
                    "comparison_group_id": run_data.get("comparison_group_id"),
                    "metadata": {"legacy_timestamp": run_data.get("timestamp")},
                },
                "id",
            )

            for folder_name, kind in (("raw", "raw"), ("derived", "derived")):
                artifact_dir = run_dir / folder_name
                if not artifact_dir.exists():
                    continue

                for artifact_path in artifact_dir.iterdir():
                    if not artifact_path.is_file():
                        continue

                    storage_path = f"{importer.workspace_id}/runs/{run_id}/{folder_name}/{artifact_path.name}"
                    importer.upload_file("labframe-artifacts", storage_path, artifact_path)
                    importer.upsert(
                        "run_artifacts",
                        {
                            "id": str(uuid.uuid4()),
                            "workspace_id": importer.workspace_id,
                            "run_id": run_id,
                            "kind": kind,
                            "label": artifact_path.name,
                            "storage_bucket": "labframe-artifacts",
                            "storage_path": storage_path,
                            "size_bytes": artifact_path.stat().st_size,
                            "metadata": {
                                "legacy_source": str(artifact_path.relative_to(REPO_ROOT))
                            },
                        },
                        "id",
                    )


def main() -> int:
    url = os.getenv("NEXT_PUBLIC_SUPABASE_URL") or os.getenv("SUPABASE_URL")
    service_role_key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
    workspace_id = os.getenv("LABFRAME_DEFAULT_WORKSPACE_ID", str(uuid.uuid4()))

    if not url or not service_role_key:
        print(
            "Missing Supabase configuration. Set NEXT_PUBLIC_SUPABASE_URL (or SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY.",
            file=sys.stderr,
        )
        return 1

    importer = SupabaseImporter(url=url.rstrip("/"), service_role_key=service_role_key, workspace_id=workspace_id)

    import_legacy_workspace(importer)
    experiments = import_experiments(importer)
    import_runs(importer, experiments)

    print(f"Imported legacy workbench into workspace {workspace_id}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
