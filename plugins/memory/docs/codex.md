# Codex specifics

What runs on Codex and what does not, and the experimental Codex runner for background passes (ADR 0036, 0038). The install steps are in the [README](../README.md#codex). Back to the [overview](../README.md).

## What runs on Codex

| Feature | On Codex |
|---|---|
| Session index, subagent line | `SessionStart`, `SubagentStart` hooks |
| Capture at session end and before compaction, store history commit | `SessionEnd` and `PreCompact` hooks; capture reads Codex session files and runs its model pass on Claude (needs `claude` installed); the session start sweep also captures sessions Codex closed without `SessionEnd` |
| Plugin options | one file per option ([Configuration](../README.md#configuration)) |
| `memory-*` subagents | roles in `~/.codex/agents/` ([install step 5](../README.md#codex)) |
| Background passes on Codex models | settle and corroborate, experimental ([below](#background-passes-on-codex-models)) |

Codex runs no `session-start-sync` and no `session-env` hook (`hooks/codex.json` registers neither). So there is no store history commit or sync with a remote at session start (the commits at session end and before compaction still run), no first-run init of the default store (run `mem init` once), and no settle trigger from shell writes (the variables that `session-env` hands to shell commands never exist; settle runs only when you start it). The Codex offload text names the installed `memory-*` roles, never `memory:memory-*` or `SendMessage` (`tests/hooks/test_offload_hook.py`).

Not on Codex: the compaction handoff (Codex shows nothing a compaction hook prints to the model); the settle trigger after a store write in a shell command (Codex passes no hook variables to commands); a pass started from inside a Codex session with `--runner codex` (the sandbox has no network: it fails and records why).

## Background passes on Codex models

Experimental (ADR 0037).

The passes the engine starts run on Claude by default. Two may run on Codex models instead: **settle** and **corroborate** (sessions that only read a file and write a verdict). Choose per call with `--runner claude|codex`, or set a default: `MEM_RUNNER`, the file `~/.config/agent-memory/runner` (one word), or the plugin option `runner`, in that order of precedence. Integrate, synthesis, the `mem-auto` curator, research and capture always run on Claude: a `codex` default is ignored there with a one-line note, and an explicit `--runner codex` exits 2, because `codex exec` cannot take the shell away from a session (and integrate placed 0 of 17 new sentences on Codex in the trial).

How a Codex session runs: `codex exec` found at run time (`MEM_CODEX`, `PATH`, else the newest VS Code extension binary), with `HOME` and `XDG_*` in the run folder, a private `CODEX_HOME` holding only a link to your `auth.json` (a token Codex refreshes there is copied back; the folder is removed after the run), `--ignore-user-config` and hooks disabled, so your `AGENTS.md`, plugins and this plugin's hooks stay out. Budgets are tokens, not money: `MEM_CODEX_TOKENS` per run (default 500000; Codex's own prompt costs about 44k input tokens per call).

Trial, 2026-11-27 (seeded store copy, `evals/settle/run_trial.py`): settle on Codex, with a Codex-only rule that a merge must lose nothing, gave 0 wrong actions of 40 in 3 runs (median 16 of 20 should-act pairs acted on; Claude 18 in its one run with the shared brief); without that rule it merged one pair wrongly in both runs without it (first trial and diagnosis). Corroborate on Codex, after a Codex-only brief fix (ADR 0038 Review): on a 4-lesson copy it grouped the 2 paraphrases and its verifier then refused that group as not faithful (the claim generalized a detail), so nothing was applied (~92k tokens); one live run, so treat it as unmeasured. Numbers: [runner plan](../../../docs/superpowers/plans/done/2026-11-27-memory-runner.md).
