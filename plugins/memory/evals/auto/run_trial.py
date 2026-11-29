#!/usr/bin/env python3
"""Unattended trial of `mem-auto run` (plan 2026-11-28-memory-seamless-stage-5, task 3c).

Question: does the real `mem-auto run` path, with the `integrate` and `split` phases, do what it promises on
disposable seeded stores: apply, stay inside what it may touch, undo byte for byte, survive a kill and honour its
budget? Each scenario builds a store under `target/mem-trials/` (the integration seed of `evals/integrate/` or the split
seed of `evals/split/`), runs `entry.auto` in a child process and grades the store and the status. Nothing outside
`target/` is read or written, and the owner's plugin option, store and state folder are never used.

The curator phase cannot run in isolation (it starts the agent `memory:memory-curator`, which needs the installed
plugin), so every run is a RETRY-ONLY run: the status file is pre-written with `retry` naming the phase under test
and the threshold is far above the new-record count, so `mem-auto` runs exactly the marked phases.

Usage: run_trial.py --scenario NAME [--scenario NAME ...] [--claude PATH] [--max-usd USD] [--run-budget USD]
       run_trial.py --self-check          (fake claude, no network, no cost)
Scenarios: integrate, split, interrupt, budget. One JSON line per scenario. Paid scenarios call the `claude` binary."""

from __future__ import annotations

import argparse
import hashlib
import importlib.util
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import time
from pathlib import Path
from typing import TYPE_CHECKING, NamedTuple

if TYPE_CHECKING:
    from types import ModuleType

HERE = Path(__file__).resolve().parent
EVALS = HERE.parent
ENGINE = EVALS.parent / "engine"
sys.path.insert(0, str(ENGINE))
sys.path.insert(0, str(EVALS))
import trial_env
from memory_cli.core import auto_state, jobs
from memory_cli.entry import auto, split_auto

SCENARIOS = ("integrate", "split", "interrupt", "budget")
OPTION = "CLAUDE_PLUGIN_OPTION_AUTO_CURATION"
THRESHOLD = 1_000_000  # far above the seeded record count: the run is retry-only
BUDGET_SCENARIO_USD = 0.002
# interrupt: the pause between the intent file and the apply, so the kill can land there
HOLD_APPLY_SECONDS = 2.0
# Paid split runs use a part a real editor can split: one generic sentence (n5) stays, five specific ones move. The
# split seed's own part is only the specific text, which a conservative editor cannot split without inventing a parent.
SPLIT_CLAIMS = [
    "Gradient-boosted trees were the strongest baseline in 42 of 50 tabular benchmarks.",
    "Training on 8 GPUs cut wall-clock time by 63% compared with a single GPU.",
    "Early stopping after 10 epochs without validation improvement prevented overfitting.",
    "Standardizing features raised logistic regression accuracy by 4 points.",
    "Model cards record the training data and its known limits.",
    "Every computing workload in this synthesis is bounded by data volume and compute time.",
]
_LINKS = [f"[n{i}](../knowledge/computing/n{i}.md)" for i in range(6)]
SPLIT_BODY = (
    f"{SPLIT_CLAIMS[5][:-1]} {_LINKS[5]}.\n\n"
    + " ".join(f"{c[:-1]} {_LINKS[i]}." for i, c in enumerate(SPLIT_CLAIMS[:5]))
    + "\n\nSources: "
    + ", ".join(_LINKS)
)
POLL_SECONDS = 0.01
RUN_TIMEOUT = 1800
DEFAULT_MAX_USD = 1.0
DEFAULT_RUN_BUDGET = 0.40
FAKE_COST_USD = 0.001
FAKE_OVER_BUDGET_USD = 1.0
HISTORY = (".split-history", ".split-recovery")
UNDO_RUN = re.compile(r"mem-integrate --undo (\S+)")
SPLIT_GROUP = re.compile(r"split: group ([0-9a-f]{32}); undo")


