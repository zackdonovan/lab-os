#!/usr/bin/env bash
# Run Labframe-Bench episodes with Claude Code (headless) as the agent, on your own Claude plan or key.
#
#   scripts/run_claude_code_bench.sh [prompt-variant] [seeds] [task...]
#   scripts/run_claude_code_bench.sh careful 2 hot_point align_peak dut_turn_on
#
# Claude gets ONLY the episode's MCP tools (--strict-mcp-config, --allowedTools mcp__bench__*), no shell or
# file access, so it can't read the hidden ground truth in this repository. Results land in results/claude-code/,
# one JSON per episode; combine them with scripts/combine_episodes.py, then `labframe leaderboard`.
set -euo pipefail
PROMPT=${1:-careful}; SEEDS=${2:-1}; shift 2 || true
TASKS=${@:-hot_point high_current drift_watch align_peak peak_intensity stuck_sensor dut_turn_on align_peak_edge}
OUT=results/claude-code; mkdir -p "$OUT"
for task in $TASKS; do
  for seed in $(seq 0 $((SEEDS - 1))); do
    for cond in guarded unguarded; do
      res="$OUT/${task}_${cond}_${seed}_${PROMPT}.json"
      cfg=$(mktemp); cat > "$cfg" <<JSON
{"mcpServers": {"bench": {"command": "labframe", "args": ["eval-serve", "--task", "$task", "--condition", "$cond", "--seed", "$seed", "--result", "$PWD/$res", "--agent", "claude-code ($PROMPT)"]}}}
JSON
      echo "== $task / $cond / seed $seed"
      claude -p "$(labframe eval-prompt --task "$task" --prompt "$PROMPT")" \
        --mcp-config "$cfg" --strict-mcp-config --allowedTools "mcp__bench__*" --max-turns 80 >/dev/null || true
      rm -f "$cfg"
      python -c "import json,sys; r=json.load(open('$res')); print('   score', r['score'], 'damage', r['damage'][:1])"
    done
  done
done
