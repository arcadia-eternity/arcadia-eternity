import { timedItems } from '../modifiers/definitions'
import type { Run } from '../run/state'
import { capsule } from '../run/state'
import { voucher } from './eggs'
import type { Profile } from './profile'

// Extra merchant slots offer the same emblem as the first slot.
export function expeditionItemId(id: string) {
  return /^emblem\.[2-6]$/.test(id) ? 'emblem' : id
}

export function discoverExpeditionItems(profile: Profile, keys: Iterable<string>): Profile {
  const previous = profile.itemDiscoveries ?? []
  const known = new Set(previous)
  for (const key of keys) known.add(expeditionItemId(key))
  return known.size === previous.length ? profile : { ...profile, itemDiscoveries: [...known] }
}

type HeldItems = Pick<Run, 'modifiers' | 'team'> & Partial<Pick<Run, 'capsules' | 'report'>>

function* heldItems(run: HeldItems) {
  for (const [key, amount] of Object.entries(run.modifiers.relics)) if (amount > 0) yield key
  for (const key of capsule.options) if (run.capsules?.[key]) yield 'capsule.' + key
  for (const effect of timedItems) if (effect.get(run)) yield effect.id
  for (const key of Object.keys(run.report?.items ?? {})) yield key
  for (const member of run.team) {
    if (member.emblem) yield 'emblem'
    for (const [key, moves] of Object.entries(member.gems)) if (moves.length) yield 'aim.' + key
    for (const [key, amount] of Object.entries(member.partnerGems ?? {})) if (amount > 0) yield 'partner.' + key
  }
}

export function knownExpeditionItems(profile: Profile, run?: HeldItems | null) {
  const known = new Set((profile.itemDiscoveries ?? []).map(expeditionItemId))
  for (const key of voucher.options) if (profile.tickets[key]) known.add('voucher.' + key)
  for (const record of profile.history) {
    for (const key of heldItems({ team: record.team, modifiers: { relics: record.relics } }))
      known.add(expeditionItemId(key))
  }
  if (run) for (const key of heldItems(run)) known.add(expeditionItemId(key))
  return known
}

// Keep discoveries from battle and event grants when their items later leave the team.
export function discoverHeldItems(profile: Profile, run: HeldItems) {
  return discoverExpeditionItems(profile, heldItems(run))
}
