import { defineAction } from '@arcadia-eternity/battle/systems'
import { z } from 'zod'
import type { Run } from '../run/state'
import type { ExpeditionContent } from '../content'
import type { Profile } from './profile'
import { id, voucher } from './eggs'
import { discoverExpeditionItems } from './itemDiscoveries'

export const friendshipPerCandy = 15

// A cumulative counter also lets cloud saves detect lost progress after a payout.
export function awardFriendship(
  content: ExpeditionContent,
  profile: Profile,
  team: Run['team'],
  deployed: ReadonlySet<string>,
) {
  const collection = { ...profile.collection }
  for (const member of team) {
    if (!deployed.has(member.id)) continue
    const family = content.forSpecies(member.species)?.id
    if (!family || !collection[family]) continue
    const entry = collection[family]
    const friendship = (entry.friendship ?? 0) + 1
    collection[family] = { ...entry, friendship, candy: entry.candy + Number(friendship % friendshipPerCandy === 0) }
  }
  return { ...profile, collection }
}

export function departureCost(content: ExpeditionContent, p: Profile, key: string) {
  const family = content.family(key)
  const record = p.collection[key]
  if (!record || record.discounts > family.discounts.length) throw Error('Invalid starter')
  return record.discounts ? family.discounts[record.discounts - 1].cost : family.cost
}

export function createDiscount(content: ExpeditionContent) {
  return defineAction(
    'collection.discount',
    z.tuple([id]),
    (p: Profile, key): Profile => {
      const record = p.collection[key]
      const offer = content.family(key).discounts[record.discounts]
      return {
        ...p,
        collection: {
          ...p.collection,
          [key]: { ...record, candy: record.candy - offer.price, discounts: record.discounts + 1 },
        },
      }
    },
    {
      canExecute: (p, key) => {
        const record = p.collection[key]
        const family = content.find(key)
        const offer = record && !family?.archived && family?.discounts[record.discounts]
        return !!offer && record.candy >= offer.price
      },
    },
  )
}

export function hiddenCandyPrice(content: ExpeditionContent, family: string, skill: string) {
  const f = content.find(family)
  if (!f || f.archived || content.trial(skill)?.exclusive) return
  if (f.common.includes(skill)) return 2
  if (f.rare.includes(skill)) return 3
}

export function createHiddenUnlock(content: ExpeditionContent) {
  return defineAction(
    'collection.unlockHidden',
    z.tuple([id, id]),
    (p: Profile, family, skill): Profile => {
      const entry = p.collection[family]
      const price = hiddenCandyPrice(content, family, skill)!
      return {
        ...p,
        collection: {
          ...p.collection,
          [family]: { ...entry, candy: entry.candy - price, hidden: [...entry.hidden, skill] },
        },
      }
    },
    {
      canExecute: (p, family, skill) => {
        const price = hiddenCandyPrice(content, family, skill)
        const entry = p.collection[family]
        return price !== undefined && entry?.candy >= price && !entry.hidden.includes(skill)
      },
    },
  )
}

type ClearCount = NonNullable<Profile['collection'][string]['starterClears']>[string]

// Ribbons are the original first-clear claims. Detailed history stays on the
// device and can even include a different branch after a cloud replacement.
export function starterRibbons(profile: Profile) {
  const earned = new Map<string, ClearCount>()
  for (const key of profile.ribbons) {
    const saved = profile.collection[key]?.starterClears?.standard
    earned.set(key, saved ?? (profile.clears === 1 ? { count: 1 } : { count: 1, incomplete: true }))
  }
  return earned
}

export const clearCandyPerMember = 1
export type Milestone =
  { kind: 'leader' | 'champion'; id: string } | { kind: 'clear'; starters: readonly string[]; team: readonly string[] }
export function award(p: Profile, reward: Milestone): Profile {
  const tickets = { ...p.tickets }
  const discover = (profile: Profile) =>
    discoverExpeditionItems(
      profile,
      voucher.options.filter(key => tickets[key] > p.tickets[key]).map(key => 'voucher.' + key),
    )
  if (reward.kind === 'clear') {
    tickets[p.clears ? 'premium' : 'gold']++
    const ribbons = starterRibbons(p)
    const collection = { ...p.collection }
    for (const key of new Set(reward.starters)) {
      if (!collection[key]) throw Error('Unknown starter')
      const prior = ribbons.get(key)
      if (!prior) tickets.plus++
      ribbons.set(key, { ...prior, count: (prior?.count ?? 0) + 1 })
    }
    // Freeze legacy counts before the global total changes, even for families
    // left at camp. Unchanged collection entries retain their identity.
    for (const [key, standard] of ribbons) {
      const entry = collection[key]
      if (!entry || entry.starterClears?.standard === standard) continue
      collection[key] = { ...entry, starterClears: { ...entry.starterClears, standard } }
    }
    for (const key of reward.team) {
      const entry = collection[key]
      if (!entry) throw Error('Unknown clearing partner')
      collection[key] = { ...entry, candy: entry.candy + clearCandyPerMember }
    }
    return discover({ ...p, collection, clears: p.clears + 1, ribbons: [...ribbons.keys()], tickets })
  }
  const repeat = p.defeated.includes(reward.id)
  tickets[reward.kind === 'leader' ? (repeat ? 'regular' : 'plus') : repeat ? 'plus' : 'premium']++
  return discover({ ...p, tickets, defeated: repeat ? p.defeated : [...p.defeated, reward.id] })
}
