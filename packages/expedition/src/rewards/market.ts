import { GameRng } from '@arcadia-eternity/battle/engine'
import { defineAction, openActionWindow } from '@arcadia-eternity/battle/systems'
import { z } from 'zod'
import type { ExpeditionContent } from '../content'
import { id } from '../profile/eggs'
import { chapterFor } from '../world/schedule'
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

type Board = NonNullable<Market['offers']>
interface Candidate {
  item: Reward
  group?: string
  targets: string[]
}

function candidates(item: Reward, run: Run): Candidate[] {
  const targets = item.offerWhen ? item.targets(run).filter(item.offerWhen) : item.targets(run)
  if (!item.bind) return targets.length ? [{ item, targets: [] }] : []
  const groups = new Map<string, string[]>()
  for (const target of targets) {
    const group = item.bind.group(target)
    const list = groups.get(group) ?? []
    list.push(target)
    groups.set(group, list)
  }
  return [...groups].flatMap(([group, targets]) =>
    item.bind?.mode === 'choice' && targets.length < 2 ? [] : [{ item, group, targets }],
  )
}

function locked(board: Board, key: string) {
  return board.choices?.[key] ?? (Object.hasOwn(board.bound, key) ? [board.bound[key]] : undefined)
}

// A price or a purchase can change eligibility, never the targets shown on a dealt card.
export function validateBindings(catalog: RewardCatalog, run: Run, board: Board) {
  const used = new Set<string>()
  const keys = [...board.free, ...board.shelf]
  if ([...Object.keys(board.bound), ...Object.keys(board.choices ?? {})].some(key => !keys.includes(key)))
    throw Error('Orphan reward binding')
  for (const key of keys) {
    const binding = catalog.item(key).bind
    if (
      (binding?.mode === 'single') !== Object.hasOwn(board.bound, key) ||
      (binding?.mode === 'choice') !== Object.hasOwn(board.choices ?? {}, key)
    )
      throw Error('Invalid reward binding')
    if (!binding) continue
    const targets = locked(board, key)!
    const group = binding.group(targets[0])
    if (
      used.has(group) ||
      new Set(targets).size !== targets.length ||
      targets.some(t => binding.group(t) !== group || !binding.accepts(run, t))
    )
      throw Error('Invalid reward targets')
    used.add(group)
  }
}

// Preserve category/rarity weights, then draw a recipient, then a single move if required.
function roll(
  rewards: RewardCatalog,
  r: Run,
  board: Board,
  size: number,
  shelf: boolean,
  round: number,
  accept: (d: Reward) => boolean = () => true,
) {
  const rng = new GameRng(identity(r.seed, r.wins, shelf ? 'shelf' : 'free', round))
  const bonuses = rewards.benefits(r)
  const recipients = new GameRng(identity(r.seed, r.wins, shelf ? 'shelf' : 'free', round, 'partners'))
  const groups = new Map<string, Candidate[]>()
  const result = shelf ? board.shelf : board.free
  const exclude = [...board.free, ...board.shelf]
  const used = new Set(exclude.map(key => rewards.item(key).bind?.group(locked(board, key)![0])))
  for (const d of rewards.items) {
    if (exclude.includes(d.id) || (shelf && (d.freeOnly || d.supplyPrice !== undefined)) || !accept(d)) continue
    const pool = candidates(d, r).filter(c => !c.group || !used.has(c.group))
    if (!pool.length) continue
    const key = JSON.stringify([d.category, d.rarity])
    const group = groups.get(key) ?? []
    group.push(...pool)
    groups.set(key, group)
  }
  while (groups.size && result.length < size) {
    const total = [...groups.values()].reduce((s, g) => s + rewards.weight(g[0].item, bonuses), 0)
    let draw: number = rng.nextInt(1, total)
    for (const g of groups.values()) {
      draw -= rewards.weight(g[0].item, bonuses)
      if (draw > 0) continue
      // Sample the recipient before the partner trait. A large eligible
      // loadout must not buy its owner more chances than another member.
      const partners = g.filter(c => c.item.partnerGem)
      const ordinary = partners.length ? g.filter(c => !c.item.partnerGem) : g
      let pool = ordinary
      if (partners.length && (!ordinary.length || recipients.next() < rewards.partnerShare)) {
        const members = [...new Set(partners.map(c => c.targets[0]))]
        const owner = members[recipients.nextInt(0, members.length - 1)]
        pool = partners.filter(c => c.targets[0] === owner)
      }
      const { item, group, targets } = pool[rng.nextInt(0, pool.length - 1)]
      result.push(item.id)
      if (item.bind?.mode === 'choice') (board.choices ??= {})[item.id] = targets
      else if (item.bind) {
        const pick = new GameRng(identity(r.seed, r.wins, item.id, round))
        board.bound[item.id] = targets[pick.nextInt(0, targets.length - 1)]
      }
      for (const [key, list] of groups) {
        const left = list.filter(c => c.item.id !== item.id && (!group || c.group !== group))
        if (left.length) groups.set(key, left)
        else groups.delete(key)
      }
      break
    }
  }
}
const lockedRates = { common: 0.5, rare: 1, epic: 2, legendary: 4, mythic: 8 }

