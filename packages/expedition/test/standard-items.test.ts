import { expect, it } from 'vitest'
import { individualValueSpread } from '@arcadia-eternity/const'
import { prepareExpedition } from '../src/assembly'
import { config, data, groups, index } from './base'
import type { ExpeditionContent } from '../src/content'
import { standardRewards } from '../src/rewards/standard'
import type { Journey } from '../src/run/state'

it('uses original item names and fixed HP recovery for ordinary medicines', () => {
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
      relics: {},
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
  expect(recover('potion')).toBeCloseTo(0.24)
  expect(recover('potion.large')).toBeCloseTo(0.4)
  expect(recover('potion.full')).toBeCloseTo(0.8)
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
      relics: {},
    },
    profile: { collection: { base: { best, candy: 2 } } },
  } as unknown as Journey
  const supreme = standardRewards
    .item('training.iv.supreme')
    .apply(c, 'lead/hp', standardRewards.benefits(c.run), content)
  expect(supreme.run.team[0].ivs.hp).toBe(31)
  expect(supreme.profile.collection.base.best.hp).toBe(31)

  for (const [key, value] of [
    ['basic', 20],
    ['medium', 25],
    ['high', 30],
    ['supreme', 31],
  ] as const) {
    const fruit = standardRewards.item('training.iv.' + key)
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
    expect(Math.min(...rolls)).toBe(value)
    expect(Math.max(...rolls)).toBe(31)
    const nearMax = { ...c, run: { ...c.run, team: [{ ...c.run.team[0], ivs: { ...ivs, hp: 30 } }] } }
    const capped = fruit.apply(nearMax, 'lead/hp', bonuses, content)
    expect(capped.run.team[0].ivs.hp).toBe(31)
    expect(fruit.targets(capped.run)).not.toContain('lead/hp')
  }
  expect(best.hp).toBe(30)
  expect(ivs.hp).toBe(12)
})

it('weights healing and revival by team condition and chapter', () => {
  const { rewards } = prepareExpedition({ config, groups }, data, index.revision, index.effectIds)
  const weight = (wins: number, health: number[], id = 'potion') =>
    rewards.drawWeight!(
      rewards.item(id),
      wins,
      health.map(hp => ({ hp, level: 50 })),
    )
  for (const id of ['revive', 'revive.full']) {
    expect(rewards.item(id).drawPool).toBe('revive')
    expect(weight(1, [1, 0.5], id)).toBe(0)
    expect(weight(1, [1, 0, 0, 0, 0], id)).toBe(3 * weight(1, [1, 0], id))
  }
  expect([20, 21, 40, 41].map(n => weight(n, [1, 0], 'revive'))).toEqual([1.5, 1, 1, 0.6])
  expect([20, 21, 40, 41].map(n => weight(n, [1, 0], 'revive.full'))).toEqual([0.75, 1.5, 1.5, 2.5])
  expect(weight(1, [0, 1, 0.9])).toBe(0.5)
  expect(weight(10, [0.875])).toBe(1.5)
  expect(weight(10, [0.5, 0.5, 0.5, 0.5])).toBe(3.5)
  expect([11, 20, 21, 30, 31, 40, 41, 55].map(n => weight(n, [0.5]))).toEqual([1.25, 1.25, 1, 1, 0.4, 0.4, 0.15, 0.15])
  for (const id of ['potion.large', 'potion.full', 'potion.rage']) {
    expect(weight(1, [0.5], id)).toBe(1)
    expect(weight(50, [0.5], id)).toBe(1)
  }
})

it('offers four effort tiers and stacks amplifiers additively within both caps', () => {
  const c = {
    run: { team: [{ id: 'lead', evs: individualValueSpread(0) }], relics: {} },
  } as unknown as Journey
  const fruits = ['training.10', 'training.15', 'training.40', 'training.255'].map(id => standardRewards.item(id))
  const gains = (layers: number) => {
    c.run.relics = layers ? { 'effort-amplifier': layers } : {}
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
