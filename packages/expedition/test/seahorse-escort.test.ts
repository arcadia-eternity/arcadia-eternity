import { expect, it } from 'vitest'
import * as sdk from '@arcadia-eternity/battle/authoring'
import { battlePolicies, chooseAction, createContentCatalog } from '@arcadia-eternity/battle/engine'
import { createHostBattle, LocalBattleSystem } from '@arcadia-eternity/battle/host'
import { BattleStatus } from '@arcadia-eternity/const'
import { createCatalog, createEffects } from '@arcadia-eternity/data-pack-base/effects'
import {
  captureWindow,
  checkpointFor,
  expeditionExtension as ext,
  journey,
  journeyBattleInput,
  launch,
  marketWindow,
  observeBattle,
  prepareExpedition,
  restore,
  roadWindow,
  standardCampaign,
  starterOptions,
  type Journey,
  type WorldDefinition,
} from '../src'
import { standardEvents } from '../src/standard/events'
import { openSlots } from '../src/world/contracts'
import { encounterFor } from '../src/world/roster'
import { exits, schedule } from '../src/world/schedule'
import { config, data, groups, index } from './base'

const site = (species: string, location = species) => ({ species, location })
const north = ['grass', 'water', 'fire', 'ground']
const regions = [...north, 'bug', 'wind']
const definition: WorldDefinition = {
  revision: 'seahorse-escort-test',
  origins: ['grass', 'water'],
  regions: regions.map(id => ({
    id,
    name: id,
    exits: north.includes(id) ? north.filter(key => key !== id) : undefined,
    common: [site('pet_qilu', '漩涡谷地'), site('pet_xiaoshugen')],
    uncommon: [site('pet_lanmiao', '狂暴漩涡')],
    leaders: [site('pet_buer')],
  })),
  invitations: [],
  growth: [],
  budget: 10,
  startLevel: 8,
  stories: [
    {
      id: 'satan',
      title: '七宗炼狱',
      hint: '裂隙',
      warning: '冥变',
      rare: [site('pet_qilu'), site('pet_lanmiao')],
      guards: ['pet_qilu'],
      guardCount: 1,
      guardSite: '回廊',
      final: site('pet_sadan'),
      moves: ['skill_mingwangmieshi'],
    },
  ],
  chapters: regions.map(() => ({ first: 10, last: 16, trainers: [3], challenge: 20 })),
  ending: [92, 94, 97, 100],
  training: { north: 2, south: 1, catchUpGap: 4, recovery: 0.3 },
}
const families = [
  ...config.families.map(f =>
    f.id === 'sadan' ? { ...f, finale: { required: ['dilan'], roster: ['xiuxiu'], minimum: 1 } } : f,
  ),
  { id: 'ruike', starter: 'pet_ruike', cost: 2, discounts: [], common: [], rare: [], trial: [] },
]
const events = standardEvents(new Map()).filter(e => ['seahorse', 'bottle'].includes(e.id))
const game = prepareExpedition(
  { world: definition, config: { ...config, families }, groups, events },
  data,
  index.revision,
  index.effectIds,
)
const world = game.world!
const owner = { platform: 'lamp', account: 'seahorse-escort' } as const

function startIn(region: string, allowWater = true) {
  const campaign = standardCampaign(game, 'seahorse-profile')
  campaign.profile.serial = 1
  campaign.profile.eggs = [{ serial: 0, tier: 'common', source: 'moves', remaining: 10 }]
  for (let i = 0; i < 100; i++) {
    const seed = 'seahorse-' + i
    if (exits(world, seed, [])[0] !== region) continue
    if (region === 'grass' && exits(world, seed, [region]).includes('water') !== allowWater) continue
    const current = launch(game, campaign, seed, [starterOptions(game, campaign.profile, 'dilan').choice])
    return {
      ...current,
      run: { ...current.run, path: [region], team: current.run.team.map(m => ({ ...m, level: 100 })) },
    }
  }
  throw Error('Could not find route fixture')
}
function reload(current: Journey) {
  return journey(restore(game, owner, JSON.parse(JSON.stringify(checkpointFor(game, owner, 1, current)))).campaign)
}
function choose(current: Journey, key: string, consumed = 0) {
  const road = roadWindow(game, current)
  road.actions.execute(road.choose(key))
  const next = reload(road.actions.checkpoint.state)
  expect(next.run.wins).toBe(current.run.wins + consumed)
  expect(next.run.phase).toEqual({ kind: 'road' })
  expect(next.run.coins).toBe(current.run.coins)
  expect(next.run.modifiers.relics).toEqual(current.run.modifiers.relics)
  expect(next.run.capsules).toEqual(current.run.capsules)
  expect(next.profile.wins).toBe(current.profile.wins)
  expect(next.profile.eggs).toEqual(current.profile.eggs)
  return next
}
function proceed(current: Journey, region: string) {
  const road = roadWindow(game, current)
  const offer = road.offers.find(o => o.stop.region === region)!
  const [ordinary] = schedule(world, current.run, offer.path)
  expect(offer.stop).toEqual(ordinary)
  road.actions.execute(road.proceed(offer.key))
  const next = reload(road.actions.checkpoint.state)
  expect(next.run.phase).toEqual({ kind: 'battle', encounter: encounterFor(game, next.run, ordinary) })
  expect(next.run.wins).toBe(current.run.wins)
  return next
}