function copyOffer(board: Board, previous: Board, key: string) {
  if (Object.hasOwn(previous.bound, key)) board.bound[key] = previous.bound[key]
  if (previous.choices?.[key]) (board.choices ??= {})[key] = previous.choices[key]
}

// Reserve the shelf and every slot not yet dealt. If a tier has no legal
// replacement the original offer, including its chosen recipient, survives.
function qualityDeal(catalog: RewardCatalog, c: Journey) {
  if (!catalog.benefits(c.run).lockQuality) return
  const p = phase(c.run)
  const old = offers(c.run)
  const board = structuredClone(old)
  let units = 0
  for (const [i, key] of old.free.entries()) {
    const tier = catalog.item(key).rarity
    board.free.splice(i, 1)
    delete board.bound[key]
    if (board.choices) delete board.choices[key]
    roll(catalog, c.run, board, old.free.length, false, p.round + 1, d => d.rarity === tier && !old.free.includes(d.id))
    if (board.free.length === old.free.length) {
      const replacement = board.free.pop()!
      board.free.splice(i, 0, replacement)
      units += lockedRates[tier]
    } else {
      board.free.splice(i, 0, key)
      copyOffer(board, old, key)
    }
  }
  if (!units) return
  validateBindings(catalog, c.run, board)
  const cost = Math.ceil(catalog.base(c.run.wins) * Math.max(2, units) * 2 ** p.round)
  return { board, cost }
}
function update(c: Journey, p: Market): Journey {
  return { ...c, run: { ...c.run, phase: p } }
}
function deal(rewards: RewardCatalog, c: Journey, reroll?: 'paid' | 'regional') {
  const p = phase(c.run)
  if (!reroll && p.offers) return c
  const round = p.round + Number(reroll === 'paid')
  const board: Board = { free: [], shelf: p.offers?.shelf ?? [], sold: p.offers?.sold ?? [], bound: {} }
  for (const key of board.shelf) copyOffer(board, p.offers!, key)
  roll(rewards, c.run, board, 3 + rewards.benefits(c.run).freeSlots, false, reroll === 'regional' ? -2 : round)
  if (!p.offers) roll(rewards, c.run, board, 2 + rewards.benefits(c.run).shelfSlots, true, 0)
  validateBindings(rewards, c.run, board)
  return update(c, { ...p, round, offers: board })
}
export function marketWindow(content: ExpeditionContent, c: Journey) {
  const catalog = content.rewards
  const initial = deal(catalog, c)
  function price(c: Journey, key: string, supply: boolean) {
    const d = catalog.item(key)
    if (supply && d.supplyPrice === undefined) throw Error('Not a supply')
    return catalog.price(c.run, d, supply)
  }
  function targets(c: Journey, key: string) {
    return locked(offers(c.run), key) ?? catalog.item(key).targets(c.run)
  }
  function valid(c: Journey, key: string, target: string, source: 'free' | 'shop' | 'supply') {
    const board = offers(c.run)
    const d = catalog.items.find(x => x.id === key)
    if (!d || (d.bind && !locked(board, key)?.includes(target)) || !d.targets(c.run).includes(target)) return false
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
  function regional(c: Journey) {
    const roll = c.run.regionalReroll
    if (!roll || c.run.wins <= roll.since || c.run.wins > 56) return false
    return !roll.usedAt || chapterFor(roll.usedAt - 1) !== chapterFor(c.run.wins - 1)
  }
  function rerollPrice(c: Journey) {
    if (regional(c)) return 0
    const p = phase(c.run)
    return catalog.base(c.run.wins) * 2 ** (p.round + 1)
  }
  function charge(c: Journey, cost: number) {
    const p = phase(c.run)
    const rng = new GameRng(identity(c.run.seed, c.run.wins, p.round, 'refund'))
    const refund = rng.nextInt(1, 100) <= catalog.benefits(c.run).refundPercent
    return { ...c, run: { ...c.run, coins: c.run.coins - (refund ? 0 : cost) } }
  }
  function qualityPrice(c: Journey) {
    return qualityDeal(catalog, c)?.cost
  }
  const lockQuality = defineAction(
    'market.lockQuality',
    z.tuple([]),
    (c: Journey) => {
      const p = phase(c.run)
      const proposal = qualityDeal(catalog, c)!
      return update(charge(c, proposal.cost), {
        ...p,
        round: p.round + 1,
        sequence: p.sequence + 1,
        offers: proposal.board,
      })
    },
    { canExecute: c => c.run.coins >= (qualityPrice(c) ?? Infinity) },
  )
  const preserve = defineAction(
    'market.preserve',
    z.tuple([id]),
    (c: Journey, key) => {
      const p = phase(c.run)
      const old = offers(c.run)
      const board: Board = { free: [key], shelf: old.shelf, sold: old.sold, bound: {} }
      for (const keep of [...board.shelf, key]) copyOffer(board, old, keep)
      roll(catalog, c.run, board, old.free.length, false, -1)
      validateBindings(catalog, c.run, board)
      return update(
        { ...c, run: { ...c.run, savedPick: { wins: c.run.wins, used: true } } },
        { ...p, sequence: p.sequence + 1, offers: board },
      )
    },
    {
      canExecute: (c, key) =>
        c.run.savedPick?.wins === c.run.wins &&
        !c.run.savedPick.used &&
        offers(c.run).free.length > 1 &&
        offers(c.run).free.includes(key),
    },
  )
  const reroll = defineAction(
    'market.reroll',
    z.tuple([]),
    (c: Journey): Journey => {
      const p = phase(c.run)
      const free = regional(c)
      const next = free
        ? { ...c, run: { ...c.run, regionalReroll: { ...c.run.regionalReroll!, usedAt: c.run.wins } } }
        : charge(c, rerollPrice(c))
      return deal(catalog, update(next, { ...p, sequence: p.sequence + 1 }), free ? 'regional' : 'paid')
    },
    { canExecute: c => c.run.coins >= rerollPrice(c) && offers(c.run).free.length > 0 },
  )
  const actions = openActionWindow(
    {
      window: identity(content.revision, c.run.seed, c.run.serial, c.run.wins, 'market'),
      sequence: phase(initial.run).sequence,
      state: initial,
    },
    [take, pass, buy, reroll, lockQuality, preserve],
    s => s.run.phase.kind !== 'reward',
  )
  return { actions, take, pass, buy, reroll, preserve, lockQuality, qualityPrice, price, rerollPrice, targets }
}
