"""
Workbench API endpoints for experiment run tracking
"""
from fastapi import APIRouter, Body, HTTPException, UploadFile, File, Form
from fastapi.responses import JSONResponse, FileResponse
from typing import List, Optional, Dict, Any
from pathlib import Path
import json
import tempfile
import shutil
import time
import base64
import logging

logger = logging.getLogger(__name__)

from .models import Run, RunManager, Project, ProjectManager
from .context_exporter import export_context_package, save_context_package
from .experiment_type import ExperimentType, ExperimentTypeManager

# Import lab assistant for AI analysis
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent.parent))
from hub.lab_assistant import lab_assistant
from hub.product_bridge import publish_run_event

router = APIRouter(prefix="/workbench", tags=["workbench"])

# Initialize managers
run_manager = RunManager()
experiment_type_manager = ExperimentTypeManager()
project_manager = ProjectManager()


@router.post("/runs/create")
async def create_run(
    experiment_type: str = Form(...),
    params: str = Form(...),  # JSON string
    notes: str = Form(""),
    tags: str = Form("[]"),  # JSON string
    parent_run_id: Optional[str] = Form(None),
    project_id: Optional[str] = Form(None),
    files: List[UploadFile] = File(...),
):
    """Create a new experiment run with uploaded files"""
    try:
        # Parse JSON fields
        params_dict = json.loads(params)
        tags_list = json.loads(tags) if tags else []
        
        # Save uploaded files temporarily
        temp_files = []
        for file in files:
            # Create temp file
            suffix = Path(file.filename).suffix
            temp_file = tempfile.NamedTemporaryFile(delete=False, suffix=suffix)
            temp_files.append(temp_file.name)
            
            # Write uploaded content
            content = await file.read()
            temp_file.write(content)
            temp_file.close()
        
        # Create run
        run = run_manager.create_run(
            experiment_type=experiment_type,
            raw_files=temp_files,
            params=params_dict,
            notes=notes,
            tags=tags_list,
            parent_run_id=parent_run_id,
            project_id=project_id,
        )
        
        # Clean up temp files
        for temp_file in temp_files:
            try:
                Path(temp_file).unlink()
            except:
                pass

        publish_run_event(run.to_dict(), event_type="run.created")
        
        return {"run_id": run.run_id, "run": run.to_dict()}
    
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/runs/create-simple")
async def create_run_simple(
    run_data: Dict[str, Any] = Body(...),
):
    """
    Create a new run with file paths (for programmatic use)
    
    Example body:
    {
        "experiment_type": "iv_curve",
        "raw_files": ["/path/to/data.csv"],
        "params": {"voltage": 5.0, "current_limit": 0.1},
        "notes": "First test run",
        "tags": ["baseline", "test"]
    }
    """
    try:
        run = run_manager.create_run(
            experiment_type=run_data["experiment_type"],
            raw_files=run_data.get("raw_files", []),
            params=run_data.get("params", {}),
            notes=run_data.get("notes", ""),
            tags=run_data.get("tags", []),
            parent_run_id=run_data.get("parent_run_id"),
            project_id=run_data.get("project_id"),
        )
        publish_run_event(run.to_dict(), event_type="run.created")
        return {"run_id": run.run_id, "run": run.to_dict()}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/runs/create-from-dashboard")
