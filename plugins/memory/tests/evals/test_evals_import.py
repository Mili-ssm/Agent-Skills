"""Every eval harness imports against the published `memory-cli` the run installs: a harness that reads a name that
moved out of the package fails here, not in a trial run."""

import importlib
import importlib.util
import sys
from pathlib import Path

import pytest
from support.paths import PLUGIN

ROOT = PLUGIN
EVALS = sorted(p for p in (ROOT / "evals").rglob("*.py") if "results" not in p.parts)


@pytest.mark.parametrize("script", EVALS, ids=lambda p: str(p.relative_to(ROOT)))
def test_eval_harness_imports(script: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    name = "eval_smoke_" + "_".join(script.relative_to(ROOT).with_suffix("").parts)
    spec = importlib.util.spec_from_file_location(name, script)
    assert spec is not None
    assert spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    monkeypatch.setitem(sys.modules, name, module)
    spec.loader.exec_module(module)


def test_evals_resolve_the_plugin_of_this_repository_not_the_recorded_one(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """A state record naming another plugin (the installed cache) must not decide which skills the trials load."""
    other = tmp_path / "installed-plugin"
    (other / "hooks").mkdir(parents=True)
    (tmp_path / "mem-data").mkdir()
    (tmp_path / "mem-data" / "plugin-root").write_text(f"{other}\n", encoding="utf-8")
    monkeypatch.setenv("MEM_DATA", str(tmp_path / "mem-data"))
    monkeypatch.setenv(
        "MEM_PLUGIN_ROOT", ""
    )  # records the unset state: the import below sets it for real
    monkeypatch.delenv("MEM_PLUGIN_ROOT")
    for name in [
        n for n in sys.modules if n == "trial_env" or n.startswith("memory_cli.synthesize")
    ]:
        monkeypatch.delitem(sys.modules, name)
    monkeypatch.syspath_prepend(str(ROOT / "evals"))
    importlib.import_module(
        "trial_env"
    )  # sets MEM_PLUGIN_ROOT before the package reads its plugin folder
    resources = importlib.import_module("memory_cli.core.resources")
    pipeline = importlib.import_module("memory_cli.synthesize.pipeline")

    assert resources.plugin_root() == ROOT
    assert pipeline.PLUGIN == ROOT
