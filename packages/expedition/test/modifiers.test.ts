import { individualValueSpread } from '@arcadia-eternity/const'
import { expect, it } from 'vitest'
import { z } from 'zod'
import {
  archiveJourney,
  battleInput,
  checkpointFor,
  checkpointForWrite,
  collect,
  createMember,
  depart,
  enterBattle,
  expeditionSlots,
  journey,
  marketWindow,
  newProfile,
  readCheckpoint,
  restore,
  type Modifiers,
} from '../src'
import { emptyBenefits } from '../src/modifiers/benefits'
import { defineModifier, timedModifier } from '../src/modifiers/definition'
import { fatigue, ragePotion, rally, scout, tailwind } from '../src/modifiers/definitions'
import { advanceRoute, settleBattle } from '../src/modifiers/runtime'
import { chapterFor } from '../src/world/registry'
import { content } from './base'

const owner = { platform: 'lamp', account: 'modifiers' } as const
const starter = { family: 'dilan', name: '迪兰', nature: 'Hardy', skills: ['skill_paida'] }
const rules = { budget: 10, level: 20, stories: ['joseph', 'satan'] }

function start() {
  const profile = collect(content, newProfile('collection'), { ...starter, ivs: individualValueSpread(24) }, 'starter')
  return depart(content, { profile, attempts: 0, run: null }, 'modifiers', [starter], rules)
}

it.each(['same', 'older'])(
  'reads released active and parked runs at the %s revision without replaying grants',
  revision => {
    const a = start()
    const b = depart(content, { ...a, run: null }, 'other', [starter], rules)
    const current = checkpointFor(content, owner, 42, b, [{ run: a.run }])
    const { modifiers: _first, ...first } = a.run
    const { modifiers: _second, ...second } = b.run
    const input = {
      ...current,
      revision: revision === 'same' ? current.revision : '7.15.4',
      campaign: {
        ...current.campaign,
        run: {
          ...second,
          wins: 12,
          wildDoubles: 1,
          relics: { hourglass: 1, battery: 2 },
          nextRage: 30,
          nextRageCost: 15,
          tailwind: true,
          scoutedUntil: 20,
          regionalReroll: { since: 3, usedAt: 11, retired: undefined },
          savedPick: { wins: 12, used: false, retired: undefined },
          nectars: { sweet: 1, honey: 4, gardenia: 8 },
          phase: { kind: 'reward', round: 0, sequence: 0 },
        },
      },
      parked: [{ run: { ...first, wins: 10, relics: {}, treasureWin: 10, forfeitPick: 11, nextRage: 30 } }],
    }
    const original = structuredClone(input)
    const { save, losses } = readCheckpoint(content, owner, input)
    expect(input).toEqual(original)
    expect(losses).toEqual([])
    expect(save.sequence).toBe(42)
    const [parked, active] = expeditionSlots(save)
    expect(parked.run.modifiers).toEqual({ relics: {}, treasure: true, forfeit: 11, rally: true })
    const expectedModifiers = {
      relics: { hourglass: 1, battery: 2 },
      rally: true,
      fatigue: true,
      tailwind: true,
      scout: 20,
      hourglass: { since: 3, usedAt: 11 },
      preserve: { wins: 12, used: false },
      'nectar.sweet': 1,
      'nectar.honey': 4,
      'nectar.gardenia': 8,
    }
    expect(active.run.modifiers).toStrictEqual({
      ...expectedModifiers,
      hourglass: input.campaign.run.regionalReroll,
      preserve: input.campaign.run.savedPick,
    })
    const expected = { openingRage: 60, openingCost: 15, wildDoubleMultiplier: 64, preserve: true }
    expect(content.rewards.benefits(active.run)).toMatchObject(expected)
    const shop = marketWindow(content, journey(save.campaign))
    expect(shop.rerollPrice(shop.actions.checkpoint.state)).toBe(content.rewards.rerollBase(12))
    expect(settleBattle(parked.run, 'victory').modifiers).toEqual({ relics: {}, treasure: true, forfeit: 11 })
    const written = checkpointForWrite(save)
    expect(written.campaign.run!.modifiers).toStrictEqual(expectedModifiers)
    expect(written.parked).toStrictEqual(save.parked)
    expect(restore(content, owner, JSON.parse(JSON.stringify(written)), 'audit')).toEqual(written)
    expect(readCheckpoint(content, owner, written).save).toStrictEqual(written)
  },
)