async def create_run_from_dashboard(
    run_data: Dict[str, Any] = Body(...),
):
    """
    Create a new run from the dashboard, optionally with base64-encoded data (CSV or JSON)
    
    Example body:
    {
        "experiment_type": "iv_curve",
        "device": "scope1",
        "notes": "Test run",
        "params": {"voltage": 5.0},
        "data_csv": "base64_encoded_csv_string",  # optional
        "data_json": "base64_encoded_json_string",  # optional
        "data_filename": "data.csv" or "data.json"  # optional
    }
    """
    try:
        raw_files = []
        
        # Handle base64 JSON data if provided (preferred for dashboard captures)
        if run_data.get("data_json") and run_data.get("data_filename"):
            # Decode base64 and save to temp file
            json_data = base64.b64decode(run_data["data_json"]).decode('utf-8')
            temp_file = tempfile.NamedTemporaryFile(mode='w', suffix='.json', delete=False)
            temp_file.write(json_data)
            temp_file.close()
            raw_files.append(temp_file.name)
            logger.info(f"Saved JSON data to {temp_file.name}")
        
        # Handle base64 CSV data if provided (fallback)
        elif run_data.get("data_csv") and run_data.get("data_filename"):
            # Decode base64 and save to temp file
            csv_data = base64.b64decode(run_data["data_csv"]).decode('utf-8')
            temp_file = tempfile.NamedTemporaryFile(mode='w', suffix='.csv', delete=False)
            temp_file.write(csv_data)
            temp_file.close()
            raw_files.append(temp_file.name)
            logger.info(f"Saved CSV data to {temp_file.name}")
        
        # Add device to params if not already present
        params = run_data.get("params", {})
        if "device" not in params and run_data.get("device"):
            params["device"] = run_data["device"]
        
        # Add dashboard tag
        tags = run_data.get("tags", [])
        if "from_dashboard" not in tags:
            tags.append("from_dashboard")
        if run_data.get("device") and run_data["device"] not in tags:
            tags.append(run_data["device"])
        
        run = run_manager.create_run(
            experiment_type=run_data["experiment_type"],
            raw_files=raw_files,
            params=params,
            notes=run_data.get("notes", ""),
            tags=tags,
            project_id=run_data.get("project_id"),
        )
        publish_run_event(run.to_dict(), event_type="run.created")
        return {"run_id": run.run_id, "run": run.to_dict()}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/runs")
async def list_runs(experiment_type: Optional[str] = None):
    """List all runs, optionally filtered by experiment type"""
    runs = run_manager.list_runs(experiment_type=experiment_type)
    return {
        "count": len(runs),
        "runs": [run.to_dict() for run in runs],
    }


@router.get("/runs/{experiment_type}/{run_id}")
async def get_run(experiment_type: str, run_id: str):
    """Get a specific run by ID"""
    run = run_manager.get_run(run_id, experiment_type)
    if not run:
        raise HTTPException(status_code=404, detail="Run not found")
    return run.to_dict()


@router.put("/runs/{experiment_type}/{run_id}")
async def update_run(
    experiment_type: str,
    run_id: str,
    updates: Dict[str, Any] = Body(...),
):
    """Update a run (notes, tags, results, etc.)"""
    run = run_manager.get_run(run_id, experiment_type)
    if not run:
        raise HTTPException(status_code=404, detail="Run not found")
    
    # Update fields
    if "notes" in updates:
        run.notes = updates["notes"]
    if "tags" in updates:
        run.tags = updates["tags"]
    if "params" in updates:
        run.params.update(updates["params"])
    if "results" in updates:
        run.results.update(updates["results"])
    
    success = run_manager.update_run(run)
    if not success:
        raise HTTPException(status_code=500, detail="Failed to update run")

    publish_run_event(run.to_dict(), event_type="run.updated")
    
    return run.to_dict()


@router.get("/runs/{experiment_type}/{run_id}/context")
async def get_context_package(
    experiment_type: str,
    run_id: str,
    include_preview: bool = True,
    compare_to: Optional[str] = None,
    include_ai_summary: bool = False,
):
    """
    Export context package for LLM analysis
    
    Query parameters:
    - include_preview: Include data previews (default: True)
    - compare_to: Optional run ID to compare against
    - include_ai_summary: Generate and include AI summary (default: False, requires API call)
    """
    run = run_manager.get_run(run_id, experiment_type)
    if not run:
        raise HTTPException(status_code=404, detail="Run not found")
    
    compare_run = None
    if compare_to:
        # Extract experiment type and run_id from compare_to if it's a full path
        # Otherwise assume same experiment type
        if "/" in compare_to:
            parts = compare_to.split("/")
            compare_exp_type = parts[0] if len(parts) > 1 else experiment_type
            compare_run_id = parts[-1]
        else:
            compare_exp_type = experiment_type
            compare_run_id = compare_to
        
        compare_run = run_manager.get_run(compare_run_id, compare_exp_type)
    
    context = export_context_package(
        run,
        run_manager.base_path,
        include_preview=include_preview,
        compare_to=compare_run,
        include_ai_summary=include_ai_summary,
        lab_assistant=lab_assistant if include_ai_summary else None,
    )
    
    return context