const catalog = createContentCatalog(ext.extend(data), ext.revision, ext.effects(createCatalog), ({ marks }) => ({
  nativeExports: createEffects({ sdk, marks, id: key => key }),
  actions: ext.actions,
}))
async function win(current: Journey) {
  const battle = createHostBattle(catalog, journeyBattleInput(game, current))
  const system = new LocalBattleSystem(battle, catalog)
  const observer = observeBattle(game, current.run, system)
  try {
    await system.ready()
    for (let n = 0; n < 64; n++) {
      await system.waitForPendingDecision()
      if (battle.status === BattleStatus.Ended) break
      await system.submitAction(chooseAction(battle.playerA, battlePolicies.offensive))
    }
    expect(battle.status).toBe(BattleStatus.Ended)
    let settled = reload(journey((await observer.settle(current)).campaign))
    expect(settled.run.wins).toBe(current.run.wins + 1)
    if (current.run.phase.kind === 'battle' && current.run.phase.encounter.kind === 'wild')
      expect(settled.run.phase.kind).toBe('reward')
    if (settled.run.phase.kind === 'capture') {
      const capture = captureWindow(game, settled)
      capture.actions.execute(capture.pass())
      settled = reload(capture.actions.checkpoint.state)
    }
    const market = marketWindow(game, settled)
    market.actions.execute(market.pass())
    return reload(market.actions.checkpoint.state)
  } finally {
    observer.dispose()
    await system.cleanup()
  }
}

it('locks only the selected water route and resumes all five passengers through normal battles', async () => {
  const start = startIn('grass')
  const grass = reload({ ...start, run: { ...start.run, wins: 10 } })
  const original = roadWindow(game, grass)
  expect(original.event).toMatchObject({ id: 'seahorse', location: '水仙草界' })
  expect(original.event?.text).toContain('维拉')
  expect(original.offers).toHaveLength(2)
  const unattended = original.offers.find(o => o.stop.region !== 'water')!
  let current = choose(grass, 'escort')
  expect(current.profile).toEqual(grass.profile)
  expect(current.run.team).toEqual(grass.run.team)
  current = reload({ ...current, run: game.rewards.grantRelic(current.run, 'atlas') })
  const accepted = roadWindow(game, current)
  expect(accepted.event).toBeUndefined()
  expect(accepted.offers.map(o => o.stop.region)).toEqual(['water'])
  expect(accepted.actions.canExecute(accepted.proceed(unattended.key))).toBe(false)
  for (let count = 1; count < 5; count++) {
    expect(roadWindow(game, current).passengers).toBe(count)
    expect(roadWindow(game, current).event).toBeUndefined()
    current = await win(proceed(current, 'water'))
  }
  const reunion = roadWindow(game, current)
  expect(reunion.passengers).toBe(5)
  expect(current.profile.eggs[0].remaining).toBe(6)
  expect(reunion.event).toMatchObject({ id: 'bottle', text: expect.stringContaining('从狂暴漩涡带回') })
  const next = choose(current, 'buoy')
  expect(next.run.team.at(-1)?.species).toBe('pet_ruike')
  expect(next.run.recruited).toEqual(['ruike'])
  expect(next.run.spentInvites).toEqual(['seahorse-escort', 'wish-bottle'])
  expect(roadWindow(game, next).event).toBeUndefined()
  const following = await win(proceed(next, 'water'))
  expect(roadWindow(game, following).passengers).toBeUndefined()
  expect(roadWindow(game, following).event).toBeUndefined()
})

