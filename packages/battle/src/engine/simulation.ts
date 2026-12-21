import type { Battle } from './battle'

// Runtime-only, like listeners. Never inferred from a save, package or network
// request. Each restored offline branch must opt in again.
const simulations = new WeakSet<Battle>()

/** Omit per-event state deltas in an isolated simulation with no UI consumers.
 * The snapshot remains suitable for offline continuation, not client reconnect.
 */
export function enableOfflineSimulation(battle: Battle) {
  simulations.add(battle)
}

export function isOfflineSimulation(battle: Battle) {
  return simulations.has(battle)
}
