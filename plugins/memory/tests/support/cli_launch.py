"""A throwaway plugin copy (`bin/`, `hooks/`) and fake `memory-cli` candidates, to run the launchers in a real shell.

A fake candidate logs what it was started with, so a test reads one file to see which executable ran and with which
environment. `PATH` holds only the few tools the launchers use, so a `memory-cli` installed on the developer's
machine never takes part."""

import os
import shutil
import stat
import subprocess
from dataclasses import dataclass
from pathlib import Path

from support.paths import PLUGIN

TOOLS = ("bash", "dirname", "mkdir", "readlink", "rm", "timeout", "cat", "env")
FLOOR = (PLUGIN / "hooks" / "cli-min-version").read_text(encoding="utf-8").strip()


def protocol_answer(version: str = FLOOR, protocols: str = "[1]") -> str:
    return f'{{"version": "{version}", "protocols": {protocols}}}'


PROTOCOL_OK = protocol_answer()


@dataclass
class Sandbox:
    root: Path  # the plugin copy
    tools: Path  # the PATH folder with the system tools
    state: Path  # MEM_DATA
    log: Path  # what the fakes append to
    home: Path

    def env(self, *path_dirs: Path, **extra: str) -> dict[str, str]:
        path = os.pathsep.join([*map(str, path_dirs), str(self.tools)])
        return {
            "PATH": path,
            "HOME": str(self.home),
            "MEM_DATA": str(self.state),
            "UV_TOOL_BIN_DIR": str(self.home / "uvbin"),
            **extra,
        }

    def lines(self) -> list[str]:
        return self.log.read_text(encoding="utf-8").splitlines() if self.log.exists() else []

    def status(self) -> str:
        path = self.state / "cli-status"
        return path.read_text(encoding="utf-8").strip() if path.exists() else ""


def make_sandbox(tmp: Path) -> Sandbox:
    root = tmp / "plugin"
    shutil.copytree(PLUGIN / "bin", root / "bin", ignore=shutil.ignore_patterns("__pycache__"))
    shutil.copytree(PLUGIN / "hooks", root / "hooks")
    tools = tmp / "tools"
    tools.mkdir()
    for name in TOOLS:
        found = shutil.which(name)
        assert found, name
        (tools / name).symlink_to(found)
    log = tmp / "log"
    home = tmp / "home"
    home.mkdir()
    return Sandbox(root, tools, tmp / "state", log, home)


def write_script(path: Path, body: str, shebang: str = "#!/bin/bash") -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(f"{shebang}\n{body}", encoding="utf-8")
    path.chmod(path.stat().st_mode | stat.S_IXUSR)
    return path


def fake_cli(  # ruff: ignore[too-many-arguments]
    box: Sandbox,
    path: Path,
    tag: str,
    protocol: str = PROTOCOL_OK,
    protocol_exit: int = 0,
    *,
    on_run: str = "",
) -> Path:
    """A candidate. As in the real CLI only `mem` has the `protocol` subcommand (it logs `PROTOCOL tag active=…`);
    every other name exits 2 on it. Any other call logs its argv and env, then runs the shell snippet `on_run`.
    The ENV line says `active=pid` when `MEM_LAUNCHER_ACTIVE` equals this process's PID (the launcher exec'd it)."""
    answer = (
        f"echo '{protocol}'\nexit {protocol_exit}"
        if path.stem == "mem"  # `mem.exe` is the Windows install's `mem`
        else "echo 'invalid choice' >&2\nexit 2"
    )
    return write_script(
        path,
        f"""if [ "$1" = protocol ]; then
  echo "PROTOCOL {tag} active=$MEM_LAUNCHER_ACTIVE" >> "{box.log}"
  {answer}
fi
echo "RUN {tag} $*" >> "{box.log}"
if [ "$MEM_LAUNCHER_ACTIVE" = "$$" ]; then active=pid; else active="$MEM_LAUNCHER_ACTIVE"; fi
echo "ENV root=$MEM_PLUGIN_ROOT require=$MEM_REQUIRE_PROTOCOL active=$active" >> "{box.log}"
{on_run}
""",
    )


def fake_install(box: Sandbox, folder: Path, tag: str, *names: str, **kwargs) -> Path:
    """An install folder like uv's: `mem` plus the named console scripts."""
    for name in dict.fromkeys(["mem", *names]):
        fake_cli(box, folder / name, tag, **kwargs)
    return folder


def run_launcher(
    box: Sandbox, name: str, *args: str, env: dict[str, str]
) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["/bin/bash", str(box.root / "bin" / name), *args],
        env=env,
        capture_output=True,
        text=True,
        check=False,
        timeout=60,
    )
