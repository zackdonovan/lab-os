"""
Context package exporter for LLM analysis
"""
import json
from pathlib import Path
from typing import Dict, Any, Optional
from .models import Run, RunManager


def export_context_package(
    run: Run,
    base_path: Path,
    include_preview: bool = True,
    compare_to: Optional[Run] = None,
    include_ai_summary: bool = False,
    lab_assistant=None,
) -> Dict[str, Any]:
    """
    Export a run into an LLM-friendly context package
    
    Args:
        run: The run to export
        base_path: Base path for experiments
        include_preview: Whether to include data previews
        compare_to: Optional run to compare against
        include_ai_summary: Whether to generate and include an AI summary
        lab_assistant: Lab assistant instance for generating AI summary (required if include_ai_summary=True)
    
    Returns:
        Dictionary containing context package
    """
    run_dir = run.get_run_dir(base_path)
    
    # Build context package
    context = {
        "run_id": run.run_id,
        "timestamp": run.timestamp,
        "experiment_type": run.experiment_type,
        "metadata": {
            "schema_version": run.schema_version,
            "analysis_version": run.analysis_version,
            "parent_run_id": run.parent_run_id,
            "comparison_group_id": run.comparison_group_id,
            "tags": run.tags,
        },
        "params": run.params,
        "notes": run.notes,
        "results": run.results,
        "data_paths": {
            "raw": run.raw_data_paths,
            "derived": run.derived_data_paths,
        },
    }
    
    # Add data previews if requested
    if include_preview:
        context["preview"] = _generate_preview(run, run_dir)
    
    # Add comparison if requested
    if compare_to:
        context["comparison"] = _compare_runs(run, compare_to)
    
    # Add AI summary if requested
    if include_ai_summary:
        if lab_assistant is None:
            raise ValueError("lab_assistant is required when include_ai_summary=True")
        context["ai_summary"] = _generate_ai_summary(run, lab_assistant)
    
    return context


def _generate_preview(run: Run, run_dir: Path) -> Dict[str, Any]:
    """Generate preview/summary of run data"""
    preview = {
        "summary_stats": {},
        "file_info": [],
    }
    
    # Summarize raw files
    raw_dir = run_dir / "raw"
    if raw_dir.exists():
        for file_path in raw_dir.iterdir():
            if file_path.is_file():
                stat = file_path.stat()
                preview["file_info"].append({
                    "name": file_path.name,
                    "size_bytes": stat.st_size,
                    "type": _guess_file_type(file_path),
                })
    
    # If there are results, include key stats
    if run.results:
        preview["summary_stats"] = run.results.get("summary", {})
    
    return preview


def _compare_runs(run1: Run, run2: Run) -> Dict[str, Any]:
    """Compare two runs and highlight differences"""
    comparison = {
        "param_differences": {},
        "result_differences": {},
        "time_delta_seconds": abs(run1.timestamp - run2.timestamp),
    }
    
    # Compare params
    all_params = set(run1.params.keys()) | set(run2.params.keys())
    for param in all_params:
        val1 = run1.params.get(param)
        val2 = run2.params.get(param)
        if val1 != val2:
            comparison["param_differences"][param] = {
                "run1": val1,
                "run2": val2,
            }
    
    # Compare results
    if run1.results and run2.results:
        all_results = set(run1.results.keys()) | set(run2.results.keys())
        for key in all_results:
            val1 = run1.results.get(key)
            val2 = run2.results.get(key)
            if val1 != val2:
                comparison["result_differences"][key] = {
                    "run1": val1,
                    "run2": val2,
                }
    
    return comparison


def _guess_file_type(file_path: Path) -> str:
    """Guess file type from extension"""
    ext = file_path.suffix.lower()
    type_map = {
        ".csv": "CSV",
        ".json": "JSON",
        ".ndjson": "NDJSON",
        ".txt": "Text",
        ".png": "Image",
        ".jpg": "Image",
        ".jpeg": "Image",
        ".pdf": "PDF",
        ".h5": "HDF5",
        ".hdf5": "HDF5",
    }
    return type_map.get(ext, "Unknown")


def _generate_ai_summary(run: Run, lab_assistant) -> Dict[str, Any]:
    """
    Generate an AI summary of the run
    
    Returns:
        Dictionary with summary text and metadata
    """
    import json
    
    # Build summary prompt
    summary_prompt = f"""You are analyzing an experiment run. Provide a concise, structured summary.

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

Provide a concise summary (2-3 paragraphs) covering:
1. What this experiment tested
2. Key findings from parameters and results
3. Notable observations or concerns

Keep it brief and focused."""
    
    try:
        summary_text = lab_assistant.chat_with_custom_prompt(
            "Summarize this experiment run",
            summary_prompt
        )
        
        return {
            "text": summary_text,
            "generated_at": run.timestamp,  # Use run timestamp as generation time
        }
    except Exception as e:
        # If AI summary fails, return error info instead of failing entire export
        return {
            "text": f"[AI summary generation failed: {str(e)}]",
            "error": str(e),
            "generated_at": run.timestamp,
        }


def save_context_package(
    context: Dict[str, Any],
    output_path: Path,
) -> Path:
    """Save context package to JSON file"""
    output_path = Path(output_path)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    
    with open(output_path, "w") as f:
        json.dump(context, f, indent=2)
    
    return output_path

