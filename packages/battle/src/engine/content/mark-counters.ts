import type { MarkCounters } from '@arcadia-eternity/const'
import { defineState } from '../../systems/state'
import type { ConfigSystem } from '../config'
import type { MarkInstance } from '../mark'

// These numeric fields opt into public battle messages. All other state stays private.
export const markCounters = Object.freeze({
  storedDamage: defineState({ id: 'arcadia:stored-damage', type: 'number', default: 0 }),
  pendingDamage: defineState({ id: 'arcadia:pending-damage', type: 'number', default: 0 }),
  pendingSpeedDrop: defineState({ id: 'arcadia:pending-speed-drop', type: 'number', default: 0 }),
})
const fields = Object.keys(markCounters) as (keyof MarkCounters)[]
export const stateValuePrefix = 'ae:state:'
export function isMarkCounter(id: string) {
  return fields.some(field => markCounters[field].id === id)
}

export function readMarkCounters(config: ConfigSystem, mark: MarkInstance): MarkCounters | undefined {
  let counters: MarkCounters | undefined
  for (const field of fields) {
    const key = stateValuePrefix + markCounters[field].id
    if (!config.hasScopedConfig(key, mark)) continue
    const value = config.getOwnConfig(key, mark)
    if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) {
      counters ??= {}
      counters[field] = value
    }
  }
  return counters
}
