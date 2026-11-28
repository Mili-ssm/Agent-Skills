"""Tests never inherit the caller's git environment (a linked worktree exports GIT_DIR to hooks)."""

from __future__ import annotations

import os
import subprocess
from pathlib import Path
from typing import TYPE_CHECKING

from isolation import drop_inherited_env

if TYPE_CHECKING:
    import pytest


def git(cwd: Path, *args: str) -> str:
    done = subprocess.run(
        ["git", "-c", "user.name=t", "-c", "user.email=t@t", *args],
        cwd=cwd,
        capture_output=True,
        text=True,
        check=True,
    )
    return done.stdout


def commit_and_tag(repo: Path, tag: str) -> None:
    git(repo, "init", "-q")
    (repo / "f").write_text(tag, encoding="utf-8")
    git(repo, "add", "f")
    git(repo, "commit", "-q", "-m", tag)
    git(repo, "tag", tag)


def sentinel_state(repo: Path) -> str:
    return git(repo, "for-each-ref") + git(repo, "rev-parse", "HEAD") + git(repo, "reflog")


def test_inherited_git_env_cannot_reach_the_caller_repository(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    sentinel = tmp_path / "sentinel"
    sentinel.mkdir()
    commit_and_tag(sentinel, "s1")
    before = sentinel_state(sentinel)
    monkeypatch.setenv("GIT_DIR", str(sentinel / ".git"))
    monkeypatch.setenv("GIT_WORK_TREE", str(sentinel))

    drop_inherited_env(monkeypatch)

    assert [k for k in os.environ if k.startswith("GIT_")] == []
    work = tmp_path / "work"
    work.mkdir()
    commit_and_tag(work, "t1")
    assert Path(git(work, "rev-parse", "--absolute-git-dir").strip()).parent == work.resolve()
    assert sentinel_state(sentinel) == before
