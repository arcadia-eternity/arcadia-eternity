import { expect, it } from 'vitest'
import { openActionWindow } from '@arcadia-eternity/battle/systems'
import { individualValueSpread, readNatureCatalog } from '@arcadia-eternity/const'
import {
  award,
  starterRibbons,
  checkpointFor,
  readCheckpoint,
  restore,
  collect,
  createDiscount,
  createHatchery,
  createHiddenUnlock,
  departureCost,
  familyLearning,
  newProfile,
  profileSchema,
  registerExpedition,
} from '../src'
import { slot, resolveRoll, zeroPity } from '../src/profile/eggs'
import { config, content, data, groups, index } from './base'

const h = createHatchery(content)
const dilan = { family: 'dilan', ivs: individualValueSpread(10), nature: 'Hardy' }
const fresh = () => collect(content, newProfile('arcadia'), dilan, 'starter')

it('retains old ribbons without paying again or guessing legacy counts from device history', () => {
  const owner = { platform: 'lamp', account: 'test' } as const
  const profile = collect(content, fresh(), { ...dilan, family: 'xiuxiu' }, 'starter')
  profile.clears = 2
  profile.ribbons = ['dilan', 'xiuxiu']
  const old = checkpointFor(content, owner, 0, { profile, attempts: 2, run: null })
  const legacy = readCheckpoint(content, owner, old).save.campaign.profile
  expect(starterRibbons(legacy).get('dilan')).toEqual({ count: 1, incomplete: true })
  const clear = { kind: 'clear', starters: ['dilan'], team: ['dilan'] } as const
  const paid = award(legacy, clear)
  expect(legacy.collection.dilan.starterClears).toBeUndefined()
  expect(paid.tickets.plus).toBe(0)
  expect(starterRibbons(paid).get('dilan')).toEqual({ count: 2, incomplete: true })
  const once = award({ ...legacy, clears: 1 }, clear)
  expect(starterRibbons(once).get('dilan')).toEqual({ count: 2 })
  expect(starterRibbons(once).get('xiuxiu')).toEqual({ count: 1 })
})

it('keeps independent ruleset counters through repeats, capture and save round trips', () => {
  const owner = { platform: 'lamp', account: 'test' } as const
  const profile = fresh()
  profile.collection.dilan.starterClears = { other: { count: 1 } }
  const clear = { kind: 'clear', starters: ['dilan', 'dilan'], team: ['dilan'] } as const
  const paid = award(profile, clear)
  expect(paid.tickets.plus).toBe(1)
  const next = collect(content, award(paid, clear), dilan, 'capture')
  const save = checkpointFor(content, owner, 1, { profile: next, attempts: 3, run: null })
  const restored = restore(content, owner, JSON.parse(JSON.stringify(save)), 'audit').campaign.profile
  expect(restored.collection.dilan.starterClears).toEqual({ standard: { count: 2 }, other: { count: 1 } })
  next.collection.dilan.starterClears!.standard.count = 3
  expect(() => restore(content, owner, { ...save, campaign: { ...save.campaign, profile: next } }, 'audit')).toThrow(
    'Invalid starter clear count',
  )
})

