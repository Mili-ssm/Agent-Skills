"""`hooks/run` (bash) and `hooks/run.cmd` (Windows) are two copies of one launcher: they must accept the same hook events
and look for `mem` in the same order (plan task 8, ADR 0059 Review 2026-12-05). Static, so it runs on every OS."""

import re

from support.paths import PLUGIN

HOOKS = PLUGIN / "hooks"
EVENTS_SH = re.compile(r"^\s*((?:[a-z-]+ \| )+[a-z-]+\))", re.MULTILINE)
EVENTS_CMD = re.compile(r"^for %%E in \(([a-z -]+)\) do", re.MULTILINE)
# The variables that name a folder, in lookup order. HOME is bash only: a native Windows has just USERPROFILE.
FOLDERS = ("MEM_CLI_BIN", "UV_TOOL_BIN_DIR", "XDG_BIN_HOME")


def sh_events() -> list[str]:
    match = EVENTS_SH.search((HOOKS / "run").read_text(encoding="utf-8"))
    assert match, "hooks/run: the event case line was not found"
    return match.group(1).rstrip(")").split(" | ")


def cmd_events() -> list[str]:
    match = EVENTS_CMD.search((HOOKS / "run.cmd").read_text(encoding="utf-8"))
    assert match, "hooks/run.cmd: the event `for` line was not found"
    return match.group(1).split()


def sh_candidates() -> list[str]:
    """cli.sh cli_find, in lookup order: the loop's variables, each resolved to the environment variables behind it."""
    body = (
        (HOOKS / "cli.sh")
        .read_text(encoding="utf-8")
        .split("cli_find() {", 1)[1]
        .split("\n}", 1)[0]
    )
    chain = re.search(r'uvbin="\$\{(\w+):-\$\{(\w+):-\}\}"', body)
    assert chain, "hooks/cli.sh: the uvbin chain was not found"
    defaults = dict(re.findall(r'\[ -n "\$\{(\w+):-\}" \] && (\w+)="\$\w+/\.local/bin"', body))
    assert set(defaults.values()) == {"home", "prof"}, (
        "hooks/cli.sh: the default folders were not found"
    )
    vars_of = {"uvbin": list(chain.groups()), **{v: [k] for k, v in defaults.items()}}
    loop = re.search(r'for dir in "\$\{(\w+):-\}"((?: "\$\w+")+); do', body)
    assert loop, "hooks/cli.sh: the candidate loop was not found"
    names = [loop.group(1)]
    for var in re.findall(r"\$(\w+)", loop.group(2)):
        names += vars_of[var]
    assert "PATH" in body.split("rest=", 1)[1], (
        "hooks/cli.sh: PATH is not searched after the folders"
    )
    return [*names, "PATH"]


def cmd_candidates() -> list[str]:
    code = [
        line
        for line in (HOOKS / "run.cmd").read_text(encoding="utf-8").splitlines()
        if not line.lower().startswith("rem ")
    ]
    positions = {}
    for name in (*FOLDERS, "USERPROFILE"):
        positions[name] = next(i for i, line in enumerate(code) if f"%{name}%" in line)
    positions["PATH"] = next(i for i, line in enumerate(code) if "where $PATH:mem.exe" in line)
    return sorted(positions, key=positions.__getitem__)


def test_run_and_run_cmd_accept_the_same_hook_events():
    assert cmd_events() == sh_events(), "run and run.cmd list different hook events: change both"


def test_run_cmd_looks_for_mem_in_the_order_of_cli_sh():
    assert cmd_candidates() == [n for n in sh_candidates() if n != "HOME"], (
        "run.cmd and hooks/cli.sh look for mem in a different order: change both"
    )


def test_cli_sh_checks_home_before_userprofile():
    """Only bash has HOME, so the parity above cannot see where it stands: a native install uses USERPROFILE alone."""
    names = sh_candidates()
    assert names.index("HOME") < names.index("USERPROFILE")


def test_run_cmd_ends_every_path_with_exit_zero():
    lines = (HOOKS / "run.cmd").read_text(encoding="utf-8").splitlines()
    assert lines[-1] == "exit /b 0"
    assert all(line.strip() != "exit /b" and "exit /b 2" not in line for line in lines)


def test_run_cmd_has_crlf_line_endings():
    assert b"\r\n" in (HOOKS / "run.cmd").read_bytes()
