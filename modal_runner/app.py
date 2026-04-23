"""
LabFrame Modal Runner
=====================
GPU code execution backend for the LabFrame research agent.

Deploy:
  pip install modal
  modal setup          # authenticate once
  modal deploy modal_runner/app.py

After deploy, copy the two web endpoint URLs into your .env:
  MODAL_SUBMIT_URL=https://labframe-runner--submit.modal.run
  MODAL_POLL_URL=https://labframe-runner--poll.modal.run

The runner exposes two HTTP endpoints:
  POST /submit  { code, packages?, gpu? }  → { job_id }
  GET  /poll    ?job_id=<id>               → { status, result? }
"""

import subprocess
import sys

import modal

# ---------------------------------------------------------------------------
# Image — pre-installs the full ML stack so cold starts are fast
# ---------------------------------------------------------------------------

ML_IMAGE = (
    modal.Image.debian_slim(python_version="3.11")
    .pip_install(
        "fastapi[standard]",
        "torch==2.3.1",
        "torchvision==0.18.1",
        "transformers>=4.41",
        "peft>=0.11",
        "datasets>=2.19",
        "accelerate>=0.30",
        "bitsandbytes>=0.43",
        "trl>=0.9",
        "evaluate>=0.4",
        "scipy",
        "scikit-learn",
        "pandas",
        "numpy",
        "huggingface_hub>=0.23",
        "sentencepiece",
        "protobuf",
    )
)

app = modal.App("labframe-runner", image=ML_IMAGE)

# Persistent volume for model checkpoints
checkpoint_volume = modal.Volume.from_name("labframe-checkpoints", create_if_missing=True)

# ---------------------------------------------------------------------------
# Core execution function
# ---------------------------------------------------------------------------

@app.function(
    gpu="T4",
    timeout=1800,
    memory=8192,
    volumes={"/checkpoints": checkpoint_volume},
)
def run_code(code: str, packages: list[str] | None = None) -> dict:
    """Execute arbitrary Python code on an A100. Returns stdout/stderr/exit_code."""
    packages = packages or []

    if packages:
        result = subprocess.run(
            [sys.executable, "-m", "pip", "install", "-q", *packages],
            capture_output=True, text=True,
        )
        if result.returncode != 0:
            return {
                "stdout": "",
                "stderr": f"pip install failed:\n{result.stderr[-5000:]}",
                "exit_code": result.returncode,
                "success": False,
            }

    with open("/tmp/script.py", "w") as f:
        f.write(code)

    try:
        proc = subprocess.run(
            [sys.executable, "/tmp/script.py"],
            capture_output=True,
            text=True,
            timeout=7100,
        )
        return {
            "stdout": proc.stdout[-50_000:],   # cap at 50 KB
            "stderr": proc.stderr[-10_000:],
            "exit_code": proc.returncode,
            "success": proc.returncode == 0,
        }
    except subprocess.TimeoutExpired:
        return {
            "stdout": "",
            "stderr": "Script exceeded 7100s timeout.",
            "exit_code": 124,
            "success": False,
        }
    except Exception as exc:
        return {
            "stdout": "",
            "stderr": str(exc),
            "exit_code": 1,
            "success": False,
        }

# ---------------------------------------------------------------------------
# Web endpoints
# ---------------------------------------------------------------------------

@app.function()
@modal.fastapi_endpoint(method="POST", label="submit")
def submit(item: dict) -> dict:
    """Non-blocking job submission. Returns a job_id to poll later."""
    code = item.get("code", "")
    packages = item.get("packages", [])
    call = run_code.spawn(code, packages)
    return {"job_id": call.object_id}


@app.function()
@modal.fastapi_endpoint(method="GET", label="poll")
def poll(job_id: str) -> dict:
    """Poll status of a spawned job."""
    try:
        call = modal.functions.FunctionCall.from_id(job_id)
        result = call.get(timeout=0)   # raises TimeoutError if not done
        return {"status": "complete", "result": result}
    except TimeoutError:
        return {"status": "running"}
    except Exception as exc:
        return {"status": "failed", "error": str(exc)}


@app.function()
@modal.fastapi_endpoint(method="POST", label="cancel")
def cancel(item: dict) -> dict:
    """Cancel a running job."""
    job_id = item.get("job_id", "")
    if not job_id:
        return {"ok": False, "error": "job_id is required"}
    try:
        call = modal.functions.FunctionCall.from_id(job_id)
        call.cancel()
        return {"ok": True, "cancelled": job_id}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}
