"""The CLI version pinned in `docs/tests-and-evals.md` (`MEM_CLI=memory-cli==X`) is the one the suite runs against."""

import re
from importlib.metadata import version

from support.paths import PLUGIN


def test_documented_pin_is_the_installed_cli_version() -> None:
    docs = (PLUGIN / "docs" / "tests-and-evals.md").read_text(encoding="utf-8")
    found = re.search(r"`MEM_CLI=memory-cli==([^`]+)`", docs)
    assert found, "docs/tests-and-evals.md no longer states `MEM_CLI=memory-cli==<version>`"
    assert found.group(1) == version("memory-cli")