@router.get("/runs/{experiment_type}/{run_id}/context/download")
async def download_context_package(
    experiment_type: str,
    run_id: str,
    include_preview: bool = True,
    compare_to: Optional[str] = None,
    include_ai_summary: bool = True,
):
    """Download context package as JSON file"""
    context = await get_context_package(experiment_type, run_id, include_preview, compare_to, include_ai_summary)
    
    # Save to temp file
    temp_file = tempfile.NamedTemporaryFile(mode='w', suffix='.json', delete=False)
    json.dump(context, temp_file, indent=2)
    temp_file.close()
    
    return FileResponse(
        temp_file.name,
        media_type="application/json",
        filename=f"run_{run_id}_context.json",
    )


@router.get("/runs/{experiment_type}/{run_id}/files/{file_type}/{filename}")
async def get_run_file(
    experiment_type: str,
    run_id: str,
    file_type: str,  # "raw" or "derived"
    filename: str,
):
    """Download a file from a run"""
    run = run_manager.get_run(run_id, experiment_type)
    if not run:
        raise HTTPException(status_code=404, detail="Run not found")
    
    run_dir = run.get_run_dir(run_manager.base_path)
    file_path = run_dir / file_type / filename
    
    if not file_path.exists() or not file_path.is_file():
        raise HTTPException(status_code=404, detail="File not found")
    
    return FileResponse(file_path)


@router.get("/experiment-types")
async def list_experiment_types():
    """List all experiment types with their definitions"""
    types = experiment_type_manager.list_experiment_types()
    return {
        "experiment_types": [t.to_dict() for t in types],
        "names": [t.name for t in types],
    }


@router.get("/experiment-types/{name}")
async def get_experiment_type(name: str):
    """Get a specific experiment type definition"""
    exp_type = experiment_type_manager.get_experiment_type(name)
    if not exp_type:
        raise HTTPException(status_code=404, detail="Experiment type not found")
    return exp_type.to_dict()


@router.post("/experiment-types")
async def create_experiment_type(
    exp_type_data: Dict[str, Any] = Body(...),
):
    """Create a new experiment type"""
    try:
        exp_type = experiment_type_manager.create_experiment_type(
            name=exp_type_data["name"],
            description=exp_type_data.get("description", ""),
            default_params=exp_type_data.get("default_params", {}),
            param_schema=exp_type_data.get("param_schema", {}),
            notes=exp_type_data.get("notes", ""),
        )
        return exp_type.to_dict()
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.put("/experiment-types/{name}")
async def update_experiment_type(
    name: str,
    updates: Dict[str, Any] = Body(...),
):
    """Update an experiment type definition"""
    exp_type = experiment_type_manager.update_experiment_type(
        name=name,
        description=updates.get("description"),
        default_params=updates.get("default_params"),
        param_schema=updates.get("param_schema"),
        notes=updates.get("notes"),
    )
    if not exp_type:
        raise HTTPException(status_code=404, detail="Experiment type not found")
    return exp_type.to_dict()


@router.delete("/experiment-types/{name}")
async def delete_experiment_type(name: str):
    """Delete an experiment type (only if no runs exist)"""
    success = experiment_type_manager.delete_experiment_type(name)
    if not success:
        raise HTTPException(
            status_code=400,
            detail="Cannot delete experiment type: runs exist. Delete runs first."
        )
    return {"success": True}


