import { GameRng } from '@arcadia-eternity/battle/engine'
import { defineAction, openActionWindow } from '@arcadia-eternity/battle/systems'
import { z } from 'zod'
import type { ExpeditionContent } from '../content'
import { id } from '../profile/eggs'
import { identity } from '../run/party'
import type { Journey, Run } from '../run/state'
import type { Reward, RewardCatalog } from './catalog'

type Market = Extract<Run['phase'], { kind: 'reward' }>
function phase(r: Run) {
  if (r.phase.kind !== 'reward') throw Error('Market closed')
  return r.phase
}
function offers(r: Run) {
  const value = phase(r).offers
  if (!value) throw Error('Offers not generated')
  return value
}

// A category and rarity pair receives one weight, regardless of how many definitions or targets it contains.
function roll(rewards: RewardCatalog, r: Run, size: number, exclude: string[], shelf: boolean, round: number) {
  const rng = new GameRng(identity(r.seed, r.wins, shelf ? 'shelf' : 'free', round))
  const groups = new Map<string, Reward[]>()
  for (const d of rewards.items) {
    if (exclude.includes(d.id) || (shelf && d.freeOnly) || !d.targets(r).length) continue
    const key = JSON.stringify([d.category, d.rarity])
    const group = groups.get(key) ?? []
    group.push(d)
    groups.set(key, group)
  }
  const result: string[] = []
  while (groups.size && result.length < size) {
    const total = [...groups.values()].reduce((s, g) => s + rewards.weight(g[0]), 0)
    let draw: number = rng.nextInt(1, total)
    for (const [key, g] of groups) {
      draw -= rewards.weight(g[0])
      if (draw > 0) continue
      result.push(g.splice(rng.nextInt(0, g.length - 1), 1)[0].id)
      if (!g.length) groups.delete(key)
      break
    }
  }
  return result
}
function update(c: Journey, p: Market): Journey {
  return { ...c, run: { ...c.run, phase: p } }
}
function deal(rewards: RewardCatalog, c: Journey, reroll = false) {
  const p = phase(c.run)
  if (!reroll && p.offers) return c
  const round = p.round + Number(reroll)
  const free = roll(rewards, c.run, 3 + rewards.benefits(c.run).freeSlots, p.offers?.shelf ?? [], false, round)
  const shelf = p.offers?.shelf ?? roll(rewards, c.run, 2, free, true, 0)
  const bound: Record<string, string> = {}
  for (const key of [...free, ...shelf]) {
    const d = rewards.item(key)
    if (!d.bind) continue
    const kept = shelf.includes(key) && p.offers?.bound[key]
    const target = kept || d.bind(c.run, identity(c.run.seed, c.run.wins, key, round))
    if (!kept && !d.targets(c.run).includes(target)) throw Error('Invalid bound reward')
    bound[key] = target
  }
  return update(c, { ...p, round, offers: { free, shelf, bound, sold: p.offers?.sold ?? [] } })
}
export function marketWindow(content: ExpeditionContent, c: Journey) {
  const catalog = content.rewards
  const initial = deal(catalog, c)
  function price(c: Journey, key: string, supply: boolean) {
    const d = catalog.item(key)
    if (supply && d.supplyPrice === undefined) throw Error('Not a supply')
    return catalog.price(c.run, d, supply)
  }
  function valid(c: Journey, key: string, target: string, source: 'free' | 'shop' | 'supply') {
    const board = offers(c.run)
    const d = catalog.items.find(x => x.id === key)
    if (!d || (d.bind && board.bound[key] !== target) || !d.targets(c.run).includes(target)) return false
    if (source === 'free') return board.free.includes(key)
    if (source === 'shop' && (!board.shelf.includes(key) || board.sold.includes(key))) return false
    if (source === 'supply' && d.supplyPrice === undefined) return false
    return c.run.coins >= price(c, key, source === 'supply')
  }
  function apply(c: Journey, key: string, target: string) {
    return catalog.item(key).apply(c, target, catalog.benefits(c.run))
  }
  function leave(c: Journey): Journey {
    return { ...c, run: { ...c.run, phase: { kind: 'road' } } }
  }
  const take = defineAction(
    'market.take',
    z.tuple([id, z.string().min(1).max(512)]),
    (c: Journey, key, target) => leave(apply(c, key, target)),
    { canExecute: (c, k, t) => valid(c, k, t, 'free') },
  )
  const pass = defineAction('market.pass', z.tuple([]), leave)
  const buy = defineAction(
    'market.buy',
    z.tuple([id, z.string().min(1).max(512), z.enum(['shop', 'supply'])]),
    (c: Journey, key, target, source): Journey => {
      const p = phase(c.run)
      const board = offers(c.run)
      const coins = c.run.coins - price(c, key, source === 'supply')
      const next = apply({ ...c, run: { ...c.run, coins } }, key, target)
      const sold = source === 'shop' ? [...board.sold, key] : board.sold
      return update(next, { ...p, sequence: p.sequence + 1, offers: { ...board, sold } })
    },
    { canExecute: valid },
  )
  function rerollPrice(c: Journey) {
    const p = phase(c.run)
    return catalog.base(c.run.wins) * 2 ** (p.round + 1)
  }
  const reroll = defineAction(
    'market.reroll',
    z.tuple([]),
    (c: Journey): Journey => {
      const p = phase(c.run)
      const rng = new GameRng(identity(c.run.seed, c.run.wins, p.round, 'refund'))
      const refund = rng.nextInt(1, 100) <= catalog.benefits(c.run).refundPercent
      const coins = c.run.coins - (refund ? 0 : rerollPrice(c))
      return deal(catalog, update({ ...c, run: { ...c.run, coins } }, { ...p, sequence: p.sequence + 1 }), true)
    },
    { canExecute: c => c.run.coins >= rerollPrice(c) && offers(c.run).free.length > 0 },
  )
  const actions = openActionWindow(
    {
      window: identity(content.revision, c.run.seed, c.run.serial, c.run.wins, 'market'),
      sequence: phase(initial.run).sequence,
      state: initial,
    },
    [take, pass, buy, reroll],
    s => s.run.phase.kind !== 'reward',
  )
  return { actions, take, pass, buy, reroll, price, rerollPrice }
}
