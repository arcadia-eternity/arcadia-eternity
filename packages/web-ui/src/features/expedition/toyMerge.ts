import { diff } from 'jsondiffpatch'
import {
  checkpointFor,
  checkpointForWrite,
  expeditionSlots,
  type Checkpoint,
  type ExpeditionContent,
} from '@arcadia-eternity/expedition'

function union<T>(base: T[] = [], left: T[] = [], right: T[] = []) {
  const key = (v: T) => JSON.stringify(v)
  const a = new Map(left.map(v => [key(v), v]))
  const b = new Map(right.map(v => [key(v), v]))
  if (base.some(v => !a.has(key(v)) || !b.has(key(v)))) return null
  return [...new Map([...a, ...b]).values()]
}

// Keep all reward-bearing state together, including attempts, history, pity and
// inventory. Even equal deltas can mean two devices spent the same ticket.
function split({ campaign: { profile, attempts } }: Checkpoint) {
  const { itemDiscoveries, discoveries, playMs = 0, ...economy } = profile
  return { itemDiscoveries, discoveries, playMs, shared: { attempts, profile: economy } }
}

export function mergeToy(content: ExpeditionContent, base: Checkpoint, local: Checkpoint, remote: Checkpoint) {
  if (
    [base, local, remote].some(
      s =>
        s.owner.platform !== 'toy' ||
        s.owner.account !== local.owner.account ||
        s.revision !== content.revision ||
        s.campaign.profile.seed !== base.campaign.profile.seed,
    )
  )
    return
  // Retired fields do not count as progress made on another device.
  const saves = [base, local, remote].map(checkpointForWrite)
  const [original, left, right] = saves.map(split)
  const localChanged = diff(original.shared, left.shared)
  if (localChanged && diff(original.shared, right.shared)) return
  const shared = localChanged ? left.shared : right.shared
  const discoveries = union(original.discoveries, left.discoveries, right.discoveries)
  const items = union(original.itemDiscoveries, left.itemDiscoveries, right.itemDiscoveries)
  if (!discoveries || !items || Math.min(left.playMs, right.playMs) < original.playMs) return
  const profile = {
    ...shared.profile,
    ...(discoveries.length && { discoveries }),
    ...(items.length && { itemDiscoveries: items }),
    ...(Math.max(left.playMs, right.playMs) && { playMs: Math.max(left.playMs, right.playMs) }),
  }

  // Selecting a parked run is device-local. Treat each run as a unit, including deletion vs. modification.
  const [before, a, b] = saves.map(save => new Map(expeditionSlots(save).map(s => [s.run.serial, s])))
  const merged = new Map(a)
  for (const id of new Set([...before.keys(), ...a.keys(), ...b.keys()])) {
    const old = before.get(id),
      l = a.get(id),
      r = b.get(id)
    if (!diff(old, r)) continue
    if (diff(old, l)) return
    if (r) merged.set(id, r)
    else merged.delete(id)
  }
  const active = local.campaign.run && merged.get(local.campaign.run.serial)
  const parked = [...merged.values()].filter(s => s !== active)
  return checkpointFor(
    content,
    local.owner,
    local.sequence + 1,
    { profile, attempts: shared.attempts, run: active?.run ?? null },
    parked,
  )
}
