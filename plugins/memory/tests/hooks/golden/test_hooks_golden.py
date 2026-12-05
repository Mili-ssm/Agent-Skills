"""Golden tests of every hook the plugin registers, pinned to today's bash behavior (plan task 7.1).

The cases are data (`golden_cases.py`); `support.hook_runner` runs them, so a `mem hook` implementation is checked
against the same cases by selecting it with `MEM_HOOK_IMPL`."""

import itertools
import json
import re

import pytest
from golden_cases import CASES, Case
from support.hook_runner import IMPL, HookResult, Started, hook_key, registered, run_hook
from support.paths import PLUGIN

pytestmark = pytest.mark.slow

HOSTS = ("claude", "codex")
UNREGISTERED: set[str] = set()  # scripts no host registers
HELPERS = {
    "cli",
    "find-claude",
    "store-env",
    "codex-options",
}  # sourced by the hooks, never run by a host
SLACK = 1.5  # seconds a hook may take beyond its own time limit (process start, a loaded machine)


def _key(case: Case) -> tuple[str, str, str | None, str]:
    return (case.host, case.event, case.matcher, case.hook)


def test_every_registered_hook_has_a_golden_case():
    covered = {_key(c) for c in CASES}
    missing = [e.key for host in HOSTS for e in registered(host) if e.key not in covered]
    assert not missing, f"no golden case for (host, event, matcher, hook): {missing}"


def test_case_ids_are_unique_and_sources_match_their_matcher():
    ids = [c.id for c in CASES]
    assert len(ids) == len(set(ids))
    for case in CASES:
        if case.matcher:
            assert case.source and re.fullmatch(case.matcher, case.source), case.id


@pytest.mark.parametrize(
    ("command", "key"),
    [
        ('"${CLAUDE_PLUGIN_ROOT}"/hooks/session-index.sh status', "session-index status"),
        ('MEM_HOST=codex "${PLUGIN_ROOT}"/hooks/pre-compact.sh', "pre-compact"),
        ('cd "${CLAUDE_PLUGIN_ROOT}/hooks"; ./run session-start', "session-start"),
        ('cd "${PLUGIN_ROOT}/hooks" && MEM_HOST=codex ./run session-end --x', "session-end --x"),
        ("echo hi", None),
    ],
)
def test_registered_command_forms_give_one_hook_key(command: str, key: str | None):
    assert hook_key(command) == key


def test_every_hook_script_is_registered_or_known():
    registered_names = {e.hook.split()[0] for host in HOSTS for e in registered(host)}
    scripts = {p.stem for p in (PLUGIN / "hooks").glob("*.sh")}
    assert not scripts - registered_names - HELPERS - UNREGISTERED


def _comparable(text: str, *, strip: bool = False) -> object:
    """JSON compares as a value (spacing and a trailing newline are not contract); other text exactly, or, for a
    standard input, without trailing whitespace."""
    try:
        return json.loads(text)
    except ValueError:
        return text.rstrip() if strip else text


def _assert_order(started: tuple[Started, ...], groups: tuple[tuple[str, ...], ...]) -> None:
    """Every command of a group starts before every command of the next; inside a group they race."""
    places = [[i for i, s in enumerate(started) if s.cmd in group] for group in groups]
    for (before, after), (first, second) in zip(
        itertools.pairwise(places), itertools.pairwise(groups), strict=True
    ):
        assert max(before) < min(after), f"start order: {first} before {second}"


def _observed(result: HookResult) -> dict[str, object]:
    """Commands that race (the detached ones) are compared sorted; `order` pins what the script sequences."""
    return {
        "stdout": _comparable(result.stdout),
        "stderr": result.stderr,
        "exit_code": result.exit_code,
        "env_lines": result.env_lines,
        "started": sorted((s.cmd, s.argv, dict(s.env)) for s in result.started),
    }


@pytest.mark.parametrize("case", CASES, ids=lambda c: c.id)
def test_hook_matches_its_golden_case(case: Case, tmp_path):
    if case.bash_only and IMPL == "mem":
        pytest.skip(case.bash_only)
    result, world = run_hook(
        tmp_path,
        case.event,
        host=case.host,
        hook=case.hook,
        matcher=case.matcher,
        stdin=case.input_text(),
        env=case.env,
        scenario=case.scenario,
        expect_started=len(case.started),
    )
    expected = {
        "stdout": _comparable(case.stdout),
        "stderr": "",
        "exit_code": case.exit_code,
        "env_lines": case.env_lines,
        "started": sorted((s.cmd, s.argv, dict(s.env)) for s in case.started),
    }
    assert _observed(result) == expected
    _assert_order(result.started, case.order)
    if case.bound is not None:
        assert result.elapsed < case.bound + SLACK, f"took {result.elapsed:.1f} s"
    stdins = {(s.cmd, s.argv): s.stdin for s in case.started if s.stdin is not None}
    for started in result.started:
        wanted = stdins.get((started.cmd, started.argv))
        assert wanted is None or _comparable(started.stdin or "", strip=True) == _comparable(
            wanted, strip=True
        ), f"stdin of {started.cmd} {started.argv}"
    for rel, text in case.files_after.items():
        path = world.tmp / rel
        if text is None:
            assert not path.exists(), rel
        else:
            assert path.read_text(encoding="utf-8") == world.expand(text), rel
