import { defineAction } from '@arcadia-eternity/battle/systems'
import { z } from 'zod'
import type { ExpeditionContent } from '../content'
import type { Profile } from './profile'
import { id, voucher } from './eggs'
import { discoverExpeditionItems } from './itemDiscoveries'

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
        const offer = record && content.find(key)?.discounts[record.discounts]
        return !!offer && record.candy >= offer.price
      },
    },
  )
}

export function hiddenCandyPrice(content: ExpeditionContent, family: string, skill: string) {
  const f = content.find(family)
  if (!f || content.trial(skill)?.exclusive) return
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
    const ribbons = new Set(p.ribbons)
    for (const key of reward.starters) {
      if (!p.collection[key]) throw Error('Unknown starter')
      if (!ribbons.has(key)) tickets.plus++
      ribbons.add(key)
    }
    const collection = { ...p.collection }
    for (const key of reward.team) {
      const entry = collection[key]
      if (!entry) throw Error('Unknown clearing partner')
      collection[key] = { ...entry, candy: entry.candy + clearCandyPerMember }
    }
    return discover({ ...p, collection, clears: p.clears + 1, ribbons: [...ribbons], tickets })
  }
  const repeat = p.defeated.includes(reward.id)
  tickets[reward.kind === 'leader' ? (repeat ? 'regular' : 'plus') : repeat ? 'plus' : 'premium']++
  return discover({ ...p, tickets, defeated: repeat ? p.defeated : [...p.defeated, reward.id] })
}
