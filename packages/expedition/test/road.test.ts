import { expect, it } from 'vitest'
import { individualValueSpread } from '@arcadia-eternity/const'
import {
  checkpointFor,
  collect,
  journey,
  journeyBattleInput,
  launch,
  newProfile,
  initialFamilies,
  standardCampaign,
  starterOptions,
  registerExpedition,
  restore,
  roadWindow,
  type WorldDefinition,
} from '../src'
import { grow } from '../src/world/roster'
import { exits, schedule, forecast } from '../src/world/schedule'
import { groups, index, config } from './base'

const site = (species: string) => ({ species, location: species })
const north = ['grass', 'fire', 'water', 'sand']
const areas = [...north, 'bug', 'wind']
const spec: WorldDefinition = {
  revision: 'itinerary-test',
  origins: north,
  regions: areas.map((id, i) => ({
    id,
    name: id,
    exits: i < 4 ? north.filter(key => key !== id) : undefined,
    common: ['pet_qilu', 'pet_xiaoshugen'].map(site),
    uncommon: [site('pet_lanmiao')],
    leaders: [site('pet_buer')],
    trial: site('pet_maoguai'),
  })),
  stories: [
    {
      id: 'satan',
      title: '七宗炼狱',
      hint: '裂隙',
      warning: '变身',
      rare: ['pet_buer', 'pet_lanmiao'].map(site),
      guards: ['pet_qilu'],
      guardCount: 1,
      guardSite: '七宗回廊',
      final: site('pet_sadan'),
      moves: ['skill_mingwangmieshi'],
    },
  ],
  invitations: [],
  growth: [
    { from: 'pet_dilan', to: 'pet_didilan', level: 16 },
    { from: 'pet_didilan', to: 'pet_dilante', level: 32 },
  ],
  startLevel: 8,
  budget: 10,
  training: { north: 2, south: 1, catchUpGap: 4, recovery: 0.3 },
  chapters: areas.map(() => ({ first: 8, last: 18, challenge: 21, trainers: [4] })),
  ending: [92, 94, 97, 100],
}
function register(world: WorldDefinition) {
  const families = config.families.map(f =>
    f.id === 'sadan' ? { ...f, finale: { required: ['dilan'], roster: ['xiuxiu'], minimum: 1 } } : f,
  )
  return registerExpedition(index, groups, { ...config, families }, undefined, world)
}
const game = register(spec)
const world = game.world!
const owner = { platform: 'toy', account: 'route' } as const
function start() {
  const choice = { family: 'dilan', name: '迪兰', skills: ['skill_paida'], nature: 'Hardy' }
  const profile = collect(game, newProfile('collection'), { ...choice, ivs: individualValueSpread(24) }, 'starter')
  return launch(game, { attempts: 0, profile, run: null }, 'route', [choice])
}

it('binds route offers to the seed and checks the actual encounter before resume or dispatch', () => {
  const c = start()
  const road = roadWindow(game, c)
  const [option] = road.offers
  expect(road.offers).toHaveLength(1)
  expect(road.actions.canExecute(road.proceed('unknown'))).toBe(false)
  expect(road.actions.canExecute(road.replace(c.run.lead, 'skill_paida', 'skill_shuihuajianshe'))).toBe(false)
  road.actions.execute(road.replace(c.run.lead, 'skill_paida', 'skill_shuipao'))
  road.actions.execute(road.proceed(option.key))
  const next = road.actions.checkpoint.state
  expect(next.run.team[0].skills).toEqual(['skill_shuipao'])
  expect(c.run.path).toEqual([])
  const saved = checkpointFor(game, owner, 1, next)
  const loaded = journey(restore(game, owner, JSON.parse(JSON.stringify(saved))).campaign)
  expect(journeyBattleInput(game, loaded)).toEqual(journeyBattleInput(game, next))
  const phase = loaded.run.phase
  if (phase.kind !== 'battle') throw Error('Missing battle')
  phase.encounter.enemies[0].level++
  expect(() => journeyBattleInput(game, loaded)).toThrow(/Encounter/)
  expect(() => restore(game, owner, { ...saved, campaign: loaded })).toThrow(/Encounter/)
  expect(() => checkpointFor(game, owner, 1, { ...next, run: { ...next.run, path: ['wind'] } })).toThrow(/path/)
  expect(() => checkpointFor(game, owner, 1, { ...next, run: { ...next.run, story: 'another' } })).toThrow(/Story/)
})

