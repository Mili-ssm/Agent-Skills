"""`mem` keeps serving the names that moved out of it until the last reader is retargeted; at zero names this file is deleted with `_MOVED` (ADR 0042)."""

import ast

import mem
import pytest
from support.paths import ENGINE


@pytest.mark.parametrize("name", sorted(mem._MOVED))
def test_moved_name_resolves_through_mem(name):
    """`mem.<name>` is the very object of the module `_MOVED` names, not a copy or another module's namesake."""
    assert getattr(mem, name) is getattr(mem._MOVED_MODULES[mem._MOVED[name]], name)


def _defined_names(source: str) -> set[str]:
    names: set[str] = set()
    for node in ast.parse(source).body:
        if isinstance(node, ast.FunctionDef | ast.ClassDef):
            names.add(node.name)
        elif isinstance(node, ast.Assign):
            names.update(t.id for t in node.targets if isinstance(t, ast.Name))
        elif isinstance(node, ast.AnnAssign) and isinstance(node.target, ast.Name):
            names.add(node.target.id)
    return names


@pytest.mark.parametrize("name", sorted(mem._MOVED))
def test_moved_name_maps_to_the_module_that_defines_it(name):
    """`_MOVED` names one defining module per name: a name a module only re-exports would hide a second definition."""
    module = mem._MOVED[name]
    path = ENGINE / (module.replace(".", "/") + ".py")
    assert name in _defined_names(path.read_text(encoding="utf-8"))
    assert module in mem._MOVED_MODULES


FROZEN_MOVED = frozenset({
    "FrontmatterError",
    "HubLoader",
    "INDEX_END",
    "INDEX_START",
    "MAX_FILE_BYTES",
    "MAX_KNOWLEDGE_NAME",
    "NO_STORE",
    "NewNoteError",
    "RELATIONS",
    "_INDEX_LIMIT",
    "_INDEX_RULES",
    "_LOCAL_DIRS",
    "_check_terms",
    "_count_notes",
    "_matching_notes",
    "_mention_pattern",
    "ancestors",
    "apply_index",
    "build_corpus",
    "check",
    "data_dir",
    "descendants",
    "discover_notes",
    "find",
    "leaf_topics",
    "load_topics",
    "load_yaml",
    "log_usage",
    "new_note",
    "passages",
    "resolve_root",
    "root_topics",
    "search",
    "session_index",
    "signal_text",
    "slugify",
    "split_frontmatter",
    "tokenize",
    "topic_tree",
    "unlinked_mentions",
})  # ADR 0042: only shrinks; delete a name once no test reads it as `mem.<name>`; the file goes at zero


def test_moved_shim_does_not_grow():
    assert set(mem._MOVED) <= FROZEN_MOVED, (
        "retarget the reader to the defining module instead of adding a name to `_MOVED`"
    )
