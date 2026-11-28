"""A run that dies around its apply: the intent file, the pending journal and the curation log decide what the next
run does, so a committed group is never applied twice and a pending journal is never ignored."""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path
from typing import TYPE_CHECKING

import pytest
from entry import integrate as entry
from integrate import state as run_state
from integrate_world import (  # ruff: ignore[unused-import]  (a fixture)
    LOGS,
    snapshot,
    store_with_part,
    world,
)

if TYPE_CHECKING:
    from integrate_world import World

ENGINE = Path(__file__).resolve().parents[2]


class Died(BaseException):
    pass


def _is_apply(args: tuple) -> bool:
    return args[:2] == ("synthesis", "integrate") and args[2] not in {"--candidates", "--recover"}


def _die_before_apply(monkeypatch) -> None:
    real = entry.sp.mem

    def wrapper(store, env, *args, **kw):
        if _is_apply(args):
            raise Died
        return real(store, env, *args, **kw)

    monkeypatch.setattr(entry.sp, "mem", wrapper)


def _die_after_apply(monkeypatch) -> None:
    real = entry.sp.mem

    def wrapper(store, env, *args, **kw):
        found = real(store, env, *args, **kw)
        if _is_apply(args):
            raise Died
        return found

    monkeypatch.setattr(entry.sp, "mem", wrapper)


def _first_run_dies(world: World, monkeypatch, die) -> None:
    row = world.row("n-new")
    world.answers(row, row)
    with monkeypatch.context() as scoped:
        die(scoped)
        with pytest.raises(Died):
            world.run()


def _intent_file(world: World):
    return world.folder / run_state.INTENT_FILE


def test_exit_before_apply_offers_the_notes_again(world, monkeypatch):
    before = snapshot(world.store.root, LOGS)
    _first_run_dies(world, monkeypatch, _die_before_apply)
    intent = json.loads(_intent_file(world).read_text(encoding="utf-8"))
    assert intent["synthesis"] == "alpha" and len(intent["group"]) == 32  # ruff: ignore[magic-value-comparison]
    assert {n["handle"] for n in intent["notes"]} == {"n-new"}
    assert run_state.read_done(world.folder) == {}
    world.answers("none")
    code, out = world.run()
    assert code == 0 and "failed" not in out
    assert not _intent_file(world).exists()
    assert "reconciled group" in world.mem_log and "not committed" in world.mem_log
    assert snapshot(world.store.root, LOGS) == before
    place = json.loads(world.work_file("place.json").read_text(encoding="utf-8"))
    assert "n-new" in {n["note"] for n in place["notes"]}


def test_exit_after_commit_records_the_group_and_marks_done(world, monkeypatch):
    _first_run_dies(world, monkeypatch, _die_after_apply)
    attached = world.attached("n-new")
    assert attached and _intent_file(world).exists()
    group = json.loads(_intent_file(world).read_text(encoding="utf-8"))["group"]
    after_first = snapshot(world.store.root, LOGS)
    count = len(world.sessions)
    world.answers("none")
    code, _ = world.run()
    assert code == 0
    record = world.record()
    assert [(g.group_id, g.handles) for g in record.groups] == [(group, ["s:alpha"])]
    assert "n-new" in run_state.read_done(world.folder)
    assert not _intent_file(world).exists()
    assert "committed" in world.mem_log
    assert snapshot(world.store.root, LOGS) == after_first
    asked = world.sessions[count:]
    for session in asked:
        assert "n-new" not in json.dumps(session["argv"])
    place = world.work_file("place.json")
    if place.exists():
        data = json.loads(place.read_text(encoding="utf-8"))
        assert "n-new" not in {n["note"] for n in data["notes"]}


def test_pending_journal_is_recovered_before_candidates(world, monkeypatch):
    before = snapshot(world.store.root, LOGS)
    row = world.row("n-new")
    world.answers(row, row)
    real_replace = entry.sp.mem

    def crashing(store, env, *args, **kw):
        if _is_apply(args):
            script = (
                "import os, sys\nimport mem\nfrom core import safe_io\n"
                "original = safe_io.replace_file\n"
                "def crash(path, *a, **k):\n"
                "    result = original(path, *a, **k)\n"
                "    if str(path).endswith('.md'):\n"
                "        os._exit(77)\n"
                "    return result\n"
                "safe_io.replace_file = crash\n"
                "mem.main(sys.argv[1:])\n"
            )
            found = subprocess.run(
                [sys.executable, "-c", script, "--root", str(store), *args],
                env={**env, "MEM_STORE": str(store)},
                capture_output=True, text=True, check=False, cwd=ENGINE,
            )  # fmt: skip
            assert found.returncode == 77  # ruff: ignore[magic-value-comparison]
            raise Died
        return real_replace(store, env, *args, **kw)

    with monkeypatch.context() as scoped:
        scoped.setattr(entry.sp, "mem", crashing)
        with pytest.raises(Died):
            world.run()
    assert (world.store.root / ".integrate-recovery" / "journal.json").exists()
    world.answers("none")
    code, out = world.run()
    assert code == 0 and "failed" not in out
    assert not (world.store.root / ".integrate-recovery" / "journal.json").exists()
    assert snapshot(world.store.root, LOGS) == before
    assert not world.attached("n-new") and not _intent_file(world).exists()
    place = json.loads(world.work_file("place.json").read_text(encoding="utf-8"))
    assert "n-new" in {n["note"] for n in place["notes"]}


def test_failed_recovery_is_a_failure_and_asks_for_no_candidates(world, monkeypatch):
    _first_run_dies(world, monkeypatch, _die_before_apply)
    journal = world.store.root / ".integrate-recovery"
    journal.mkdir(exist_ok=True)
    (journal / "journal.json").write_text("{}", encoding="utf-8")
    seen: list[tuple] = []
    real = entry.sp.mem
    count = len(world.sessions)

    def wrapper(store, env, *args, **kw):
        seen.append(args)
        if args[:3] == ("synthesis", "integrate", "--recover"):
            return subprocess.CompletedProcess(args, 2, "", "cannot recover")
        return real(store, env, *args, **kw)

    monkeypatch.setattr(entry.sp, "mem", wrapper)
    world.answers("none")
    code, out = world.run()
    assert code == 0 and "failed: " in out and "recover" in out
    assert ("synthesis", "integrate", "--candidates") not in seen
    assert _intent_file(world).exists()
    assert len(world.sessions) == count


def test_malformed_intent_is_a_visible_failure_and_kept(world):
    world.folder.mkdir(parents=True, exist_ok=True)
    _intent_file(world).write_text("not json", encoding="utf-8")
    world.answers("none")
    code, out = world.run()
    assert code == 0 and "failed: " in out and "intent" in out
    assert _intent_file(world).read_text(encoding="utf-8") == "not json"
    assert world.sessions == []


def test_intent_is_written_private_and_removed_after_a_normal_apply(world, monkeypatch):
    real = entry.sp.mem
    seen: dict = {}

    def wrapper(store, env, *args, **kw):
        if _is_apply(args):
            seen["mode"] = _intent_file(world).stat().st_mode & 0o777
            seen["argv"] = args
        return real(store, env, *args, **kw)

    monkeypatch.setattr(entry.sp, "mem", wrapper)
    row = world.row("n-new")
    world.answers(row, row)
    world.run()
    assert seen["mode"] == 0o600  # ruff: ignore[magic-value-comparison]
    assert "--group" in seen["argv"] and "--expect-notes" in seen["argv"]
    assert world.attached("n-new") and not _intent_file(world).exists()
    assert "n-new" in run_state.read_done(world.folder)
