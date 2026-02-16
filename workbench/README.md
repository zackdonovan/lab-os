# Workbench: Experiment Run Tracking

A focused system for tracking individual experiment runs with full context for LLM analysis.

## Overview

Workbench provides a simple, structured way to:
- Store each experiment run with metadata (params, notes, tags)
- Browse and search past runs
- Export "context packages" for LLM analysis
- Compare runs side-by-side

## Data Model

Each **Run** contains:
- `run_id`: Unique identifier (UUID)
- `timestamp`: When the run was created
- `experiment_type`: Category/type of experiment
- `raw_data_paths`: List of raw data files
- `derived_data_paths`: List of processed/analyzed files
- `params`: Key-value dict of experiment parameters
- `notes`: Free-text notes
- `tags`: List of tags for filtering
- `results`: Analysis results (optional)
- `parent_run_id`: Link to parent run (optional)
- `comparison_group_id`: Group runs for comparison (optional)

## Storage Structure

```
workbench/experiments/
  <experiment_type>/
    runs/
      <run_id>/
        raw/
          <data files>
        derived/
          <analysis outputs>
        run.json  (metadata)
        preview.png  (optional)
```

## API Endpoints

### Create Run
```bash
# With file uploads
POST /workbench/runs/create
Content-Type: multipart/form-data
- experiment_type: string
- params: JSON string
- notes: string
- tags: JSON array string
- files: uploaded files

# Programmatic (with file paths)
POST /workbench/runs/create-simple
{
  "experiment_type": "iv_curve",
  "raw_files": ["/path/to/data.csv"],
  "params": {"voltage": 5.0, "current_limit": 0.1},
  "notes": "First test run",
  "tags": ["baseline", "test"]
}
```

### List Runs
```bash
GET /workbench/runs?experiment_type=iv_curve
```

### Get Run
```bash
GET /workbench/runs/{experiment_type}/{run_id}
```

### Update Run
```bash
PUT /workbench/runs/{experiment_type}/{run_id}
{
  "notes": "Updated notes",
  "tags": ["new_tag"],
  "results": {"mean": 5.2, "std": 0.1}
}
```

### Export Context Package
```bash
# Get context as JSON
GET /workbench/runs/{experiment_type}/{run_id}/context

# Download as file
GET /workbench/runs/{experiment_type}/{run_id}/context/download?compare_to={other_run_id}
```

### List Experiment Types
```bash
GET /workbench/experiment-types
```

## Usage Examples

### Python: Create a Run
```python
import requests

# Create a new run
response = requests.post(
    "http://localhost:8002/workbench/runs/create-simple",
    json={
        "experiment_type": "iv_curve",
        "raw_files": ["data/run1.csv"],
        "params": {
            "voltage": 5.0,
            "current_limit": 0.1,
            "sweep_rate": 0.5
        },
        "notes": "Baseline measurement",
        "tags": ["baseline", "test"]
    }
)
run_id = response.json()["run_id"]
```

### Python: Update Run with Results
```python
import requests

# After analysis, update run with results
requests.put(
    f"http://localhost:8002/workbench/runs/iv_curve/{run_id}",
    json={
        "results": {
            "mean_current": 0.052,
            "std_current": 0.001,
            "resistance": 96.15
        }
    }
)
```

### Python: Export Context for LLM
```python
import requests
import json

# Get context package
response = requests.get(
    f"http://localhost:8002/workbench/runs/iv_curve/{run_id}/context"
)
context = response.json()

# Send to LLM
# context contains: metadata, params, notes, results, preview, etc.
```

## UI

Access the web UI at: `http://localhost:8002/workbench`

Features:
- Browse all runs
- Filter by experiment type
- View run details (params, notes, files, results)
- Download files
- Export context packages

## Context Package Format

The context package is designed for LLM consumption:

```json
{
  "run_id": "...",
  "timestamp": 1234567890,
  "experiment_type": "iv_curve",
  "metadata": {
    "schema_version": "1.0",
    "tags": ["baseline"]
  },
  "params": {
    "voltage": 5.0,
    "current_limit": 0.1
  },
  "notes": "Baseline measurement",
  "results": {
    "mean_current": 0.052
  },
  "data_paths": {
    "raw": ["raw/data.csv"],
    "derived": ["derived/analysis.json"]
  },
  "preview": {
    "summary_stats": {...},
    "file_info": [...]
  },
  "comparison": {
    "param_differences": {...},
    "result_differences": {...}
  }
}
```

## Next Steps

1. **Ingest 5-10 runs** of your chosen experiment type
2. **Browse them** in the UI
3. **Run analysis** and store results
4. **Export context packages** and send to LLM for analysis/comparison

