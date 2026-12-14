import { expect, it } from 'vitest'
import { openingRage, type Roster } from '../roster'
import {
  campEvent,
  chooseReward,
  finish,
  journalSchema,
  newJournal,
  recruit,
  rewards,
  settle,
  soulRoutes,
  start,
  starterPool,
  trade,
  travel,
  type Member,
} from '../run'
import { encounter, origins, regions, routes } from '../world'

function member(num: number): Member {
  return { num, hp: 1, emblem: '', moves: ['strike'], stance: 'swift' }
}
const catalog = { member, get: (num: number) => ({ element: String(num) }) } as unknown as Roster
function setup() {
  const journal = newJournal()
  const run = (journal.run = start('expedition', 'fixture', 'grass', [member(6), member(3)]))
  return { journal, run }
}

it('draws deterministic routes and distinct lead encounters on adjacent wild battles', () => {
  for (const origin of origins) {
    for (let seed = 0; seed < 30; seed++) {
      const run = start(String(seed), 'fixture', origin, [member(6), member(3)])
      for (let chapter = 0; chapter < 4; chapter++) {
        run.step = chapter * 3
        const first = encounter(run)
        run.step++
        expect(encounter(run).enemies[0]).not.toBe(first.enemies[0])
        run.step++
        const site = regions[run.path.at(-1)!]
        expect(encounter(run).enemies.at(-1)).toBe(site.beast)
        const choices = routes(run, false)
        const ordinary = routes(structuredClone(run), true).filter(id => site.exits.some(exit => exit === id))
        expect(choices).toEqual(ordinary.slice(0, 2))
        expect(site.exits).toContain(choices[0])
        run.path.push(choices[0])
      }
    }
  }
})

it('opens the Ash Fork passage only after a raid or with the chart', () => {
  const run = start('wing', 'fixture', 'fire', [member(3), member(6)])
  expect(routes(run, false)).toHaveLength(2)
  expect(routes(run, false)).not.toContain('fly')
  expect(routes(run, true)).toContain('fly')
  run.raids = 1
  expect(routes(run, false)).toHaveLength(3)
  expect(routes(run, false)).toContain('fly')
  run.path.unshift('fly')
  expect(routes(run, true)).not.toContain('fly')
})

it('caps repeated healing, persists fixed rewards and never settles twice', () => {
  const { run, journal } = setup()
  run.team[0].hp = 0.35
  settle(journal, catalog, true, 2, [1, 0])
  expect(run.team.map(pet => pet.hp)).toEqual([0.5, 0])
  expect(rewards(run)).toContainEqual({ kind: 'revive' })
  const saved = journalSchema.parse(JSON.parse(JSON.stringify(journal)))
  settle(journal, catalog, true, 2, [1])
  expect(journal).toEqual(saved)
  chooseReward(run, 2, catalog)
  const supplies = run.revives
  chooseReward(run, 2, catalog)
  expect(run.revives).toBe(supplies)
  expect(run.step).toBe(1)
  expect(run.loot).toBeUndefined()
})

it('guarantees contracts independently of loot, including full-roster swaps', () => {
  const { run, journal } = setup()
  run.fast = 1
  run.raids = 1
  run.raid = true
  run.team.push(...[9, 62, 93, 98].map(member))
  run.team[0].emblem = 'mark'
  settle(
    journal,
    catalog,
    true,
    3,
    run.team.map(() => 1),
  )
  expect(run.pending).toEqual([90, 234, 349])
  const saved = structuredClone(rewards(run))
  recruit(run, catalog, 90)
  expect(run.pending).toContain(90)
  recruit(run, catalog, 90, 0)
  expect(run.stones).toBe(3)
  expect(run.team[0].num).toBe(90)
  expect(rewards(run)).toEqual(saved)
  expect(run.pending).toEqual([234, 349])
  expect(soulRoutes(run)).toEqual([739, 740, 741])
})

it('checks route gates, revives once, trades once and resets lead bonuses', () => {
  const { run } = setup()
  run.step = 2
  run.phase = 'route'
  run.team[0].hp = 0
  run.team[1].hp = 0.35
  travel(run, 'grass', catalog)
  expect(run.step).toBe(2)
  travel(run, routes(run, false)[0], catalog)
  expect(run.team.map(pet => pet.hp)).toEqual([0.5, 0.85])
  expect(campEvent(run)?.enabled).toBe(true)
  trade(run)
  expect(campEvent(run)).toBeUndefined()
  run.lastLead = 3
  run.relics = ['relay', 'ember']
  expect(openingRage(run, catalog)).toBe(80)
  run.team.reverse()
  expect(openingRage(run, catalog)).toBe(20)
  run.phase = 'route'
  run.step = 11
  travel(run, 741, catalog)
  expect(run.phase).toBe('route')
  run.relics.push('compass')
  travel(run, 741, catalog)
  expect(encounter(run).enemies[0]).toBe(741)
})

it('reaches the finale after four trials and records a single win and unlock', () => {
  const { run, journal } = setup()
  for (let step = 0; step < 15; step++) {
    expect(run.step).toBe(step)
    expect(run.phase).toBe('ready')
    settle(journal, catalog, true, 4, [1, 1])
    if (step === 14) break
    expect(rewards(run)).toHaveLength(3)
    if (step === 13) expect(rewards(run).every(item => item.kind === 'blessing')).toBe(true)
    chooseReward(
      run,
      rewards(run).findIndex(item => item.kind !== 'recruit'),
      catalog,
    )
    if (run.phase === 'route') travel(run, step === 11 ? 739 : routes(run, false)[0], catalog)
  }
  expect(run.path).toHaveLength(4)
  expect(run.pending).toContain(252)
  expect(run.pending).toContain(739)
  expect(run.pending).toContain(215)
  expect(run.phase).toBe('won')
  expect(starterPool(journal)).toContain(1000)
  finish(journal, 'lost')
  expect(journal.records).toMatchObject([{ result: 'won', wins: 15, turns: 60 }])
})

it('records a defeat without unlocking the king', () => {
  const { journal } = setup()
  settle(journal, catalog, false, 5, [0, 0])
  expect(journal.records).toMatchObject([{ result: 'lost', wins: 0 }])
  expect(starterPool(journal)).not.toContain(1000)
})
