#!/usr/bin/env python3
"""Exercise the report cap through an isolated native Codex CLI session.

Requires the installed `codex` executable. No network outside loopback is used.
"""

import json
import os
import shlex
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
HOOK = ROOT / "scripts/codex_report_cap.py"
AGENT = ROOT / "ports/codex/agent-skills/agents/general-worker.toml"
FIRST = "FIRST_CHILD " + "word " * 270
REVISED = "REVISED_CHILD " + "word " * 270
EXPECTED_HOOK_CALLS = 2


def fixture_call(number, inputs):
    call_id = ""
    args = {}
    if number == 1:
        name, call_id = "spawn_agent", "spawn"
        args = {"agent_type": "general-worker", "message": "Give first answer."}
    elif any(
        i.get("type") == "function_call_output" and '"agent_id"' in str(i.get("output"))
        for i in inputs
    ) and not any(i.get("name") == "wait_agent" for i in inputs):
        output = next(
            i["output"]
            for i in inputs
            if i.get("type") == "function_call_output" and '"agent_id"' in str(i.get("output"))
        )
        name, call_id = "wait_agent", "wait"
        args = {"targets": [json.loads(output)["agent_id"]], "timeout_ms": 10000}
    else:
        name = None

    return name, call_id, args


def fixture_handler(requests, lock):
    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            inputs = body["input"]
            with lock:
                requests.append(body)
                number = len(requests)
            name, call_id, args = fixture_call(number, inputs)
            if name:
                item = {
                    "type": "function_call",
                    "id": "fc_" + call_id,
                    "call_id": call_id,
                    "name": name,
                    "namespace": "multi_agent_v1",
                    "arguments": json.dumps(args),
                }
            else:
                content = json.dumps(inputs)
                answer = (
                    REVISED
                    if "<hook_prompt " in content
                    else ("PARENT_FINAL" if '"call_id": "wait"' in content else FIRST)
                )
                item = {
                    "type": "message",
                    "id": f"msg_{number}",
                    "role": "assistant",
                    "status": "completed",
                    "content": [{"type": "output_text", "text": answer, "annotations": []}],
                }
            response = {
                "id": f"resp_{number}",
                "object": "response",
                "created_at": int(time.time()),
                "status": "completed",
                "model": "probe",
                "output": [item],
                "usage": {"input_tokens": 10, "output_tokens": 10, "total_tokens": 20},
            }
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.end_headers()
            for event in (
                {"type": "response.output_item.done", "output_index": 0, "item": item},
                {"type": "response.completed", "response": response},
            ):
                self.wfile.write(f"event: {event['type']}\ndata: {json.dumps(event)}\n\n".encode())

        def log_message(self, *args, **kwargs):
            pass

    return Handler


def assert_delivery(base, result, requests):
    hooks = [json.loads(line) for line in (base / "hooklog").read_text().splitlines()]
    assert len(hooks) == EXPECTED_HOOK_CALLS, f"expected two hook calls, got {len(hooks)}"
    assert [h["input"]["stop_hook_active"] for h in hooks] == [False, True]
    assert all(h["input"]["agent_type"] == "general-worker" and h["code"] == 0 for h in hooks)
    assert hooks[0]["input"]["last_assistant_message"] == FIRST
    assert hooks[1]["input"]["last_assistant_message"] == REVISED
    assert json.loads(hooks[0]["output"])["decision"] == "block"
    assert json.loads(hooks[1]["output"]) == {}, "guard did not stop a second revision"
    events = [json.loads(line) for line in result.stdout.splitlines()]
    waits = [
        e["item"]
        for e in events
        if e.get("type") == "item.completed" and e.get("item", {}).get("tool") == "wait"
    ]
    assert len(waits) == 1 and REVISED in json.dumps(waits) and FIRST not in json.dumps(waits), (
        "incorrect wait delivery"
    )
    parent_inputs = [
        i
        for request in requests
        for i in request["input"]
        if i.get("type") == "message" and "<subagent_notification>" in json.dumps(i)
    ]
    assert (
        parent_inputs
        and REVISED in json.dumps(parent_inputs)
        and FIRST not in json.dumps(parent_inputs)
    ), "incorrect notification delivery"


