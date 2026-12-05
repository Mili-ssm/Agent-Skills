"""Windows only (the temporary `memory-windows` workflow, ADR 0059 Review 2026-12-05): the registered hook command
`cd "<root>/hooks"; ./run <event>`, run by each shell Claude Code may use, prints what the bash hook prints on Linux.

PowerShell resolves `./run` to `run.cmd` and Git Bash runs `run` (without `mem.exe` candidates in cli.sh yet, it falls
back to the bundled bash hook: same output). Needs a memory-cli with `mem hook` on PATH for the PowerShell cases."""

import json
import subprocess
import sys
from pathlib import Path

import pytest
from support.paths import PLUGIN

pytestmark = [
    pytest.mark.slow,
    pytest.mark.skipif(sys.platform != "win32", reason="the Windows launcher cases"),
]
GIT_BASH = r"C:\Program Files\Git\bin\bash.exe"
POLICY = "Set-ExecutionPolicy -Scope CurrentUser Restricted -Force"
INPUT = {"hook_event_name": "SubagentStart", "agent_type": "Explore"}


def shell_argv(shell: str, command: str) -> list[str]:
    if shell == "bash":
        return [GIT_BASH, "-c", command]
    return [f"{shell}.exe", "-NoProfile", "-Command", command]


def expected(event: str) -> str:
    if event == "offload-policy":
        return (
            (PLUGIN / "user-config" / "offload-policy.md")
            .read_text(encoding="utf-8")
            .splitlines()[0]
        )
    # The text the Linux bash hook prints (its heredoc line, with `mem` as the command).
    line = next(
        line
        for line in (PLUGIN / "hooks" / "subagent-start.sh")
        .read_text(encoding="utf-8")
        .splitlines()
        if line.startswith('{"hookSpecificOutput"')
    )
    return line.replace("${cmd}", "mem")


def restrict_policy() -> None:
    for shell in ("powershell", "pwsh"):
        subprocess.run(shell_argv(shell, POLICY), check=True, capture_output=True, timeout=60)


CASES = [
    (shell, event, False)
    for shell in ("powershell", "pwsh", "bash")
    for event in ("subagent-start", "offload-policy")
] + [
    (shell, "subagent-start", True) for shell in ("powershell", "pwsh")
]  # Restricted last: it sticks


@pytest.mark.parametrize(
    ("shell", "event", "restricted"),
    CASES,
    ids=[f"{s}-{e}{'-restricted' if r else ''}" for s, e, r in CASES],
)
def test_the_registered_hook_command_prints_the_bash_hooks_output(
    shell: str, event: str, restricted: bool, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    if restricted:
        restrict_policy()
    monkeypatch.setenv("MEM_DATA", str(tmp_path / "state"))
    done = subprocess.run(
        shell_argv(shell, f'cd "{PLUGIN.as_posix()}/hooks"; ./run {event}'),
        input=json.dumps({**INPUT, "cwd": str(tmp_path)}),
        capture_output=True,
        text=True,
        encoding="utf-8",
        check=False,
        timeout=60,
    )
    assert done.returncode == 0, done.stderr
    if event == "offload-policy":
        assert done.stdout.splitlines()[0] == expected(event), done.stderr
    else:
        assert json.loads(done.stdout) == json.loads(expected(event)), done.stderr
