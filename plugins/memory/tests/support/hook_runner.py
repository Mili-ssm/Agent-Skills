"""The seam between the golden hook cases and the thing that runs a hook (plan task 7.1).

A case names a registered hook (host, event, matcher, hook) and gives its input; `run_hook` runs it and returns what
a host sees: standard output, exit code, the lines the hook wrote to `CLAUDE_ENV_FILE`, and the commands it started
(detached ones included), recorded by stubs that stand in for `bin/mem`, `bin/mem-capture`, `bin/mem-auto` and
`bin/mem-settle`. The implementation is chosen by `MEM_HOOK_IMPL`: `bash` (default) runs today's scripts; `mem` runs
the registered command (`cd <root>/hooks; ./run <event>`) against a memory-cli that has `mem hook`, found in the bin
folder `MEM_HOOK_CLI_BIN` (the case is skipped when it is unset). The cases do not change. The engine runs `mem init`,
`session-index`, `compact-log` and `settle log` in process, so the 31 cases that observe or script those calls through
the `bin/mem` stub (a `started` `mem` entry, or `Scenario.stub`) carry `bash_only` and are skipped under `mem`; the
other cases pass. Under `mem` a run that fell back to the bash hook fails (see `FALLBACK_MARKER`).

The variable is read at import time: the suite's autouse fixture drops every `MEM_*` variable before a test runs.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import signal
import subprocess
import sys
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import TYPE_CHECKING

import pytest
from support.paths import PLUGIN

if TYPE_CHECKING:
    from collections.abc import Callable, Iterator, Mapping

IMPL = os.environ.get("MEM_HOOK_IMPL", "bash")
CLI_BIN = os.environ.get(
    "MEM_HOOK_CLI_BIN", ""
)  # bin folder of a memory-cli with `mem hook`, for the `mem` impl
REGISTRY = {"claude": PLUGIN / "hooks" / "hooks.json", "codex": PLUGIN / "hooks" / "codex.json"}
ROOT_VAR = {"claude": "CLAUDE_PLUGIN_ROOT", "codex": "PLUGIN_ROOT"}
HELPERS = (
    "cli.sh",
    "find-claude.sh",
    "store-env.sh",
    "codex-options.sh",
)  # sourced, never run by a host
STUBBED = ("mem", "mem-capture", "mem-auto", "mem-settle")
TOOLS = (
    "bash",
    "basename",
    "cat",
    "dirname",
    "env",
    "grep",
    "mkdir",
    "nohup",
    "readlink",
    "rm",
    "sed",
    "setsid",
    "sleep",
    "timeout",
    "tr",
)  # the PATH of a hook: only what the scripts use, so no installed `claude` or `mem` takes part
RECORDED_ENV = (
    "MEM_STORE",
    "MEM_MEMORIES",
    "MEM_RUNNER_OPTION",
    "MEM_LOADED_RULES",
    "MEM_RULES_LAYOUT",
)  # what a started command receives from the hook that matters to the port
POLL_LIMIT = 5.0  # seconds to wait for the detached commands the case expects
GRACE = (
    0.2  # seconds after the last expected command in which an unexpected one would still show up
)

# Two registered forms, one hook key: today's `"${ROOT}"/hooks/<name>.sh [args]` and the launcher form
# `cd "${ROOT}/hooks" ; ./run <event> [args]` (`&&` in codex.json; plan task 8). `MEM_HOST=codex` may prefix either.
_COMMAND_RE = re.compile(
    r"""^(?:MEM_HOST=codex\ )?(?:
        "\$\{\w+\}"/hooks/(?P<script>[\w.-]+?)(?:\.sh)?
      | cd\ "\$\{\w+\}/hooks"(?:;|\ &&)\ (?:MEM_HOST=codex\ )?\./run\ (?P<event>[\w.-]+)
    )(?P<args>\ .*)?$""",
    re.VERBOSE,
)


@dataclass(frozen=True)
class Registered:
    """One command registered in `hooks.json` or `codex.json`; `hook` is the script stem plus its arguments."""

    host: str
    event: str
    matcher: str | None
    hook: str
    command: str
    timeout: int

    @property
    def key(self) -> tuple[str, str, str | None, str]:
        return (self.host, self.event, self.matcher, self.hook)


@dataclass(frozen=True)
class Started:
    """A command a hook started: the stub that ran (`mem`, `mem-capture`...), its arguments, and what it received.
    `stdin` None means the case does not pin the input."""

    cmd: str
    argv: tuple[str, ...]
    env: Mapping[str, str] = field(default_factory=dict)
    stdin: str | None = None


@dataclass(frozen=True)
class HookResult:
    stdout: str
    stderr: str
    exit_code: int
    env_lines: tuple[str, ...]
    started: tuple[Started, ...]
    elapsed: float = 0.0  # seconds the hook took to return, detached commands not counted


@dataclass(frozen=True)
class Scenario:
    """The world one hook runs in. Paths in text values may use `<tmp>` (the case's folder) and `<plugin>`."""

    files: Mapping[str, str] = field(
        default_factory=dict
    )  # relative to <tmp>; written before the run
    plugin_files: Mapping[str, str] = field(default_factory=dict)  # relative to <plugin>
    stub: Mapping[str, object] = field(default_factory=dict)  # see `STUB_SOURCE`
    tools: tuple[str, ...] = ()  # extra PATH entries: `claude` (a no-op binary), `mem` (the stub)
    env_file: bool = True  # whether the host sets CLAUDE_ENV_FILE
    stdin_open: bool = False  # the host leaves the hook's standard input open and silent


def hook_key(command: str) -> str | None:
    """The hook a registered command runs, as `<name>[ args]`; None when the command is in neither form."""
    match = _COMMAND_RE.match(command)
    if not match:
        return None
    return (match["script"] or match["event"]) + (match["args"] or "")


def registered(host: str) -> Iterator[Registered]:
    """Every command of the host's registry, in file order."""
    hooks = json.loads(REGISTRY[host].read_text(encoding="utf-8"))["hooks"]
    for event, groups in hooks.items():
        for group in groups:
            for item in group["hooks"]:
                hook = hook_key(item["command"])
                assert hook, (
                    f"unrecognized hook command in {REGISTRY[host].name}: {item['command']}"
                )
                yield Registered(
                    host, event, group.get("matcher"), hook, item["command"], item["timeout"]
                )


def find_registered(host: str, event: str, matcher: str | None, hook: str) -> Registered:
    for entry in registered(host):
        if entry.key == (host, event, matcher, hook):
            return entry
    raise KeyError(f"not registered: {(host, event, matcher, hook)}")


class World:
    """Folders of one run, and the placeholder rewriting both ways."""

    def __init__(self, tmp: Path) -> None:
        self.tmp = tmp.resolve()
        self.plugin = self.tmp / "plugin"
        self.log = self.plugin / "calls.jsonl"
        self.env_file = self.tmp / "claude-env"
        self.tools = self.tmp / "tools"

    def expand(self, text: str) -> str:
        return text.replace("<plugin>", str(self.plugin)).replace("<tmp>", str(self.tmp))

    def normalize(self, text: str) -> str:
        return text.replace(str(self.plugin), "<plugin>").replace(str(self.tmp), "<tmp>")

    def home_env(self) -> dict[str, str]:
        """The isolation every run gets: nothing of the caller's home, config or session reaches a hook."""
        tmp = self.tmp
        return {
            "PATH": str(self.tools),
            "HOME": str(tmp / "home"),
            "XDG_CONFIG_HOME": str(tmp / "cfg"),
            "XDG_DATA_HOME": str(tmp / "share"),
            "XDG_STATE_HOME": str(tmp / "state"),
            "MEM_DATA": str(tmp / "data"),
            "CLAUDE_CONFIG_DIR": str(tmp / "claude"),
            "CODEX_HOME": str(tmp / "codex"),
        }


STUB_SOURCE = """#!{python} -IS
# Records its call as one JSON line in <plugin>/calls.jsonl and answers from <plugin>/stub.json:
# {{"replies": {{"<first argument>": {{"stdout": "...", "exit": 0}}}}, "init_creates_store": true,
#   "delay": {{"<first argument>": seconds}}}}  (a delay is bounded: a hook that does not cut it short fails on time)
import json, os, sys, time

root = os.path.dirname(os.path.dirname(os.path.realpath(__file__)))
config = json.load(open(os.path.join(root, "stub.json")))
argv = sys.argv[1:]
record = {{
    "cmd": os.path.basename(sys.argv[0]),
    "argv": argv,
    "stdin": sys.stdin.read(),
    "env": {{k: os.environ[k] for k in {keys!r} if os.environ.get(k)}},
}}
with open(os.path.join(root, "calls.jsonl"), "a") as log:
    log.write(json.dumps(record) + chr(10))
time.sleep(config.get("delay", {{}}).get(argv[0] if argv else "", 0))
if argv[:1] == ["init"] and config.get("init_creates_store"):
    store = os.path.join(os.environ["XDG_DATA_HOME"], "agent-memory", "store")
    os.makedirs(store, exist_ok=True)
    open(os.path.join(store, "mem-store.yaml"), "w").close()
reply = config.get("replies", {{}}).get(argv[0] if argv else "", {{}})
sys.stdout.write(reply.get("stdout", ""))
sys.exit(reply.get("exit", 0))
"""


def _build(world: World, scenario: Scenario, plugin_names: tuple[str, ...]) -> None:
    shutil.copytree(PLUGIN / "hooks", world.plugin / "hooks")
    (world.plugin / "bin").mkdir()
    for name in STUBBED:
        stub = world.plugin / "bin" / name
        stub.write_text(
            STUB_SOURCE.format(python=sys.executable, keys=RECORDED_ENV), encoding="utf-8"
        )
        stub.chmod(0o755)
    (world.plugin / "stub.json").write_text(json.dumps(scenario.stub), encoding="utf-8")
    for rel, text in scenario.plugin_files.items():
        _write(world.plugin / rel, world.expand(text))
    _build_path(world, scenario, plugin_names)
    for rel, text in scenario.files.items():
        _write(world.tmp / rel, world.expand(text))


def _build_path(world: World, scenario: Scenario, plugin_names: tuple[str, ...]) -> None:
    world.tools.mkdir()
    for name in plugin_names:
        found = shutil.which(name)
        assert found, f"hook tool not found: {name}"
        (world.tools / name).symlink_to(found)
    for name in scenario.tools:
        if name == "mem":
            (world.tools / "mem").symlink_to(world.plugin / "bin" / "mem")
        else:
            _write(world.tools / name, "#!/bin/sh\n", executable=True)


def _write(path: Path, text: str, *, executable: bool = False) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    if executable:
        path.chmod(0o755)


def _read_log(world: World) -> list[Started]:
    if not world.log.exists():
        return []
    started = []
    for line in world.log.read_text(encoding="utf-8").splitlines():
        record = json.loads(line)
        started.append(
            Started(
                record["cmd"],
                tuple(world.normalize(a) for a in record["argv"]),
                {k: world.normalize(v) for k, v in record["env"].items()},
                world.normalize(record["stdin"]),
            )
        )
    return started


def _await_started(world: World, expected: int) -> list[Started]:
    """Detached commands start after the hook returned: poll until the expected ones are logged, then allow a short
    grace in which an unexpected one would still show."""
    deadline = time.monotonic() + POLL_LIMIT
    while len(_read_log(world)) < expected and time.monotonic() < deadline:
        time.sleep(0.02)
    time.sleep(GRACE)
    return _read_log(world)


def _run_bash(  # ruff: ignore[too-many-arguments]  # the arguments are the runner's inputs
    world: World,
    entry: Registered,
    stdin: str,
    env: dict[str, str],
    expect_started: int,
    *,
    stdin_open: bool = False,
) -> HookResult:
    """Today's bash hooks, run directly (not through `hooks/run`): the script named by the registered hook key, with
    the plugin root variable of the host."""
    script, _, args = entry.hook.partition(" ")
    host_env = "MEM_HOST=codex " if entry.host == "codex" else ""
    command = (
        f'{host_env}"${{{ROOT_VAR[entry.host]}}}"/hooks/{script}.sh{" " + args if args else ""}'
    )
    return _execute(world, entry, command, stdin, env, expect_started, stdin_open=stdin_open)


# Stands in for the children `mem hook` starts through `sys.executable -m memory_cli` (no PATH stub is involved):
# the detached console scripts (`--bin mem-capture|mem-auto|mem-settle`) and `history commit`. It records them as the
# bash stubs do and answers from stub.json; `mem hook ... --tail` and every other call run for real.
SITECUSTOMIZE_SOURCE = """import json, os, sys, time

_args = sys.argv[1:]
_cmd = None
if _args[:1] == ["--bin"] and len(_args) > 1 and _args[1] in {bins!r}:
    _cmd, _args = _args[1], _args[2:]
elif _args[:2] == ["history", "commit"]:
    _cmd = "mem"
if _cmd:
    root = {root!r}
    config = json.load(open(os.path.join(root, "stub.json")))
    record = {{
        "cmd": _cmd,
        "argv": _args,
        "stdin": sys.stdin.read(),
        "env": {{k: os.environ[k] for k in {keys!r} if os.environ.get(k)}},
    }}
    with open(os.path.join(root, "calls.jsonl"), "a") as log:
        log.write(json.dumps(record) + chr(10))
    time.sleep(config.get("delay", {{}}).get(_args[0] if _args else "", 0))
    reply = config.get("replies", {{}}).get(_args[0] if _args else "", {{}})
    sys.stdout.write(reply.get("stdout", ""))
    sys.stdout.flush()
    os._exit(reply.get("exit", 0))
"""
_checked_cli: set[str] = set()
FALLBACK_MARKER = (
    "bash-fallback-ran"  # written in the world's folder by the stand-ins for the bash hooks
)
FALLBACK_SOURCE = '#!/bin/sh\n: > "{marker}"\nexit 1\n'


def _cli_with_hooks() -> str:
    """The bin folder of the memory-cli under test; skips the case when none is given and fails when it cannot run
    every registered event (`hooks/run` would silently fall back to the bash hooks)."""
    if not CLI_BIN:
        pytest.skip(
            "MEM_HOOK_IMPL=mem needs MEM_HOOK_CLI_BIN: a bin folder holding a `mem` with `mem hook`"
        )
    if CLI_BIN not in _checked_cli:
        answer = subprocess.run(
            [str(Path(CLI_BIN) / "mem"), "protocol"], capture_output=True, text=True, check=True
        ).stdout
        events = set(json.loads(answer).get("hook_events", ()))
        wanted = {e.hook.split()[0] for host in REGISTRY for e in registered(host)}
        assert wanted <= events, f"{CLI_BIN}/mem lacks hook events: {sorted(wanted - events)}"
        _checked_cli.add(CLI_BIN)
    return CLI_BIN


def _run_mem(  # ruff: ignore[too-many-arguments]  # the arguments are the runner's inputs
    world: World,
    entry: Registered,
    stdin: str,
    env: dict[str, str],
    expect_started: int,
    *,
    stdin_open: bool = False,
) -> HookResult:
    """The registered command as a host runs it: `hooks/run` finds the memory-cli through `MEM_CLI_BIN`."""
    env["MEM_CLI_BIN"] = _cli_with_hooks()
    site = world.tmp / "site"
    site.mkdir()
    (site / "sitecustomize.py").write_text(
        SITECUSTOMIZE_SOURCE.format(bins=STUBBED[1:], root=str(world.plugin), keys=RECORDED_ENV),
        encoding="utf-8",
    )
    env["PYTHONPATH"] = str(site)
    # `hooks/run` falls back to `hooks/<event>.sh` without a word: make that detectable, whatever the case expects.
    marker = world.tmp / FALLBACK_MARKER
    for script in (world.plugin / "hooks").glob("*.sh"):
        if script.name not in HELPERS:
            _write(script, FALLBACK_SOURCE.format(marker=marker), executable=True)
    result = _execute(
        world, entry, entry.command, stdin, env, expect_started, stdin_open=stdin_open
    )
    assert not marker.exists(), (
        f"hooks/run fell back to the bash hook for {entry.event}: the memory-cli did not answer"
    )
    return result


def _execute(  # ruff: ignore[too-many-arguments, too-many-positional-arguments]  # the arguments are the runner's inputs
    world: World,
    entry: Registered,
    command: str,
    stdin: str,
    env: dict[str, str],
    expect_started: int,
    *,
    stdin_open: bool = False,
) -> HookResult:
    out_path, err_path = world.tmp / "hook.out", world.tmp / "hook.err"
    with out_path.open("w") as out, err_path.open("w") as err:
        began = time.monotonic()
        proc = subprocess.Popen(
            [shutil.which("bash") or "bash", "-c", command],
            stdin=subprocess.PIPE,
            stdout=out,
            stderr=err,
            env=env,
            cwd=world.tmp,
            text=True,
            start_new_session=True,
        )
        try:
            assert proc.stdin
            if not stdin_open:
                proc.stdin.write(stdin)
                proc.stdin.close()
            code = proc.wait(timeout=entry.timeout + 5)
            elapsed = time.monotonic() - began
        finally:
            if proc.poll() is None:
                os.killpg(proc.pid, signal.SIGKILL)
            if proc.stdin and not proc.stdin.closed:
                proc.stdin.close()
    env_lines = (
        tuple(world.env_file.read_text(encoding="utf-8").splitlines())
        if world.env_file.exists()
        else ()
    )
    return HookResult(
        world.normalize(out_path.read_text(encoding="utf-8")),
        world.normalize(err_path.read_text(encoding="utf-8")),
        code,
        tuple(world.normalize(line) for line in env_lines),
        tuple(_await_started(world, expect_started)),
        elapsed,
    )


IMPLEMENTATIONS: dict[str, Callable[..., HookResult]] = {
    "bash": _run_bash,
    "mem": _run_mem,
}


def run_hook(  # ruff: ignore[too-many-arguments]  # the keywords are the hook's inputs
    tmp: Path,
    event: str,
    *,
    host: str,
    hook: str,
    matcher: str | None = None,
    stdin: str = "",
    env: Mapping[str, str] | None = None,
    scenario: Scenario | None = None,
    expect_started: int = 0,
) -> tuple[HookResult, World]:
    """Run the registered hook (host, event, matcher, hook) in a fresh world under `tmp`. `env` is added to the
    isolated base environment (a value may use the placeholders); `expect_started` is how many started commands to
    wait for. The world comes back for the caller to read the files the hook left."""
    scenario = scenario or Scenario()
    entry = find_registered(host, event, matcher, hook)
    world = World(tmp)
    _build(world, scenario, TOOLS)
    full = world.home_env()
    full[ROOT_VAR[host]] = str(world.plugin)
    if scenario.env_file:
        full["CLAUDE_ENV_FILE"] = str(world.env_file)
    full.update({k: world.expand(v) for k, v in (env or {}).items()})
    result = IMPLEMENTATIONS[IMPL](
        world,
        entry,
        world.expand(stdin),
        full,
        expect_started,
        stdin_open=scenario.stdin_open,
    )
    return result, world
