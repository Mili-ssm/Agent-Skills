"""The shipped `mem-auto` runs the split phase (enabled after the stage 5 paid trial); other test files turn it off."""

import importlib

NO_STORE = 2  # the exit code of a command run without a store


def test_split_phase_is_on_by_default():
    auto = importlib.import_module("entry.auto")
    assert auto.SPLIT_ENABLED is True
    assert auto.active_phases()[-1].name == auto.SPLIT


def test_main_takes_its_arguments_from_argv(tmp_path, capsys):
    auto = importlib.import_module("entry.auto")
    assert auto.main(["status", "--store", str(tmp_path / "none")]) == NO_STORE
    assert f"mem-auto: no store at {tmp_path / 'none'}" in capsys.readouterr().err
