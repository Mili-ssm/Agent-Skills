# Codex offload hook for agent-skills

Status: in progress · pre-mortem done 2026-12-17 (amendments A1–A8 applied below) · Branch `feat/codex-offload-hook` · Worktree `/home/mili/.cache/agent-skills-codexhook`

## Goal

The Codex port of `agent-skills` can print its offload table from a `SessionStart` hook, so a Codex user (the owner first) may delete the pasted table from `~/.codex/AGENTS.md` (about 5.8 KB of a 36 KB file) without losing it in the main conversation. Subagent threads then stop loading it.

Model: the `memory` plugin's Codex hook (`plugins/memory/hooks/codex.json`, `offload-policy.sh`, `codex-options.sh`; ADR 0036, 0038). ADR 0032 says the ports have no hook parity: this plan amends it for Codex only.

## Decisions

| # | Decision | Reason |
|---|---|---|
| D1 | On by default: silent only when the first line of `${XDG_CONFIG_HOME:-$HOME/.config}/agent-skills/offload_policy` is `false` after stripping whitespace (owner, 2026-12-17; the first draft was opt-in) | A user who pastes nothing gets the table once the hook is trusted; the owner tells current users, who have it pasted |
| D2 | No pasted-copy check: the option alone decides (owner, 2026-12-17; reverses the first draft) | The hook is opt-in, so whoever turns it on deletes the paste; the check was partial (project `AGENTS.md`, CRLF), added edge cases, and let a stale paste silence the plugin's current table. Cost: option on with the paste left in loads the table twice |
| D3 | Always exit 0 and print nothing on any failure | A failing hook disturbs every session (ADR 0032) |
| D4 | Hand-written Codex sources live in `scripts/portkit/codex_hooks/` (`codex.json`, `offload-policy.sh`); `scripts/portkit/codex.py` copies them to `ports/codex/agent-skills/hooks/` and writes `hooks/offload-policy.md` there from the Codex policy text, the way `plugins/agent-skills/hooks/offload-policy.md` is derived for Claude | The script differs from Claude's (option file, `AGENTS.md`); target-specific sources sit beside their generator and stay out of the Claude plugin |
| D5 | The generated Codex manifest gains `"hooks": "./hooks/codex.json"`; `_check_codex_manifest` accepts exactly that fourth key | ADR 0036: the field selects the hooks file |
| D6 | `codex.json` gives `"commandWindows": "exit 0"` (valid in cmd and PowerShell) | No batch twin of the script (YAGNI); Windows users keep pasting, and the hook must never fail there |
| D7 | New ADR 0068, `Amends 0032` (0067 is taken by pull request #379) | A flipped consequence needs a record |

## Tasks

- [x] 0 Spike (2026-12-17): plugin `SessionStart` output reaches the model on codex-cli 0.177.1. Evidence: the rollout of a `codex exec` run holds the memory plugin's hook text as a developer message of about 5.4 KB. `codex debug prompt-input` does not run hooks: never use it to test delivery.
- [x] 1 Hook sources and their tests. `scripts/portkit/codex_hooks/offload-policy.sh` and `codex.json` (event `SessionStart`, no matcher, timeout 5, `${PLUGIN_ROOT}`, D6). Tests beside `scripts/tests/test_offload_hook.py`, run against the source script with a fake `HOME`/`XDG_CONFIG_HOME`/`CODEX_HOME`: silent when the option file is absent, empty or not `true`; on with `true` followed by spaces or CRLF; prints even when `AGENTS.md` has the heading (D2); prints the policy file byte for byte when on; exit 0 and silent when the policy file is missing or `HOME` is unset. Check: `uv run --with pytest pytest scripts/tests -q`.
- [x] 2 Port generation. `scripts/portkit/codex.py` (and `generate.py` only if needed) writes the three hook files, the manifest key (D5) and the executable bit on the script; `port.py --check` proves them current; tests pin the file list, the manifest and that `hooks/offload-policy.md` has no generated-by banner and equals the Codex policy text the paste uses byte for byte; `test_port_tamper.py` gains drift cases for the copied script (content and executable bit) and `codex.json`; `validate.py` needed no change: it runs `port.py --check`, which covers the new files. Run `python3 scripts/port.py`. Check: `python3 scripts/validate.py`, `claude plugin validate .`, `uv run --with pytest pytest scripts/tests -q`, `pre-commit run --hook-stage pre-push --from-ref origin/dev --to-ref HEAD`.
- [x] 3 Docs. ADR 0068 (Context, Decision, Alternatives, Consequences, Revisit if; kill criterion: a Codex session with the option on and no pasted copy lacks the table, or the text arrives truncated); Status line of ADR 0032 gains `Amended by 0068`; `docs/platform-parity.md` row; README Codex install section (how to turn it on, that Codex skips an untrusted hook silently and every `codex.json` change needs trusting again, Windows limit); the ADR's kill criterion includes a VS Code extension session without the table; `plugins/agent-skills/CHANGELOG.md` under Unreleased; `docs/ports.md` if it lists port files. Check: `python3 scripts/validate.py`.
- [x] 4a2 Repeat 4a for the default-on script: 1 with no option file and no paste, 0 with `false`. Result 2026-12-17: 1 (developer message, whole) and 0. `codex exec` needs `</dev/null`, or it waits on standard input.
- [x] 4a Scratch check (run with the opt-in draft) (main conversation): a scratch `CODEX_HOME` outside `/tmp` with `auth.json` symlinked and the built port installed from a local marketplace; run `codex exec --json --dangerously-bypass-hook-trust "say ok"` and count the heading in the new rollout: 1 with the option on and no paste, 2 with the option on and the paste, 0 with the option off; the last table row is present (no truncation). Result 2026-12-17 (codex-cli 0.177.1, scratch home `~/.cache/codexhook-probe/`): 1, 2 and 0; the table arrived whole (5,766 of 5,767 bytes, the trailing newline) as a developer message. Not covered: the trust flow without the bypass flag.
- [ ] 4b Real home, only after the release reaches the installed plugin (`codex plugin marketplace upgrade`): trust the hook (`codex --no-daemon`, `/hooks`), confirm its `trusted_hash` entry in `~/.codex/config.toml`, turn the option on, and confirm the hook text in a real session's rollout while the paste is still there (count 2). Then remove the `@@OFFLOAD@@` line from `~/.codex/AGENTS.template.md`, reassemble, assert every remaining marker occurs once, the heading count in `AGENTS.md` is 0, and a new session's rollout holds the heading once. Backup: `~/.claude/backups/instructions-2026-12-17-pre-condense/`. Kill: any session without the heading restores the backup.

## Unknowns

- Codex hook output size cap: undocumented; 5.4 KB arrived whole in the spike, the table is about 5.8 KB. Task 4a checks the last row.
- Whether hooks run in the Codex VS Code extension (ADR 0036 leaves it open). Task 4 runs the CLI binary the extension ships; a session in the extension is the owner's check.
- Adding `hooks/codex.json` makes Codex ask to trust the plugin's hooks once (ADR 0038).
