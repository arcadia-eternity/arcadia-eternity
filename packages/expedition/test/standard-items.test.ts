import { createMember } from '../src/run/party'
import { expect, it } from 'vitest'
import { individualValueSpread } from '@arcadia-eternity/const'
import { prepareExpedition } from '../src/assembly'
import { config, data, groups, index } from './base'
import type { ExpeditionContent } from '../src/content'
import { standardRewards } from '../src/rewards/standard'
import type { Journey } from '../src/run/state'

it('uses original item names and the better of fixed and proportional recovery for ordinary medicines', () => {
  const c = {
    run: {
      team: [
        {
          id: 'lead',
          species: 'test',
          nature: 'Hardy',
          level: 100,
          ivs: individualValueSpread(0),
          evs: individualValueSpread(0),
          hp: 0.2,
        },
      ],
      modifiers: { relics: {} },
    },
  } as unknown as Journey
  // At level 100 with base HP 195 this fixture has exactly 500 HP.
  const content = {
    index: {
      getSpecies: () => ({ baseStats: { hp: 195 } }),
      getNature: () => ({ multipliers: { hp: 1 } }),
    },
  } as unknown as ExpeditionContent
  const bonuses = standardRewards.benefits(c.run)
  const recover = (id: string) => standardRewards.item(id).apply(c, 'lead', bonuses, content).run.team[0].hp
  expect(recover('potion')).toBeCloseTo(0.3)
  expect(recover('potion.large')).toBeCloseTo(0.45)
  expect(recover('potion.full')).toBeCloseTo(0.7)
  expect(recover('potion.max')).toBe(1)
  const fruit = standardRewards.item('training.level')
  expect(fruit.title).toBe('升级果')
  expect(fruit.targets(c.run)).toEqual([])
  c.run.team[0].level = 99
  expect(fruit.apply(c, 'lead', bonuses).run.team[0].level).toBe(100)
})

it('rolls one IV above its current value and shares the roll with the collection', () => {
  const ivs = { ...individualValueSpread(12), atk: 31 }
  const best = { ...individualValueSpread(15), atk: 31, hp: 30 }
  const content = { forSpecies: (id: string) => (id === 'evolved' ? { id: 'base' } : undefined) } as ExpeditionContent
  const c = {
    run: {
      seed: 'fruit',
      wins: 1,
      phase: { kind: 'reward', sequence: 0 },
      team: [{ id: 'lead', species: 'evolved', ivs }],
      modifiers: { relics: {} },
    },
    profile: { collection: { base: { best, candy: 2 } } },
  } as unknown as Journey
  const supreme = standardRewards
    .item('training.iv.supreme')
    .apply(c, 'lead/hp', standardRewards.benefits(c.run), content)
  expect(supreme.run.team[0].ivs.hp).toBe(31)
  expect(supreme.profile.collection.base.best.hp).toBe(31)

  for (const [key, rarity, min, max] of [
    ['basic', 'rare', 3, 5],
    ['medium', 'epic', 6, 10],
    ['high', 'legendary', 12, 18],
    ['supreme', 'mythic', 31, 31],
  ] as const) {
    const fruit = standardRewards.item('training.iv.' + key)
    expect(fruit.rarity).toBe(rarity)
    expect(fruit.ivGain).toEqual([min, max])
    expect(fruit.targets(c.run)).toContain('lead/hp')
    expect(fruit.targets(c.run)).not.toContain('lead/atk')
    const bonuses = standardRewards.benefits(c.run)
    expect(() => fruit.apply(c, 'lead', bonuses, content)).toThrow('Invalid aptitude fruit target')
    const rolls = new Set<number>()
    for (let i = 0; i < 128; i++) {
      const state = { ...c, run: { ...c.run, seed: String(i) } }
      const use = () => fruit.apply(state, 'lead/def', bonuses, content)
      const next = use()
      const def = next.run.team[0].ivs.def
      rolls.add(def)
      expect(use()).toEqual(next)
      expect(next.run.team[0].ivs).toEqual({ ...ivs, def })
      expect(next.profile.collection.base).toEqual({ best: { ...best, def }, candy: 2 })
      const hp = fruit.apply(state, 'lead/hp', bonuses, content)
      expect(hp.profile.collection.base.best.hp).toBe(Math.max(30, hp.run.team[0].ivs.hp))
    }
    expect(Math.min(...rolls)).toBe(Math.min(31, ivs.def + min))
    expect(Math.max(...rolls)).toBe(Math.min(31, ivs.def + max))
    const nearMax = { ...c, run: { ...c.run, team: [{ ...c.run.team[0], ivs: { ...ivs, hp: 30 } }] } }
    const capped = fruit.apply(nearMax, 'lead/hp', bonuses, content)
    expect(capped.run.team[0].ivs.hp).toBe(31)
    expect(fruit.targets(capped.run)).not.toContain('lead/hp')
  }
  expect(best.hp).toBe(30)
  expect(ivs.hp).toBe(12)
})

