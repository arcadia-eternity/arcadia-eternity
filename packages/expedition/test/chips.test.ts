import { it, expect } from 'vitest'
import { individualValueSpread } from '@arcadia-eternity/const'
import {
  collect,
  depart,
  newProfile,
  registerExpedition,
  registerRewards,
  standardEconomy,
  checkpointFor,
  restore,
  type Journey,
} from '../src'
import { chipRewards, naturalGrowth } from '../src/standard/chips'
import { groups, index, config } from './base'

const branches = index.species.filter(s => s.num && s.num >= 92 && s.num <= 108).map(s => s.id)
const chips = chipRewards(index, id => id)
const added = ['lanbo', 'lafa', 'yingfei', 'yite']
const rewards = registerRewards({ ...standardEconomy, weights: { ...standardEconomy.weights, chip: 1 }, items: chips })
const content = registerExpedition(
  index,
  [
    ...groups.filter((g: { id: string }) => g.id !== 'yite' && !branches.includes('pet_' + g.id)),
    { id: 'yite', species: ['pet_yite', ...branches] },
  ],
  {
    ...config,
    families: [...config.families, ...added.map(id => ({ ...config.families[1], id, starter: 'pet_' + id }))],
  },
  rewards,
)
const scope = { platform: 'lamp', account: 'evolution' } as const
function make(family: string, level: number) {
  const species = 'pet_' + family
  const start = {
    family,
    name: family,
    skills: [index.getSpecies(species).learnable_skills[0].skill_id],
    nature: 'Hardy',
    ivs: individualValueSpread(22),
  }
  const profile = collect(content, newProfile('chip'), start, 'starter')
  return depart(content, { profile, attempts: 0, run: null }, 'chips', [start], {
    budget: 10,
    level,
    stories: ['satan'],
  })
}
function use(c: Journey, form: string) {
  const chip = rewards.item('chip.pet_' + form)
  const m = c.run.team[0]
  expect(chip.targets(c.run)).toEqual([m.id])
  const next = chip.apply(c, m.id, rewards.benefits(c.run))
  expect(next.run.team[0]).toMatchObject({
    species: 'pet_' + form,
    id: m.id,
    hp: m.hp,
    gems: m.gems,
    evs: m.evs,
    ability: index.getSpecies('pet_' + form).ability[0],
  })
  expect(next.profile).toEqual(c.profile)
  const save = checkpointFor(content, scope, 1, next)
  expect(restore(content, scope, JSON.parse(JSON.stringify(save))).campaign).toEqual(next)
  return next
}

it('covers the seventeen explicit branches, respects level 24 and clears fork-only moves on reset', () => {
  const c = make('yite', 23)
  expect(chips.flatMap(x => x.targets(c.run))).toEqual([])
  const root = c.run.team[0]
  root.level = 24
  const local = { ...c.run, path: ['sand'] }
  expect(rewards.item('chip.pet_shayite').favored!(local)).toBe(true)
  expect(rewards.item('chip.pet_dianyite').favored!(local)).toBe(false)
  root.evs.spe = 31
  root.hp = 0.35
  root.autoLearn = false
  expect(
    chips
      .filter(x => x.targets(c.run).length)
      .map(x => x.id)
      .sort(),
  ).toEqual(branches.map(id => 'chip.' + id).sort())
  expect(branches).toHaveLength(17)
  for (const form of branches) {
    const evolved = use(c, form.slice(4))
    expect(evolved.run.team[0].skills).toEqual(root.skills)
    expect(evolved.run.team[0].autoLearn).toBe(false)
    expect(use(evolved, 'yite').run.team[0].skills).toEqual(root.skills)
  }
  const sand = use(c, 'shayite')
  const m = sand.run.team[0]
  m.skills = ['skill_shuimaibo', 'skill_shabaozhen']
  m.unequipped = ['skill_shaxuanwo']
  m.forgotten = ['skill_shalieshe']
  m.emblem = 'mark_emblem_shazhen'
  const reset = use(sand, 'yite')
  expect(reset.run.team[0]).toMatchObject({ skills: ['skill_zhuangji'], unequipped: [], forgotten: [] })
  expect(reset.run.team[0].emblem).toBeUndefined()
  expect(use(reset, 'bingyite').run.team[0].skills).toEqual(['skill_zhuangji'])
})

it('requires two successive chips for each racing dragon and only the first for Yingfei', () => {
  const edges: { from: string; to: string; level: number }[] = []
  for (const [base, next, last] of [
    ['lanbo', 'lanboni', 'lanbojini'],
    ['lafa', 'lali', 'falali'],
    ['yingfei', 'yingfeidi', 'yingfeinidi'],
  ]) {
    edges.push(
      { from: 'pet_' + base, to: 'pet_' + next, level: 16 },
      { from: 'pet_' + next, to: 'pet_' + last, level: 32 },
    )
    const c = make(base, 20)
    expect(chips.flatMap(x => x.targets(c.run))).toEqual([])
    expect(() => rewards.item('chip.pet_' + next).apply(c, c.run.lead, rewards.benefits(c.run))).toThrow(/Unavailable/)
    c.run.team[0].level = 21
    const once = use(c, next)
    once.run.team[0].level = 40
    expect(chips.flatMap(x => x.targets(once.run))).toEqual([])
    once.run.team[0].level = 41
    if (base !== 'yingfei') use(once, last)
    else expect(chips.flatMap(x => x.targets(once.run))).toEqual([])
  }
  expect(naturalGrowth(edges)).toEqual([{ from: 'pet_yingfeidi', to: 'pet_yingfeinidi', level: 41 }])
})