it('counts every slot, including the two separate legendary rolls', () => {
  for (const m of ['moves', 'legendary'] as const) {
    const counts = Array.from({ length: 256 }, (_, n) => slot(n, m)).reduce<Record<string, number>>(
      (a, t) => ({ ...a, [t]: (a[t] ?? 0) + 1 }),
      {},
    )
    expect(counts).toEqual({
      common: m === 'moves' ? 203 : 202,
      rare: 44,
      epic: 7,
      legendary: 1,
      special: 1,
      ...(m === 'legendary' ? { featured: 1 } : {}),
    })
  }
  expect(h.banner(0)).not.toBe(h.banner(1))
  expect(h.banner(0)).toBe(createHatchery(content).banner(0))
})
it('prioritizes unmet tiers only on a common roll and counts featured misses twice', () => {
  const p = { rare: 9, epic: 59, legendary: 412 }
  expect(resolveRoll(0, 'legendary', p)).toMatchObject({ tier: 'special', misses: { legendary: 414 } })
  const a = resolveRoll(55, 'moves', p)
  expect(a.tier).toBe('legendary')
  const b = resolveRoll(55, 'moves', a.misses)
  expect(b.tier).toBe('epic')
  expect(resolveRoll(55, 'moves', b.misses).tier).toBe('rare')
  expect(resolveRoll(53, 'legendary', zeroPity())).toMatchObject({
    tier: 'legendary',
    featured: true,
    misses: { legendary: 0 },
  })
})
it('replays a paid draw exactly once and never accepts a partial batch', () => {
  const p = award(fresh(), { kind: 'clear', starters: ['dilan'], team: ['dilan'] })
  const cp = { window: 'account', sequence: 0, state: p }
  const open = () => openActionWindow(cp, [h.draw, h.exchange], () => false)
  const w = open()
  w.execute(h.draw('legendary', 'gold', 12))
  const after = w.checkpoint.state
  expect(after.eggs).toHaveLength(25)
  expect(after.eggs.some(e => e.tier === 'epic')).toBe(true)
  expect(after.tickets.gold).toBe(0)
  expect(p.tickets.gold).toBe(1)
  expect(p.eggs).toEqual([])
  const restored = open()
  restored.replay(JSON.parse(JSON.stringify(w.records[0])))
  expect(restored.checkpoint).toEqual(w.checkpoint)
  expect(() => restored.replay(w.records[0])).toThrow(/sequence/)
  expect(() => w.execute(h.draw('moves', 'gold', 12))).toThrow()
  let full = { ...p, tickets: { ...p.tickets, gold: 5 } }
  for (let i = 0; i < 3; i++) full = h.draw.execute(full, ['moves', 'gold', 12])
  expect(() => h.draw.execute(full, ['moves', 'gold', 12])).toThrow()
  expect(full.eggs.length).toBe(75)
  expect(full.tickets.gold).toBe(2)
})
it('hatches in serial order across saves, respecting species pity and excluding candy and banner eggs', () => {
  const p = fresh()
  const ready = profileSchema.parse({
    ...p,
    serial: 4,
    duplicates: { rare: 9, legendary: 9, epic: 0 },
    eggs: [
      { tier: 'rare', serial: 0, remaining: 1, source: 'moves' },
      { tier: 'legendary', serial: 1, remaining: 1, source: 'legendary', target: h.banner(0) },
      { tier: 'rare', serial: 2, remaining: 1, source: 'candy', target: 'dilan' },
      { tier: 'common', serial: 3, remaining: 10, source: 'legendary' },
    ],
  })
  const { profile, hatched } = h.victory(ready)
  expect(hatched.map(a => a.family)).toEqual(['xiuxiu', h.banner(0), 'dilan'])
  expect(profile.duplicates).toEqual({ rare: 0, epic: 0, legendary: 9 })
  expect(profile.eggs).toEqual([{ ...ready.eggs[3], remaining: 9 }])
  expect(profile.collection.dilan.hidden).toHaveLength(1)
  expect(profile.collection.dilan.hidden).not.toContain('skill_dixiulazhinu')
  expect(profile.collection.dilan.hatched).toBe(1)
  expect(profile.collection.dilan.candy).toBe(2)
  expect(h.victory(profileSchema.parse(JSON.parse(JSON.stringify(ready))))).toEqual({ profile, hatched })
  const retired = { ...ready, eggs: [{ ...ready.eggs[1], target: 'sadan' }] }
  expect(h.victory(retired)).toEqual({ profile: { ...retired, wins: retired.wins + 1 }, hatched: [] })
})
it('gives candy and machine eggs the same tier IV guarantee', () => {
  for (const [tier, floor] of [
    ['common', 20],
    ['rare', 25],
    ['epic', 30],
    ['special', 30],
    ['legendary', 31],
  ] as const) {
    for (const source of ['moves', 'legendary'] as const) {
      for (let serial = 0; serial < 24; serial++) {
        const p = { ...fresh(), serial: serial + 1 }
        const egg = { tier, serial, remaining: 1 }
        const pet = h.victory({ ...p, eggs: [{ ...egg, source }] }).hatched[0]
        const candy = h.victory({ ...p, eggs: [{ ...egg, source: 'candy', target: pet.family }] }).hatched[0]
        if (tier === 'legendary' && source === 'legendary') {
          const banner = h.victory({ ...p, eggs: [{ ...egg, source, target: pet.family }] }).hatched[0]
          expect(banner.ivs).toEqual(candy.ivs)
        }
        expect(Math.max(...Object.values(candy.ivs))).toBeGreaterThanOrEqual(floor)
        expect(Math.max(...Object.values(pet.ivs))).toBeGreaterThanOrEqual(floor)
      }
    }
  }
})
it('applies per-stat maxima, ribbon rewards and exclusive candy spending without changing past records', () => {
  const p = collect(content, fresh(), { ...dilan, ivs: { ...individualValueSpread(4), spe: 31 } }, 'hatch')
  expect(p.collection.dilan.best).toEqual({ ...individualValueSpread(10), spe: 31 })
  expect(departureCost(content, p, 'dilan')).toBe(3)
  const reduced = createDiscount(content).execute(p, ['dilan'])
  expect(departureCost(content, reduced, 'dilan')).toBe(2)
  expect(() => h.exchange.execute(reduced, ['dilan'])).toThrow()
  const paid = h.exchange.execute(p, ['dilan'])
  expect(paid.eggs[0]).toMatchObject({ target: 'dilan', remaining: 25 })
  expect(paid.collection.dilan.candy).toBe(0)
  const win = { kind: 'clear', starters: ['dilan'], team: ['dilan'] } as const
  const twice = award(award(p, win), win)
  expect(twice.tickets).toEqual({ regular: 0, plus: 1, premium: 1, gold: 1 })
  expect(twice.collection.dilan.candy).toBe(p.collection.dilan.candy + 2)
})
it('charges the selected family once per move and keeps exclusive trials locked', () => {
  const unlock = createHiddenUnlock(content)
  const skill = 'skill_shuihuajianshe'
  const early = collect(content, fresh(), dilan, 'capture')
  expect(early.collection.dilan.candy).toBe(1)
  expect(() => unlock.execute(early, ['dilan', skill])).toThrow()
  const ready = collect(content, collect(content, early, dilan, 'hatch'), dilan, 'hatch')
  const offers = familyLearning(content, ready, 'pet_dilan', id => id)
  expect(offers.filter(m => m.candyPrice === 2).map(m => m.id)).toEqual(content.family('dilan').common)
  expect(offers.filter(m => m.candyPrice === 3).map(m => m.id)).toEqual(content.family('dilan').rare)
  const rare = 'skill_ruodianbiaoji'
  const two = collect(content, fresh(), dilan, 'hatch')
  expect(() => unlock.execute(two, ['dilan', rare])).toThrow()
  for (const id of ['skill_dixiulazhinu', 'skill_paida', 'unknown']) {
    expect(unlock.canExecute(ready, ['dilan', id])).toBe(false)
    expect(() => unlock.execute(ready, ['dilan', id])).toThrow()
  }
  expect(() => unlock.execute(newProfile('empty'), ['dilan', skill])).toThrow()
  const paid = unlock.execute(ready, ['dilan', skill])
  expect(paid.collection.dilan).toEqual({ ...ready.collection.dilan, hidden: [skill], candy: 3 })
  expect(ready.collection.dilan).toMatchObject({ hidden: [], candy: 5 })
  expect(() => unlock.execute(paid, ['dilan', skill])).toThrow()
  expect(unlock.canExecute(paid, ['dilan', 'skill_yanmo'])).toBe(true)
  const both = unlock.execute(paid, ['dilan', rare])
  expect(both.collection.dilan).toEqual({ ...ready.collection.dilan, hidden: [skill, rare], candy: 0 })
})
it('validates base family ownership, trial exclusivity and loaded references before play', () => {
  for (const common of [['skill_dixiulazhinu'], ['skill_paida'], ['skill_unknown']]) {
    expect(() =>
      registerExpedition(index, groups, { ...config, families: [{ ...config.families[0], common }] }),
    ).toThrow()
  }
  expect(content.forSpecies('pet_didilan')?.id).toBe('dilan')
  expect(content.forSpecies('pet_baozousadan')).toBeUndefined()
})
it('checks both collection coverage and mandatory families before unlocking a finale, with no egg bypass', () => {
  const gate = { minimum: 2, roster: ['dilan', 'xiuxiu', 'laao'], required: ['buer'] }
  const families = config.families.map(f => (f.id === 'sadan' ? { ...f, finale: gate } : f))
  const game = registerExpedition(index, groups, {
    ...config,
    families: families.map(f =>
      f.id === 'sadan' ? { ...f, egg: { tier: 'legendary', requiresCollection: true, weight: 1, candy: 5 } } : f,
    ),
  })
  const boss = game.family('sadan')
  const before = collect(game, fresh(), { ...dilan, family: 'xiuxiu' }, 'capture')
  expect(game.canCapture(boss, before, 'final')).toBe(false)
  expect(() => collect(game, before, { ...dilan, family: 'sadan' }, 'capture')).toThrow()
  const ready = collect(game, before, { ...dilan, family: 'buer' }, 'capture')
  expect(game.canCapture(boss, ready, 'final')).toBe(true)
  expect(game.canCapture(boss, ready, 'wild')).toBe(false)
  expect(() => collect(game, ready, { ...dilan, family: 'sadan' }, 'hatch')).toThrow()
  const caught = collect(game, ready, { ...dilan, family: 'sadan' }, 'capture')
  expect(collect(game, caught, { ...dilan, family: 'sadan' }, 'hatch').collection.sadan.hatched).toBe(1)
  expect(() =>
    registerExpedition(index, groups, {
      ...config,
      families: families.map(f => (f.id === 'sadan' ? { ...f, egg: { tier: 'legendary', weight: 1, candy: 5 } } : f)),
    }),
  ).toThrow()
})

