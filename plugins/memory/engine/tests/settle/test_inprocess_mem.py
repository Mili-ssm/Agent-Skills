"""`support.launch.inprocess_mem` answers as `pipeline.mem` does (the real `bin/mem` process), and leaves nothing behind."""

import os
from pathlib import Path

import mem
import pytest
from settle_world import needs_uv, seed, world
from support.launch import inprocess_mem
from synthesize.pipeline import (
    mem as process_mem,
)  # bound at import, before `world` swaps the module attribute

# `process_mem` is bound at import, before `world` swaps the module attribute
USAGE_ERROR = 2
__all__ = ["world"]  # re-exported: pytest finds the fixture in this module by its name


@pytest.mark.slow
@needs_uv
@pytest.mark.parametrize(
    "args", [("settle", "pending", "--json"), ("settle", "due", "--minutes", "0")]
)
def test_it_matches_a_real_mem_process_on_a_read_only_command(world, args):
    seed(world)
    env = dict(os.environ)
    real = process_mem(world.store, env, *args)
    fast = inprocess_mem(world.store, env, *args)
    assert (fast.returncode, fast.stdout, fast.stderr) == (
        real.returncode,
        real.stdout,
        real.stderr,
    )
    assert fast.stdout or fast.returncode  # the pair is not trivially equal because both are empty


def test_the_environment_and_folder_come_back_after_an_error(world, monkeypatch):
    def boom(_argv):
        raise RuntimeError

    monkeypatch.setattr(mem, "main", boom)
    before, cwd = dict(os.environ), Path.cwd()
    with pytest.raises(RuntimeError):
        inprocess_mem(world.store, {"ONLY": "this"}, "show")
    assert dict(os.environ) == before and Path.cwd() == cwd


def test_a_system_exit_is_the_return_code(world, monkeypatch):
    monkeypatch.setattr(mem, "main", lambda _argv: (_ for _ in ()).throw(SystemExit(USAGE_ERROR)))
    assert inprocess_mem(world.store, {}, "show").returncode == USAGE_ERROR
