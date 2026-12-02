# Branches to dev and small fixes before the next release

Status: done · 2026-11-29 (pull requests #262, #263, #264 merged to `dev` on 2026-11-29) · Date: 2026-11-29

Owner rulings (2026-11-29): push the branches and open pull requests against `dev`; the owner merges them. Keep `stash/reword-grouping` and `idea/memory-reminders`. Review and include the uncommitted plan-progress fix in `.claude/worktrees/plan-progress-replay`. Small fixes chosen: `memory-status-checker` wording, D9 orphan spec, pre-push on branch deletes, `playwright` in the basedpyright hook. Left out: shortening `tool-fold/README.md` (bullets up to ~5,600 characters: a docs rewrite, not a small fix).

- [x] PR 1: `feat/test-reorg` → `dev`. Check: pre-push hooks pass, PR open (#262; the hook's Ruff found 16 stale suppressions, fixed in `24a7b3ac`).
- [x] Small fixes on `feat/memories-listing`. Check: each fix verified, `validate.py` passes, reviewed (2 hook findings fixed: empty stdin and a last line without newline).
- [x] PR 2: `feat/memories-listing` → `dev` (merge after PR 1). Check: pre-push hooks pass, PR open (#264).
- [x] PR 3: plan-progress fix on `fix/plan-progress-fences` from `dev`. Check: `claude plugin test plugins/plan-progress` 13/13, reviewed (4 medium findings fixed), PR open (#263).
- [x] Local cleanup: deleted merged `feat/test-practices` (local and remote) and `fix/plan-progress-replay`, fast-forwarded local `main`. Check: `git branch -vv`.
