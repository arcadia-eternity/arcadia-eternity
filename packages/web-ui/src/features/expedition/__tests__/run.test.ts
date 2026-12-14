import { expect, it } from 'vitest'
import { openingRage, type Roster } from '../roster'
import { closeLesson, form, grow, study } from '../growth'
import {
  canDraft,
  chooseReward,
  finish,
  journalSchema,
  newJournal,
  readJournal,
  recruit,
  rewards,
  settle,
  soulRoutes,
  start,
  starterPool,
  useCamp,
  travel,
  type Member,
} from '../run'
import { encounter, hunt, origins, regions, routes, spirits } from '../world'

function member(num: number): Member {
  return {
    num: form(num, 10),
    family: num,
    level: 10,
    wins: 0,
    known: ['strike'],
    fresh: [],
    hp: 1,
    emblem: '',
    moves: ['strike'],
    stance: 'swift',
  }
}
const catalog = {
  member,
  recruit: (num: number, level: number) => ({ ...member(num), num: form(num, level), level }),
  lessons: () => [],
  get: (num: number) => ({ element: String(num), emblem: [] }),
} as unknown as Roster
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
        run.step = chapter * 10
        const first = encounter(run)
        run.step++
        expect(encounter(run).enemies[0]).not.toBe(first.enemies[0])
        run.step = chapter * 10 + 9
        const site = regions[run.path.at(-1)!]
        expect(site.spt.map(pair => pair[1])).toContain(encounter(run).enemies[0])
        expect(encounter(run).segments).toBe(2)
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
  expect(rewards(run, catalog)).toContainEqual({ kind: 'revive' })
  const saved = journalSchema.parse(JSON.parse(JSON.stringify(journal)))
  settle(journal, catalog, true, 2, [1])
  expect(journal).toEqual(saved)
  chooseReward(
    run,
    rewards(run, catalog).findIndex(item => item.kind === 'revive'),
    catalog,
  )
  expect(run.team.map(pet => pet.hp)).toEqual([0.5, 0.6])
  chooseReward(run, 2, catalog)
  expect(run.team.map(pet => pet.hp)).toEqual([0.5, 0.6])
  expect(run.step).toBe(1)
  expect(run.loot).toBeUndefined()
})

it('guarantees contracts independently of loot, including full-roster swaps', () => {
  const { run, journal } = setup()
  run.step = 21
  run.fast = 19
  run.raids = 4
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
  const saved = structuredClone(rewards(run, catalog))
  recruit(run, catalog, 90)
  expect(run.pending).toContain(90)
  recruit(run, catalog, 90, 0)
  expect(run).not.toHaveProperty('stones')
  expect(run.team[0].emblem).toBe('')
  expect(run.team[0].num).toBe(90)
  expect(rewards(run, catalog)).toEqual(saved)
  expect(run.pending).toEqual([234, 349])
  expect(soulRoutes(run)).toEqual([739, 740, 741])
})

it('checks route gates, revives once, uses the camp once and resets lead bonuses', () => {
  const { run } = setup()
  run.step = 9
  run.phase = 'route'
  run.team[0].hp = 0
  run.team[1].hp = 0.35
  travel(run, 'grass', catalog)
  expect(run.step).toBe(9)
  expect(useCamp(run, catalog, 'grass')).toBe(true)
  expect(useCamp(run, catalog, 'grass')).toBe(false)
  expect(run.sealed).toEqual([regions.grass.beast])
  travel(run, routes(run, false)[0], catalog)
  expect(run.team.map(pet => pet.hp)).toEqual([0.5, 0.85])
  expect(useCamp(run, catalog, run.path[1])).toBe(false)
  run.lastLead = 3
  run.relics = ['relay', 'ember']
  expect(openingRage(run, catalog)).toBe(80)
  run.team.reverse()
  expect(openingRage(run, catalog)).toBe(20)
  run.phase = 'route'
  run.step = 39
  travel(run, 741, catalog)
  expect(run.phase).toBe('route')
  run.relics.push('compass')
  travel(run, 741, catalog)
  expect(run.soul).toBe(741)
  expect(encounter(run).location).toBe('超能广场')
})

