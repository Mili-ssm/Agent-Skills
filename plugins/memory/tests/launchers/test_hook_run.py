"""`hooks/run <event>` execs `mem hook <event>` when the installed memory-cli speaks protocol 2 and lists the event,
else the bundled bash hook; the warm path reads the cached verdict and never runs `mem protocol` (plan task 8)."""

import json
import subprocess
from pathlib import Path

import pytest
from support.cli_launch import FLOOR, PROTOCOL_OK, Sandbox, fake_install, make_sandbox, write_script

pytestmark = pytest.mark.slow
EVENTS = ["offload-policy", "session-index"]
PROTOCOL_2 = f'{{"version": "{FLOOR}", "protocols": [1, 2], "hook_events": {str(EVENTS).replace(chr(39), chr(34))}}}'


def start(box: Sandbox, project: Path, event_args: str, env: dict[str, str]):
    """What the host runs: the registered command from the project folder, hooks.json style."""
    return subprocess.run(
        ["/bin/bash", "-c", f'cd "{box.root}/hooks"; ./run {event_args}'],
        cwd=project,
        env=env,
        capture_output=True,
        text=True,
        check=False,
        timeout=60,
    )


def bash_hook(box: Sandbox, event: str) -> None:
    write_script(
        box.root / "hooks" / f"{event}.sh",
        f'echo "BASH {event} $* in $PWD" >> "{box.log}"\n',
    )


def setup(tmp_path: Path, protocol: str = PROTOCOL_2):
    box = make_sandbox(tmp_path)
    project = tmp_path / "project"
    project.mkdir()
    fake_install(
        box, box.home / "uvbin", "uv", protocol=protocol, on_run=f'echo "PWD $PWD" >> "{box.log}"'
    )
    for event in ("offload-policy", "session-start-sync", "session-index"):
        bash_hook(box, event)
    return box, project


def test_a_capable_cli_runs_mem_hook_with_the_plugin_root(tmp_path):
    box, project = setup(tmp_path)
    done = start(box, project, "session-index status", box.env())
    assert (done.returncode, done.stdout, done.stderr) == (0, "", "")
    assert box.lines() == [
        "PROTOCOL uv active=check",
        "RUN uv hook session-index status",
        f"ENV root={box.root} require=2 active=pid",
        f"PWD {project}",
    ]


@pytest.mark.parametrize(
    ("protocol", "event"),
    [
        (PROTOCOL_OK, "offload-policy"),  # protocol 1 only
        (PROTOCOL_2, "session-start-sync"),  # event not in hook_events
    ],
)
def test_without_the_event_the_bash_hook_runs_from_the_hosts_folder(tmp_path, protocol, event):
    box, project = setup(tmp_path, protocol)
    done = start(box, project, f"{event} x", box.env())
    assert done.returncode == 0
    assert box.lines()[-1] == f"BASH {event} x in {project}"
    assert not any(line.startswith("RUN ") for line in box.lines())


def test_without_a_cli_the_bash_hook_runs(tmp_path):
    box, project = setup(tmp_path)
    (box.home / "uvbin" / "mem").unlink()
    done = start(box, project, "offload-policy", box.env())
    assert (done.returncode, done.stderr) == (0, "")
    assert box.lines() == [f"BASH offload-policy  in {project}"]


def test_the_warm_path_never_runs_protocol_again(tmp_path):
    box, project = setup(tmp_path)
    for _ in range(2):
        start(box, project, "offload-policy", box.env())
    assert [line for line in box.lines() if line.startswith("PROTOCOL")] == [
        "PROTOCOL uv active=check"
    ]
    assert len([line for line in box.lines() if line.startswith("RUN ")]) == 2
    assert (box.state / "cli-check").read_text(encoding="utf-8").split("\t")[3] == (
        "offload-policy,session-index\n"
    )


def test_an_old_three_field_cache_line_is_checked_once_then_cached(tmp_path):
    box, project = setup(tmp_path)
    box.state.mkdir()
    cache = box.state / "cli-check"
    cache.write_text(f"{box.home / 'uvbin'}\tok\t{FLOOR}\n", encoding="utf-8")
    for _ in range(2):
        assert start(box, project, "offload-policy", box.env()).returncode == 0
    lines = box.lines()
    assert [line for line in lines if line.startswith("PROTOCOL")] == ["PROTOCOL uv active=check"]
    assert len([line for line in lines if line.startswith("RUN uv hook")]) == 2
    assert cache.read_text(encoding="utf-8").count("\n") == 1


def test_a_protocol_1_cli_caches_a_dash_and_is_not_checked_again(tmp_path):
    box, project = setup(tmp_path, PROTOCOL_OK)
    for _ in range(2):
        start(box, project, "offload-policy", box.env())
    assert [line for line in box.lines() if line.startswith("PROTOCOL")] == [
        "PROTOCOL uv active=check"
    ]
    assert (box.state / "cli-check").read_text(encoding="utf-8").split("\t")[3] == "-\n"


def test_an_indented_protocol_answer_keeps_the_cache_on_one_line(tmp_path):
    pretty = json.dumps({"version": FLOOR, "protocols": [1, 2], "hook_events": EVENTS}, indent=2)
    box, project = setup(tmp_path, pretty)
    for _ in range(2):  # cold, then warm
        start(box, project, "session-index", box.env())
    lines = box.lines()
    assert len([line for line in lines if line.startswith("RUN uv hook")]) == 2
    assert [line for line in lines if line.startswith("PROTOCOL")] == ["PROTOCOL uv active=check"]
    assert (box.state / "cli-check").read_text(encoding="utf-8").split("\t")[3] == (
        "offload-policy,session-index\n"
    )


def test_an_unknown_event_exits_silently(tmp_path):
    box, project = setup(tmp_path)
    done = start(box, project, "nonsense", box.env())
    assert (done.returncode, done.stdout, done.stderr) == (0, "", "")
    assert box.lines() == []


def test_a_stale_not_installed_status_is_cleared_when_run_finds_a_cli(tmp_path):
    box, project = setup(tmp_path)
    box.state.mkdir()
    (box.state / "cli-status").write_text(
        "memory: the memory CLI is not installed\n", encoding="utf-8"
    )
    assert start(box, project, "offload-policy", box.env()).returncode == 0
    assert not box.status()


def test_a_cli_below_the_floor_still_runs_and_run_leaves_the_version_warning(tmp_path):
    old = f'{{"version": "0.1.0", "protocols": [1, 2], "hook_events": {json.dumps(EVENTS)}}}'
    box, project = setup(tmp_path, old)
    start(box, project, "offload-policy", box.env())
    assert "RUN uv hook offload-policy" in box.lines()
    assert box.status().startswith("memory: memory-cli 0.1.0 is installed; this plugin needs ")


def protocol_answer_without_protocols() -> str:
    return f'{{"version": "{FLOOR}"}}'


def test_run_records_why_a_cli_was_refused_and_falls_back(tmp_path):
    box, project = setup(tmp_path, protocol_answer_without_protocols())
    start(box, project, "offload-policy", box.env())
    assert box.lines()[-1] == f"BASH offload-policy  in {project}"
    assert "is not a compatible memory-cli" in box.status()
