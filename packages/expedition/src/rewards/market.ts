import { GameRng } from '@arcadia-eternity/battle/engine'
import { defineAction, openActionWindow } from '@arcadia-eternity/battle/systems'
import { z } from 'zod'
import type { ExpeditionContent } from '../content'
import { id } from '../profile/eggs'
import { discoverExpeditionItems } from '../profile/itemDiscoveries'
import { counters, visitingMerchant, type Counter } from './counters'
import { breaks } from '../world/registry'
import { chapterFor } from '../world/schedule'
import { identity } from '../run/party'
import { capsule, type Journey, type Run } from '../run/state'
import type { Rarity, Reward, RewardCatalog } from './catalog'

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

function available(item: Reward, c: Journey, content: ExpeditionContent) {
  return item.validTargets?.(c, content) ?? item.targets(c.run)
}
function candidates(item: Reward, c: Journey, content: ExpeditionContent): Candidate[] {
  const all = available(item, c, content)
  const targets = item.offerWhen ? all.filter(item.offerWhen) : all
  if (!item.bind) return targets.length ? [{ item, targets: [] }] : []
  const groups = new Map<string, string[]>()
  for (const target of targets) {
    const group = item.bind.group(target)
    const list = groups.get(group) ?? []
    list.push(target)
    groups.set(group, list)
  }
  return [...groups].map(([group, targets]) => ({ item, group, targets }))
}

// Only the deal uses the design family. Persist the concrete id so a later
// change of team cannot change which resource the card supplies.
function drawGroup(c: Candidate) {
  return c.item.gem ? c.item.gem.family + '/' + c.targets[0].split('/')[0] : c.group
}
function pickVariant(pool: Candidate[], rng: GameRng, run: Run) {
  const variants = new Map<string, Candidate[]>()
  for (const c of pool) {
    const family = drawGroup(c) ?? c.item.id
    const group = variants.get(family) ?? []
    group.push(c)
    variants.set(family, group)
  }
  const choices = [...variants.values()]
  // Draw a family before its variants. Favored items receive one additional
  // ticket, after the independent category and quality draw.
  const preferred = choices.filter(rows => rows[0].item.favored?.(run))
  const group = [...choices, ...preferred][rng.nextInt(0, choices.length + preferred.length - 1)]
  return group.length === 1 ? group[0] : group[rng.nextInt(0, group.length - 1)]
}
function locked(board: Board, key: string) {
  return board.choices?.[key] ?? (Object.hasOwn(board.bound, key) ? [board.bound[key]] : undefined)
}

// A price or a purchase can change eligibility, never the targets shown on a dealt card.
export function validateBindings(catalog: RewardCatalog, run: Run, board: Board) {
  const used = new Set<string>()
  const keys = [...board.free, ...board.shelf]
  const p = phase(run)
  if (
    board.refined &&
    (new Set(board.refined).size !== board.refined.length ||
      board.refined.some(
        k => !keys.includes(k) || catalog.item(k).category !== 'gem' || catalog.item(k).rarity === 'common',
      ))
  )
    throw Error('Invalid refined gem')
  if (
    board.treasure &&
    (run.treasureWin !== run.wins ||
      p.round > 0 ||
      !board.free.includes(board.treasure) ||
      !['gem', 'emblem'].includes(catalog.item(board.treasure).category))
  )
    throw Error('Invalid treasure reward')
  if (board.resolvedFree) {
    const keys = board.resolvedFree.map(row => row.key)
    if (
      board.free.length ||
      new Set(keys).size !== keys.length ||
      board.resolvedFree.filter(row => row.claimed).length > 1
    )
      throw Error('Invalid resolved rewards')
    for (const key of keys) catalog.item(key)
  }
  if (run.forfeitPick === run.wins && board.free.length) throw Error('Clue already claimed')
  if (p.merchant && (!p.counter || run.merchantVisitedAt !== run.wins || board.free.length || board.resolvedFree))
    throw Error('Invalid merchant board')
  if (
    p.counter &&
    (!visitingMerchant(run) ||
      board.shelf.length > counters[p.counter].size ||
      board.shelf.some(k => !counters[p.counter!].accepts(catalog.item(k))))
  )
    throw Error('Invalid merchant counter')
  for (const key of keys)
    if (catalog.item(key).counterOnly && (!p.counter || !board.shelf.includes(key)))
      throw Error('Invalid special offer')
  if ([...Object.keys(board.bound), ...Object.keys(board.choices ?? {})].some(key => !keys.includes(key)))
    throw Error('Orphan reward binding')
  for (const key of keys) {
    const item = catalog.item(key)
    const binding = item.bind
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
      targets.some(t => binding.group(t) !== group || (!board.sold.includes(key) && !binding.accepts(run, t, 'audit')))
    )
      throw Error('Invalid reward targets')
    used.add(group)
  }
}