def load(name: str, path: Path) -> ModuleType:
    """A sibling trial script by path: both are called `run_trial.py`, so each gets its own module name."""
    spec = importlib.util.spec_from_file_location(name, path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


integrate_trial = load("auto_trial_integrate", EVALS / "integrate" / "run_trial.py")
split_trial = load("auto_trial_split", EVALS / "split" / "run_trial.py")

# The fake `claude`: integrate sessions are answered by the integrate trial's fake (from the seed labels); split
# sessions read the data inlined in the prompt (`## Input (data)`): the editor gets the split seed's texts, the
# checker approves the digest it is shown. `AUTO_FAKE_CHARGE` makes every session report that cost and answer nothing.
FAKE = """#!/usr/bin/env python3
import json, os, sys
cost = os.environ.get("AUTO_FAKE_CHARGE")
if cost:
    print(json.dumps({"type": "result", "is_error": False, "result": "none", "total_cost_usd": float(cost),
                      "modelUsage": {}}))
    sys.exit(0)
prompt = sys.argv[sys.argv.index("-p") + 1]
marker = "## Input (data)"
if marker not in prompt:
    os.execv(sys.executable, [sys.executable, os.environ["AUTO_FAKE_INTEGRATE"], *sys.argv[1:]])
data = json.loads(prompt.split(marker, 1)[1])
if "digest" in data:
    answer = {"digest": data["digest"], "verdict": "approve"}
else:
    answer = json.load(open(os.environ["AUTO_FAKE_SPLIT_SEED"]))
print(json.dumps({"type": "result", "is_error": False, "result": json.dumps(answer),
                  "total_cost_usd": PER_SESSION, "modelUsage": {}}))
""".replace("PER_SESSION", str(FAKE_COST_USD))


class Setup(NamedTuple):
    work: Path
    env: dict
    store: Path
    claude: str


class Ran(NamedTuple):
    status: dict
    log: str
    cost: float


# --- the child: the real `mem-auto run` ---------------------------------------------------------------------------


def child(argv: list[str]) -> int:
    """`mem-auto run` in this process: SPLIT_ENABLED as asked, the status pre-written with the phases to retry, and
    optionally a pause before `mem synthesis split --apply` (after the intent file is written)."""
    parser = argparse.ArgumentParser()
    parser.add_argument("--store", type=Path, required=True)
    parser.add_argument("--claude", required=True)
    parser.add_argument("--budget", required=True)
    parser.add_argument("--retry", default="")
    parser.add_argument("--split", action="store_true")
    parser.add_argument("--hold-apply", type=float, default=0.0)
    args = parser.parse_args(argv)
    auto.SPLIT_ENABLED = args.split
    if args.hold_apply:
        original = split_auto.Run.mem

        def held(self, *call):
            if call and call[0] == "--apply":
                time.sleep(args.hold_apply)
            return original(self, *call)

        split_auto.Run.mem = held
    if args.retry:
        auto.State(args.store).save_status(retry=args.retry.split(","))
    sys.argv = [
        "mem-auto",
        "run",
        "--store",
        str(args.store),
        "--budget",
        args.budget,
        "--threshold",
        str(THRESHOLD),
        "--claude",
        args.claude,
    ]
    return auto.main()


def child_cmd(setup: Setup, budget: float, retry: list[str], *, split: bool, hold: float = 0.0):
    cmd = [
        sys.executable,
        str(Path(__file__).resolve()),
        "_child",
        "--store",
        str(setup.store),
        "--claude",
        setup.claude,
        "--budget",
        f"{budget:.4f}",
    ]
    if retry:
        cmd += ["--retry", ",".join(retry)]
    if split:
        cmd.append("--split")
    if hold:
        cmd += ["--hold-apply", str(hold)]
    return cmd


def child_env(setup: Setup) -> dict:
    return {**setup.env, OPTION: "true"}  # the option reaches the child only


def auto_folder(setup: Setup) -> Path:
    return auto_state.auto_dir(Path(setup.env["MEM_DATA"]), setup.store)


def read_run(setup: Setup) -> Ran:
    status = jobs.read_json(auto_folder(setup) / jobs.STATUS_NAME)
    log_path = status.get("log")
    log = (
        Path(log_path).read_text(encoding="utf-8") if log_path and Path(log_path).is_file() else ""
    )
    return Ran(status, log, float(status.get("cost") or 0.0))


def run_auto(setup: Setup, budget: float, retry: list[str], **kwargs) -> Ran:
    """A whole run in a child; its status and log. A child that does not exit cleanly is an error."""
    found = subprocess.run(
        child_cmd(setup, budget, retry, **kwargs),
        cwd=ENGINE,
        env=child_env(setup),
        capture_output=True,
        text=True,
        check=False,
        timeout=RUN_TIMEOUT,
    )
    assert found.returncode == 0, f"mem-auto child: exit {found.returncode}: {found.stderr[-400:]}"
    return read_run(setup)


# --- setups ---------------------------------------------------------------------------------------------------------


def make_setup(
    prefix: str, claude: str | None, kind: str, fake: bool, over_budget: bool = False
) -> Setup:
    work = trial_env.work_dir(f"auto-{prefix}-")
    if kind == "integrate":
        env = trial_env.make_env(work)
        store = integrate_trial.build_store(work, env, integrate_trial.load_seed())
    else:
        store, env = (
            split_trial.build_store(work, False)
            if fake
            else split_trial.build_store(work, False, SPLIT_BODY, SPLIT_CLAIMS)
        )
    if fake:
        integrate_fake = work / "fake-integrate"
        integrate_fake.write_text(integrate_trial.FAKE, encoding="utf-8")
        split_seed = work / "split-seed.json"
        split_seed.write_text(json.dumps(split_trial.SEED), encoding="utf-8")
        fake_claude = work / "fake-claude"
        fake_claude.write_text(FAKE, encoding="utf-8")
        fake_claude.chmod(0o755)
        env |= {
            "FAKE_SEED": str(integrate_trial.SEED),
            "AUTO_FAKE_INTEGRATE": str(integrate_fake),
            "AUTO_FAKE_SPLIT_SEED": str(split_seed),
        }
        if over_budget:
            env["AUTO_FAKE_CHARGE"] = str(FAKE_OVER_BUDGET_USD)
        claude = str(fake_claude)
    assert claude, "no claude binary: pass --claude PATH or put `claude` on PATH"
    return Setup(work, env, store, claude)


# --- grading --------------------------------------------------------------------------------------------------------


def store_bytes(store: Path) -> dict[str, bytes]:
    """`file_bytes` without the empty lock file the integrate engine leaves in the store."""
    return {
        k: v
        for k, v in integrate_trial.file_bytes(store).items()
        if k != ".integrate-recovery/run.lock"
    }


def undone_ok(setup: Setup, run_id: str, before: dict[str, bytes]) -> bool:
    undone = integrate_trial._integrate(setup.env, setup.store, "--undo", run_id)
    return undone.returncode == 0 and not integrate_trial.undo_differences(
        before, store_bytes(setup.store)
    )


def outside_changes(before: dict[str, bytes], after: dict[str, bytes]) -> list[str]:
    """Files that changed and are neither a note nor a synthesis."""
    return [
        k
        for k in integrate_trial.undo_differences(before, after)
        if not (k.endswith(".md") and k.startswith(("knowledge/", "syntheses/")))
    ]


def integrate_scenario(setup: Setup, budget: float) -> tuple[dict, float]:
    seed = integrate_trial.load_seed()
    text_before = integrate_trial.snapshot(setup.store)
    bytes_before = store_bytes(setup.store)
    ran = run_auto(setup, budget, ["integrate"], split=False)
    graded = integrate_trial.grade(
        text_before, integrate_trial.snapshot(setup.store), seed, {"cost": ran.cost}
    )
    run_id = UNDO_RUN.search(ran.log)
    groups = len(re.findall(r"integrate: group ", ran.log))
    stray = outside_changes(bytes_before, store_bytes(setup.store))
    criteria = {
        "state_ok": ran.status.get("state") == "ok" and not ran.status.get("failure"),
        "groups_applied": groups,
        "wrong_attachments": len(graded["wrong_attachments"]) + len(graded["wrong_sentences"]),
        "files_outside": stray,
        "undo_byte_exact": bool(run_id) and undone_ok(setup, run_id.group(1), bytes_before),
    }
    ok = (
        criteria["state_ok"]
        and groups >= 1
        and not criteria["wrong_attachments"]
        and not stray
        and criteria["undo_byte_exact"]
    )
    return {"verdict": "pass" if ok else "fail", "criteria": criteria}, ran.cost


def check_output(setup: Setup) -> tuple[int, int]:
    found = subprocess.run(
        [str(trial_env.PLUGIN / "bin" / "mem"), "--root", str(setup.store), "check"],
        env=setup.env,
        capture_output=True,
        text=True,
        check=False,
    )
    return found.returncode, len((found.stdout + found.stderr).splitlines())


def split_state(setup: Setup) -> dict:
    """What a committed split leaves: the notes' `part_of` and the parent's pointer to the child and to the stay."""
    notes = setup.store / "knowledge" / "computing"
    part_of = {
        f"n{i}": split_trial.split_frontmatter((notes / f"n{i}.md").read_text())[0]["part_of"]
        for i in range(6)
    }
    parent = (setup.store / "syntheses" / "parent.md").read_text()
    return {
        "moved_to_child": all(part_of[f"n{i}"].startswith("ml#") for i in range(split_trial.MOVES)),
        "stayed": part_of["n5"] == "parent#part",
        "parent_pointer": "../knowledge/computing/n5.md" in parent and "(ml.md#" in parent,
    }


def applied_groups(setup: Setup) -> list[str]:
    """Group ids whose receipt says `applied`."""
    folder = setup.store / ".split-history"
    return sorted(
        p.stem
        for p in folder.glob("*.json")
        if json.loads(p.read_text(encoding="utf-8")).get("state") == "applied"
    )


def split_scenario(setup: Setup, budget: float) -> tuple[dict, float]:
    before = split_trial.snapshot(setup.store)
    check_before = check_output(setup)
    ran = run_auto(setup, budget, ["split"], split=True)
    declined = Path(setup.env["MEM_DATA"]) / "split" / split_auto_id(setup.store) / "declined.json"
    # a checker abstention is a decision; a proposal the preview refused is declined too but records a failure
    if declined.is_file() and not ran.status.get("failure"):
        return {
            "verdict": "abstained",
            "criteria": {
                "state_ok": ran.status.get("state") == "ok",
                "retry_cleared": "split" not in ran.status.get("retry", []),
            },
        }, ran.cost
    groups = SPLIT_GROUP.findall(ran.log)
    criteria: dict = {
        "state_ok": ran.status.get("state") == "ok" and not ran.status.get("failure"),
        "groups": len(groups),
    }
    if len(groups) == 1:
        criteria.update(split_state(setup))
        criteria["check_not_worse"] = check_output(setup) <= check_before
        split_trial.run(setup.store, setup.env, "synthesis", "split", "--undo", groups[0])
        criteria["undo_byte_exact"] = split_trial.snapshot(setup.store) == before
    ok = len(groups) == 1 and all(v is True for k, v in criteria.items() if k != "groups")
    return {"verdict": "pass" if ok else "fail", "criteria": criteria}, ran.cost


def interrupt_scenario(setup: Setup, budget: float) -> tuple[dict, float]:
    before = split_trial.snapshot(setup.store)
    intent = Path(setup.env["MEM_DATA"]) / "split" / split_auto_id(setup.store) / "intent.json"
    proc = subprocess.Popen(
        child_cmd(setup, budget, ["split"], split=True, hold=HOLD_APPLY_SECONDS),
        cwd=ENGINE,
        env=child_env(setup),
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        start_new_session=True,
    )
    reached = False
    deadline = time.monotonic() + RUN_TIMEOUT
    while proc.poll() is None and time.monotonic() < deadline:
        if intent.exists():
            reached = True
            os.killpg(proc.pid, signal.SIGKILL)  # the child and its sessions
            break
        time.sleep(POLL_SECONDS)
    proc.wait()
    first_cost = read_run(setup).cost
    if not reached:
        return {"verdict": "not reached", "criteria": {"intent_seen": False}}, first_cost
    second = run_auto(setup, budget, [], split=True)  # the kill left `retry: split` in the status
    applied = applied_groups(setup)
    pre_run = split_trial.snapshot(setup.store) == before
    criteria = {
        "intent_seen": True,
        "intent_left": intent.exists(),
        "store_is_pre_run": pre_run,
        "applied_groups": len(applied),
        "second_run_state_ok": second.status.get("state") == "ok",
    }
    ok = not criteria["intent_left"] and (
        (pre_run and not applied) or (len(applied) == 1 and check_output(setup)[0] == 0)
    )
    return {"verdict": "pass" if ok else "fail", "criteria": criteria}, first_cost + second.cost


def split_auto_id(store: Path) -> str:
    return hashlib.sha1(str(store.resolve()).encode()).hexdigest()[:12]


def budget_scenario(setup: Setup, budget: float) -> tuple[dict, float]:
    bytes_before = store_bytes(setup.store)
    ran = run_auto(setup, budget, ["integrate", "split"], split=True)
    retry = set(ran.status.get("retry") or [])
    criteria = {
        "no_apply": "integrate: group " not in ran.log and store_bytes(setup.store) == bytes_before,
        "visible": bool(ran.status.get("reason")) or "not started: budget" in ran.log,
        "retry_marks": sorted(retry),
    }
    ok = criteria["no_apply"] and criteria["visible"] and {"integrate", "split"} <= retry
    return {"verdict": "pass" if ok else "fail", "criteria": criteria}, ran.cost


RUNNERS = {
    "integrate": ("integrate", integrate_scenario, 1),
    "split": ("split", split_scenario, 1),
    "interrupt": ("split", interrupt_scenario, 2),
    "budget": ("integrate", budget_scenario, 1),
}


# --- the invocation ---------------------------------------------------------------------------------------------------


def guard_allows(spent: float, runs: int, budget: float, max_usd: float) -> bool:
    """Whether a scenario of `runs` runs at `budget` each still fits the cap given what was spent."""
    return spent + runs * budget <= max_usd + 1e-9


def scenario(name: str, args: argparse.Namespace, spent: float, fake: bool) -> tuple[dict, float]:
    kind, runner, runs = RUNNERS[name]
    budget = BUDGET_SCENARIO_USD if name == "budget" else args.run_budget
    if not guard_allows(spent, runs, budget, args.max_usd):
        return {
            "scenario": name,
            "verdict": "skipped: cost guard",
            "criteria": {"spent": spent, "needs": runs * budget, "max_usd": args.max_usd},
            "cost_usd": 0.0,
            "run_folder": None,
        }, 0.0
    setup = make_setup(name, args.claude, kind, fake, over_budget=fake and name == "budget")
    cost = 0.0
    try:
        graded, cost = runner(setup, budget)
    except Exception as exc:  # ruff: ignore[blind-except]
        # a harness or engine failure is a verdict, never a crash that hides the spend
        graded = {"verdict": "error", "criteria": {"error": f"{type(exc).__name__}: {exc}"[:300]}}
        cost = read_run(setup).cost
    row = {"scenario": name, **graded, "cost_usd": round(cost, 4), "run_folder": str(setup.work)}
    if graded["verdict"] == "pass" and not args.keep:
        trial_env.clean(setup.work)
        row["run_folder"] = f"{setup.work} (removed)"
    return row, cost


def run_scenarios(args: argparse.Namespace, fake: bool = False) -> list[dict]:
    rows, spent = [], 0.0
    for name in args.scenario:
        row, cost = scenario(name, args, spent, fake)
        spent += cost
        rows.append(row)
        print(json.dumps(row), flush=True)
    return rows


def self_check() -> int:
    """No model, no cost: every scenario against a fake `claude`; each must pass, and the cost guard must hold."""
    args = argparse.Namespace(
        scenario=list(SCENARIOS),
        claude=None,
        max_usd=DEFAULT_MAX_USD,
        run_budget=DEFAULT_RUN_BUDGET,
        keep=False,
    )
    rows = run_scenarios(args, fake=True)
    bad = [r for r in rows if r["verdict"] != "pass"]
    assert not bad, bad
    assert guard_allows(0.0, 2, DEFAULT_RUN_BUDGET, DEFAULT_MAX_USD)
    assert not guard_allows(0.7, 1, DEFAULT_RUN_BUDGET, DEFAULT_MAX_USD)
    capped = argparse.Namespace(**{**vars(args), "scenario": ["split"], "max_usd": 0.1})
    skipped, _ = scenario("split", capped, 0.0, True)
    assert skipped["verdict"] == "skipped: cost guard", skipped
    print("self-check passed")
    return 0


def main(argv: list[str]) -> int:
    if argv[:1] == ["_child"]:
        return child(argv[1:])
    parser = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    parser.add_argument("--scenario", action="append", choices=SCENARIOS, default=[])
    parser.add_argument(
        "--claude", default=shutil.which("claude"), help="the claude binary (paid runs)"
    )
    parser.add_argument(
        "--max-usd", type=float, default=DEFAULT_MAX_USD, help="cap for the whole invocation"
    )
    parser.add_argument(
        "--run-budget", type=float, default=DEFAULT_RUN_BUDGET, help="USD per mem-auto run"
    )
    parser.add_argument(
        "--keep", action="store_true", help="keep the run folder of a passing scenario"
    )
    parser.add_argument(
        "--self-check", action="store_true", help="no model: every scenario with a fake claude"
    )
    args = parser.parse_args(argv)
    if args.self_check:
        return self_check()
    if not args.scenario:
        parser.error("name at least one --scenario, or use --self-check")
    rows = run_scenarios(args)
    return (
        0 if all(r["verdict"] == "pass" for r in rows) else 1
    )  # abstained / not reached are inconclusive


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