it('ignores stale top-level effects in both slots and keeps report and history relics on rewrite', () => {
  const first = start()
  first.run.modifiers.relics = { battery: 2 }
  first.run.phase = { kind: 'failed' }
  const archived = archiveJourney(first)
  const parked = depart(content, { ...archived, run: null }, 'parked', [starter], rules)
  const active = depart(content, { ...parked, run: null }, 'active', [starter], rules)
  active.run.wins = 10
  active.run.modifiers = { relics: { 'treasure-bowl': 1 }, 'potion.rage': 1 }
  active.run.report = { income: 120, relics: ['treasure-bowl'], tickets: {}, hatched: [], growth: [] }
  const current = checkpointFor(content, owner, 7, active, [{ run: parked.run }])
  const stale = {
    relics: { battery: 1 },
    nectars: { honey: 5 },
    regionalReroll: { since: 1 },
    savedPick: { wins: 10, used: false },
    nextRage: 30,
    nextRageCost: 15,
    tailwind: true,
    scoutedUntil: 20,
    treasureWin: 10,
    forfeitPick: 10,
    ragePotionBattles: 3,
  }
  const input = {
    ...current,
    campaign: { ...current.campaign, run: { ...active.run, ...stale } },
    parked: [{ run: { ...parked.run, ...stale } }],
  }
  const { save, losses } = readCheckpoint(content, owner, input)
  expect(losses).toEqual([])
  expect(content.rewards.benefits(save.campaign.run!)).toEqual(content.rewards.benefits(active.run))
  expect(content.rewards.benefits(save.parked![0].run)).toEqual(content.rewards.benefits(parked.run))
  expect(() => restore(content, owner, input, 'audit')).toThrow(/unrecognized_keys/)
  const written = checkpointForWrite(save)
  expect(written).toStrictEqual(current)
  expect(written.campaign.run!.report!.relics).toEqual(['treasure-bowl'])
  expect(written.campaign.profile.history[0].relics).toEqual({ battery: 2 })
  expect(restore(content, owner, written, 'audit')).toStrictEqual(written)
})

it('retires expired reports and regional privileges in old saves but keeps the permanent bottle', () => {
  const c = start()
  const { modifiers: _empty, ...run } = c.run
  const legacy = {
    ...run,
    wins: 57,
    relics: { hourglass: 1 },
    scoutedUntil: 48,
    regionalReroll: { since: 4, usedAt: 21 },
  }
  const save = checkpointFor(content, owner, 1, c)
  const loaded = restore(content, owner, { ...save, campaign: { ...c, run: legacy } }).campaign.run!
  expect(loaded.modifiers).toEqual({ relics: { hourglass: 1 } })
  expect(content.rewards.benefits(loaded).lockQuality).toBe(true)
  expect(content.rewards.modifierViews(loaded).map(view => view.id)).toEqual(['hourglass'])
})

it('keeps extra fields inert on read and emits only registered state on the next save', () => {
  const c = start()
  const cp = checkpointFor(content, owner, 1, c)
  const modifiers = {
    relics: { hourglass: 1 },
    hourglass: { since: 1, retired: undefined },
    preserve: { wins: 5, used: false, retired: 9 },
    unknownEffect: { turns: 2 },
  }
  const input = { ...cp, campaign: { ...c, run: { ...c.run, wins: 5, modifiers } } }
  const loaded = restore(content, owner, input)
  expect(loaded.campaign.run!.modifiers).toStrictEqual(modifiers)
  expect(content.rewards.benefits(loaded.campaign.run!)).toMatchObject({ freeReroll: true, preserve: true })
  expect(() => restore(content, owner, input, 'audit')).toThrow(/unrecognized_keys/)
  const written = checkpointForWrite(loaded)
  expect(written.campaign.run!.modifiers).toStrictEqual({
    relics: { hourglass: 1 },
    hourglass: { since: 1 },
    preserve: { wins: 5, used: false },
  })
  expect(restore(content, owner, written, 'audit')).toStrictEqual(written)
  expect(loaded.campaign.run!.modifiers).toStrictEqual(modifiers)
})

it('validates durations, private state, ownership and chapter chronology', () => {
  const c = start()
  const cp = checkpointFor(content, owner, 1, c)
  const save = (modifiers: Modifiers) => ({ ...cp, campaign: { ...c, run: { ...c.run, wins: 5, modifiers } } })
  const stored = save({ relics: {}, 'potion.rage': 4, 'nectar.sweet': 0, 'nectar.honey': 6 })
  const loaded = restore(content, owner, stored)
  expect(loaded.campaign.run!.modifiers['potion.rage']).toBe(3)
  expect(loaded.campaign.run!.modifiers['nectar.honey']).toBe(5)
  expect(content.rewards.benefits(loaded.campaign.run!).wildDoubleMultiplier).toBe(4)
  expect(checkpointForWrite(loaded).campaign.run!.modifiers['nectar.sweet']).toBeUndefined()
  expect(() => restore(content, owner, save({ relics: {}, 'nectar.sweet': -1 }))).toThrow()
  for (const state of [
    { 'potion.rage': 0 },
    { 'potion.rage': 4 },
    { 'nectar.honey': 6 },
    { 'nectar.gardenia': 11 },
    { 'nectar.sweet': -1 },
  ]) {
    const bad = save({ relics: {}, ...state })
    expect(() => restore(content, owner, bad, 'audit')).toThrow()
    expect(() => checkpointForWrite(bad)).toThrow()
  }
  const invalid: Modifiers[] = [
    { relics: {}, 'nectar.sweet': 1 },
    { relics: {}, hourglass: { since: 2 } },
    { relics: { hourglass: 1 }, hourglass: { since: 2, usedAt: 2 } },
    { relics: { hourglass: 1 }, hourglass: { since: 2, usedAt: 6 } },
    { relics: {}, preserve: { wins: 6, used: false } },
    { relics: {}, treasure: true },
    { relics: {}, scout: 4 },
  ]
  for (const modifiers of invalid) expect(() => restore(content, owner, save(modifiers), 'audit')).toThrow()
})

