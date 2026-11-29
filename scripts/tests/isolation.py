"""Drops the caller's git environment; shared by the autouse fixture and the test that proves it works."""

from __future__ import annotations

import os
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    import pytest


def drop_inherited_env(monkeypatch: pytest.MonkeyPatch) -> None:
    """A linked worktree exports GIT_DIR to hooks: a test running raw `git` would write to the caller's repository."""
    for name in [n for n in os.environ if n.startswith("GIT_")]:
        monkeypatch.delenv(name)
