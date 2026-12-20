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

it('raises team and family IVs independently and caps supreme fruit at 31', () => {
  const ivs = { ...individualValueSpread(12), atk: 31 }
  const best = { ...individualValueSpread(15), atk: 31, hp: 30 }
  const content = { forSpecies: (id: string) => (id === 'evolved' ? { id: 'base' } : undefined) } as ExpeditionContent
  let c = {
    run: { team: [{ id: 'lead', species: 'evolved', ivs }], relics: {} },
    profile: { collection: { base: { best, candy: 2 } } },
  } as unknown as Journey
  const supreme = standardRewards
    .item('training.iv.supreme')
    .apply(c, 'lead/hp', standardRewards.benefits(c.run), content)
  expect(supreme.run.team[0].ivs.hp).toBe(13)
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
    c = fruit.apply(c, 'lead/hp', bonuses, content)
    expect(c.profile.collection.base).toEqual({ best: { ...best, hp: Math.max(30, value) }, candy: 2 })
    expect(c.run.team[0].ivs).toEqual({ ...ivs, hp: value })
    expect(fruit.targets(c.run)).not.toContain('lead/hp')
    expect(fruit.targets(c.run)).toContain('lead/def')
  }
  const defense = standardRewards
    .item('training.iv.basic')
    .apply(c, 'lead/def', standardRewards.benefits(c.run), content)
  expect(defense.run.team[0].ivs).toEqual({ ...ivs, hp: 31, def: 20 })
  expect(defense.profile.collection.base.best).toEqual({ ...best, hp: 31, def: 20 })
  expect(best.hp).toBe(30)
  expect(ivs.hp).toBe(12)
})

it('weights healing and revival by team condition and chapter', () => {
  const { rewards } = prepareExpedition({ config, groups }, data, index.revision, index.effectIds)
  const weight = (wins: number, health: number[], id = 'potion') =>
    rewards.drawWeight!(
      rewards.item(id),
      wins,
      health.map(hp => ({ hp })),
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