it('caps positive rage before taxing the opener and leaves a preview replayable', () => {
  const c = start()
  c.run = content.rewards.grantRelic(content.rewards.grantRelic(c.run, 'battery'), 'battery')
  const boosted = rally.grant(fatigue.grant(tailwind.grant(ragePotion.grant(c))))
  const foe = createMember(content, 'opponent', {
    species: 'pet_xiuxiu',
    name: '休休',
    skills: ['skill_lizhua'],
    nature: 'Hardy',
    level: 5,
    ivs: individualValueSpread(10),
  })
  const { run } = enterBattle(boosted, { kind: 'wild', id: 'field', enemies: [foe] })
  const before = structuredClone(run)
  const input = battleInput(run, content)
  expect(Object.values(input.options!.opening!.players!)[0].rage).toBe(85)
  expect(battleInput(run, content)).toEqual(input)
  expect(settleBattle(run, 'victory').modifiers).toEqual({ relics: { battery: 2 }, 'potion.rage': 2 })
  expect(run).toEqual(before)
  expect(c.run.modifiers).toEqual({ relics: { battery: 2 } })
})

it('cleans up a removed relic and expires only the correct scouting boundary on a peaceful stop', () => {
  const c = start()
  c.run.wins = 9
  const granted = content.rewards.grantRelic(c.run, 'hourglass', 'event')
  const removed = content.rewards.consumeRelic(granted, 'hourglass')
  expect(granted.modifiers.hourglass).toEqual({ since: 9 })
  expect(removed.modifiers).toEqual({ relics: {} })
  expect(() => content.rewards.consumeRelic(removed, 'hourglass')).toThrow()
  const mapped = scout.grant(scout.grant(ragePotion.grant(c), 20), 10)
  expect(content.rewards.benefits(mapped.run).scoutUntil).toBeUndefined()
  const entered = advanceRoute(mapped.run)
  expect(content.rewards.benefits(entered).scoutUntil).toBe(20)
  expect(advanceRoute({ ...entered, wins: 19 }).modifiers).toEqual({ relics: {}, 'potion.rage': 3 })
})

// Test-only definitions exercise extension points without changing the reward pool.
it('supports refresh, capped extension and independently expiring trigger counts', () => {
  const options = {
    name: '强化',
    detail: '首发强化',
    duration: 5,
    clock: 'battle' as const,
    contribute: (b: ReturnType<typeof emptyBenefits>) => {
      b.leadMarks.push({ baseId: 'test/attack' })
    },
  }
  const refresh = timedModifier('test.attack', options)
  const stack = timedModifier('test.stack', { ...options, duration: 2, stackLimit: 5 })
  const c = start()
  const spent = refresh.battle(refresh.grant(c).run, 'victory')
  expect(refresh.get(spent)).toBe(4)
  const restored = refresh.grant({ ...c, run: spent })
  expect(refresh.view(restored.run)?.remaining).toBe(5)
  const b = emptyBenefits()
  refresh.contribute(restored.run, b)
  expect(b.leadMarks).toEqual([{ baseId: 'test/attack' }])
  const stacked = stack.grant(stack.grant(stack.grant(restored)))
  expect(stack.get(stacked.run)).toBe(5)
  expect(stack.full(stacked.run)).toBe(true)
  const counter = defineModifier('test.counter', z.int().min(1).max(3), {
    acquire: () => 3,
    market: (charges, action) => (action !== 'purchase' ? charges : charges > 1 ? charges - 1 : undefined),
  })
  let run = counter.grant(stacked).run
  for (const n of [2, 1, undefined]) {
    run = counter.market(run, 'purchase')
    expect(counter.get(run)).toBe(n)
  }
  expect(stack.get(run)).toBe(5)
})

it('can model a first-purchase discount with only a private regional receipt', () => {
  const discount = defineModifier('coupon', z.strictObject({ region: z.int().optional() }), {
    relic: () => ({}),
    contribute(b, state, wins) {
      if (state.region !== chapterFor(wins - 1)) b.discountPercent += 10
    },
    market: (state, action, wins) => (action === 'purchase' ? { region: chapterFor(wins - 1) } : state),
  })
  const run = discount.relic({ wins: 10, modifiers: { relics: { coupon: 1 } } }, 'reward')
  function quote(at: typeof run) {
    const b = emptyBenefits()
    discount.contribute(at, b)
    return b.discountPercent
  }
  expect(quote(run)).toBe(10)
  expect(quote(run)).toBe(10)
  const paid = discount.market(run, 'purchase')
  expect(quote(paid)).toBe(0)
  expect(quote({ ...paid, wins: 11 })).toBe(10)
  expect(quote(run)).toBe(10)
})
