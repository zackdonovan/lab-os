#!/usr/bin/env python3
"""
Seed a robotics run for benrfranc@berkeley.edu.
Uploads the CSV artifact to Supabase Storage and creates
experiment / run / artifact records using the service role key.
"""

import os
import sys
import uuid
import json
import requests
from pathlib import Path
from datetime import datetime, timezone

# ── Config ────────────────────────────────────────────────────────────────────
SUPABASE_URL    = "https://ybnoodvomsncejjuufrc.supabase.co"
SERVICE_KEY     = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inlibm9vZHZvbXNuY2VqanV1ZnJjIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3NTYyMTQ5NiwiZXhwIjoyMDkxMTk3NDk2fQ.ax1WrabQXFSK6etL0SuC4gb1zJHBs5e06u5wnRZ9Zls"
DEFAULT_WS_ID   = "7cb9a4b4-fe04-4663-b9ca-276c85c50ae0"
TARGET_EMAIL    = "benrfranc@berkeley.edu"
CSV_PATH        = Path(__file__).parent.parent / "robotics_data" / "2026-02-09-195527.csv"
BUCKET          = "labframe-artifacts"

HEADERS = {
    "apikey": SERVICE_KEY,
    "Authorization": f"Bearer {SERVICE_KEY}",
    "Content-Type": "application/json",
    "Prefer": "return=representation",
}

def rest(method, path, **kwargs):
    url = f"{SUPABASE_URL}/rest/v1/{path}"
    r = getattr(requests, method)(url, headers=HEADERS, **kwargs)
    if not r.ok:
        print(f"  ERROR {r.status_code}: {r.text[:300]}")
        sys.exit(1)
    return r.json() if r.text else {}

def admin(method, path, **kwargs):
    url = f"{SUPABASE_URL}/auth/v1/admin/{path}"
    h = {**HEADERS, "Content-Type": "application/json"}
    r = getattr(requests, method)(url, headers=h, **kwargs)
    if not r.ok:
        print(f"  ADMIN ERROR {r.status_code}: {r.text[:300]}")
        sys.exit(1)
    return r.json()

# ── 1. Resolve user ───────────────────────────────────────────────────────────
print(f"[1/6] Looking up user {TARGET_EMAIL}…")
users_resp = admin("get", "users", params={"page": 1, "per_page": 200})
users = users_resp.get("users", [])
user = next((u for u in users if u.get("email") == TARGET_EMAIL), None)

if not user:
    print(f"  User not found. Creating {TARGET_EMAIL}…")
    user = admin("post", "users", json={
        "email": TARGET_EMAIL,
        "password": "labframe2026!",
        "email_confirm": True,
        "user_metadata": {"full_name": "Benji Franc"},
    })

user_id = user["id"]
print(f"  user_id = {user_id}")

# ── 2. Ensure profile exists ──────────────────────────────────────────────────
print("[2/6] Ensuring profile row…")
requests.post(
    f"{SUPABASE_URL}/rest/v1/profiles",
    headers=HEADERS,
    json={
        "id": user_id,
        "email": TARGET_EMAIL,
        "full_name": "Benji Franc",
    },
    params={"on_conflict": "id"},
)

# ── 3. Ensure workspace membership ───────────────────────────────────────────
print(f"[3/6] Ensuring workspace membership (ws={DEFAULT_WS_ID})…")
requests.post(
    f"{SUPABASE_URL}/rest/v1/workspace_members",
    headers={**HEADERS, "Prefer": "resolution=ignore-duplicates,return=representation"},
    json={
        "workspace_id": DEFAULT_WS_ID,
        "user_id": user_id,
        "role": "owner",
    },
)

# ── 3b. Create workspace if it doesn't exist ─────────────────────────────────
print(f"[3b] Ensuring workspace {DEFAULT_WS_ID} exists…")
existing_ws = rest("get", "workspaces", params={"id": f"eq.{DEFAULT_WS_ID}", "select": "id"})
if not existing_ws:
    rest("post", "workspaces", json={
        "id": DEFAULT_WS_ID,
        "name": "Labframe Demo",
        "slug": "labframe-demo",
        "domain": "Robotics & Motion Systems",
        "description": "Demo workspace for robotics motion capture and experiment analysis.",
        "onboarding_complete": False,
        "created_by": user_id,
    })
    print(f"  Created workspace {DEFAULT_WS_ID}")
else:
    print(f"  Workspace already exists")

# Re-ensure membership now that workspace exists
requests.post(
    f"{SUPABASE_URL}/rest/v1/workspace_members",
    headers={**HEADERS, "Prefer": "resolution=ignore-duplicates,return=representation"},
    json={"workspace_id": DEFAULT_WS_ID, "user_id": user_id, "role": "owner"},
)

# ── 4. Create or reuse a robotics experiment ──────────────────────────────────
print("[4/6] Upserting robotics experiment…")
exp_slug = "robotics-motion-capture"
exp_id_str = str(uuid.uuid4())

existing = rest("get", "experiments", params={
    "workspace_id": f"eq.{DEFAULT_WS_ID}",
    "slug": f"eq.{exp_slug}",
    "select": "id",
})
if existing:
    exp_id = existing[0]["id"]
    print(f"  Reusing existing experiment {exp_id}")
