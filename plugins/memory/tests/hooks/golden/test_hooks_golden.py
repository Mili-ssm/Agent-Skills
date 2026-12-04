"""Golden tests of every hook the plugin registers, pinned to today's bash behavior (plan task 7.1).

The cases are data (`golden_cases.py`); `support.hook_runner` runs them, so a `mem hook` implementation is checked
against the same cases by selecting it with `MEM_HOOK_IMPL`."""

import re

import pytest
from golden_cases import CASES, Case
from support.hook_runner import HookResult, registered, run_hook

pytestmark = pytest.mark.slow

HOSTS = ("claude", "codex")
UNREGISTERED = {"signal"}  # a script no host registers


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


def _observed(result: HookResult) -> dict[str, object]:
    """Started commands arrive in start order; commands of one wrapper race, so compare them sorted."""
    return {
        "stdout": result.stdout,
        "stderr": result.stderr,
        "exit_code": result.exit_code,
        "env_lines": result.env_lines,
        "started": sorted((s.cmd, s.argv, dict(s.env)) for s in result.started),
    }


@pytest.mark.parametrize("case", CASES, ids=lambda c: c.id)
def test_hook_matches_its_golden_case(case: Case, tmp_path):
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
        "stdout": case.stdout,
        "stderr": "",
        "exit_code": case.exit_code,
        "env_lines": case.env_lines,
        "started": sorted((s.cmd, s.argv, dict(s.env)) for s in case.started),
    }
    assert _observed(result) == expected
    stdins = {(s.cmd, s.argv): s.stdin for s in case.started if s.stdin is not None}
    for started in result.started:
        wanted = stdins.get((started.cmd, started.argv))
        assert wanted is None or started.stdin == wanted, f"stdin of {started.cmd} {started.argv}"
    for rel, text in case.files_after.items():
        path = world.tmp / rel
        if text is None:
            assert not path.exists(), rel
        else:
            assert path.read_text(encoding="utf-8") == world.expand(text), rel
