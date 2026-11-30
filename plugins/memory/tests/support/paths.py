"""Resolved roots of the plugin suite, so a test never computes them from its own `__file__`."""

from pathlib import Path

import memory_cli

TESTS = Path(__file__).resolve().parent.parent
PLUGIN = TESTS.parent
PACKAGE = (
    Path(memory_cli.__file__).resolve().parent
)  # the published package the run installs, not a plugin folder
FIXTURE = PLUGIN / "evals" / "fixtures" / "valid"  # shared with the evals
