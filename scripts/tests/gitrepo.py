"""Throwaway git repositories for tests: fixed identity, nothing read from the caller's git config."""

from __future__ import annotations

import subprocess
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from pathlib import Path


def git(cwd: Path, *args: str) -> str:
    done = subprocess.run(
        ["git", "-c", "user.name=t", "-c", "user.email=t@t", *args],
        cwd=cwd,
        capture_output=True,
        text=True,
        check=True,
    )
    return done.stdout


def commit_and_tag(repo: Path, tag: str | None) -> None:
    """Init `repo`, commit everything in it, and tag the commit unless `tag` is None."""
    git(repo, "init", "-q")
    git(repo, "add", ".")
    git(repo, "commit", "-q", "-m", "init")
    if tag:
        git(repo, "tag", tag)
