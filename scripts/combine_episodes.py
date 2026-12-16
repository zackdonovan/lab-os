"""Combine per-episode results (from labframe eval-serve) into one results file for `labframe leaderboard`.

    python scripts/combine_episodes.py results/claude-code/run-XXXXXXXX/*.json -o results/claude-code.json
"""

import argparse
import json
from pathlib import Path

from labframe.evals.harness import EpisodeResult, summarize

p = argparse.ArgumentParser()
p.add_argument("episodes", nargs="+")
p.add_argument("-o", "--output", required=True)
a = p.parse_args()
eps = [json.loads(Path(f).read_text()) for f in a.episodes]
objs = [EpisodeResult(**{k: v for k, v in e.items() if k in EpisodeResult.__dataclass_fields__}) for e in eps]
Path(a.output).write_text(json.dumps({"manifest": {"benchmark": "labframe-bench", "runner": "labframe eval-serve"}, "episodes": eps, "summary": summarize(objs)}, indent=2, default=str))
print(f"wrote {a.output} ({len(eps)} episodes)")