it('weights medicine by damage and missing HP independent of chapter', () => {
  const game = prepareExpedition({ config, groups }, data, index.revision, index.effectIds)
  const { rewards } = game
  const member = createMember(game, 'medicine', {
    species: 'pet_dilan',
    name: '迪兰',
    nature: 'Hardy',
    level: 100,
    ivs: individualValueSpread(24),
    skills: ['skill_paida'],
  })
  const weight = (wins: number, health: number[], id = 'potion', level = 100) =>
    rewards.drawWeight!(
      rewards.item(id),
      wins,
      health.map(hp => ({ ...member, hp, level })),
    )
  for (const id of ['revive', 'revive.full']) {
    expect(weight(1, [1, 0.5], id)).toBe(0)
    expect(weight(1, [1, 0, 0, 0, 0], id)).toBe(3 * weight(1, [1, 0], id))
  }
  expect(weight(1, [1, 0], 'revive')).toBe(3 * weight(1, [1, 0], 'revive.full'))
  expect(weight(1, [0, 1, 0.9])).toBe(0)
  expect(weight(1, [0.875], 'potion', 1)).toBe(0)
  expect(weight(10, [0.875])).toBe(1)
  expect(weight(55, [0.5, 0.5, 0.5, 0.5])).toBe(3)
  expect(weight(55, [0.8], 'potion.large')).toBe(0)
  expect(weight(55, [0.6], 'potion.full', 10)).toBe(0)
  expect(weight(55, [0.6], 'potion.full')).toBe(1)
  expect(weight(55, [0.6], 'potion.max')).toBe(0)
  expect(weight(55, [0.4], 'potion.max')).toBeGreaterThan(0)
  expect(weight(55, [0, 1, 1], 'revive.party')).toBe(0)
  expect(weight(55, [0, 1, 0, 1, 1, 1], 'revive.party')).toBe(1)
  expect(weight(55, [0, 0, 0, 0, 1, 1], 'revive.party')).toBe(3)
  const c = {
    run: { team: [0, 0.2, 0, 1].map(hp => ({ ...member, hp })), modifiers: { relics: {} } },
  } as unknown as Journey
  expect(
    rewards
      .item('revive.party')
      .apply(c, 'party', rewards.benefits(c.run))
      .run.team.map(m => m.hp),
  ).toEqual([1, 0.2, 1, 1])
})

it('prices healing and revival supplies against the same wave income', () => {
  const run = { wins: 60, modifiers: { relics: {} } } as Journey['run']
  const ids = ['potion', 'potion.large', 'potion.full', 'potion.max', 'revive', 'revive.full', 'revive.party']
  expect(ids.map(id => standardRewards.price(run, standardRewards.item(id), id !== 'revive.party'))).toEqual([
    328, 786, 1310, 2358, 5240, 7205, 13100,
  ])
})

