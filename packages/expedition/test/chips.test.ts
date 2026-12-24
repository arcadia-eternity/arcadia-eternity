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
  newlyLearnedMoves,
  type Journey,
} from '../src'
import { chipRewards, naturalGrowth } from '../src/standard/chips'
import { ordinaryMoves } from '../src/world/roster'
import { groups, index, config, relations } from './base'

const branches = index.species.filter(s => s.num && s.num >= 92 && s.num <= 108).map(s => s.id)
const evolution = (relations as { from: string; to: string; kind: string; level: number }[]).filter(
  e => e.kind === 'evolution',
)
const levels = new Map(evolution.map(e => [e.to, e]))
const chips = chipRewards(index, id => id, levels)
const added = ['nigu', 'lanbo', 'lafa', 'yingfei', 'yite']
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

it('makes chip evolution moves immediately learnable in the current run', () => {
  const c = make('yite', 100)
  c.run.slotRules = 1
  c.run.team[0].level = 100
  const chip = chips.find(item => {
    const destination = item.id.slice('chip.'.length)
    return (
      item.targets(c.run).length > 0 &&
      ordinaryMoves(index, destination, 100).some(
        move => !ordinaryMoves(index, c.run.team[0].species, 100).includes(move),
      )
    )
  })!
  const evolved = chip.apply(c, c.run.team[0].id, rewards.benefits(c.run), content)
  const moves = newlyLearnedMoves(evolved.run, evolved.run.team[0])
  expect(moves.length).toBeGreaterThan(0)
  expect(evolved.run.report?.growth.find(row => row.member === evolved.run.team[0].id)?.moves).toEqual(moves)
})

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
    for (const to of [next, last]) {
      const edge = levels.get('pet_' + to)!
      edges.push({ from: edge.from, to: edge.to, level: edge.level })
    }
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

it('uses original levels for both stages and preserves custom growth', () => {
  const edges = ['pet_duomosang', 'pet_didilan', 'pet_dilante'].map(to => levels.get(to)!)
  expect(
    naturalGrowth([...edges, { from: 'pet_duomo', to: 'custom:other', level: 23 }]).map(edge => edge.level),
  ).toEqual([28, 20, 40, 23])
})

it('requires the Nigu chip for the second level 28 evolution', () => {
  const c = make('nigu', 28)
  const chip = rewards.item('chip.pet_nigulasi')
  expect(chip.targets(c.run)).toEqual([])
  c.run.team[0].species = 'pet_nilu'
  c.run.team[0].level = 27
  expect(chip.targets(c.run)).toEqual([])
  c.run.team[0].level = 28
  use(c, 'nigulasi')
})
