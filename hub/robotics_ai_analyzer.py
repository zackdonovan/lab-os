# hub/robotics_ai_analyzer.py
"""
Large-scale robotics CSV analysis: stream files in chunks, compress each chunk to a
small numeric summary, then optionally interpret summaries with OpenAI (sync or Batch API).

Typical inputs match robotics_data/: Timestamp plus many XYZ channels (1x1 + NxN grid).
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, Generator, List, Optional, Sequence, Tuple

import numpy as np
import pandas as pd

try:
    from openai import OpenAI
except ImportError:
    OpenAI = None  # type: ignore

# --- env loading (same pattern as lab_assistant) --------------------------------


def _load_env_file() -> None:
    env_path = Path(__file__).resolve().parent.parent / ".env"
    if not env_path.exists():
        return
    with open(env_path, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                key, value = line.split("=", 1)
                os.environ.setdefault(key.strip(), value.strip())


_load_env_file()

# --- column taxonomy -----------------------------------------------------------

_GRID_CELL = re.compile(r"^(.+)-([XYZ])\[(\d+)\]$")
_SCALAR_XYZ = re.compile(r"^(.+)-([XYZ])$")


def _classify_columns(columns: Sequence[str]) -> Tuple[str, List[str], List[str], List[str], List[str]]:
    """Return (timestamp_col, scalar_xyz_cols, grid_x, grid_y, grid_z)."""
    ts_candidates = [c for c in columns if c.lower() == "timestamp"]
    ts = ts_candidates[0] if ts_candidates else str(columns[0])
    scalar: List[str] = []
    gx, gy, gz = [], [], []
    for c in columns:
        if c == ts:
            continue
        m = _GRID_CELL.match(c)
        if m:
            axis = m.group(2)
            if axis == "X":
                gx.append(c)
            elif axis == "Y":
                gy.append(c)
            elif axis == "Z":
                gz.append(c)
            continue
        m2 = _SCALAR_XYZ.match(c)
        if m2 and "[" not in c:
            scalar.append(c)
    for axis_list in (gx, gy, gz):
        axis_list.sort(key=lambda s: int(_GRID_CELL.match(s).group(3)))
    return ts, scalar, gx, gy, gz


def _safe_float_series(s: pd.Series) -> np.ndarray:
    return pd.to_numeric(s, errors="coerce").to_numpy(dtype=np.float64)


def _percentiles(a: np.ndarray) -> Dict[str, float]:
    a = a[np.isfinite(a)]
    if a.size == 0:
        return {"min": float("nan"), "max": float("nan"), "mean": float("nan"), "std": float("nan")}
    return {
        "min": float(np.min(a)),
        "max": float(np.max(a)),
        "mean": float(np.mean(a)),
        "std": float(np.std(a)),
        "p01": float(np.percentile(a, 1)),
        "p50": float(np.percentile(a, 50)),
        "p95": float(np.percentile(a, 95)),
        "p99": float(np.percentile(a, 99)),
    }


def _argmax_abs_channel(df: pd.DataFrame, cols: List[str]) -> Optional[Tuple[str, float]]:
    if not cols:
        return None
    best_c, best_v = None, -1.0
    for c in cols:
        arr = np.abs(_safe_float_series(df[c]))
        if arr.size == 0:
            continue
        v = float(np.nanmax(arr))
        if v > best_v:
            best_v, best_c = v, c
    return (best_c, best_v) if best_c is not None else None


@dataclass
class ChunkSummary:
    """Compact summary for one CSV chunk (safe to send to an LLM)."""

    file: str
    chunk_index: int
    row_start: int
    row_end: int
    n_rows: int
    n_cols: int
    time_first: Optional[str]
    time_last: Optional[str]
    median_delta_t_ms: Optional[float]
    scalar_channels: Dict[str, Dict[str, float]] = field(default_factory=dict)
    grid: Dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "file": self.file,
            "chunk_index": self.chunk_index,
            "row_start": self.row_start,
            "row_end": self.row_end,
            "n_rows": self.n_rows,
            "n_cols": self.n_cols,
            "time_first": self.time_first,
            "time_last": self.time_last,
            "median_delta_t_ms": self.median_delta_t_ms,
            "scalar_channels": self.scalar_channels,
            "grid": self.grid,
        }


def _median_timestamp_delta_ms(ts_series: pd.Series) -> Optional[float]:
    """Best-effort median delta in ms (handles time-only rows like 19:55:27.377)."""
    s = ts_series.astype(str).str.strip()
    try:
        head = s.iloc[0] if len(s) else ""
        if head and re.match(r"^\d{1,2}:\d{2}:\d{2}", head):
            tds = pd.to_datetime("2000-01-01 " + s, errors="coerce")
        else:
            tds = pd.to_datetime(s, errors="coerce")
        if tds.notna().sum() < 2:
            return None
        deltas = tds.diff().dt.total_seconds().dropna() * 1000.0
        if deltas.empty:
            return None
        return float(deltas.median())
    except Exception:
        return None


def summarize_chunk(
    df: pd.DataFrame,
    *,
    file_path: str,
    chunk_index: int,
    row_start: int,
    columns_meta: Optional[Tuple[str, List[str], List[str], List[str], List[str]]] = None,
) -> ChunkSummary:
    cols = list(df.columns)
    ts, scalar_cols, gx, gy, gz = columns_meta or _classify_columns(cols)
    n_rows, n_cols = len(df), len(cols)

    time_first = str(df[ts].iloc[0]) if ts in df.columns and n_rows else None
    time_last = str(df[ts].iloc[-1]) if ts in df.columns and n_rows else None
    med_dt = _median_timestamp_delta_ms(df[ts]) if ts in df.columns else None

    scalar_summary: Dict[str, Dict[str, float]] = {}
    for c in scalar_cols:
        if c not in df.columns:
            continue
        scalar_summary[c] = _percentiles(_safe_float_series(df[c]))

    grid_flat: List[np.ndarray] = []
    for group in (gx, gy, gz):
        for c in group:
            if c in df.columns:
                grid_flat.append(_safe_float_series(df[c]))
    if grid_flat:
        stacked = np.concatenate(grid_flat)
        stacked = stacked[np.isfinite(stacked)]
        nz = float(np.count_nonzero(stacked)) / max(stacked.size, 1)
        abs_stacked = np.abs(stacked) if stacked.size else stacked
        grid_block: Dict[str, Any] = {
            "n_cells_per_axis": {"x": len(gx), "y": len(gy), "z": len(gz)},
            "pooled_xyz": _percentiles(stacked),
            "nonzero_fraction": nz,
        }
        if abs_stacked.size:
            grid_block["pooled_abs"] = _percentiles(abs_stacked)
        am = _argmax_abs_channel(df, gx + gy + gz)
        if am:
            grid_block["max_abs_channel"] = {"name": am[0], "value": am[1]}
    else:
        grid_block = {"n_cells_per_axis": {"x": 0, "y": 0, "z": 0}}

    return ChunkSummary(
        file=file_path,
        chunk_index=chunk_index,
        row_start=row_start,
        row_end=row_start + n_rows,
        n_rows=n_rows,
        n_cols=n_cols,
        time_first=time_first,
        time_last=time_last,
        median_delta_t_ms=med_dt,
        scalar_channels=scalar_summary,
        grid=grid_block,
    )


def iter_csv_chunks(
    path: Path,
    chunksize: int,
    *,
    max_chunks: Optional[int] = None,
) -> Generator[Tuple[int, int, pd.DataFrame], None, None]:
    """Yields (chunk_index, row_start, dataframe)."""
    reader = pd.read_csv(path, chunksize=chunksize)
    idx = 0
    row_start = 0
    for chunk in reader:
        yield idx, row_start, chunk
        row_start += len(chunk)
        idx += 1
        if max_chunks is not None and idx >= max_chunks:
            break


def iter_directory_summaries(
    data_dir: Path,
    *,
    chunksize: int = 5000,
    glob_pattern: str = "*.csv",
    max_chunks_per_file: Optional[int] = None,
    max_files: Optional[int] = None,
) -> Generator[ChunkSummary, None, None]:
    files = sorted(data_dir.glob(glob_pattern))
    if max_files is not None:
        files = files[:max_files]
    for fp in files:
        if not fp.is_file():
            continue
        peek = pd.read_csv(fp, nrows=2)
        meta = _classify_columns(list(peek.columns))
        for ci, rs, chunk in iter_csv_chunks(fp, chunksize, max_chunks=max_chunks_per_file):
            if list(chunk.columns) != list(peek.columns):
                meta = _classify_columns(list(chunk.columns))
            yield summarize_chunk(chunk, file_path=str(fp), chunk_index=ci, row_start=rs, columns_meta=meta)


def rollup_summaries(summaries: Sequence[ChunkSummary]) -> Dict[str, Any]:
    """Merge many chunk summaries into one small dict for a final LLM call."""
    if not summaries:
        return {"error": "no_summaries"}
    by_file: Dict[str, List[ChunkSummary]] = {}
    for s in summaries:
        by_file.setdefault(s.file, []).append(s)

    def _pool(key: str, fn) -> Any:
        vals = []
        for s in summaries:
            g = s.grid.get("pooled_abs") or s.grid.get("pooled_xyz")
            if isinstance(g, dict) and key in g and np.isfinite(g[key]):
                vals.append(g[key])
        return fn(vals) if vals else None

    max_abs = max(
        (s.grid.get("max_abs_channel") or {}).get("value", 0.0)
        for s in summaries
        if isinstance(s.grid.get("max_abs_channel"), dict)
    )
    top_chunks = sorted(
        summaries,
        key=lambda s: (s.grid.get("max_abs_channel") or {}).get("value", 0.0),
        reverse=True,
    )[:12]

    return {
        "n_files": len(by_file),
        "n_chunks": len(summaries),
        "total_rows": sum(s.n_rows for s in summaries),
        "files": [
            {
                "path": f,
                "chunks": len(parts),
                "rows": sum(x.n_rows for x in parts),
            }
            for f, parts in sorted(by_file.items(), key=lambda x: x[0])
        ],
        "global_grid_abs": {
            "max_of_chunk_max": _pool("max", max),
            "max_of_chunk_p99": _pool("p99", max),
            "median_of_chunk_mean": _pool("mean", lambda v: float(np.median(v))),
        },
        "largest_deviation_chunks": [c.to_dict() for c in top_chunks],
    }


# --- OpenAI: prompts + Batch API ----------------------------------------------


SYSTEM_ROBOTICS = """You are a senior robotics and sensing engineer. You interpret compressed
telemetry summaries (time series + many spatial XYZ channels). Be precise: cite numbers from
the JSON, flag anomalies, drift, quantization, dropouts, or suspicious all-zero periods, and
suggest concrete next measurements. Respond in short sections: Overview, Signals, Anomalies, Next steps."""


def chunk_analysis_user_message(summary: Dict[str, Any]) -> str:
    return (
        "Analyze this robotics CSV chunk summary (numeric compression of original wide CSV).\n"
        "Return JSON with keys: headline (string), findings (array of strings), "
        "severity (one of: low, medium, high), follow_up (array of strings).\n\n"
        + json.dumps(summary, indent=2)
    )


def write_batch_jsonl(
    path: Path,
    summaries: Sequence[ChunkSummary],
    *,
    model: str = "gpt-4o-mini",
) -> int:
    """Write OpenAI Batch input JSONL; returns number of lines."""
    path.parent.mkdir(parents=True, exist_ok=True)
    n = 0
    with open(path, "w", encoding="utf-8") as f:
        for s in summaries:
            body = {
                "model": model,
                "messages": [
                    {"role": "system", "content": SYSTEM_ROBOTICS},
                    {"role": "user", "content": chunk_analysis_user_message(s.to_dict())},
                ],
                "max_tokens": 600,
                "temperature": 0.3,
            }
            line = {
                "custom_id": f"chunk-{n}-{Path(s.file).stem}-i{s.chunk_index}",
                "method": "POST",
                "url": "/v1/chat/completions",
                "body": body,
            }
            f.write(json.dumps(line) + "\n")
            n += 1
    return n


def parse_batch_output_jsonl(path: Path) -> List[Dict[str, Any]]:
    out: List[Dict[str, Any]] = []
    with open(path, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            rec = json.loads(line)
            out.append(rec)
    return out


def extract_batch_message_text(batch_line: Dict[str, Any]) -> Tuple[str, Optional[str]]:
    """Return (custom_id, assistant_text_or_none)."""
    cid = batch_line.get("custom_id", "")
    err = batch_line.get("error")
    if err:
        return cid, None
    resp = batch_line.get("response")
    if not resp or resp.get("status_code", 200) != 200:
        return cid, None
    body = resp.get("body", {})
    choices = body.get("choices") or []
    if not choices:
        return cid, None
    msg = choices[0].get("message") or {}
    return cid, msg.get("content")


def submit_batch(client: Any, jsonl_path: Path) -> str:
    """Upload JSONL and create a batch job; returns batch id."""
    with open(jsonl_path, "rb") as f:
        uploaded = client.files.create(file=f, purpose="batch")
    batch = client.batches.create(
        input_file_id=uploaded.id,
        endpoint="/v1/chat/completions",
        completion_window="24h",
    )
    return batch.id


def wait_batch(client: Any, batch_id: str, poll_s: float = 5.0, timeout_s: float = 86400.0) -> Any:
    deadline = time.time() + timeout_s
    while time.time() < deadline:
        b = client.batches.retrieve(batch_id)
        st = b.status
        if st in ("completed", "failed", "cancelled", "expired"):
            return b
        time.sleep(poll_s)
    raise TimeoutError(f"batch {batch_id} not finished within {timeout_s}s")


def download_batch_output(client: Any, batch_obj: Any, dest: Path) -> None:
    out_id = batch_obj.output_file_id
    if not out_id:
        raise RuntimeError("Batch has no output_file_id (failed or empty).")
    content = client.files.content(out_id)
    dest.parent.mkdir(parents=True, exist_ok=True)
    if hasattr(content, "write_to_file"):
        content.write_to_file(str(dest))
    else:
        with open(dest, "wb") as f:
            f.write(content.read())


# --- High-level API -----------------------------------------------------------


@dataclass
class AnalysisResult:
    summaries: List[ChunkSummary]
    rollup: Dict[str, Any]
    batch_input_path: Optional[Path] = None
    batch_id: Optional[str] = None
    batch_output_path: Optional[Path] = None
    narrative: Optional[str] = None


class RoboticsAIAnalyzer:
    """
    Stream robotics CSVs, build chunk summaries, optionally run OpenAI (sync rollup or Batch API).
    """

    def __init__(self, api_key: Optional[str] = None):
        key = api_key or os.getenv("OPENAI_API_KEY")
        self.client = OpenAI(api_key=key) if key and OpenAI else None

    def summarize_only(
        self,
        data_dir: str | Path,
        *,
        chunksize: int = 5000,
        glob_pattern: str = "*.csv",
        max_chunks_per_file: Optional[int] = None,
        max_files: Optional[int] = None,
    ) -> AnalysisResult:
        p = Path(data_dir)
        summaries = list(
            iter_directory_summaries(
                p,
                chunksize=chunksize,
                glob_pattern=glob_pattern,
                max_chunks_per_file=max_chunks_per_file,
                max_files=max_files,
            )
        )
        return AnalysisResult(summaries=summaries, rollup=rollup_summaries(summaries))

    def export_batch_job(
        self,
        summaries: Sequence[ChunkSummary],
        out_jsonl: str | Path,
        *,
        model: str = "gpt-4o-mini",
    ) -> Path:
        out = Path(out_jsonl)
        write_batch_jsonl(out, summaries, model=model)
        return out

    def run_batch(
        self,
        jsonl_path: str | Path,
        *,
        download_to: Optional[str | Path] = None,
        wait: bool = True,
        poll_s: float = 5.0,
    ) -> Tuple[str, Optional[Path]]:
        if not self.client:
            raise RuntimeError("OPENAI_API_KEY not set; cannot run batch.")
        jp = Path(jsonl_path)
        bid = submit_batch(self.client, jp)
        if not wait:
            return bid, None
        b = wait_batch(self.client, bid, poll_s=poll_s)
        if b.status != "completed":
            raise RuntimeError(f"Batch ended with status={b.status}")
        dest = Path(download_to) if download_to else jp.with_suffix(".batch_output.jsonl")
        download_batch_output(self.client, b, dest)
        return bid, dest

    def synthesize_sync(
        self,
        rollup: Dict[str, Any],
        *,
        model: str = "gpt-4o-mini",
        extra_context: str = "",
    ) -> str:
        if not self.client:
            return json.dumps(rollup, indent=2)
        user = (
            "Here is a rolled-up summary across many batched chunks of robotics CSV data.\n"
            "Write a concise engineering report (Markdown): Executive summary, per-file notes, "
            "risks, and recommended experiments.\n\n"
            + json.dumps(rollup, indent=2)
            + ("\n\nUser context:\n" + extra_context if extra_context else "")
        )
        r = self.client.chat.completions.create(
            model=model,
            messages=[
                {"role": "system", "content": SYSTEM_ROBOTICS},
                {"role": "user", "content": user},
            ],
            max_tokens=2000,
            temperature=0.35,
        )
        return r.choices[0].message.content or ""

    def full_pipeline(
        self,
        data_dir: str | Path,
        *,
        chunksize: int = 5000,
        work_dir: Optional[str | Path] = None,
        model: str = "gpt-4o-mini",
        submit_openai_batch: bool = True,
        wait_for_batch: bool = True,
    ) -> AnalysisResult:
        """
        Summaries → optional Batch JSONL → optional submit+download → sync synthesis on rollup.
        """
        wd = Path(work_dir or Path(data_dir) / ".robotics_analysis_run")
        wd.mkdir(parents=True, exist_ok=True)
        ar = self.summarize_only(Path(data_dir), chunksize=chunksize)
        ar.rollup = rollup_summaries(ar.summaries)
        if submit_openai_batch and ar.summaries:
            jpath = wd / "batch_input.jsonl"
            self.export_batch_job(ar.summaries, jpath, model=model)
            ar.batch_input_path = jpath
            if self.client:
                bid, outp = self.run_batch(jpath, download_to=wd / "batch_output.jsonl", wait=wait_for_batch)
                ar.batch_id = bid
                ar.batch_output_path = outp
        ar.narrative = self.synthesize_sync(ar.rollup, model=model)
        return ar


# --- CLI ----------------------------------------------------------------------


def _cmd_summarize(args: argparse.Namespace) -> int:
    an = RoboticsAIAnalyzer()
    ar = an.summarize_only(
        args.data_path,
        chunksize=args.chunksize,
        glob_pattern=args.glob,
        max_chunks_per_file=args.max_chunks_per_file,
        max_files=args.max_files,
    )
    payload = {
        "rollup": ar.rollup,
        "chunks": [c.to_dict() for c in ar.summaries],
    }
    if args.out:
        Path(args.out).parent.mkdir(parents=True, exist_ok=True)
        with open(args.out, "w", encoding="utf-8") as f:
            json.dump(payload, f, indent=2)
        print(f"Wrote {args.out} ({len(ar.summaries)} chunks).", file=sys.stderr)
    else:
        print(json.dumps(payload, indent=2))
    return 0


def _cmd_batch_jsonl(args: argparse.Namespace) -> int:
    an = RoboticsAIAnalyzer()
    ar = an.summarize_only(
        args.data_path,
        chunksize=args.chunksize,
        glob_pattern=args.glob,
        max_chunks_per_file=args.max_chunks_per_file,
        max_files=args.max_files,
    )
    p = an.export_batch_job(ar.summaries, args.out_jsonl, model=args.model)
    print(f"Wrote {p} with {len(ar.summaries)} batch lines.", file=sys.stderr)
    return 0


def _cmd_batch_submit(args: argparse.Namespace) -> int:
    an = RoboticsAIAnalyzer()
    if not an.client:
        print("OPENAI_API_KEY required.", file=sys.stderr)
        return 1
    bid, outp = an.run_batch(
        args.jsonl,
        download_to=args.download_to,
        wait=not args.no_wait,
        poll_s=args.poll,
    )
    print(f"batch_id={bid}", file=sys.stderr)
    if outp:
        print(f"output={outp}", file=sys.stderr)
    return 0


def _cmd_batch_merge(args: argparse.Namespace) -> int:
    rows = parse_batch_output_jsonl(Path(args.batch_output))
    chunk_analyses: List[Dict[str, Any]] = []
    errors: List[Dict[str, Any]] = []
    for r in rows:
        cid = r.get("custom_id", "")
        if r.get("error"):
            errors.append({"custom_id": cid, "error": r["error"]})
            continue
        _, text = extract_batch_message_text(r)
        if text:
            chunk_analyses.append({"custom_id": cid, "analysis": text})
    merged: Dict[str, Any] = {
        "n_ok": len(chunk_analyses),
        "n_errors": len(errors),
        "chunk_analyses": chunk_analyses,
        "errors": errors,
    }
    out_path = Path(args.out_json)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(merged, f, indent=2)
    print(f"Wrote {out_path} ({len(chunk_analyses)} ok, {len(errors)} errors).", file=sys.stderr)
    if args.synthesize:
        an = RoboticsAIAnalyzer()
        rollup = {
            "source": "openai_batch_chunk_analyses",
            "n_chunks": len(chunk_analyses),
            "per_chunk": chunk_analyses[:200],
        }
        narrative = an.synthesize_sync(
            rollup,
            model=args.model,
            extra_context="per_chunk entries are prior LLM outputs per data chunk; merge themes, resolve contradictions, and prioritize anomalies.",
        )
        md_path = out_path.with_suffix(".synthesis.md")
        md_path.write_text(narrative or "", encoding="utf-8")
        print(f"Wrote {md_path}", file=sys.stderr)
    return 0


def _cmd_report(args: argparse.Namespace) -> int:
    an = RoboticsAIAnalyzer()
    ar = an.full_pipeline(
        args.data_path,
        chunksize=args.chunksize,
        work_dir=args.work_dir,
        model=args.model,
        submit_openai_batch=not args.stats_only,
        wait_for_batch=not args.no_wait,
    )
    rep_path = Path(ar.batch_input_path.parent if ar.batch_input_path else Path(args.data_path)) / "report.md"
    if args.work_dir:
        rep_path = Path(args.work_dir) / "report.md"
    lines = [
        "# Robotics AI analysis",
        "",
        f"- Chunks: {len(ar.summaries)}",
        f"- Batch id: {ar.batch_id or '(none)'}",
        f"- Batch output: {ar.batch_output_path or '(none)'}",
        "",
        "## Rollup (numeric)",
        "",
        "```json",
        json.dumps(ar.rollup, indent=2),
        "```",
        "",
        "## Narrative",
        "",
        ar.narrative or "(no narrative — set OPENAI_API_KEY or use --stats-only)",
        "",
    ]
    rep_path.parent.mkdir(parents=True, exist_ok=True)
    rep_path.write_text("\n".join(lines), encoding="utf-8")
    print(f"Wrote {rep_path}", file=sys.stderr)
    return 0


def main(argv: Optional[List[str]] = None) -> int:
    p = argparse.ArgumentParser(description="Robotics CSV chunk summarizer + OpenAI batch analysis.")
    sub = p.add_subparsers(dest="cmd", required=True)

    s = sub.add_parser("summarize", help="Stream CSVs and write JSON rollup + per-chunk stats.")
    s.add_argument("data_path", type=Path, help="Directory of CSV files or a single CSV file.")
    s.add_argument("--chunksize", type=int, default=5000)
    s.add_argument("--glob", default="*.csv")
    s.add_argument("--max-chunks-per-file", type=int, default=None)
    s.add_argument("--max-files", type=int, default=None)
    s.add_argument("--out", type=Path, default=None, help="Write JSON instead of stdout.")
    s.set_defaults(func=_cmd_summarize)

    b = sub.add_parser("batch-jsonl", help="Build OpenAI Batch API JSONL from data directory.")
    b.add_argument("data_path", type=Path)
    b.add_argument("--out-jsonl", type=Path, required=True)
    b.add_argument("--model", default="gpt-4o-mini")
    b.add_argument("--chunksize", type=int, default=5000)
    b.add_argument("--glob", default="*.csv")
    b.add_argument("--max-chunks-per-file", type=int, default=None)
    b.add_argument("--max-files", type=int, default=None)
    b.set_defaults(func=_cmd_batch_jsonl)

    u = sub.add_parser("batch-submit", help="Submit a batch JSONL and optionally wait for output.")
    u.add_argument("jsonl", type=Path)
    u.add_argument("--download-to", type=Path, default=None)
    u.add_argument("--no-wait", action="store_true")
    u.add_argument("--poll", type=float, default=5.0)
    u.set_defaults(func=_cmd_batch_submit)

    m = sub.add_parser(
        "batch-merge",
        help="Parse OpenAI batch output JSONL into one JSON file; optional final synthesis.",
    )
    m.add_argument("batch_output", type=Path, help="Downloaded batch output .jsonl")
    m.add_argument("--out-json", type=Path, required=True)
    m.add_argument("--synthesize", action="store_true", help="Second LLM pass → .synthesis.md")
    m.add_argument("--model", default="gpt-4o-mini")
    m.set_defaults(func=_cmd_batch_merge)

    r = sub.add_parser("report", help="Full run: summaries, optional batch, Markdown report.")
    r.add_argument("data_path", type=Path)
    r.add_argument("--chunksize", type=int, default=5000)
    r.add_argument("--work-dir", type=Path, default=None)
    r.add_argument("--model", default="gpt-4o-mini")
    r.add_argument("--stats-only", action="store_true", help="Skip OpenAI batch; rollup + template only.")
    r.add_argument("--no-wait", action="store_true", help="Submit batch but do not wait (report partial).")
    r.set_defaults(func=_cmd_report)

    args = p.parse_args(argv)

    # Allow single file as data_path for summarize/batch-jsonl/report
    if args.data_path.is_file() and args.cmd in ("summarize", "batch-jsonl", "report"):
        parent = args.data_path.parent

        def _one_file_iter():
            peek = pd.read_csv(args.data_path, nrows=2)
            meta = _classify_columns(list(peek.columns))
            for ci, rs, chunk in iter_csv_chunks(args.data_path, args.chunksize):
                yield summarize_chunk(
                    chunk,
                    file_path=str(args.data_path),
                    chunk_index=ci,
                    row_start=rs,
                    columns_meta=meta,
                )

        if args.cmd == "summarize":
            summaries = list(_one_file_iter())
            an = RoboticsAIAnalyzer()
            ar = AnalysisResult(summaries=summaries, rollup=rollup_summaries(summaries))
            payload = {"rollup": ar.rollup, "chunks": [c.to_dict() for c in ar.summaries]}
            if args.out:
                Path(args.out).parent.mkdir(parents=True, exist_ok=True)
                with open(args.out, "w", encoding="utf-8") as f:
                    json.dump(payload, f, indent=2)
                print(f"Wrote {args.out} ({len(ar.summaries)} chunks).", file=sys.stderr)
            else:
                print(json.dumps(payload, indent=2))
            return 0
        if args.cmd == "batch-jsonl":
            summaries = list(_one_file_iter())
            an = RoboticsAIAnalyzer()
            outp = an.export_batch_job(summaries, args.out_jsonl, model=args.model)
            print(f"Wrote {outp} with {len(summaries)} batch lines.", file=sys.stderr)
            return 0
        if args.cmd == "report":

            def _full_single_file():
                wd = Path(args.work_dir or args.data_path.parent / ".robotics_analysis_run")
                wd.mkdir(parents=True, exist_ok=True)
                summaries = list(_one_file_iter())
                rollup = rollup_summaries(summaries)
                an = RoboticsAIAnalyzer()
                batch_id = None
                batch_out = None
                jpath = wd / "batch_input.jsonl"
                if summaries and not args.stats_only:
                    an.export_batch_job(summaries, jpath, model=args.model)
                    if an.client:
                        batch_id, batch_out = an.run_batch(
                            jpath,
                            download_to=wd / "batch_output.jsonl",
                            wait=not args.no_wait,
                        )
                narrative = an.synthesize_sync(rollup, model=args.model)
                rep_path = wd / "report.md"
                rep_path.write_text(
                    "\n".join(
                        [
                            "# Robotics AI analysis",
                            "",
                            f"- File: {args.data_path}",
                            f"- Chunks: {len(summaries)}",
                            f"- Batch id: {batch_id or '(none)'}",
                            "",
                            "## Rollup",
                            "",
                            "```json",
                            json.dumps(rollup, indent=2),
                            "```",
                            "",
                            "## Narrative",
                            "",
                            narrative or "",
                            "",
                        ]
                    ),
                    encoding="utf-8",
                )
                print(f"Wrote {rep_path}", file=sys.stderr)

            _full_single_file()
            return 0

    return int(args.func(args))


if __name__ == "__main__":
    raise SystemExit(main())
