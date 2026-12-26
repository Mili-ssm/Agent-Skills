// What a spawn's texts name (its brief, its plans, its task), and so which plans its work can belong to. Pure.
import type { Plan, PlanTask } from '../types'
import { namedTask } from './links'

export type Spawn = { description: string; prompt: string }

/** Characters of a prompt read as its opening, of a brief that are read, searched for the task and sent. */
const OPENING_CHARS = 300
const BRIEF_CHARS = 2000
const BRIEF_TASK_CHARS = 300
const BRIEF_SENT_CHARS = 600
/** Plan files named late in a prompt that are candidates, beside the plan shown. */
export const MAX_LATE_PLANS = 2

// A path ending in `.md`, and one of a file in a plan folder: each of `PLAN_DIRS` ends in `plans/`.
const MD_PATH = /[^\s'"`()<>[\]{}=:,;|&]+\.md(?![\w-])/g
const PLAN_PATH = /(?:[^\s'"`()<>[\]{}=:,;|&]*\/)?(?<![\w-])plans\/[^\s/'"`()<>[\]{}=:,;|&]+\.md(?![\w-])/g

/** The plan files a text names, as written, with where each starts. A `~` path is skipped: there is no home folder. */
export function planPaths(text: string): { path: string; index: number }[] {
  return [...text.matchAll(PLAN_PATH)].map(match => ({ path: match[0], index: match.index })).filter(ref => !ref.path.startsWith('~'))
}

// A brief by its file name or by its folder: `task-1-brief.md`, `briefs/task-1.md`.
const BRIEF_PATH = /brief[^/]*$|(?:^|\/)briefs?\/[^/]+$/i

/** The first `.md` path of a prompt whose name or folder says brief, else the first one under `.superpowers/`. */
export function briefPath(prompt: string): string | undefined {
  const paths = [...prompt.matchAll(MD_PATH)].map(match => match[0]).filter(path => !path.startsWith('~'))
  // The named one first: a prompt may also give the path of a report, not yet written, under `.superpowers/`.
  return paths.find(path => BRIEF_PATH.test(path)) ?? paths.find(path => path.includes('.superpowers/'))
}

/** Where a plan the spawn names may be: as written, then, a relative one, in the worktree of the brief. */
export function pathsOf(named: string, brief: string | undefined): string[] {
  const at = brief?.indexOf('/.superpowers/') ?? -1
  return named.startsWith('/') || at < 0 ? [named] : [named, `${brief?.slice(0, at)}/${named}`]
}

/** The texts of a spawn by how much they say about its work, the brief being the text of the file the prompt names. */
export function sourcesOf(spawn: Spawn, brief: string) {
  const text = `${spawn.description}\n${spawn.prompt}`
  const length = spawn.description.length + 1 + OPENING_CHARS
  const head = brief.slice(0, BRIEF_CHARS)
  const paths = planPaths(text)
  return {
    opening: text.slice(0, length),
    briefHead: head.slice(0, BRIEF_TASK_CHARS),
    /** Plans that are the agent's own when readable, in order. */
    own: [...paths.filter(ref => ref.index < length), ...planPaths(head)].map(ref => ref.path),
    /** Plans that may be context only: candidates when none is its own. */
    late: paths.filter(ref => ref.index >= length).map(ref => ref.path),
    /** What Haiku reads as the assignment. */
    sent: `${text.slice(0, length)}${head === '' ? '' : `\n${head.slice(0, BRIEF_SENT_CHARS)}`}`,
  }
}

/** The task the opening names, else the one the brief's start names, when the plan has it. */
export function taskOf(plan: Plan, sources: { opening: string; briefHead: string }): PlanTask | undefined {
  return namedTask(plan, sources.opening) ?? namedTask(plan, sources.briefHead)
}
