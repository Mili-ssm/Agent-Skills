// Which plan files a tool call may change. Pure.
import { planPaths } from './assign'
import { isPlanPath } from './plan'

/** Files compared around one call, so a long command stays a few reads. */
const MAX_FILES = 8

// The target of a `cd` that starts a command: quoted or bare.
const CD = /(?:^|[;&|(\n])\s*cd\s+(?:--\s+)?(?:"([^"]+)"|'([^']+)'|([^\s;&|)]+))/g

/** A path as written from the session's folder: without `./` or the folder itself, so one file has one name. */
export function localPath(cwd: string, path: string): string {
  const folder = cwd.endsWith('/') ? cwd : `${cwd}/`
  const plain = path.replace(/^(?:\.\/)+/, '')
  return cwd !== '' && plain.startsWith(folder) ? plain.slice(folder.length) : plain
}

/** The path in `folder`, absolute when that is; an absolute path, or one without a folder, stays. */
export function absolutePath(folder: string, path: string): string {
  const plain = localPath('', path)
  return folder === '' || plain.startsWith('/') ? plain : `${folder.replace(/\/+$/, '')}/${plain}`
}

/**
 * The plan files a call names: the file of `Edit` or `Write`; in a Bash command each plan path, a relative one in
 * the session's folder and in each `cd` target of the command.
 */
export function editTargets(call: { tool: string; file_path?: unknown; command?: unknown }): string[] {
  if ((call.tool === 'Edit' || call.tool === 'Write') && typeof call.file_path === 'string') {
    return isPlanPath(call.file_path) ? [call.file_path] : []
  }
  if (call.tool !== 'Bash' || typeof call.command !== 'string') return []
  const named = planPaths(call.command).map(ref => ref.path)
  if (named.length === 0) return []
  const folders = [...call.command.matchAll(CD)]
    .map(match => match[1] ?? match[2] ?? match[3] ?? '')
    .filter(folder => folder !== '' && !/^[~$-]/.test(folder))
  const paths = named.flatMap(path => (path.startsWith('/') ? [path] : [path, ...folders.map(folder => `${folder.replace(/\/+$/, '')}/${path}`)]))
  return [...new Set(paths)].slice(0, MAX_FILES)
}