def main():
    if not HOOK.is_file():
        raise RuntimeError(f"missing hook: {HOOK}")
    requests = []
    lock = threading.Lock()

    with tempfile.TemporaryDirectory(prefix="codex-report-cap-") as temp:
        base = Path(temp)
        home, market, work = base / "home", base / "market", base / "work"
        for path in (
            home / "agents",
            market / ".claude-plugin",
            market / "probe/.codex-plugin",
            market / "probe/hooks",
            work,
        ):
            path.mkdir(parents=True)
        shutil.copyfile(AGENT, home / "agents/general-worker.toml")
        (market / ".claude-plugin/marketplace.json").write_text(
            json.dumps({
                "name": "probe-market",
                "owner": {"name": "probe"},
                "plugins": [{"name": "probe", "source": "./probe"}],
            })
        )
        (market / "probe/.codex-plugin/plugin.json").write_text(
            json.dumps({"name": "probe", "version": "1.0.0", "hooks": "./hooks/hooks.json"})
        )
        wrapper = base / "hook.py"
        wrapper.write_text(
            "import json, pathlib, subprocess, sys\n"
            f'data = sys.stdin.read()\np = subprocess.run([sys.executable, {str(HOOK)!r}], input=data, text=True, capture_output=True, timeout=5)\nwith open({str(base / "hooklog")!r}, "a") as f: f.write(json.dumps({{"input": json.loads(data), "output": p.stdout, "stderr": p.stderr, "code": p.returncode}}) + "\\n")\nsys.stdout.write(p.stdout)\nsys.stderr.write(p.stderr)\nsys.exit(p.returncode)\n'
        )
        (market / "probe/hooks/hooks.json").write_text(
            json.dumps({
                "hooks": {
                    "SubagentStop": [
                        {
                            "hooks": [
                                {
                                    "type": "command",
                                    "command": shlex.join([sys.executable, str(wrapper)]),
                                    "timeout": 10,
                                }
                            ]
                        }
                    ]
                }
            })
        )
        server = ThreadingHTTPServer(("127.0.0.1", 0), fixture_handler(requests, lock))
        server_thread = threading.Thread(target=server.serve_forever, daemon=True)
        server_thread.start()
        try:
            (home / "config.toml").write_text(
                f"""model = "probe"\nmodel_provider = "fake"\n[model_providers.fake]\nname = "fake"\nbase_url = "http://127.0.0.1:{server.server_port}/v1"\nwire_api = "responses"\n[marketplaces.probe-market]\nsource_type = "local"\nsource = {json.dumps(str(market))}\n[plugins."probe@probe-market"]\nenabled = true\n"""
            )
            env = {
                "PATH": os.environ["PATH"],
                "HOME": str(home),
                "CODEX_HOME": str(home),
                "TMPDIR": str(base),
                "NO_PROXY": "*",
            }
            subprocess.run(
                ["codex", "plugin", "add", "probe@probe-market"],
                cwd=work,
                env=env,
                text=True,
                capture_output=True,
                timeout=30,
                check=True,
            )
            result = subprocess.run(
                [
                    "codex",
                    "exec",
                    "--json",
                    "--skip-git-repo-check",
                    "--dangerously-bypass-hook-trust",
                    "Delegate a child and wait for its response.",
                ],
                cwd=work,
                env=env,
                text=True,
                capture_output=True,
                timeout=90,
                check=False,
            )
            if result.returncode:
                raise AssertionError(
                    f"codex failed ({result.returncode}): {result.stderr[-2000:]} {result.stdout[-2000:]}"
                )
            if not (base / "hooklog").exists():
                raise AssertionError(
                    f"hook did not run: {result.stdout[-4000:]} {result.stderr[-2000:]}"
                )
            assert_delivery(base, result, requests)
            print(
                "PASS: native Codex revised once; wait and notification contain only the revised long report"
            )
        finally:
            server.shutdown()
            server.server_close()
            server_thread.join(timeout=5)


if __name__ == "__main__":
    main()