else:
    created = rest("post", "experiments", json={
        "id": exp_id_str,
        "workspace_id": DEFAULT_WS_ID,
        "name": "Robotics Motion Capture",
        "slug": exp_slug,
        "experiment_type": "motion_capture",
        "description": (
            "High-frequency joint-space motion capture for a 127-DOF robotic system. "
            "Records X/Y/Z position for each node at ~36 Hz. Used to characterize "
            "settling behavior, joint compliance, and trajectory repeatability."
        ),
        "status": "active",
        "protocol_summary": (
            "1. Home robot to zero configuration.\n"
            "2. Execute target trajectory at 50% and 100% speed.\n"
            "3. Record all node positions at full rate.\n"
            "4. Export CSV with Timestamp + X/Y/Z per node.\n"
            "5. Analyze for trajectory error, overshoot, and drift."
        ),
        "tags": ["robotics", "motion-capture", "joint-space", "trajectory"],
        "run_count": 0,
        "created_by": user_id,
    })
    exp_id = created[0]["id"]
    print(f"  Created experiment {exp_id}")

# ── 5. Upload CSV to Supabase Storage ────────────────────────────────────────
print("[5/6] Uploading CSV to Supabase Storage…")
csv_bytes = CSV_PATH.read_bytes()
file_size  = len(csv_bytes)
csv_name   = CSV_PATH.name
storage_path = f"{DEFAULT_WS_ID}/robotics/{csv_name}"

upload_url = f"{SUPABASE_URL}/storage/v1/object/{BUCKET}/{storage_path}"
upload_headers = {
    "apikey": SERVICE_KEY,
    "Authorization": f"Bearer {SERVICE_KEY}",
    "Content-Type": "text/csv",
    "x-upsert": "true",
}
r = requests.post(upload_url, headers=upload_headers, data=csv_bytes)
if not r.ok:
    print(f"  Storage upload failed {r.status_code}: {r.text[:400]}")
    sys.exit(1)
print(f"  Uploaded {file_size:,} bytes → {storage_path}")

# ── 6. Create run + artifact ──────────────────────────────────────────────────
print("[6/6] Creating run and artifact records…")
run_id = str(uuid.uuid4())
artifact_id = str(uuid.uuid4())

# Count rows and columns for params
lines = CSV_PATH.read_text().splitlines()
n_rows = len(lines) - 1           # minus header
n_cols = len(lines[0].split(","))  # header column count

run_payload = {
    "id": run_id,
    "workspace_id": DEFAULT_WS_ID,
    "experiment_id": exp_id,
    "experiment_type": "motion_capture",
    "title": f"Motion Capture Run — {csv_name.replace('.csv','').replace('-', ' ')}",
    "source": "upload",
    "status": "completed",
    "notes": (
        "Full 127-node joint-space trajectory capture. Robot executed a reach-and-retract "
        "sequence. Initial frames show zero-initialization, motion begins ~frame 10. "
        "Review for overshoot on nodes 40–60 during peak velocity phase."
    ),
    "tags": ["motion-capture", "127-dof", "trajectory", "feb-2026"],
    "instrument_name": "Robotics Motion Capture System",
    "owner_name": "Benji Franc",
    "params": {
        "filename": csv_name,
        "capture_date": "2026-02-09",
        "capture_time_start": "19:55:27",
        "sampling_interval_ms": 36,
        "node_count": 127,
        "axes_per_node": 3,
        "total_columns": n_cols,
        "total_frames": n_rows,
        "duration_seconds": round(n_rows * 0.036, 2),
        "robot_configuration": "0-2 link chain, NxN topology",
        "speed_setting": "100%",
        "trajectory_type": "reach-and-retract",
    },
    "results": {
        "file_size_bytes": file_size,
        "file_size_human": f"{file_size / 1024:.1f} KB",
        "frames_captured": n_rows,
        "columns": n_cols,
        "sensors": 127,
        "status": "completed",
        "storage_path": storage_path,
    },
    "analyses_count": 0,
    "created_by": user_id,
    "created_at": "2026-02-09T19:55:27Z",
}

rest("post", "runs", json=run_payload)
print(f"  Created run {run_id}")

artifact_payload = {
    "id": artifact_id,
    "workspace_id": DEFAULT_WS_ID,
    "run_id": run_id,
    "kind": "raw",
    "label": f"Motion capture data — {csv_name}",
    "storage_bucket": BUCKET,
    "storage_path": storage_path,
    "size_bytes": file_size,
    "metadata": {
        "mime_type": "text/csv",
        "filename": csv_name,
        "rows": n_rows,
        "columns": n_cols,
        "node_count": 127,
        "capture_date": "2026-02-09",
    },
}

rest("post", "run_artifacts", json=artifact_payload)
print(f"  Created artifact {artifact_id} ({file_size:,} bytes)")

# Update experiment run_count and last_run_at
requests.patch(
    f"{SUPABASE_URL}/rest/v1/experiments",
    headers={**HEADERS, "Prefer": "return=minimal"},
    params={"id": f"eq.{exp_id}"},
    json={"run_count": 1, "last_run_at": "2026-02-09T19:55:27Z"},
)

print()
print("Done!")
print(f"  Workspace : {DEFAULT_WS_ID}")
print(f"  Experiment: {exp_id}")
print(f"  Run       : {run_id}")
print(f"  Artifact  : {artifact_id}")
print(f"  File size : {file_size:,} bytes ({file_size/1024:.1f} KB)")
print(f"  Frames    : {n_rows} rows × {n_cols} columns")
print()
print("Open → http://localhost:3000/runs/" + run_id)