const nextTier: Partial<Record<Rarity, Rarity>> = {
  common: 'rare',
  rare: 'epic',
  epic: 'legendary',
  legendary: 'mythic',
}

// Preserve category/rarity weights, then draw a recipient, then a single move if required.
function roll(
  content: ExpeditionContent,
  current: Journey,
  board: Board,
  size: number,
  shelf: boolean,
  round: number,
  accept: (d: Reward) => boolean = () => true,
  specialty = false,
  recipient?: string,
  diversify = false,
) {
  const rewards = content.rewards
  const r = current.run
  const rng = new GameRng(identity(r.seed, r.wins, shelf ? 'shelf' : 'free', round))
  const bonuses = rewards.benefits(r)
  const recipients = new GameRng(identity(r.seed, r.wins, shelf ? 'shelf' : 'free', round, 'partners'))
  const groups = new Map<string, Candidate[]>()
  const result = shelf ? board.shelf : board.free
  // Limit each regular row separately, including kept offers and partial refills.
  const hasNature = !specialty && result.some(key => rewards.item(key).category === 'nature')
  const exclude = [...board.free, ...board.shelf]
  const used = new Set(
    exclude.map(key => {
      const item = rewards.item(key)
      const targets = locked(board, key) ?? []
      return drawGroup({ item, targets, group: item.bind?.group(targets[0]) })
    }),
  )
  const weights = new Map<Reward, number>()
  for (const d of rewards.items) {
    if (
      (!specialty && d.counterOnly) ||
      (hasNature && d.category === 'nature') ||
      exclude.includes(d.id) ||
      (shelf && (d.freeOnly || d.supplyPrice !== undefined || r.wins < (d.shelfOffer?.from ?? 0))) ||
      !accept(d)
    )
      continue
    const modifier = shelf && d.shelfOffer ? 1 : (rewards.drawWeight?.(d, r.wins, r.team) ?? 1)
    if (modifier === 0) continue
    weights.set(d, Math.max(1, Math.round(rewards.weight(d, bonuses) * modifier)))
    const pool = candidates(d, current, content).filter(
      c => (!c.group || !used.has(drawGroup(c))) && (!recipient || c.targets[0]?.startsWith(recipient + '/')),
    )
    if (!pool.length) continue
    const key = JSON.stringify([d.category, d.rarity, d.drawPool])
    const group = groups.get(key) ?? []
    group.push(...pool)
    groups.set(key, group)
  }
  const owners = new Set(
    board.free.flatMap(key =>
      rewards.item(key).gem ? (locked(board, key) ?? []).map(target => target.split('/')[0]) : [],
    ),
  )
  const weight = (item: Reward) => weights.get(item)!
  // Only eligible tiers compete. Adding a category cannot dilute another tier.
  while (groups.size && result.length < size) {
    const tiers = new Map<Rarity, Candidate[][]>()
    for (const group of groups.values()) {
      const tier = group[0].item.rarity
      const rows = tiers.get(tier) ?? []
      rows.push(group)
      tiers.set(tier, rows)
    }
    const total = [...tiers.keys()].reduce((sum, tier) => sum + rewards.tierWeight(tier), 0)
    let ticket: number = rng.nextInt(1, total)
    let eligible: Candidate[][] = []
    for (const [tier, rows] of tiers) {
      ticket -= rewards.tierWeight(tier)
      if (ticket <= 0) {
        eligible = rows
        break
      }
    }
    let draw: number = rng.nextInt(
      1,
      eligible.reduce((sum, g) => sum + weight(g[0].item), 0),
    )
    for (const g of eligible) {
      draw -= weight(g[0].item)
      if (draw > 0) continue
      // Sample the recipient before the partner trait. A large eligible
      // loadout must not buy its owner more chances than another member.
      const partners = g.filter(c => c.item.partnerGem)
      const ordinary = partners.length ? g.filter(c => !c.item.partnerGem) : g
      const fresh = diversify ? ordinary.filter(c => c.item.gem && !owners.has(c.targets[0].split('/')[0])) : []
      let pool = fresh.length ? fresh : ordinary
      if (
        partners.length &&
        (!ordinary.length ||
          recipients.next() < (g[0].item.rarity === 'legendary' ? rewards.legendaryPartnerShare : rewards.partnerShare))
      ) {
        const members = [...new Set(partners.map(c => c.targets[0]))]
        const owner = members[recipients.nextInt(0, members.length - 1)]
        pool = partners.filter(c => c.targets[0] === owner)
      }
      let chosen = pickVariant(pool, rng, current.run)
      const higher = nextTier[chosen.item.rarity]
      if (bonuses.gemRefinePercent && higher && (chosen.item.gem || chosen.item.partnerGem)) {
        // Use a separate stream so a failed refinement never shifts subsequent draws.
        const refine = new GameRng(
          identity(r.seed, r.wins, shelf ? 'shelf' : 'free', round, 'refine', result.length, chosen.item.id),
        )
        if (refine.nextInt(1, 100) <= bonuses.gemRefinePercent) {
          const upgrades = (tiers.get(higher) ?? [])
            .flat()
            .filter(c => (chosen.item.partnerGem ? !!c.item.partnerGem : !!c.item.gem))
          if (upgrades.length) {
            const members = [...new Set(upgrades.map(c => c.targets[0].split('/')[0]))]
            const fresh = diversify && chosen.item.gem ? members.filter(id => !owners.has(id)) : []
            const eligibleOwners = fresh.length ? fresh : members
            const owner = eligibleOwners[refine.nextInt(0, eligibleOwners.length - 1)]
            chosen = pickVariant(
              upgrades.filter(c => c.targets[0].split('/')[0] === owner),
              refine,
              current.run,
            )
            ;(board.refined ??= []).push(chosen.item.id)
          }
        }
      }
      const { item, targets } = chosen
      const group = drawGroup(chosen)
      if (item.gem) owners.add(targets[0].split('/')[0])
      result.push(item.id)
      if (item.bind?.mode === 'choice') (board.choices ??= {})[item.id] = targets
      else if (item.bind) {
        const pick = new GameRng(identity(r.seed, r.wins, item.id, round))
        board.bound[item.id] = targets[pick.nextInt(0, targets.length - 1)]
      }
      for (const [key, list] of groups) {
        if (!specialty && item.category === 'nature' && list[0].item.category === 'nature') {
          groups.delete(key)
          continue
        }
        const left = list.filter(c => c.item.id !== item.id && (!group || drawGroup(c) !== group))
        if (left.length) groups.set(key, left)
        else groups.delete(key)
      }
      break
    }
  }
}
const lockedRates = { common: 0.5, rare: 1, epic: 2, legendary: 4, mythic: 8 }