@router.post("/runs/{experiment_type}/{run_id}/analyze")
async def analyze_run(
    experiment_type: str,
    run_id: str,
    request: Optional[Dict[str, Any]] = Body(None),
):
    """
    Analyze a run with AI
    
    Request body (optional):
    {
        "question": "What do you notice about the results?"
    }
    
    If no question provided, gives general comprehensive analysis.
    """
    question = request.get("question") if request else None
    run = run_manager.get_run(run_id, experiment_type)
    if not run:
        raise HTTPException(status_code=404, detail="Run not found")
    
    # Get context package
    context = export_context_package(
        run,
        run_manager.base_path,
        include_preview=True,
    )
    
    # Build analysis prompt
    if question:
        analysis_prompt = f"""You are analyzing an experiment run. Here is the run data:

Run ID: {run.run_id}
Experiment Type: {run.experiment_type}
Timestamp: {run.timestamp}

Parameters:
{json.dumps(run.params, indent=2)}

Notes: {run.notes}

Results:
{json.dumps(run.results, indent=2) if run.results else "No results yet"}

Data Files:
- Raw: {len(run.raw_data_paths)} file(s)
- Derived: {len(run.derived_data_paths)} file(s)

User's question: {question}

Please provide a helpful analysis answering their question based on the run data above."""
    else:
        analysis_prompt = f"""You are analyzing an experiment run. Here is the run data:

Run ID: {run.run_id}
Experiment Type: {run.experiment_type}
Timestamp: {run.timestamp}

Parameters:
{json.dumps(run.params, indent=2)}

Notes: {run.notes}

Results:
{json.dumps(run.results, indent=2) if run.results else "No results yet"}

Data Files:
- Raw: {len(run.raw_data_paths)} file(s)
- Derived: {len(run.derived_data_paths)} file(s)

Please provide a comprehensive analysis of this experiment run. Include:
1. Summary of what this experiment was testing
2. Key observations from the parameters and results
3. Any notable patterns or insights
4. Recommendations for next steps or improvements
5. Any potential issues or concerns

Be specific and actionable."""
    
    # Get AI analysis
    try:
        analysis = lab_assistant.chat_with_custom_prompt(
            question or "Analyze this experiment run",
            analysis_prompt
        )
        
        return {
            "run_id": run_id,
            "analysis": analysis,
            "timestamp": time.time(),
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"AI analysis failed: {str(e)}")


# Project endpoints

@router.post("/projects")
async def create_project(
    project_data: Dict[str, Any] = Body(...),
):
    """Create a new project"""
    try:
        project = project_manager.create_project(
            name=project_data["name"],
            description=project_data.get("description", ""),
            tags=project_data.get("tags", []),
        )
        return {"project_id": project.project_id, "project": project.to_dict()}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/projects")
async def list_projects():
    """List all projects"""
    projects = project_manager.list_projects()
    return {
        "count": len(projects),
        "projects": [p.to_dict() for p in projects],
    }


