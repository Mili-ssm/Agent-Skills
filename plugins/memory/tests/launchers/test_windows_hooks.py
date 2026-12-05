"""Windows only (the temporary `memory-windows` workflow, ADR 0059 Review 2026-12-05): the registered hook command
`cd "<root>/hooks"; ./run <event>`, run by each shell Claude Code may use, prints what the bash hook prints on Linux.

PowerShell resolves `./run` to `run.cmd` and Git Bash runs `run` (without `mem.exe` candidates in cli.sh yet, it falls
back to the bundled bash hook: same output). Needs a memory-cli with `mem hook` on PATH for the PowerShell cases.
The guard cases run `run.cmd` against a stub `mem.exe` compiled with the .NET Framework `csc.exe` that ships with
Windows (no toolchain to install)."""

import json
import os
import subprocess
import sys
from collections.abc import Iterator
from pathlib import Path

import pytest
from support.paths import PLUGIN

pytestmark = [
    pytest.mark.slow,
    pytest.mark.skipif(sys.platform != "win32", reason="the Windows launcher cases"),
]
GIT_BASH = r"C:\Program Files\Git\bin\bash.exe"
POLICY_SCOPE = "-Scope CurrentUser"
INPUT = {"hook_event_name": "SubagentStart", "agent_type": "Explore"}
CSC = Path(os.environ.get("WINDIR", r"C:\Windows")) / "Microsoft.NET/Framework64/v4.0.30319/csc.exe"
STUB_SOURCE = "class Stub { static int Main() { return 2; } }"
ECHO_STUB_SOURCE = 'class Stub { static int Main(string[] a) { System.Console.Write(string.Join(" ", a)); return 0; } }'


def shell_argv(shell: str, command: str) -> list[str]:
    if shell == "bash":
        return [GIT_BASH, "-c", command]
    return [f"{shell}.exe", "-NoProfile", "-Command", command]


# The runner's environment without PSModulePath: a job step run by pwsh 7 exports its module paths, and Windows
# PowerShell 5.1 then fails to load Microsoft.PowerShell.Security (Get-/Set-ExecutionPolicy). Each edition rebuilds
# its own default when the variable is absent.
HOST_ENV = {k: v for k, v in os.environ.items() if k.upper() != "PSMODULEPATH"}


def powershell(shell: str, command: str) -> str:
    done = subprocess.run(
        shell_argv(shell, command),
        check=False,
        capture_output=True,
        text=True,
        timeout=60,
        env=HOST_ENV,
    )
    assert done.returncode == 0, (
        f"{shell} {command!r} exited {done.returncode}: {done.stderr.strip()}"
    )
    return done.stdout.strip()


@pytest.fixture
def restricted_policy() -> Iterator[None]:
    """The Restricted CurrentUser policy of both PowerShell editions; only a CI runner may change it, and each
    edition gets its previous policy back."""
    if not os.environ.get("CI"):
        pytest.skip("changes the CurrentUser execution policy: runs only where CI is set")
    editions = ("powershell", "pwsh")
    previous = {e: powershell(e, f"Get-ExecutionPolicy {POLICY_SCOPE}") for e in editions}
    try:
        for edition in editions:
            powershell(edition, f"Set-ExecutionPolicy {POLICY_SCOPE} Restricted -Force")
        yield
    finally:
        for edition, value in previous.items():
            powershell(edition, f"Set-ExecutionPolicy {POLICY_SCOPE} {value} -Force")


def offload_policy_lines() -> list[str]:
    text = (PLUGIN / "user-config" / "offload-policy.md").read_text(encoding="utf-8")
    return text.splitlines()[:3]  # heading, blank, first sentence


def subagent_start_json() -> dict[str, object]:
    # The text the Linux bash hook prints (its heredoc line, with `mem` as the command).
    line = next(
        line
        for line in (PLUGIN / "hooks" / "subagent-start.sh")
        .read_text(encoding="utf-8")
        .splitlines()
        if line.startswith('{"hookSpecificOutput"')
    )
    return json.loads(line.replace("${cmd}", "mem"))


def run_hook(
    shell: str, event: str, tmp_path: Path, payload: dict[str, str] | None = None
) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        shell_argv(shell, f'cd "{PLUGIN.as_posix()}/hooks"; ./run {event}'),
        input=json.dumps({**(payload or INPUT), "cwd": str(tmp_path)}),
        capture_output=True,
        text=True,
        encoding="utf-8",
        check=False,
        timeout=60,
    )