function copyOffer(board: Board, previous: Board, key: string) {
  if (previous.refined?.includes(key)) (board.refined ??= []).push(key)
  if (Object.hasOwn(previous.bound, key)) board.bound[key] = previous.bound[key]
  if (previous.choices?.[key]) (board.choices ??= {})[key] = previous.choices[key]
}

// Keep the rarity of every replaceable free offer and unsold shelf offer. If
// a tier has no legal replacement the original offer and recipient survive.
function qualityDeal(content: ExpeditionContent, c: Journey) {
  const catalog = content.rewards
  if (phase(c.run).extraPick || !catalog.benefits(c.run).lockQuality) return
  const p = phase(c.run)
  const old = offers(c.run)
  const board = structuredClone(old)
  removeTreasure(board)
  let units = 0
  for (const shelf of [false, true]) {
    const original = [...(shelf ? old.shelf : old.free)]
    const result = shelf ? board.shelf : board.free
    for (const [i, key] of original.entries()) {
      if (shelf && old.sold.includes(key)) continue
      const tier = catalog.item(key).rarity
      result.splice(i, 1)
      forget(board, key)
      roll(
        content,
        c,
        board,
        original.length,
        shelf,
        p.round + 1,
        d =>
          d.rarity === tier &&
          !(shelf ? old.shelf : old.free).includes(d.id) &&
          (!shelf || !p.counter || counters[p.counter].accepts(d)),
        shelf && !!p.counter,
      )
      if (result.length === original.length) {
        const replacement = result.pop()!
        result.splice(i, 0, replacement)
        units += lockedRates[tier]
      } else {
        result.splice(i, 0, key)
        copyOffer(board, old, key)
      }
    }
  }
  if (!units) return
  const cost = Math.ceil(catalog.base(c.run.wins) * Math.max(2, units) * 2 ** p.round)
  return { board, cost }
}
function update(c: Journey, p: Market): Journey {
  return { ...c, run: { ...c.run, phase: p } }
}
function deal(content: ExpeditionContent, c: Journey, reroll?: 'paid' | 'regional', keep?: string) {
  const rewards = content.rewards
  const p = phase(c.run)
  if (!reroll && p.offers) return c
  const round = p.round + Number(reroll === 'paid')
  const board: Board = { free: [], shelf: p.offers?.shelf ?? [], sold: p.offers?.sold ?? [], bound: {} }
  for (const key of board.shelf) copyOffer(board, p.offers!, key)
  if (keep) {
    board.free.push(keep)
    copyOffer(board, p.offers!, keep)
  }
  if (c.run.forfeitPick !== c.run.wins) {
    const size = 4 + Number(c.run.wins >= breaks[1]) + rewards.benefits(c.run).freeSlots
    roll(content, c, board, size, false, reroll === 'regional' ? -2 : round, undefined, false, undefined, true)
  }
  if (!p.offers && board.free.length && c.run.treasureWin === c.run.wins) {
    const size = board.free.length
    for (const category of ['emblem', 'gem']) {
      roll(content, c, board, size + 1, false, -5, d => d.category === category)
      if (board.free.length > size) {
        board.treasure = board.free[size]
        break
      }
    }
  }
  const shelfSize = rewards.shelfSize(c.run) + rewards.benefits(c.run).shelfSlots
  if (!p.offers && shelfSize) roll(content, c, board, shelfSize, true, 0)
  return update(c, { ...p, round, offers: board })
}
function removeTreasure(board: Board) {
  if (board.treasure) {
    board.free = board.free.filter(k => k !== board.treasure)
    forget(board, board.treasure)
  }
}
function forget(board: Board, key: string) {
  if (board.refined) board.refined = board.refined.filter(k => k !== key)
  if (board.treasure === key) delete board.treasure
  delete board.bound[key]
  if (board.choices) delete board.choices[key]
}

