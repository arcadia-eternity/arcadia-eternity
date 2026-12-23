import { parse } from 'yaml'
import { z } from 'zod'

export function readDepartureCosts(source: string) {
  const prices = z.record(z.string(), z.int().min(2)).parse(parse(source, { uniqueKeys: true }))
  const remaining = new Map(Object.entries(prices))
  return {
    take(starter: string) {
      const cost = remaining.get(starter)
      if (cost === undefined) throw Error('Missing departure cost: ' + starter)
      remaining.delete(starter)
      return cost
    },
    assertComplete() {
      if (remaining.size) throw Error('Unknown departure starters: ' + [...remaining.keys()].join(', '))
    },
  }
}
