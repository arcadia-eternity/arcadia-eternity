import { defineAction } from '@arcadia-eternity/battle/systems'
import { z } from 'zod'
import type { ExpeditionContent } from '../content'
import type { Profile } from './profile'
import { id } from './eggs'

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

export type Milestone = { kind: 'leader' | 'champion'; id: string } | { kind: 'clear'; starters: readonly string[] }
export function award(p: Profile, reward: Milestone): Profile {
  const tickets = { ...p.tickets }
  if (reward.kind === 'clear') {
    tickets[p.clears ? 'premium' : 'gold']++
    const ribbons = new Set(p.ribbons)
    for (const key of reward.starters) {
      if (!p.collection[key]) throw Error('Unknown starter')
      if (!ribbons.has(key)) tickets.plus++
      ribbons.add(key)
    }
    return { ...p, clears: p.clears + 1, ribbons: [...ribbons], tickets }
  }
  const repeat = p.defeated.includes(reward.id)
  tickets[reward.kind === 'leader' ? (repeat ? 'regular' : 'plus') : repeat ? 'plus' : 'premium']++
  return { ...p, tickets, defeated: repeat ? p.defeated : [...p.defeated, reward.id] }
}
