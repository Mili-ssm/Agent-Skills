// Two calls go up the module stack: cycle must start the wait clock (waiting) and the wait sweep must retitle the
// pane (agents), though both import cycle. register hands each one in as a closure over `$` when a session starts
// (a reload starts it again), so the lower modules import neither. Until then both do nothing.
type Thunk = () => Promise<void>

let syncTickNow: Thunk = async () => undefined
let retitleDockNow: Thunk = async () => undefined

export const linkUp = (links: { syncTick: Thunk; retitleDock: Thunk }): void => {
  syncTickNow = links.syncTick
  retitleDockNow = links.retitleDock
}
export const syncTickLinked: Thunk = async () => syncTickNow()
export const retitleDockLinked: Thunk = async () => retitleDockNow()
