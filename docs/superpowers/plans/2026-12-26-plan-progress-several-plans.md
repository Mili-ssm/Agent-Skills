# plan-progress 0.4.0 Implementation Plan

Status: waiting (released in plan-progress 0.4.0, 2026-12-26; the owner still looks at the card in VS Code)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The card shows every plan at work, a tree of the agents on each task, and the ticks subagents make in their worktrees.

**Architecture:** Pure modules decide (`active.ts` who is on what, new `layout.ts` which lines fit, new `copies.ts` adding up ticks); `agents.ts` and `focus.ts` are the only writers of their state; `register.tsx` reads, decides and draws.

**Tech Stack:** Claude Code mod hooks (TSX), `claude plugin test`.

**Spec:** `docs/superpowers/specs/2026-12-26-plan-progress-several-plans-design.md`

## Global Constraints

- All paths below are under `plugins/plan-progress/`. No new dependency, no new model call.
- Bump the `shape` tag of an atom whose stored type changes (`links-2` → `links-3`, `focus-1` → `focus-2`).
- The engine follows `$` past an import only into a function declaration, and reads an atom only in the file that declares it.
- A hook never throws and never blocks a spawn or a tool call: failures go to `$.ui.log(…, { to: 'debug' })`.
- Labels in English; terminal rows as in the spec's sketch. With one agent per task and one plan, the card is what 0.3.1 draws.
- Checks: `claude plugin test plugins/plan-progress`, `claude plugin validate plugins/plan-progress`, `tsc -p plugins/plan-progress`.
- Each task updates the README section its behavior belongs to and adds lines for users under `## [Unreleased]` in `CHANGELOG.md`.

- `skeptical-reviewer` draws `⌕`: the icon table gains it here and in `tool-fold` stays as it is (`◇`).

## Review Focus

- Two agents on a task whose boxes are all ticked: both stay on it, none counts as unidentified (Task 1).
- A launch description that is empty or only `Task 6g`: the branch shows the type alone, without `›` (Task 2).
- Three plans, each with several tasks and agents: at most 6 task and branch lines, no agent uncounted (Task 2 and 3).
- A worktree removed after its agent ticked, before any merge: its ticks go, nothing fails (Task 4).
- Steps with the same text in one task: one tick in a copy ticks one box (Task 4).

---

### Task 1: Agents stay on a ticked-off task

**Files:** Modify `types/index.d.ts`, `hooks/active.ts`, `hooks/agents.ts`, `hooks/files.ts`, `hooks/register.tsx`; tests `tests/active.test.tsx`, `tests/follow.test.tsx`, `tests/links.test.tsx`.