it('unlocks fixed supplies on the 60-stop schedule and accelerates late income', () => {
  const { rewards } = prepareExpedition({ config, groups }, data, index.revision, index.effectIds)
  for (const [key, wins] of [
    ['potion', 1],
    ['revive', 1],
    ['potion.large', 7],
    ['potion.full', 25],
    ['memory-mushroom', 25],
    ['revive.full', 25],
    ['potion.max', 34],
  ] as const) {
    expect(rewards.supplies(wins - 1)).not.toContain(key)
    expect(rewards.supplies(wins)).toContain(key)
  }
  const ranges = [
    [1, 2],
    [1, 2, 3],
    [2, 3],
    [2, 3, 4],
    [3, 4],
    [3, 4, 5],
  ]
  for (const [chapter, sizes] of ranges.entries()) {
    const seen = new Set<number>()
    for (let i = 0; i < 50; i++) {
      const run = { seed: 'size-' + i, wins: chapter * 10 + 1 + (i % 10) }
      seen.add(rewards.shelfSize(run))
      if (run.wins >= 34)
        expect(rewards.supplies(run.wins)).toEqual([
          'potion',
          'potion.large',
          'potion.full',
          'potion.max',
          'revive',
          'revive.full',
          'memory-mushroom',
        ])
    }
    expect([...seen].sort()).toEqual(sizes)
  }
  expect([1, 10, 20, 40, 60].map(rewards.base)).toEqual([100, 190, 310, 710, 1310])
  expect([1, 5, 6, 59].map(rewards.rerollBase)).toEqual([150, 150, 250, 1250])
})

it('offers four effort tiers and stacks amplifiers additively within both caps', () => {
  const c = {
    run: { team: [{ id: 'lead', evs: individualValueSpread(0) }], modifiers: { relics: {} } },
  } as unknown as Journey
  const fruits = ['training.10', 'training.15', 'training.40', 'training.255'].map(id => standardRewards.item(id))
  const gains = (layers: number) => {
    c.run.modifiers.relics = layers ? { 'effort-amplifier': layers } : {}
    const benefits = standardRewards.benefits(c.run)
    return fruits.map(fruit => fruit.apply(c, 'lead/atk', benefits).run.team[0].evs.atk)
  }
  expect(fruits.every(fruit => fruit.category === 'effort')).toBe(true)
  expect(gains(0)).toEqual([60, 100, 160, 255])
  expect(gains(1)).toEqual([90, 150, 240, 255])
  expect(gains(2)).toEqual([120, 200, 255, 255])
  const stats = c.run.team[0].evs
  stats.atk = 200
  expect(gains(0)).toEqual([255, 255, 255, 255])
  stats.def = 255
  stats.hp = 50
  expect(gains(5)).toEqual([205, 205, 205, 205])
  stats.atk = 205
  for (const fruit of fruits) expect(fruit.targets(c.run)).toEqual([])
})

it('shows all nature modifiers before using medicine', () => {
  const { rewards } = prepareExpedition({ config, groups }, data, index.revision, index.effectIds)
  expect(rewards.item('nature.Modest').detail).toBe('特攻 +10%、物攻 -10%')
  expect(rewards.item('nature.Hardy').detail).toBe('性格无属性加减')
  expect(rewards.item('nature.base:nature-25').detail).toBe('物攻 +10%、物防 +10%、特攻 -10%、特防 -10%')
})

it('reserves legendary nature medicines for dual boosts', () => {
  const { rewards } = prepareExpedition({ config, groups }, data, index.revision, index.effectIds)
  expect(rewards.item('nature.Modest').rarity).toBe('rare')
  expect(rewards.item('nature.Hardy').rarity).toBe('rare')
  for (let id = 25; id <= 34; id++) {
    expect(rewards.item('nature.base:nature-' + id).rarity).toBe('legendary')
  }
})

it('weights eligible premium categories independently of variants and keeps the gem gates', () => {
  const { rewards: r } = prepareExpedition({ config, groups }, data, index.revision, index.effectIds)
  for (const [tier, expected, count] of [
    ['legendary', { gem: 36, relic: 26, 'capsule.rogue': 8, memory: 7, nature: 8, training: 8, effort: 7 }, 7],
    ['mythic', { gem: 50, relic: 25, 'capsule.master': 15, training: 10 }, 4],
  ] as const) {
    const pool = r.items.filter(d => d.rarity === tier)
    expect(pool.filter(d => d.category === 'relic')).toHaveLength(count)
    expect(Object.fromEntries(pool.map(d => [d.category, r.weight(d) / 2]))).toEqual(expected)
    for (const d of pool.filter(x => x.category === 'gem')) {
      const gate = d.partnerGem ? 30 : 20
      expect([gate, gate + 1, 48, 49].map(w => r.drawWeight!(d, w, []))).toEqual([0, 1, 1, 1.25])
    }
  }
  expect(r.legendaryPartnerShare).toBe(1 / 3)
  expect([r.tierWeight('legendary'), r.tierWeight('mythic')]).toEqual([5, 1])
})