it('opens random and featured legendary slots only after collecting each gated family', () => {
  const gated = registerExpedition(index, groups, {
    ...config,
    families: config.families.map(f =>
      f.id === 'maoguai' ? { ...f, egg: { ...f.egg!, requiresCollection: true } } : f,
    ),
  })
  const machine = createHatchery(gated)
  const locked = { ...fresh(), duplicates: { ...zeroPity(), legendary: 9 } }
  const unlocked = collect(gated, locked, { ...dilan, family: 'maoguai' }, 'capture')
  const rotation = (p: typeof locked) => [0, 1].map(day => machine.banner(day, p))
  expect(rotation(locked)).toEqual(['lanmiao', 'lanmiao'])
  expect(rotation(unlocked)).toContain('maoguai')
  const results = (p: typeof locked) =>
    new Set(
      Array.from(
        { length: 50 },
        (_, serial) =>
          machine.victory({ ...p, eggs: [{ tier: 'legendary', serial, remaining: 1, source: 'moves' }] }).hatched[0]
            .family,
      ),
    )
  expect(results(locked)).toEqual(new Set(['lanmiao']))
  expect(results({ ...unlocked, duplicates: zeroPity() })).toEqual(new Set(['lanmiao', 'maoguai']))
  expect(() => collect(gated, locked, { ...dilan, family: 'maoguai' }, 'hatch')).toThrow()
  const pending = profileSchema.parse({
    ...locked,
    serial: 1,
    eggs: [{ tier: 'legendary', serial: 0, remaining: 2, source: 'legendary', target: 'maoguai' }],
  })
  const paused = machine.victory(pending)
  expect(paused).toEqual({ profile: { ...pending, wins: 1 }, hatched: [] })
  const caught = collect(gated, paused.profile, { ...dilan, family: 'maoguai' }, 'capture')
  expect(machine.victory(caught, 2).hatched.map(pet => pet.family)).toEqual(['maoguai'])
})

