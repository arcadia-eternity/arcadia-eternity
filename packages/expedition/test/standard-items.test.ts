import { expect, it } from 'vitest'
import { individualValueSpread } from '@arcadia-eternity/const'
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

it('raises only lower IVs for this run and caps supreme fruit at 31', () => {
  const ivs = { ...individualValueSpread(12), atk: 31 }
  let c = { run: { team: [{ id: 'lead', ivs }], relics: {} } } as unknown as Journey
  for (const [key, value] of [
    ['basic', 20],
    ['medium', 25],
    ['high', 30],
    ['supreme', 31],
  ] as const) {
    const fruit = standardRewards.item('training.iv.' + key)
    expect(fruit.targets(c.run)).toEqual(['lead'])
    c = fruit.apply(c, 'lead', standardRewards.benefits(c.run))
    expect(c.run.team[0].ivs).toEqual({ ...individualValueSpread(value), atk: 31 })
    expect(fruit.targets(c.run)).toEqual([])
  }
  expect(ivs.hp).toBe(12)
})
