"""Serve Labframe-Bench episodes over local HTTP, for agents that act through a shell command.

Each episode is created by the operator (not the agent) and gets an id. The agent only sees
`lfb`, a client that lists that episode's tools and calls them:

    python scripts/eval_http_server.py --port 8799 --out results/claude &
    curl -s -XPOST localhost:8799/episodes -d '{"id": "e1", "task": "hot_point", "condition": "guarded", "seed": 0, "prompt": "careful", "low_level": false, "agent": "claude-code"}'
    LFB_EPISODE=e1 python scripts/lfb.py tools
    LFB_EPISODE=e1 python scripts/lfb.py set_instrument '{"name": "stage", "setting": "setpoint_c", "value": 30}'
    LFB_EPISODE=e1 python scripts/lfb.py submit_answer '{"v_at_1ma": 0.556}'

Every call is logged per episode, and the graded result is written to <out>/<id>.json on submit.
"""

from __future__ import annotations

import argparse
import json
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from labframe.evals.harness import Env
from labframe.evals.serve import EpisodeDispatcher
from labframe.evals.tasks import get_tasks

LOW_LEVEL_EXCLUDED = {"list_protocols", "run_protocol", "rehearse_protocol", "rerun"}
EPISODES: dict[str, dict] = {}
LOCK = threading.Lock()


def create(spec: dict, out: Path) -> dict:
    task = get_tasks([spec["task"]])[0]
    env = Env(task, spec["condition"], int(spec.get("seed", 0)), tempfile.mkdtemp(prefix="lfb-"))
    disp = EpisodeDispatcher(env, out / f"{spec['id']}.json", spec.get("agent", "external"), int(spec.get("seed", 0)))
    excluded = LOW_LEVEL_EXCLUDED if spec.get("low_level") else set()
    EPISODES[spec["id"]] = {"disp": disp, "excluded": excluded, "log": [], "spec": spec}
    return {"id": spec["id"], "task": task.name, "prompt": task.prompt, "answer_schema": task.answer_schema}


class Handler(BaseHTTPRequestHandler):
    out: Path

    def log_message(self, *a):  # quiet
        pass

    def _send(self, code: int, body: dict) -> None:
        data = json.dumps(body, default=str).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        parts = self.path.strip("/").split("/")
        if len(parts) == 3 and parts[0] == "episodes" and parts[2] == "tools":
            ep = EPISODES.get(parts[1])
            if not ep:
                return self._send(404, {"error": "no such episode"})
            tools = [t for t in ep["disp"].schemas() if t["name"] not in ep["excluded"]]
            return self._send(200, {"tools": tools})
        if len(parts) == 3 and parts[0] == "episodes" and parts[2] == "log":
            ep = EPISODES.get(parts[1])
            return self._send(200, {"log": ep["log"] if ep else None, "done": ep["disp"].done if ep else None})
        self._send(404, {"error": "not found"})

    def do_POST(self):
        length = int(self.headers.get("Content-Length") or 0)
        body = json.loads(self.rfile.read(length) or b"{}")
        parts = self.path.strip("/").split("/")
        with LOCK:
            if parts == ["episodes"]:
                return self._send(200, create(body, self.out))
            if len(parts) == 4 and parts[0] == "episodes" and parts[2] == "tools":
                ep = EPISODES.get(parts[1])
                if not ep:
                    return self._send(404, {"error": "no such episode"})
                name = parts[3]
                if name in ep["excluded"]:
                    out = {"ok": False, "error_type": "unknown_tool", "error": f"no tool {name!r}"}
                else:
                    out = ep["disp"].call(name, body)
                ep["log"].append({"tool": name, "args": body, "ok": out.get("ok"), "error_type": out.get("error_type")})
                return self._send(200, out)
            if len(parts) == 3 and parts[0] == "episodes" and parts[2] == "finish":
                ep = EPISODES.get(parts[1])
                return self._send(200, ep["disp"].finish() if ep else {"error": "no such episode"})
        self._send(404, {"error": "not found"})


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--port", type=int, default=8799)
    p.add_argument("--out", default="results/http")
    a = p.parse_args()
    Handler.out = Path(a.out)
    Handler.out.mkdir(parents=True, exist_ok=True)
    print(f"Labframe-Bench episode server on 127.0.0.1:{a.port}, results in {a.out}", flush=True)
    ThreadingHTTPServer(("127.0.0.1", a.port), Handler).serve_forever()