**Interfaces:** Produces
- `AgentLink` gains `kind?: string` (the spawn's `subagentType`) and `work?: string` (its description), set when the link is made and on a respawn.
- `type Crew = { kind?: string; work?: string; isLive: boolean }`, and `ActiveTask = { task: PlanTask; step?: string; agents: number; crew: Crew[] }`: `agents` counts live ones; `crew` holds live ones in link order, then the ended ones, latest first. Only tasks with a live agent come from links.
- `linkedTask` prefers an unfinished task as today, else returns the finished one with that title.

- [x] **Step 1: Failing tests.** `active.test.tsx`: a live link to a finished task gives that task with `agents: 1` and no `step`; an ended and a live link on one task give `agents: 1` and `crew` live first; only ended links leave the fallback task. `follow.test.tsx`: change `an agent still running after its task was ticked off is counted` to expect `['▶ 8 2/2']` in both variants; add: a spawn naming `Task 8` when 8 is ticked off shows `▶ 8 2/2`; the same when every task of `smooth.md` is ticked; the toast `✓ Task 8 (1/2)` is absent while `a1` is live and given once after its turn completes, and never given when the box is unticked before that; with the shown plan finished, or no plan at all, a spawn `tidy up` still keeps a link and shows `▷ 1 agent at work, task not identified` once an unfinished plan is shown; a brief naming a finished plan and then an unfinished one, both with a Task 2, links to the unfinished. `links.test.tsx`, two tests change on purpose: `a named task shows before Haiku answers and stays on none; a finished one makes no link` (the review of Task 1 now gives `▶ 1 2/2` or its count in that fixture, no Haiku request) and `without an unfinished plan a spawn makes no link` (no Haiku request; the agents keep links, so the last rows are those of `6c`'s agent or of the unidentified ones). No other expectation of an existing test changes: stop and report if one must.
- [x] **Step 2: Run them; the new ones fail.**
- [x] **Step 3: Implement.** `readAssignment` accepts a finished plan only as the spawn's own plan, only when `taskOf` finds its task and no unfinished own plan is readable; `identify` links a named finished task, never removes a live agent's link (it becomes unidentified) and asks Haiku only when it has unticked steps, as now. Held toasts live in a module-level map in `register.tsx`, like `asked`; `show` gives those whose task is still done and has no live link.
- [x] **Step 4: All checks pass.**
- [x] **Step 5: Commit** `feat(plan-progress): keep agents on a task whose boxes are all ticked`.

### Task 2: The tree and the lines that fit

**Files:** Create `hooks/layout.ts`, `tests/layout.test.tsx`; modify `hooks/active.ts` (move `splitActive` and `MAX_LINES` to `layout.ts`), `hooks/card.tsx`, `hooks/register.tsx`; tests `tests/card.test.tsx`, `tests/follow.test.tsx`.

**Interfaces:** Consumes `ActiveTask.crew`. Produces
- `type TaskRow = { entry: ActiveTask; branches: Crew[]; isCollapsed: boolean }` (`isCollapsed`: several live agents, not opened) and `type BlockRows = { own: TaskRow[]; rest: ActiveTask[] }`.
- `layoutBlocks(blocks: readonly (readonly ActiveTask[])[], budget = 6): BlockRows[]`, by the spec's Height row.
- `branchText(crew: Crew): { kind: string; work: string }`: type without `plugin:` prefix (`agent` when unknown); the description without a leading `Task <id>` and its `:`/`-`/`—`.
- `activeLines` takes `BlockRows` instead of `ActiveTask[]`; `ActiveLine['kind']` gains `'branch'`.

- [x] **Step 1: Failing tests.** `layout.test.tsx`: one task with 1 live → no branches; 2 live → 2 branches; 1 live + 3 ended → the 2 latest ended in time order, then the live one; 4 tasks, one with 3 live → not opened, `isCollapsed`; 3 tasks with 3, 2 and 1 live → the first opens (3 lines left of 6), the second collapsed; 2 live + 2 ended with room for 3 branches → 2 live and 1 ended; two blocks with 5 tasks each → 3 lines each, the last being the rest; 1 live + 1 ended with one line left → closed, not collapsed; a tree of 4 that does not fit is skipped and one of 2 opens; for a few mixed inputs, lines used ≤ 6. `card.test.tsx`: rows `▶ 6a Tents 1/3`, `  ├ ✓ …` dimmed, `  └ ✎ implementer › fishing hut`; `▶ 6a Tents 1/3 ×3 › phrase` when collapsed; a branch without description has no `›`. `follow.test.tsx`: implementer ends, reviewer is spawned on the same task → tree with `✓ implementer`; after the reviewer ends, no branches.
- [x] **Step 2: Run them; they fail.**
- [x] **Step 3: Implement.** The icon table is a copy of `AGENT_ICONS` in `plugins/tool-fold/hooks/cards.tsx` (mods cannot import each other; say so in its comment). An ended branch shows `✓` instead of its icon. The last branch of a task takes `└`. The whole branch line is cut at its end, never wrapped.
- [x] **Step 4: All checks pass.**
- [x] **Step 5: Commit** `feat(plan-progress): show the agents that share a task as a tree`.

### Task 3: A block for every plan at work

**Files:** Modify `types/index.d.ts`, `hooks/shown.ts`, `hooks/active.ts`, `hooks/card.tsx`, `hooks/register.tsx`; tests `tests/follow.test.tsx`, `tests/card.test.tsx`.

**Interfaces:** Consumes `layoutBlocks`. Produces
- One atom `plans: Shaped<{ shown: Plan | null; others: Plan[] }>` replaces `plan`, so both change in one write; `others` holds the other plans with a live link, latest link first, at most 2. Ticked and finished tasks are found by plan name across all blocks, before and after.
- In `shown.ts`: `copyPaths(focus: Focus, path: string): string[]` (the edited copy, else `path`, then the session folder's copies), used by `workPaths` too; `otherPaths(shown: string, links: readonly AgentLink[]): string[]`, one path per plan, latest link first.
- `agentsAside(plans: readonly Plan[], links)`: `others` counts agents of plans without a block; `unidentified` those without a task in their block's plan or without a plan.

- [x] **Step 1: Failing tests** in `follow.test.tsx`: agents on `Task 6a` of camp and `Task 8` of smooth → both titles, rows `['▶ 6a 1/3', '▶ 8 0/2']`; the second block goes when its agent ends; four plans at work → 3 blocks and `+1 agent on other plans: <title>`; a pinned plan without agents comes first with `▷ next: …`, then the plan at work; the AgeOfWars case (briefs in `/w/work/briefs/`, two agents on camp, one on smooth, one unknown) → every agent in one place, last row `+1 agent, task not identified`; an edit of the second plan's file updates its block; the last agent of the second plan ends right after its task was ticked off → the toast is given though the block goes; a plan whose only agent is unidentified shows no `▷ next:` while another block has lines; the terminal card draws no blank row between blocks. Update the rows of the existing tests that expected `on other plans` for a plan that now has a block.
- [x] **Step 2: Run them; they fail.**
- [x] **Step 3: Implement.** `show` publishes the shown plan and the others under the same `refreshRevision` guard; toasts, held toasts and phrases cover every block; `askPhrases` lays the blocks out as the card does and asks nothing for a task whose tree is open, because its phrase is not drawn. Blocks are stacked with `gap={1}` where `Svg` exists, else none; the `+N` lines come once, after the last block. `▷ N agents at work, task not identified` stays for when no agent has a line in any block.
- [x] **Step 4: All checks pass.**
- [x] **Step 5: Commit** `feat(plan-progress): show every plan that agents are working on`.

### Task 4: Ticks from worktrees

**Files:** Create `hooks/copies.ts`, `tests/copies.test.tsx`; modify `types/index.d.ts`, `hooks/focus.ts`, `hooks/register.tsx`, repository `PRIVACY.md`; tests `tests/follow.test.tsx`.

**Interfaces:** Produces
- `Focus` gains `worked: string[]`: plan copies subagents changed, latest last, at most 20.
- `focus.ts`: `noteWorked($, path): Promise<void>`, `forgetWorked($, path): Promise<void>` (all copies of that plan).
- `files.ts`: `readPlanText($, path)`: reads a plan path against the session's own folder, kept from `session.start` and the main conversation's hooks; every read behind `show` goes through it, `newestPlan`'s `fs.list` too.
- `copies.ts`: `withTicks(plan: Plan, copies: readonly Plan[]): Plan` (recomputes `done`; returns `plan` itself when nothing is added) and `hasUnticked(before: Plan, after: Plan): boolean`.

- [x] **Step 1: Failing tests.** `copies.test.tsx`: two copies with different ticks add up; a step missing from the plan is ignored; two steps with one text and one tick in the copy → one box; a repeated task title pairs by order; a ticked parent of a task list counts; `hasUnticked`. `follow.test.tsx`: a subagent's `cd /w/tree && sed -i … docs/plans/camp.md` that ticks 6c shows `6c 1/2` and does not move the focus; with a second worktree ticking 6a both show; deleting the file takes its ticks away at the next refresh; the main conversation unticking a box of the plan leaves it unticked while the worktree copy still has it ticked; so does unticking it in the worktree's copy; a subagent call that began before the untick and ends after it does not mark its copy again; `lastTicked` does not move on a subagent's tick. The harness's `session.cwd` and relative `fs` paths answer the folder of the agent whose call runs: an agent in `/w/iso` ticks `docs/plans/camp.md` by relative path (`Bash` and `Edit`) → its ticks show, and the card still reads `/s`'s copy.
- [x] **Step 2: Run them; they fail.**
- [x] **Step 3: Implement.** `beforeEdit` and `noteEdits` run for subagent calls too, with the agent id deciding between `focusEdited` and `noteWorked` (absolute path; nothing when the copies were forgotten since its `beforeEdit`). `hasUnticked` compares only boxes present in both texts. `lastTicked` comes from the plan before `withTicks`. `readShown` and the others' reads apply `withTicks` with the readable copies of that plan other than the one read. PRIVACY.md: the plan files named in subagents' calls are read as well, and the paths of the copies they changed are kept.
- [x] **Step 4: All checks pass.**
- [x] **Step 5: Commit** `feat(plan-progress): count the boxes subagents tick in their worktrees`.

### Task 5: Release 0.4.0

- [x] **Step 1:** README read against the code as a whole; narrow closing reviews.
- [x] **Step 2:** (done 2026-12-26, terminal, 2.1.358) Real session: two plans, three agents, one in an isolated worktree that ticks a box. Agents on the card equal those of `$.agent.list()`, and the tick shows. Otherwise no release.
- [x] **Step 3:** Version 0.4.0 and changelog heading; pull request to `dev`, release branch to `main` (GitHub deletes merged branches: never `dev` as head), tag, GitHub release, `dev` fast-forward, local update.
