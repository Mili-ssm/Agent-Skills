"""Tests never inherit the caller's git or session environment."""

from __future__ import annotations

import os
import subprocess
from pathlib import Path

from entry.settle import SESSION_VARS


def git(cwd: Path, *args: str) -> str:
    done = subprocess.run(
        ["git", "-c", "user.name=t", "-c", "user.email=t@t", *args],
        cwd=cwd,
        capture_output=True,
        text=True,
        check=True,
    )
    return done.stdout


def sentinel_state(repo: Path) -> str:
    return git(repo, "for-each-ref") + git(repo, "rev-parse", "HEAD") + git(repo, "reflog")


def test_git_env_is_dropped(tmp_path: Path) -> None:
    assert [k for k in os.environ if k.startswith("GIT_")] == []
    sentinel = os.environ.get("ISOLATION_SENTINEL")
    before = sentinel_state(Path(sentinel)) if sentinel else ""

    work = tmp_path / "work"
    work.mkdir()
    git(work, "init", "-q")
    (work / "f").write_text("x", encoding="utf-8")
    git(work, "add", "f")
    git(work, "commit", "-q", "-m", "m")
    git(work, "tag", "t1")

    assert Path(git(work, "rev-parse", "--absolute-git-dir").strip()).parent == work.resolve()
    if sentinel:
        assert sentinel_state(Path(sentinel)) == before


def test_session_vars_are_dropped() -> None:
    assert [n for n in SESSION_VARS if n in os.environ] == []