it('keeps the exact same egg tier roll for each focus and prefers unknown natures inside that tier', () => {
  const natures = readNatureCatalog(data.natures).map(n => n.id)
  const game = registerExpedition(index, groups, { ...config, natures })
  const hatchery = createHatchery(game)
  const p = fresh()
  p.collection.dilan.candy = 2
  expect(hatchery.exchange.canExecute(p, ['dilan', 'hp'])).toBe(false)
  const paid = hatchery.exchange.execute(p, ['dilan', 'atk'])
  const owner = { platform: 'lamp', account: 'focus' } as const
  const save = checkpointFor(game, owner, 1, { profile: paid, attempts: 0, run: null })
  const restored = restore(game, owner, JSON.parse(JSON.stringify(save)), 'audit').campaign.profile
  expect(restored.eggs[0].focus).toBe('atk')
  const boosted = (n: string) => game.wildNaturePools.doubleBoost.includes(n)
  for (const focus of ['atk', 'def', 'spa', 'spd', 'spe'] as const) {
    const known = new Set<string>()
    for (let serial = 0; serial < 64; serial++) {
      const egg = { ...restored.eggs[0], remaining: 1, serial }
      const original = hatchery.victory({ ...p, eggs: [{ ...egg, source: 'trainer', focus: undefined }] }).hatched[0]
      const result = hatchery.victory({
        ...p,
        eggs: [{ ...egg, focus }],
        collection: {
          dilan: { ...p.collection.dilan, natures: ['Hardy', ...known] },
        },
      }).hatched[0]
      expect(result).toEqual({ ...original, nature: result.nature })
      expect(boosted(result.nature)).toBe(boosted(original.nature))
      expect(index.getNature(result.nature).multipliers[focus]).toBeGreaterThan(1)
      if ([...known].filter(n => boosted(n) === boosted(result.nature)).length < 4)
        expect(known.has(result.nature)).toBe(false)
      known.add(result.nature)
    }
    expect(known.size).toBe(8)
  }
})
