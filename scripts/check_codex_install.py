"""Report drift between the repository's Codex port and a local installation."""

import argparse
import os
import subprocess
import tomllib
from pathlib import Path


def tracked_files(repo: Path) -> set[Path]:
    prefix = "ports/codex/agent-skills/"
    try:
        result = subprocess.run(
            ["git", "-C", str(repo), "ls-files", "-z", "--", prefix],
            check=True,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
        )
        return {
            Path(os.fsdecode(path)).relative_to(prefix)
            for path in result.stdout.split(b"\0")
            if path
        }
    except (OSError, subprocess.CalledProcessError):
        return set()


def check_files(repo: Path, home: Path, tracked: set[Path], drift: list[str]) -> None:
    distribution = repo / "ports/codex/agent-skills"
    cache = home / "plugins/cache/mili-ssm/agent-skills/local"
    if not tracked:
        drift.append("missing tracked distribution: ports/codex/agent-skills")
    installed = (
        {path.relative_to(cache) for path in cache.rglob("*") if path.is_file()}
        if cache.is_dir()
        else set()
    )
    check_cache(distribution, cache, tracked, installed, drift)
    check_roles(distribution, home, tracked, drift)


def check_cache(
    distribution: Path, cache: Path, tracked: set[Path], installed: set[Path], drift: list[str]
) -> None:
    for path in sorted(tracked | installed):
        source, target = distribution / path, cache / path
        if path not in tracked:
            drift.append(f"extra: {target}")
        elif path not in installed:
            drift.append(f"missing: {target}")
        else:
            try:
                if source.read_bytes() != target.read_bytes():
                    drift.append(f"different: {target}")
            except OSError:
                drift.append(f"unreadable: {source} or {target}")


def check_roles(distribution: Path, home: Path, tracked: set[Path], drift: list[str]) -> None:
    for path in sorted(p for p in tracked if p.parent == Path("agents") and p.suffix == ".toml"):
        source, target = distribution / path, home / path
        try:
            if source.read_bytes() != target.read_bytes():
                drift.append(f"different: {target}")
        except OSError:
            drift.append(f"missing or unreadable: {target}")


def check_config(home: Path, drift: list[str]) -> None:
    config = home / "config.toml"
    try:
        data = tomllib.loads(config.read_text(encoding="utf-8"))
    except (OSError, UnicodeError, tomllib.TOMLDecodeError):
        drift.append(f"missing or invalid: {config}")
        return
    try:
        settings = {
            "features.plugins": data.get("features", {}).get("plugins"),
            "agents.enabled": data.get("agents", {}).get("enabled"),
            "plugins.agent-skills@mili-ssm.enabled": data
            .get("plugins", {})
            .get("agent-skills@mili-ssm", {})
            .get("enabled"),
        }
    except AttributeError:
        drift.append(f"missing or invalid: {config}")
        return
    for name, enabled in settings.items():
        if enabled is not True:
            drift.append(f"{config}: {name} is not true")


def check_policies(repo: Path, home: Path, drift: list[str]) -> None:
    agents = home / "AGENTS.md"
    try:
        body = agents.read_text(encoding="utf-8")
    except (OSError, UnicodeError):
        body = ""
        drift.append(f"missing or unreadable: {agents}")
    for name in ("offload-policy", "routing"):
        policy = repo / f"user-config/{name}.codex.md"
        try:
            fragment = policy.read_text(encoding="utf-8").split("\n", 1)[1].strip()
            if not fragment or fragment not in body:
                drift.append(f"policy drift: {policy} in {agents}")
        except (OSError, UnicodeError, IndexError):
            drift.append(f"missing or invalid: {policy}")


def check(repo: Path, home: Path) -> int:
    drift: list[str] = []
    check_files(repo, home, tracked_files(repo), drift)
    check_config(home, drift)
    check_policies(repo, home, drift)
    print("\n".join(drift) if drift else "Codex installation matches the repository.")
    return int(bool(drift))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", type=Path, default=Path(__file__).resolve().parents[1])
    args = parser.parse_args()
    return check(
        args.repo, Path(os.environ.get("CODEX_HOME") or Path.home() / ".codex").expanduser()
    )


if __name__ == "__main__":
    raise SystemExit(main())
