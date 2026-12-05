"""The `mem` runner proves the engine answered: a run that `hooks/run` sent to the bash hook fails."""

import pytest
from support import hook_runner

pytestmark = pytest.mark.slow

PROTOCOL = '{"version": "0.8.0", "protocols": [1, 2], "hook_events": ["session-env"]}'


def test_mem_runner_fails_when_the_cli_refuses_the_event(tmp_path, monkeypatch):
    cli = tmp_path / "cli"
    cli.mkdir()
    mem = cli / "mem"
    mem.write_text(
        f"#!/bin/sh\n[ \"$1\" = protocol ] && echo '{PROTOCOL}'\nexit 0\n", encoding="utf-8"
    )
    mem.chmod(0o755)
    monkeypatch.setattr(hook_runner, "IMPL", "mem")
    monkeypatch.setattr(hook_runner, "CLI_BIN", str(cli))
    monkeypatch.setattr(hook_runner, "_checked_cli", {str(cli)})  # skip the all-events precheck
    with pytest.raises(AssertionError, match="fell back to the bash hook"):
        hook_runner.run_hook(
            tmp_path / "world",
            "SessionStart",
            host="claude",
            hook="session-index",
            matcher="startup|clear|compact",
        )