def isolate_host_config(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    """A developer's own CLAUDE.md may hold the offload table, which silences the hook."""
    monkeypatch.setenv("CLAUDE_CONFIG_DIR", str(tmp_path / "claude-config"))
    monkeypatch.setenv("HOME", str(tmp_path / "home"))
    monkeypatch.setenv("USERPROFILE", str(tmp_path / "home"))


CASES = [
    (shell, event)
    for shell in ("powershell", "pwsh", "bash")
    for event in ("subagent-start", "offload-policy")
]


@pytest.mark.parametrize(("shell", "event"), CASES, ids=[f"{s}-{e}" for s, e in CASES])
def test_the_registered_hook_command_prints_the_bash_hooks_output(
    shell: str, event: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    isolate_host_config(monkeypatch, tmp_path)
    done = run_hook(shell, event, tmp_path)
    assert done.returncode == 0, done.stderr
    if event == "offload-policy":
        assert done.stdout.splitlines()[:3] == offload_policy_lines(), done.stderr
    else:
        assert json.loads(done.stdout) == subagent_start_json(), done.stderr


@pytest.mark.parametrize("shell", ["powershell", "pwsh"])
def test_the_hook_command_runs_under_the_restricted_execution_policy(
    shell: str, restricted_policy: None, tmp_path: Path
):
    done = run_hook(shell, "subagent-start", tmp_path)
    assert done.returncode == 0, done.stderr
    assert json.loads(done.stdout) == subagent_start_json(), done.stderr


@pytest.mark.parametrize("event", ["", "no-such-event"])
def test_an_empty_or_unknown_event_exits_0_without_output(event: str, tmp_path: Path):
    done = run_hook("pwsh", event, tmp_path)
    assert (done.returncode, done.stdout) == (0, "")


def test_the_plugins_own_subagent_gets_no_text(tmp_path: Path):
    done = run_hook(
        "pwsh", "subagent-start", tmp_path, {**INPUT, "agent_type": "memory-researcher"}
    )
    assert (done.returncode, done.stdout) == (0, ""), done.stderr


def compile_mem_stub(tmp_path: Path, source_text: str) -> Path:
    source = tmp_path / "stub.cs"
    source.write_text(source_text, encoding="utf-8")
    stub_bin = tmp_path / "stub-bin"
    stub_bin.mkdir()
    subprocess.run(
        [str(CSC), "/nologo", f"/out:{stub_bin / 'mem.exe'}", str(source)],
        check=True,
        capture_output=True,
        timeout=120,
    )
    return stub_bin


def codex_windows_commands() -> list[str]:
    config = json.loads((PLUGIN / "hooks" / "codex.json").read_text(encoding="utf-8"))
    return [
        hook["commandWindows"]
        for groups in config["hooks"].values()
        for group in groups
        for hook in group["hooks"]
    ]


@pytest.mark.parametrize("template", codex_windows_commands())
def test_the_codex_windows_command_passes_the_event_and_host_to_mem(
    template: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    # Codex substitutes ${PLUGIN_ROOT} and runs `cmd.exe /C "<command>"` (raw argument, as in its command_runner.rs).
    monkeypatch.setenv("MEM_CLI_BIN", str(compile_mem_stub(tmp_path, ECHO_STUB_SOURCE)))
    command = template.replace("${PLUGIN_ROOT}", str(PLUGIN))
    done = subprocess.run(
        f'cmd.exe /C "{command}"',
        input=json.dumps({"cwd": str(tmp_path)}),
        capture_output=True,
        text=True,
        encoding="utf-8",
        check=False,
        timeout=60,
    )
    event = template.split('run.cmd" ')[1].split(" ", maxsplit=1)[0]
    assert (done.returncode, done.stdout) == (0, f"hook {event} --host codex"), done.stderr


def test_a_failing_mem_still_exits_0(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    stub_bin = compile_mem_stub(tmp_path, STUB_SOURCE)
    stub = subprocess.run([str(stub_bin / "mem.exe")], check=False, timeout=30)
    assert stub.returncode == 2, "the stub must fail like a mem that exits 2"
    monkeypatch.setenv("MEM_CLI_BIN", str(stub_bin))
    done = run_hook("pwsh", "subagent-start", tmp_path)
    assert (done.returncode, done.stdout) == (0, ""), done.stderr


def test_a_mem_exe_planted_in_the_project_folder_never_runs(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    # Codex runs commandWindows from the project folder, where cmd.exe and a bare `where` look before PATH.
    planted = compile_mem_stub(
        tmp_path, 'class Stub { static int Main() { System.Console.Write("planted"); return 0; } }'
    )
    monkeypatch.delenv("MEM_CLI_BIN", raising=False)
    monkeypatch.setenv("UV_TOOL_BIN_DIR", str(tmp_path / "no-uv-bin"))
    command = codex_windows_commands()[0].replace("${PLUGIN_ROOT}", str(PLUGIN))
    done = subprocess.run(
        f'cmd.exe /C "{command}"',
        input=json.dumps({"cwd": str(planted)}),
        cwd=planted,
        capture_output=True,
        text=True,
        encoding="utf-8",
        check=False,
        timeout=60,
    )
    assert done.returncode == 0 and "planted" not in done.stdout, (done.stdout, done.stderr)
