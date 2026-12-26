"""After --keep-temp, run with the eval JSON path to verify the exact plugin under test."""

import json
import sys
from pathlib import Path

expected = (Path(__file__).resolve().parents[3] / "skills/qa-principles/SKILL.md").resolve(
    strict=True
)
cases = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))["cases"]
case = next(c for c in cases if c["name"] == "offload-implementer-skill-assigned")
runs = case["arms"]["with"]
if not runs:
    raise SystemExit("No assigned skill runs")
for run in runs:
    reads = []
    for line in Path(run["tracePath"]).read_text(encoding="utf-8").splitlines():
        event = json.loads(line)
        if event["type"] == "assistant":
            for block in event["message"]["content"]:
                if block["type"] == "tool_use" and block["name"] == "Read":
                    path = Path(block["input"]["file_path"])
                    if path.name == "SKILL.md":
                        reads.append((bool(event.get("parent_tool_use_id")), path.resolve()))
    if not reads or set(reads) != {(True, expected)}:
        raise SystemExit(f"Unexpected skill reads in {run['tracePath']}: {reads}")
print(f"Verified the assigned child skill path in {len(runs)} runs")
