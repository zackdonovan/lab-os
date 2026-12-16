"""lfb: the only interface an agent gets to a Labframe-Bench episode.

    lfb tools                          list this episode's tools and their JSON argument schemas
    lfb <tool> '<json arguments>'      call a tool; prints the JSON result
"""

import json
import os
import sys
import urllib.request

base = os.environ.get("LFB_URL", "http://127.0.0.1:8799")
ep = os.environ["LFB_EPISODE"]
if len(sys.argv) < 2:
    sys.exit(__doc__)
if sys.argv[1] == "tools":
    with urllib.request.urlopen(f"{base}/episodes/{ep}/tools", timeout=30) as r:
        tools = json.loads(r.read())["tools"]
    for t in tools:
        print(json.dumps({"name": t["name"], "description": t["description"], "arguments": t["inputSchema"]}))
    sys.exit(0)
args = json.loads(sys.argv[2]) if len(sys.argv) > 2 else {}
req = urllib.request.Request(f"{base}/episodes/{ep}/tools/{sys.argv[1]}", data=json.dumps(args).encode(), headers={"Content-Type": "application/json"}, method="POST")
with urllib.request.urlopen(req, timeout=600) as r:
    out = json.loads(r.read())
text = json.dumps(out)
print(text if len(text) < 6000 else text[:6000] + '..."(truncated)')