function replaceCard(
  content: ExpeditionContent,
  c: Journey,
  board: Board,
  key: string,
  accept: (d: Reward) => boolean,
  round: number,
  recipient?: string,
) {
  const slot = board.free.indexOf(key)
  if (slot < 0) return false
  const original = board.free.length
  board.free.splice(slot, 1)
  forget(board, key)
  roll(content, c, board, original, false, round, accept, false, recipient)
  if (board.free.length !== original) return false
  board.free.splice(slot, 0, board.free.pop()!)
  return true
}

// Preserve already paid goods. Only offers whose last legal target disappeared need a redraw.
export function refreshMarket(content: ExpeditionContent, c: Journey): Journey {
  const p = c.run.phase
  if (p.kind !== 'reward' || !p.offers) return c
  const board = structuredClone(p.offers)
  const legal = (key: string) => {
    const d = content.rewards.item(key)
    const live = available(d, c, content)
    const selected = locked(board, key)
    if (!selected) return live.length > 0
    const left = selected.filter(t => live.includes(t))
    if (left.length === selected.length) return true
    if (left.length >= 1 && board.choices?.[key]) {
      board.choices[key] = left
      return true
    }
    return false
  }
  const previousFree = [...board.free]
  const invalid = new Set(previousFree.filter(key => !legal(key)))
  board.free = previousFree.filter(key => !invalid.has(key))
  for (const key of invalid) forget(board, key)
  board.shelf = board.shelf.filter(key => {
    if (board.sold.includes(key) || legal(key)) return true
    forget(board, key)
    return false
  })
  // Remove every unavailable offer before redrawing so stale bindings cannot
  // reserve a recipient or gem family needed by another slot.
  let slot = 0
  for (const key of previousFree) {
    if (invalid.has(key) && !p.extraPick) {
      const tier = content.rewards.item(key).rarity
      const size = board.free.length
      roll(content, c, board, size + 1, false, -100 - p.sequence, d => d.rarity === tier && !invalid.has(d.id))
      if (board.free.length === size) continue
      board.free.splice(slot, 0, board.free.pop()!)
    }
    slot++
  }
  return update(c, { ...p, offers: board })
}