it('keeps the guide route free and shows the photo at the next camp after restoring', () => {
  const start = startIn('grass')
  const grass = reload({ ...start, run: { ...start.run, wins: 10 } })
  const guided = choose(grass, 'guide')
  const road = roadWindow(game, guided)
  expect(road.passengers).toBeUndefined()
  expect(road.reunionPhoto).toBe(false)
  expect(road.offers).toEqual(roadWindow(game, grass).offers)
  expect(guided.profile).toEqual(grass.profile)
  const other = road.offers.find(o => o.stop.region !== 'water')!.stop.region
  const left = proceed(guided, other)
  const camp = reload({ ...left, run: { ...left.run, wins: 20, phase: { kind: 'road' } } })
  const reunion = roadWindow(game, camp)
  expect(reunion.reunionPhoto).toBe(true)
  expect(reunion.event).toBeUndefined()
  expect(camp.profile).toEqual(grass.profile)
  const resumed = proceed(camp, reunion.offers[0].stop.region)
  const afterCamp = reload({ ...resumed, run: { ...resumed.run, wins: 21, phase: { kind: 'road' } } })
  expect(roadWindow(game, afterCamp).reunionPhoto).toBe(false)
})

it('keeps the ordinary bottle on a direct water route and scouts the next route options', () => {
  const start = startIn('water')
  const wins = openSlots(world, start.run, 1).find(
    wins => roadWindow(game, { ...start, run: { ...start.run, wins } }).event?.id === 'bottle',
  )
  if (wins === undefined) throw Error('Missing water event slot')
  const water = reload({ ...start, run: { ...start.run, wins } })
  expect(roadWindow(game, water).event).toMatchObject({ id: 'bottle', text: expect.stringContaining('漂到了岸边') })
  const scouted = choose(water, 'map', 1)
  expect(scouted.profile).toEqual(water.profile)
  expect(scouted.run.team).toEqual(water.run.team)
  expect(scouted.run.spentInvites).toEqual(['wish-bottle'])
  expect(roadWindow(game, scouted).offers.every(o => !o.scouted)).toBe(true)
  const camp = reload({ ...scouted, run: { ...scouted.run, wins: 10 } })
  for (const offer of roadWindow(game, camp).offers) {
    const expected = Array.from({ length: 10 }, (_, i) => 10 + i).flatMap(wins => {
      const [stop] = schedule(world, { ...camp.run, wins }, offer.path)
      return stop.kind === 'wild' ? [{ battle: wins + 1, species: stop.roster[0], location: stop.location }] : []
    })
    expect(expected.length).toBeGreaterThan(0)
    expect(offer.scouted).toEqual(expected)
  }
  const before = roadWindow(game, water)
  expect(before.actions.canExecute(before.proceed(before.offers[0].key))).toBe(false)
  expect(proceed(scouted, 'water').run.spentInvites).toEqual(['wish-bottle'])
})

it('does not offer an escort when water is absent from the seeded exits', () => {
  const start = startIn('grass', false)
  const road = roadWindow(game, reload({ ...start, run: { ...start.run, wins: 10 } }))
  expect(road.offers.map(o => o.stop.region)).not.toContain('water')
  expect(road.event).toBeUndefined()
})

it('keeps the whistle choice through reunion and trades the music box for immediate speed', async () => {
  const start = startIn('grass')
  const grass = reload({ ...start, run: { ...start.run, wins: 10 } })
  const whistle = choose(grass, 'whistle')
  expect(roadWindow(game, whistle).event?.location).toBe('水仙草界')
  expect(roadWindow(game, whistle).event?.options.map(o => o.key)).toEqual(['rapids', 'escort', 'guide'])
  expect(roadWindow(game, whistle).passengers).toBeUndefined()
  const slow = choose(whistle, 'escort')
  let fast = choose(whistle, 'rapids')
  expect(fast.run.modifiers.tailwind).toBe(true)
  expect(roadWindow(game, fast).offers.map(o => o.stop.region)).toEqual(['water'])
  for (let i = 0; i < 4; i++) fast = await win(proceed(fast, 'water'))
  expect(fast.run.modifiers.tailwind).toBeUndefined()
  expect(roadWindow(game, fast).event?.options.map(o => o.key)).not.toContain('music')
  const reunion = reload({ ...slow, run: { ...slow.run, path: ['grass', 'water'], wins: 14 } })
  const music = choose(reunion, 'music')
  expect(music.profile.tickets).toEqual(slow.profile.tickets)
  const result = choose(music, 'play')
  expect(result.profile.tickets.regular).toBe(slow.profile.tickets.regular + 1)
  expect(result.run.team).toEqual(slow.run.team)
  expect(roadWindow(game, result).event).toBeUndefined()
  expect(choose(music, 'buoy').profile.tickets).toEqual(slow.profile.tickets)
})

it('starts the escort on a return to grass and keeps it through reload', () => {
  const c = startIn('grass', false)
  const camp = reload({
    ...c,
    run: { ...game.rewards.grantRelic(c.run, 'atlas'), wins: 30, path: ['grass', 'fire', 'grass'] },
  })
  const accepted = roadWindow(game, choose(camp, 'escort'))
  expect(accepted.offers.map(o => o.stop.region)).toEqual(['water'])
  expect(accepted.passengers).toBe(1)
})