it('reaches the finale after four trials and records a single win and unlock', () => {
  const { run, journal } = setup()
  for (let step = 0; step < 50; step++) {
    expect(run.step).toBe(step)
    expect(run.phase).toBe('ready')
    settle(journal, catalog, true, 4, [1, 1])
    if (step === 49) {
      expect(encounter(run)).toMatchObject({ segments: 5, enemies: [1000] })
      break
    }
    expect(rewards(run, catalog)).toHaveLength(3)
    if (step === 48) expect(rewards(run, catalog).every(item => item.kind === 'blessing')).toBe(true)
    chooseReward(
      run,
      rewards(run, catalog).findIndex(item => item.kind !== 'recruit'),
      catalog,
    )
    if (run.phase === 'route') travel(run, step === 39 ? 739 : routes(run, false)[0], catalog)
  }
  expect(run.path).toHaveLength(4)
  expect(run.pending).toContain(252)
  expect(run.team.map(pet => [pet.level, pet.num])).toEqual([
    [100, 6],
    [100, 3],
  ])
  expect(run.pending).toContain(215)
  expect(run.phase).toBe('won')
  expect(starterPool(journal)).toContain(1000)
  finish(journal, 'lost')
  expect(journal.records).toMatchObject([{ result: 'won', wins: 50, turns: 200 }])
})

it('evolves a budgeted starter, learns for free and recalls at reward selection', () => {
  expect(canDraft([301, 3])).toBe(true)
  expect(canDraft([301, 17])).toBe(false)
  const { run, journal } = setup()
  const pet = run.team[0]
  pet.moves = ['strike', 'blast', 'dash', 'hit']
  pet.known = [...pet.moves]
  const trainer = {
    ...catalog,
    lessons: () => [
      { skill_id: 'new', level: 20 },
      { skill_id: 'ultimate', level: 20 },
      { skill_id: 'future', level: 25 },
      { skill_id: 'secret', level: 1, hidden: true },
    ],
    skill: (id: string) => ({ category: id === 'ultimate' ? 'Climax' : 'Physical' }),
  } as unknown as Roster
  run.step = 4
  grow(run, trainer, [])
  expect(pet.num).toBe(5)
  expect(pet.moves).toEqual(['strike', 'blast', 'dash', 'hit', 'ultimate'])
  expect(pet.fresh).toEqual(['new'])
  expect(readJournal(JSON.stringify(journal))).toEqual(journal)
  study(pet, trainer, 4, 'new')
  expect(pet.moves[4]).toBe('ultimate')
  study(pet, trainer, 0, 'new')
  expect(pet.moves[0]).toBe('new')
  expect(run).not.toHaveProperty('mushrooms')
  closeLesson(run)
  run.phase = 'reward'
  run.loot = [{ kind: 'memory' }, { kind: 'guard' }, { kind: 'pressure' }]
  expect(chooseReward(run, 0, trainer)).toBe(false)
  for (const id of ['secret', 'future', 'blast']) {
    expect(chooseReward(run, 0, trainer, { kind: 'memory', index: 0, slot: 0, id })).toBe(false)
  }
  expect(run.phase).toBe('reward')
  expect(chooseReward(run, 0, trainer, { kind: 'memory', index: 0, slot: 0, id: 'strike' })).toBe(true)
  expect(run.phase).toBe('ready')
  study(pet, trainer, 0, 'new')
  expect(pet.moves[0]).toBe('strike')
  pet.wins = 5
  run.step = 25
  grow(run, trainer, [])
  expect(pet.known).toContain('secret')
})

it('keeps natural encounters rare and guarantees completed hunts without rolling the reward pool', () => {
  const { run, journal } = setup()
  run.step = 8
  let natural = 0
  let clues = 0
  let target = ''
  for (let seed = 0; seed < 2000; seed++) {
    run.seed = String(seed)
    const trace = hunt(run)
    if (trace.natural) natural++
    if (trace.clue) {
      clues++
      target = run.seed
    }
    expect(encounter(run).enemies.includes(301)).toBe(trace.natural)
  }
  expect(natural).toBeGreaterThan(100)
  expect(natural).toBeLessThan(185)
  expect(clues).toBeGreaterThan(270)
  expect(clues).toBeLessThan(400)
  run.seed = target
  run.pursuit = 2
  expect(encounter(run)).toMatchObject({ segments: 3, enemies: [301] })
  settle(journal, catalog, true, 6, [1, 1])
  expect(run.pending).toContain(301)
  expect(rewards(run, catalog).some(choice => choice.kind === 'recruit' && spirits.includes(choice.num))).toBe(false)
})

it('records a defeat without unlocking the king', () => {
  const { journal } = setup()
  settle(journal, catalog, false, 5, [0, 0])
  expect(journal.records).toMatchObject([{ result: 'lost', wins: 0 }])
  expect(starterPool(journal)).not.toContain(1000)
})