export function merchantStalls(content: ExpeditionContent, c: Journey) {
  if (c.run.phase.kind !== 'road' || c.run.merchantVisitedAt === c.run.wins || !visitingMerchant(c.run)) return []
  return (Object.keys(counters) as Counter[]).flatMap(key => {
    const board: Board = { free: [], shelf: [], sold: [], bound: {} }
    const stall = counters[key]
    roll(content, c, board, stall.size, true, -20, stall.accepts, true)
    if (!board.shelf.some(id => content.rewards.price(c.run, content.rewards.item(id), false) <= c.run.coins)) return []
    const next = update(
      { ...c, run: { ...c.run, merchantVisitedAt: c.run.wins } },
      { kind: 'reward', round: 0, sequence: 0, merchant: true, counter: key, offers: board },
    )
    return [{ key, title: stall.title, size: board.shelf.length, next }]
  })
}

export function marketWindow(content: ExpeditionContent, c: Journey) {
  const catalog = content.rewards
  const initial = deal(content, c)
  function preview(c: Journey, target: string, pending: 'free' | 'shop' | 'supply'): Journey {
    const next = catalog.item('memory-mushroom').apply(c, target, catalog.benefits(c.run), content)
    return { ...c, run: { ...c.run, recall: { ...next.run.recall!, pending } } }
  }
  function price(c: Journey, key: string, supply: boolean) {
    const d = catalog.item(key)
    if (supply && d.supplyPrice === undefined) throw Error('Not a supply')
    return catalog.price(c.run, d, supply)
  }
  function targets(c: Journey, key: string) {
    return locked(offers(c.run), key) ?? available(catalog.item(key), c, content)
  }
  function valid(c: Journey, key: string, target: string, source: 'free' | 'shop' | 'supply') {
    const board = offers(c.run)
    const d = catalog.findItem(key)
    if (
      c.run.recall ||
      !d ||
      (d.bind && !locked(board, key)?.includes(target)) ||
      !available(d, c, content).includes(target)
    )
      return false
    if (source === 'free') return board.free.includes(key)
    if (
      source === 'shop' &&
      (!board.shelf.includes(key) || board.sold.includes(key) || c.run.wins < (d.shelfOffer?.from ?? 0))
    )
      return false
    if (source === 'supply' && (phase(c.run).merchant || !catalog.stocked(d, c.run.wins))) return false
    return c.run.coins >= price(c, key, source === 'supply')
  }
  function apply(c: Journey, key: string, target: string) {
    const d = catalog.item(key)
    const benefits = catalog.benefits(c.run)
    const applied = d.apply(c, target, benefits, content)
    return { ...applied, profile: discoverExpeditionItems(applied.profile, [key]) }
  }
  // Count the final free choices once, when the player accepts or skips them.
  function choices(run: Run, keys: string[], picked?: string): Run {
    if (!keys.length) return run
    const choices = structuredClone(run.statistics?.choices ?? {})
    for (const key of keys) {
      const row = (choices[key] ??= { shown: 0, picked: 0 })
      row.shown++
      if (key === picked) row.picked++
    }
    return { ...run, statistics: { ...run.statistics, choices } }
  }
  function projectRoad(c: Journey): Journey {
    const run = { ...c.run }
    delete run.recall
    if (run.contract && !run.contract.stages.some(s => s.at >= run.wins)) delete run.contract
    if (run.trialBooking && !run.trialBooking.stages.some(s => s.at >= run.wins)) delete run.trialBooking
    return {
      ...c,
      run: {
        ...run,
        ...(phase(c.run).counter && { merchantVisitedAt: c.run.wins }),
        phase: { kind: 'road' },
      },
    }
  }
  function leave(c: Journey, next = projectRoad(c)): Journey {
    return { ...next, run: choices(next.run, offers(c.run).free) }
  }
  function changeRoad(next: Journey): Journey {
    const current = actions.checkpoint.state
    if (current.run.recall) throw Error('Recall in progress')
    if (next.run.phase.kind !== 'road' || next.run.wins !== current.run.wins) return leave(current, next)
    // Team changes keep the dealt board and any plans omitted from the road preview.
    // An explicit contract cancellation overwrites the corresponding plan with undefined.
    return refreshMarket(content, {
      ...next,
      run: { ...current.run, ...next.run, phase: current.run.phase },
    })
  }
  function resolveFree(c: Journey, next: Journey, picked?: { key: string; target: string }) {
    const p = phase(c.run)
    const board = structuredClone(offers(c.run))
    const bonus =
      picked &&
      !p.extraPick &&
      board.free.length > 1 &&
      catalog.benefits(c.run).extraPick &&
      new GameRng(identity(c.run.seed, c.run.wins, 'greedy-chest')).nextInt(1, 100) <= 25
    next = { ...next, run: choices(next.run, bonus ? [picked.key] : board.free, picked?.key) }
    if (bonus) {
      board.free = board.free.filter(k => k !== picked.key)
      forget(board, picked.key)
    } else {
      board.resolvedFree = board.free.map(key => {
        const options = targets(c, key)
        const claimed = picked?.key === key
        return {
          key,
          target: claimed ? picked.target : options.length === 1 ? options[0] : undefined,
          ...(claimed && { claimed: true as const }),
        }
      })
      for (const key of board.free) forget(board, key)
      board.free = []
    }
    const report = next.run.report
    if (picked && report) {
      const key = picked.key
      const kind = capsule.options.find(kind => key === 'capsule.' + kind)
      const amount = kind ? next.run.capsules[kind] - c.run.capsules[kind] : 1
      if (amount > 0) {
        const items = { ...report.items, [key]: (report.items?.[key] ?? 0) + amount }
        next = { ...next, run: { ...next.run, report: { ...report, items } } }
      }
    }
    return refreshMarket(
      content,
      update(next, { ...p, ...(bonus && { extraPick: true as const }), sequence: p.sequence + 1, offers: board }),
    )
  }
  const take = defineAction(
    'market.take',
    z.tuple([id, z.string().min(1).max(512)]),
    (c: Journey, key, target) =>
      key === 'memory-mushroom' ? preview(c, target, 'free') : resolveFree(c, apply(c, key, target), { key, target }),
    { canExecute: (c, k, t) => valid(c, k, t, 'free') },
  )
  const pass = defineAction('market.pass', z.tuple([]), (c: Journey) => leave(c), {
    canExecute: c => !c.run.recall,
  })
  function purchase(c: Journey, key: string, target: string, source: 'shop' | 'supply'): Journey {
    const p = phase(c.run)
    const board = offers(c.run)
    const coins = c.run.coins - price(c, key, source === 'supply')
    const statistics = {
      ...c.run.statistics,
      purchases: (c.run.statistics?.purchases ?? 0) + 1,
      spent: (c.run.statistics?.spent ?? 0) + c.run.coins - coins,
    }
    const next = apply({ ...c, run: { ...c.run, coins, statistics } }, key, target)
    const sold = source === 'shop' ? [...board.sold, key] : board.sold
    return refreshMarket(content, update(next, { ...p, sequence: p.sequence + 1, offers: { ...board, sold } }))
  }
  function consumeMushroom(source: 'free' | 'shop' | 'supply', target: string) {
    const key = 'memory-mushroom'
    if (!valid(initial, key, target, source)) throw Error('Invalid recall purchase')
    return source === 'free'
      ? resolveFree(initial, apply(initial, key, target), { key, target })
      : purchase(initial, key, target, source)
  }
  const buy = defineAction(
    'market.buy',
    z.tuple([id, z.string().min(1).max(512), z.enum(['shop', 'supply'])]),
    (c: Journey, key, target, source) =>
      key === 'memory-mushroom' ? preview(c, target, source) : purchase(c, key, target, source),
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
    return catalog.rerollBase(c.run.wins) * 2 ** p.round
  }
  function charge(c: Journey, cost: number) {
    const p = phase(c.run)
    const rng = new GameRng(identity(c.run.seed, c.run.wins, p.round, 'refund'))
    const refund = rng.nextInt(1, 100) <= catalog.benefits(c.run).refundPercent
    const paid = refund ? 0 : cost
    return {
      ...c,
      run: {
        ...c.run,
        coins: c.run.coins - paid,
        statistics: { ...c.run.statistics, spent: (c.run.statistics?.spent ?? 0) + paid },
      },
    }
  }
  function qualityPrice(c: Journey) {
    return qualityDeal(content, c)?.cost
  }
  const lockQuality = defineAction(
    'market.lockQuality',
    z.tuple([]),
    (c: Journey) => {
      const p = phase(c.run)
      const proposal = qualityDeal(content, c)!
      return update(charge(c, proposal.cost), {
        ...p,
        round: p.round + 1,
        sequence: p.sequence + 1,
        offers: proposal.board,
      })
    },
    { canExecute: c => !c.run.recall && c.run.coins >= (qualityPrice(c) ?? Infinity) },
  )
  const preserve = defineAction(
    'market.preserve',
    z.tuple([id]),
    (c: Journey, key) => {
      const p = phase(c.run)
      const old = offers(c.run)
      const board: Board = { free: [key], shelf: old.shelf, sold: old.sold, bound: {} }
      for (const keep of [...board.shelf, key]) copyOffer(board, old, keep)
      roll(content, c, board, old.free.length - Number(!!old.treasure), false, -1)
      return update(
        { ...c, run: { ...c.run, savedPick: { wins: c.run.wins, used: true } } },
        { ...p, sequence: p.sequence + 1, offers: board },
      )
    },
    {
      canExecute: (c, key) =>
        !phase(c.run).extraPick &&
        !c.run.recall &&
        c.run.savedPick?.wins === c.run.wins &&
        !c.run.savedPick.used &&
        key !== offers(c.run).treasure &&
        offers(c.run).free.length > 1 &&
        offers(c.run).free.includes(key),
    },
  )
  function canReroll(c: Journey) {
    return !phase(c.run).extraPick && !c.run.recall && c.run.coins >= rerollPrice(c) && offers(c.run).free.length > 0
  }
  function rerollBoard(c: Journey, keep?: string) {
    const p = phase(c.run)
    const free = regional(c)
    const next = free
      ? { ...c, run: { ...c.run, regionalReroll: { ...c.run.regionalReroll!, usedAt: c.run.wins } } }
      : charge(c, rerollPrice(c))
    next.run.statistics = { ...next.run.statistics, refreshes: (next.run.statistics?.refreshes ?? 0) + 1 }
    return deal(content, update(next, { ...p, sequence: p.sequence + 1 }), free ? 'regional' : 'paid', keep)
  }
  const reroll = defineAction('market.reroll', z.tuple([]), (c: Journey) => rerollBoard(c), {
    canExecute: canReroll,
  })
  const keepAndReroll = defineAction('market.keepAndReroll', z.tuple([id]), (c: Journey, key) => rerollBoard(c, key), {
    canExecute: (c, key) => {
      const board = offers(c.run)
      return canReroll(c) && key !== board.treasure && board.free.includes(key) && board.free.length > 1
    },
  })
  function redrawn(c: Journey, key: string) {
    const p = phase(c.run)
    if (p.extraPick || p.redrawUsed || c.run.recall || !content.companions.benefits(c.run).redraw) return
    const board = structuredClone(offers(c.run))
    if (!board.free.includes(key) || key === board.treasure) return
    const old = catalog.item(key)
    if (!old.gem) return
    const target = locked(board, key)![0].split('/')[0]
    if (
      replaceCard(
        content,
        c,
        board,
        key,
        d =>
          d.rarity === old.rarity &&
          !!d.gem &&
          d.gem.family !== old.gem!.family &&
          d.targets(c.run).some(t => t.startsWith(target + '/')),
        -3,
        target,
      )
    )
      return board
  }
  const redraw = defineAction(
    'market.redraw',
    z.tuple([id]),
    (c: Journey, key) => {
      const p = phase(c.run)
      return update(c, { ...p, redrawUsed: true, sequence: p.sequence + 1, offers: redrawn(c, key)! })
    },
    { canExecute: (c, k) => !!redrawn(c, k) },
  )
  const actions = openActionWindow(
    {
      window: identity(
        content.revision,
        c.run.seed,
        c.run.serial,
        c.run.wins,
        phase(initial.run).merchant ? 'merchant' : 'market',
      ),
      sequence: phase(initial.run).sequence,
      state: initial,
    },
    [take, pass, buy, reroll, keepAndReroll, lockQuality, preserve, redraw],
    s => s.run.phase.kind !== 'reward',
  )
  return {
    actions,
    previewRoad: () => projectRoad(actions.checkpoint.state),
    changeRoad,
    redraw,
    take,
    pass,
    buy,
    reroll,
    keepAndReroll,
    preserve,
    lockQuality,
    consumeMushroom,
    qualityPrice,
    price,
    rerollPrice,
    targets,
  }
}