@router.get("/projects/{project_id}")
async def get_project(project_id: str):
    """Get a specific project by ID"""
    project = project_manager.get_project(project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    # Get all runs in this project
    runs = run_manager.list_runs_by_project(project_id)
    
    return {
        "project": project.to_dict(),
        "runs": [run.to_dict() for run in runs],
        "run_count": len(runs),
    }


@router.put("/projects/{project_id}")
async def update_project(
    project_id: str,
    updates: Dict[str, Any] = Body(...),
):
    """Update a project"""
    project = project_manager.get_project(project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    if "name" in updates:
        project.name = updates["name"]
    if "description" in updates:
        project.description = updates["description"]
    if "tags" in updates:
        project.tags = updates["tags"]
    
    success = project_manager.update_project(project)
    if not success:
        raise HTTPException(status_code=500, detail="Failed to update project")
    
    return project.to_dict()


@router.delete("/projects/{project_id}")
async def delete_project(project_id: str):
    """Delete a project"""
    project = project_manager.get_project(project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    # Check if project has runs
    runs = run_manager.list_runs_by_project(project_id)
    if runs:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot delete project: {len(runs)} run(s) exist. Remove runs from project first."
        )
    
    success = project_manager.delete_project(project_id)
    if not success:
        raise HTTPException(status_code=500, detail="Failed to delete project")
    
    return {"success": True}


@router.post("/projects/{project_id}/analyze")
async def analyze_project(
    project_id: str,
    request: Optional[Dict[str, Any]] = Body(None),
):
    """
    Analyze all runs in a project with AI
    
    Request body (optional):
    {
        "question": "What patterns do you see across all trials?"
    }
    
    If no question provided, gives general comprehensive analysis of all runs.
    """
    project = project_manager.get_project(project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    # Get all runs in project
    runs = run_manager.list_runs_by_project(project_id)
    if not runs:
        raise HTTPException(status_code=400, detail="Project has no runs to analyze")
    
    # Sort runs by timestamp
    runs.sort(key=lambda r: r.timestamp)
    
    question = request.get("question") if request else None
    
    # Build comprehensive context from all runs
    runs_summary = []
    for i, run in enumerate(runs, 1):
        context = export_context_package(
            run,
            run_manager.base_path,
            include_preview=False,  # Don't include full previews for multiple runs
        )
        runs_summary.append({
            "trial": i,
            "run_id": run.run_id,
            "experiment_type": run.experiment_type,
            "timestamp": run.timestamp,
            "params": run.params,
            "notes": run.notes,
            "results": run.results,
            "data_files": {
                "raw": len(run.raw_data_paths),
                "derived": len(run.derived_data_paths),
            },
        })
    
    if question:
        analysis_prompt = f"""You are analyzing a project with {len(runs)} experiment runs (trials). Here is the project information:

Project: {project.name}
Description: {project.description}
Total Trials: {len(runs)}

Trials Summary:
{json.dumps(runs_summary, indent=2)}

User's question: {question}

Please provide a helpful analysis answering their question based on all the trial data above. Compare and contrast the trials, identify patterns, trends, or anomalies across the runs."""
    else:
        analysis_prompt = f"""You are analyzing a project with {len(runs)} experiment runs (trials). Here is the project information:

Project: {project.name}
Description: {project.description}
Total Trials: {len(runs)}

Trials Summary:
{json.dumps(runs_summary, indent=2)}

Please provide a comprehensive analysis of this project. Include:
1. Summary of what this project was testing across all trials
2. Key observations and patterns across the trials
3. Comparison between trials (what changed, what stayed the same)
4. Trends or progressions across trials
5. Notable anomalies or outliers
6. Recommendations for next steps or improvements
7. Overall conclusions from the project

Be specific and actionable. Focus on insights that emerge from looking at all trials together."""
    
    # Get AI analysis
    try:
        analysis = lab_assistant.chat_with_custom_prompt(
            question or f"Analyze project {project.name}",
            analysis_prompt
        )
        
        return {
            "project_id": project_id,
            "project_name": project.name,
            "trial_count": len(runs),
            "analysis": analysis,
            "timestamp": time.time(),
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"AI analysis failed: {str(e)}")


@router.put("/runs/{experiment_type}/{run_id}/assign-project")
async def assign_run_to_project(
    experiment_type: str,
    run_id: str,
    project_data: Dict[str, Any] = Body(...),
):
    """Assign a run to a project (or remove from project if project_id is null)"""
    run = run_manager.get_run(run_id, experiment_type)
    if not run:
        raise HTTPException(status_code=404, detail="Run not found")
    
    project_id = project_data.get("project_id")
    if project_id:
        # Verify project exists
        project = project_manager.get_project(project_id)
        if not project:
            raise HTTPException(status_code=404, detail="Project not found")
    
    run.project_id = project_id
    success = run_manager.update_run(run)
    if not success:
        raise HTTPException(status_code=500, detail="Failed to update run")
    
    return run.to_dict()
