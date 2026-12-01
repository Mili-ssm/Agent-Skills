"""The list of targets, in the order generation, verification and the report walk them."""

from __future__ import annotations

from portkit.antigravity import ANTIGRAVITY
from portkit.codex import CODEX
from portkit.copilot import COPILOT

TARGETS = (COPILOT, CODEX, ANTIGRAVITY)


def role_dirs() -> list[str]:
    """Folders of generated roles inside source plugins."""
    found = (f"{folder}/{t.roles_dir}" for t in TARGETS for _, folder in t.source_plugins)
    return list(dict.fromkeys(found))
