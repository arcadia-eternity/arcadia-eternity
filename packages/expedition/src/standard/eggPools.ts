import { parse } from 'yaml'
import { z } from 'zod'
import type { Family } from '../content'
import { id, tier } from '../profile/eggs'

const entry = z.union([id, z.strictObject({ starter: id, requiresCollection: z.boolean() })])
const pools = z.strictObject({ tiers: z.record(tier, z.array(entry)) })

export function readEggPools(source: string) {
  const entries = new Map<string, Family['egg']>()
  const { tiers: groups } = pools.parse(parse(source, { uniqueKeys: true }))
  function add(starter: string, offer: NonNullable<Family['egg']>) {
    if (entries.has(starter)) throw Error('Duplicate egg starter: ' + starter)
    entries.set(starter, offer)
  }
  for (const t of tier.options) {
    for (const line of groups[t]) {
      const { starter, requiresCollection } =
        typeof line === 'string' ? { starter: line, requiresCollection: false } : line
      add(starter, { tier: t, weight: 1, candy: 5, ...(requiresCollection && { requiresCollection: true }) })
    }
  }
  return {
    take(starter: string) {
      if (!entries.has(starter)) throw Error('Missing egg starter: ' + starter)
      const offer = entries.get(starter)
      entries.delete(starter)
      return offer
    },
    assertComplete() {
      if (entries.size) throw Error('Unknown egg starters: ' + [...entries.keys()].join(', '))
    },
  }
}
