import io
import json
import subprocess
import sys
from types import SimpleNamespace

import mem
import pytest
from synthesize import backfill as sb
from synthesize import pipeline as sp
from synthesize import references as bf
from synthesize import run as sr
from synthesize import topics

A = "../knowledge/computing/attention-replaces-recurrence.md"
B = "../literature/computing/2017-vaswani-attention.md"
ALPHA = (
    f"First plain sentence   here. Second one is backed.[a]({A}) Third has [an inline one]({B}) in it.\n\n"
    "| col | val |\n|---|---|\n| row | x |\n\n"
    f"Sources: [attention]({A}), [vaswani]({B}), experience 2026-11-17"
)
BETA = f"Beta says something plain.\n\nSources: [vaswani]({B})"
GAMMA = "Gamma says one thing. Gamma says another.\n\nSources: experience 2026-11-17"


def text_file(tmp_path, text, name="body.md"):
    path = tmp_path / name
    path.write_text(text, encoding="utf-8")
    return str(path)


@pytest.fixture
def store(hub_root, tmp_path, monkeypatch):
    """The fixture store with a synthesis `attention` (parts Alpha, Beta, Gamma), and `sp.mem` run in process."""

    def fake_mem(root, env, *args, stdin=None):
        out, err = io.StringIO(), io.StringIO()
        old = sys.stdin, sys.stdout, sys.stderr
        sys.stdin, sys.stdout, sys.stderr = io.StringIO(stdin or ""), out, err
        try:
            code = mem.main(["--root", str(root), *args])
        finally:
            sys.stdin, sys.stdout, sys.stderr = old
        return subprocess.CompletedProcess(args, code, out.getvalue(), err.getvalue())

    monkeypatch.setattr(sp, "mem", fake_mem)
    assert (
        fake_mem(
            hub_root,
            {},
            "synthesis",
            "new",
            "--title",
            "Attention",
            "--topics",
            "ml",
            "--slug",
            "attention",
            "--summary-file",
            text_file(tmp_path, "How attention works here.\n", "s.md"),
        ).returncode
        == 0
    )
    for name, text in (("Alpha", ALPHA), ("Beta", BETA), ("Gamma", GAMMA)):
        done = fake_mem(
            hub_root,
            {},
            "synthesis",
            "add",
            "s:attention",
            "--section",
            name,
            "--body-file",
            "-",
            stdin=text + "\n",
        )
        assert done.returncode == 0, done.stderr
    return hub_root


def synthesis_text(root):
    return (root / "syntheses" / "attention.md").read_text(encoding="utf-8")


FAKE = """#!/usr/bin/env python3
import json, os, sys
with open(os.environ["FAKE_ARGS"], "a") as f:
    f.write(json.dumps(sys.argv[1:]) + "\\n")
mode = os.environ.get("FAKE_MODE", "answer")
if mode == "answer":
    print(json.dumps({"type": "result", "is_error": False, "result": open(os.environ["FAKE_ANSWER"]).read(),
                      "total_cost_usd": 0.02, "modelUsage": {}}))
elif mode == "error":
    print(json.dumps({"type": "result", "is_error": True, "result": "boom", "total_cost_usd": 0.01}))
"""


@pytest.fixture
def ms():
    """The names the tests read, from the modules that define them (`bf` is `synthesize.references`)."""
    return SimpleNamespace(
        run=topics.run,
        run_backfill=sb.run_backfill,
        done_file=sb.done_file,
        ESTIMATE_PER_BACKFILL=sr.ESTIMATE_PER_BACKFILL,
        bf=bf,
    )


@pytest.fixture
def fake(tmp_path, monkeypatch):
    claude = tmp_path / "fake-claude"
    claude.write_text(FAKE)
    claude.chmod(0o755)
    monkeypatch.setenv("FAKE_ARGS", str(tmp_path / "args.jsonl"))
    monkeypatch.setenv("FAKE_ANSWER", str(tmp_path / "answer.txt"))
    return claude


def sessions(tmp_path):
    path = tmp_path / "args.jsonl"
    return [json.loads(line) for line in path.read_text().splitlines()] if path.exists() else []


def answer(tmp_path, text):
    (tmp_path / "answer.txt").write_text(text)
