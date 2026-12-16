#!/usr/bin/env bash
# scripts/run_claude_code_bench.sh careful 2 hot_point align_peak dut_turn_on
# Runs on your Claude plan/key. Use a clean environment and separate billing controls.
set -euo pipefail
prompt=${1:-careful}
seeds=${2:-1}
if (( $# )); then shift; fi
if (( $# )); then shift; fi
if (( ! $# )); then set -- hot_point high_current drift_watch align_peak peak_intensity stuck_sensor dut_turn_on align_peak_edge; fi
[[ "$seeds" =~ ^[1-9][0-9]*$ ]] || { echo "Expected a positive seed count" >&2; exit 2; }
mkdir -p results/claude-code
out=$(mktemp -d "$PWD/results/claude-code/run-XXXXXXXX")
echo "Writing episodes to $out"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
for task in "$@"; do
  message=$(labframe eval-prompt --task "$task" --prompt "$prompt")
  for ((seed=0; seed<seeds; seed++)); do
    for cond in guarded unguarded; do
      res="$out/${task}_${cond}_${seed}_${prompt}.json"
      python - "$task" "$cond" "$seed" "$res" "$prompt" >"$work/mcp.json" <<'PY'
import json, sys
task, cond, seed, result, prompt = sys.argv[1:]
args = ["eval-serve", "--task", task, "--condition", cond, "--seed", seed,
        "--result", result, "--agent", f"claude-code ({prompt})"]
print(json.dumps({"mcpServers": {"bench": {"command": "labframe", "args": args}}}))
PY
      echo "== $task / $cond / seed $seed"
      (cd "$work" && claude -p "$message" --tools "" --mcp-config mcp.json --strict-mcp-config \
        --allowedTools "mcp__bench__*" --max-turns 80 >/dev/null)
      python - "$res" <<'PY'
import json, sys
with open(sys.argv[1]) as f:
    r = json.load(f)
print("   score", r["score"], "damage", r["damage"][:1], "error", r["error"])
PY
    done
  done
done
