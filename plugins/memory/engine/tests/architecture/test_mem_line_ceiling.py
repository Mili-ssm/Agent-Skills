"""`mem.py` only shrinks (ADR 0028, 0042): each task that retargets readers off `_MOVED` or moves code out lowers the ceiling."""

from support.paths import ENGINE

MEM_PY = ENGINE / "mem.py"
CEILING = (
    1218  # lines; the parser, the dispatch and `_MOVED` (ADR 0042 shrinks it); it only goes down
)


def test_mem_py_stays_under_its_line_ceiling():
    lines = len(MEM_PY.read_text(encoding="utf-8").splitlines())
    assert lines <= CEILING, (
        f"mem.py grew to {lines} lines (ceiling {CEILING}): new code goes to a module, not mem.py"
    )
