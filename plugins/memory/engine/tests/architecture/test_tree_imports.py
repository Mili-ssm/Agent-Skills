"""Freeze the imports between test modules: a test file imports no other `test_*` module and no `conftest`.

`ALLOWED` lists the edges that exist today and only shrinks (ADR 0041): move shared helpers into
`support/` and delete the edge here. A new edge, or a stale entry, fails this test.
"""

import ast
from pathlib import Path

TESTS = Path(__file__).resolve().parent.parent

# Ceiling on the list: later tasks lower it as they remove edges and never raise it.
MAX_ALLOWED = 52

# (importer relative to tests/, imported module)
ALLOWED: frozenset[tuple[str, str]] = frozenset({
    ("corroborate/test_corroborate_codex.py", "test_corroborate_digest"),
    ("corroborate/test_corroborate_codex.py", "test_corroborate_fill"),
    ("settle/test_settle_codex.py", "test_settle_run"),
    ("syntheses/test_split_auto.py", "test_split_plan"),
    ("syntheses/test_split_command.py", "test_split_plan"),
    ("synthesize/test_backfill.py", "test_synth_pipeline_refs"),
    ("synthesize/test_synthesize_references.py", "test_backfill"),
    ("synthesize/test_synthesize_references.py", "test_synth_pipeline_refs"),
    ("test_capture_auto.py", "test_mem_capture"),
    ("test_capture_exclusion.py", "test_capture_auto"),
    ("test_capture_exclusion.py", "test_capture_sweep"),
    ("test_capture_exclusion.py", "test_capture_sweep_codex"),
    ("test_capture_sweep.py", "test_capture_auto"),
    ("test_capture_sweep.py", "test_mem_capture"),
    ("test_capture_sweep_codex.py", "test_capture_auto"),
    ("test_capture_sweep_codex.py", "test_capture_sweep"),
    ("test_case_log.py", "test_rules_session"),
    ("test_codex_host.py", "test_session_index"),
    ("test_core.py", "test_check"),
    ("test_curate_apply.py", "test_curation"),
    ("test_digest.py", "test_rules_session"),
    ("test_fetch_sources.py", "test_find_new"),
    ("test_import.py", "conftest"),
    ("test_index_links.py", "test_check"),
    ("test_memory_search.py", "conftest"),
    ("test_paging.py", "conftest"),
    ("test_paging.py", "test_search_stats"),
    ("test_passages.py", "conftest"),
    ("test_plugin_shell.py", "test_capture_auto"),
    ("test_plugin_shell.py", "test_mem_capture"),
    ("test_plugin_shell.py", "test_store_git"),
    ("test_projects.py", "conftest"),
    ("test_related_mentions.py", "test_find_new"),
    ("test_requirements.py", "test_find_new"),
    ("test_resolve.py", "conftest"),
    ("test_resolve.py", "test_find_new"),
    ("test_resolve.py", "test_search_stats"),
    ("test_reword.py", "test_case_log"),
    ("test_reword.py", "test_rules_session"),
    ("test_rules.py", "test_rules_session"),
    ("test_search_links.py", "conftest"),
    ("test_search_links.py", "test_search_stats"),
    ("test_search_scope.py", "conftest"),
    ("test_search_stats.py", "test_find_new"),
    ("test_settle.py", "test_curation"),
    ("test_show.py", "test_find_new"),
    ("test_size_topic_and_retest_rules.py", "test_find_new"),
    ("test_store.py", "conftest"),
    ("test_terms.py", "conftest"),
    ("test_usage_log.py", "conftest"),
    ("test_usage_log.py", "test_find_new"),
    ("test_usage_log.py", "test_show"),
})


_DYNAMIC_IMPORTERS = {"import_module", "__import__"}


def _dynamic_import(call: ast.Call) -> set[str]:
    func = call.func
    name = func.attr if isinstance(func, ast.Attribute) else getattr(func, "id", "")
    if name in _DYNAMIC_IMPORTERS and call.args:
        arg = call.args[0]
        if isinstance(arg, ast.Constant) and isinstance(arg.value, str):
            return {arg.value}
    return set()


def _imported_modules(tree: ast.AST) -> set[str]:
    found: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            found.update(alias.name for alias in node.names)
        elif isinstance(node, ast.ImportFrom):
            if node.module:
                found.add(node.module)
            else:  # `from . import test_z` names the module in the alias
                found.update(alias.name for alias in node.names)
        elif isinstance(node, ast.Call):
            found.update(_dynamic_import(node))
    return found


def _test_module_of(name: str) -> str | None:
    return next((p for p in name.split(".") if p == "conftest" or p.startswith("test_")), None)


def _edges() -> set[tuple[str, str]]:
    edges: set[tuple[str, str]] = set()
    for path in sorted(TESTS.rglob("*.py")):
        rel = path.relative_to(TESTS)
        if "__pycache__" in rel.parts or rel.parts[0] == "fixtures":
            continue
        tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
        for name in _imported_modules(tree):
            module = _test_module_of(name)
            if module:
                edges.add((rel.as_posix(), module))
    return edges


def test_test_modules_import_no_test_module():
    found = _edges()
    new = sorted(found - ALLOWED)
    stale = sorted(ALLOWED - found)
    assert not new, f"new test-to-test import (move the helper into support/): {new}"
    assert not stale, f"edge no longer exists, remove it from ALLOWED: {stale}"


def test_allowed_list_only_shrinks():
    assert len(ALLOWED) <= MAX_ALLOWED, "ALLOWED grew: fix the import, do not add an edge"