it('honors the announced uncommon site even with trainers and makes the invitation optional', () => {
  const c = start()
  const [option] = roadWindow(game, c).offers
  const at = (n: number) => schedule(world, { ...c.run, wins: n - 1 }, option.path)
  expect(at(4)[0].kind).toBe('trainer')
  expect(at(3)[0].roster).not.toEqual(at(5)[0].roster)
  expect(option.clue).toEqual({ battle: 8, location: 'pet_lanmiao', species: 'pet_lanmiao' })
  expect(at(8)[0].roster).toEqual([option.clue!.species])
  expect(at(9).map(o => o.invitation)).toEqual([undefined, true])
  expect(at(10)).toEqual([option.preview])
  const beforeTrial = { ...c, run: { ...c.run, path: option.path, wins: 8 } }
  const saved = checkpointFor(game, owner, 9, beforeTrial)
  const loaded = journey(restore(game, owner, JSON.parse(JSON.stringify(saved))).campaign)
  expect(roadWindow(game, loaded).offers.map(o => o.stop)).toEqual(at(9))
})

it('always yields four distinct northern regions and two southern ones with a stable finale', () => {
  const { run } = start()
  for (let i = 0; i < 64; i++) {
    const seed = 'journey-' + i
    const path: string[] = []
    for (let j = 0; j < 6; j++) {
      const options = exits(world, seed, path)
      expect(options.length).toBeGreaterThan(0)
      expect(options.every(id => north.includes(id) === j < 4)).toBe(true)
      path.push(options[i % options.length])
    }
    expect(new Set(path).size).toBe(6)
    expect(exits(world, seed, path)).toEqual([])
    const view = (wins: number) => forecast(world, { ...run, path, seed, wins })
    expect(view(9).hint).toBeUndefined()
    expect(view(10).hint).toBe('裂隙')
    expect(view(39).title).toBeUndefined()
    expect(view(40).title).toBe('七宗炼狱')
    expect(view(55).finale).toBeUndefined()
    const finale = view(56).finale!
    expect(finale.map(f => f.kind)).toEqual(['wild', 'wild', 'champion', 'final'])
    expect(finale[0].roster).not.toEqual(finale[1].roster)
    expect(finale[3]).toEqual(schedule(world, { ...run, seed, wins: 59 }, path)[0])
  }
})

it('keeps skills, bound gems, damage, fainting and collection separate during evolution', () => {
  const c = start()
  const member = { ...c.run.team[0], level: 15, hp: 0.4, gems: { force: ['skill_paida'] } }
  const next = grow(game, { ...c.run, wins: 4, team: [member] }).team[0]
  expect(next).toMatchObject({ id: member.id, species: 'pet_didilan', level: 17, gems: member.gems, hp: 0.4 })
  expect(next.skills).toContain('skill_paida')
  expect(next.ability).toBe(index.getSpecies('pet_didilan').ability[0])
  const rest = (hp: number) => grow(game, { ...c.run, wins: 10, team: [{ ...next, hp }] }).team[0].hp
  expect(rest(0)).toBe(0)
  expect(rest(0.4)).toBeCloseTo(0.7)
  expect(c).toEqual(start())
})

it('rejects impossible routes, duplicate acquisitions, and cross-family evolution', () => {
  expect(() => register({ ...spec, origins: ['wind'] })).toThrow(/Dead end/)
  expect(() => register({ ...spec, growth: [{ from: 'pet_dilan', to: 'pet_xiuxiu', level: 16 }] })).toThrow(/evolution/)
  expect(() =>
    register({ ...spec, stories: [{ ...spec.stories[0], rare: ['pet_dilan', 'pet_didilan'].map(site) }] }),
  ).toThrow(/pool/)
})

it('builds a fresh departure from collected moves without unlocking hidden skills', () => {
  const c = standardCampaign(game, 'fresh')
  expect(Object.keys(c.profile.collection)).toEqual(['dilan', 'xiuxiu', 'laao'])
  const options = initialFamilies.map(id => starterOptions(game, c.profile, id))
  expect(options[0].moves).toContain('skill_paida')
  expect(options[0].moves).not.toContain('skill_shuihuajianshe')
  expect(options[0].natures).toEqual(['Hardy'])
  const team = options.map(o => o.choice)
  const next = launch(game, c, 'first', team)
  expect(next.run.team.map(m => m.species)).toEqual(options.map(o => o.species))
  expect(c.run).toBeNull()
  expect(c.profile.collection.dilan.best).toEqual(individualValueSpread(24))
  expect(() => launch(game, c, 'first', [{ ...team[0], skills: ['skill_shuihuajianshe'] }])).toThrow()
  expect(restore(game, owner, checkpointFor(game, owner, 1, next)).campaign).toEqual(next)
})
