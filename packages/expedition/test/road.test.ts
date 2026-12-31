import { discoverHeldItems } from '../src/profile/itemDiscoveries'
import { advanceRoute } from '../src/modifiers/runtime'
import { join } from '../src/standard/growthEvents'
import { fieldNoteEvents } from '../src/standard/fieldNotes'
import { experienceAt, experienceAwards } from '../src/run/experience'
import { expect, it } from 'vitest'
import { individualValueSpread, readNatureCatalog } from '@arcadia-eternity/const'
import {
  captureWindow,
  continueOrdinaryEncounter,
  checkpointFor,
  readCheckpoint,
  archiveJourney,
  collectionGuide,
  collect,
  journey,
  journeyBattleInput,
  knownExpeditionItems,
  launch,
  newProfile,
  initialFamilies,
  standardCampaign,
  starterOptions,
  registerExpedition,
  prepareExpedition,
  restore,
  roadWindow,
  marketWindow,
  type WorldDefinition,
  type RoadEvent,
} from '../src'
import { regionalTrial, trialChance, trialPositions } from '../src/world/regionalTrial'
import { recordCapture } from '../src/run/capture'
import { identity } from '../src/run/party'
import { openSlots, reserve } from '../src/world/contracts'
import { eventChance, initialEventPace } from '../src/world/eventPacing'
import { merchantStalls } from '../src/rewards/market'
import { specialtyItems, visitingMerchant } from '../src/rewards/counters'
import { advanceMember, encounterFor, grow } from '../src/world/roster'
import { chapterFor, exits, schedule, savedStops, forecast } from '../src/world/schedule'
import { naturalGrowth } from '../src/standard/chips'
import { auditCampaign, groups, index, config, data, relations } from './base'
import { installedTrials } from '../src/standard/trials'
import { standardProgression } from '../src/standard/pack'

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
  training: { north: 2, south: 1, catchUpGap: 4, recovery: 1 },
  chapters: areas.map(() => ({ first: 8, last: 18, challenge: 21, trainers: [4] })),
  ending: [92, 94, 97, 100],
}
function register(world: WorldDefinition, events: RoadEvent[] = [], trials?: ReturnType<typeof installedTrials>) {
  const families = config.families.map(f =>
    f.id === 'sadan' ? { ...f, finale: { required: ['dilan'], roster: ['xiuxiu'], minimum: 1 } } : f,
  )
  return registerExpedition(index, groups, { ...config, families }, undefined, world, undefined, events, [], trials)
}
async function campRewards() {
  const { emblemReward } = await import('../src/standard/emblem')
  const { registerRewards, standardEconomy } = await import('../src')
  return registerRewards({
    ...standardEconomy,
    weights: { ...standardEconomy.weights, emblem: 8 },
    items: [...standardEconomy.items, emblemReward(index)],
  })
}

it('increases the chance after misses, cools down, and corrects for route progress', () => {
  const pace = initialEventPace()
  expect(eventChance(pace, 1)).toBe(5)
  expect(eventChance({ ...pace, gap: pace.gap + 1 }, 1)).toBe(10)
  expect(eventChance({ gap: 0, history: ['guest'] }, 45)).toBe(0)
  expect(eventChance({ ...pace, history: ['story'] }, 10)).toBeLessThan(eventChance(pace, 10))
  expect(eventChance(pace, 55)).toBe(100)
})

it('removes a resolved random event across chapters and restores while retaining camp', async () => {
  const { standardEvents } = await import('../src/standard/events')
  const route = registerExpedition(
    index,
    groups,
    { ...config, families: game.families },
    await campRewards(),
    spec,
    undefined,
    standardEvents(new Map()).filter(e => ['shelter', 'camp'].includes(e.id)),
  )
  const c = start()
  c.run.path = roadWindow(route, c).offers[0].path
  c.run.team[0].hp = 0.5
  c.run.wins = openSlots(route.world!, c.run, 1).find(
    wins => roadWindow(route, { ...c, run: { ...c.run, wins } }).event?.id === 'shelter',
  )!
  const first = roadWindow(route, c)
  expect(first.event?.id).toBe('shelter')
  first.actions.execute(first.choose(first.event!.options[0].key))
  const saved = checkpointFor(route, owner, 1, first.actions.checkpoint.state)
  const loaded = journey(restore(route, owner, JSON.parse(JSON.stringify(saved))).campaign)
  expect(loaded.run.eventPace).toEqual({ gap: 0, history: ['service'] })
  const old = structuredClone(saved)
  delete old.campaign.run!.eventPace
  const upgraded = journey(restore(route, owner, old).campaign)
  expect(upgraded.run.eventPace).toEqual({ ...initialEventPace(), history: ['service'] })
  expect(restore(route, owner, checkpointFor(route, owner, 2, upgraded)).campaign).toEqual(upgraded)
  loaded.run.wins = 10
  const camp = roadWindow(route, loaded)
  expect(camp.event?.id).toBe('camp')
  camp.actions.execute(camp.choose(camp.event!.options.find(o => o.emblem)!.key))
  const after = camp.actions.checkpoint.state
  const path = camp.offers[0].path
  const run = { ...after.run, path, team: after.run.team.map(m => ({ ...m, hp: 0.5 })) }
  run.eventPace = { gap: 3, history: ['service'] }
  run.wins = openSlots(route.world!, run, 11).find(
    wins => roadWindow(route, { ...after, run: { ...run, wins, seenEvents: undefined } }).event?.id === 'shelter',
  )!
  expect(roadWindow(route, { ...after, run }).event).toBeUndefined()
  expect(roadWindow(route, { ...after, run: { ...run, seenEvents: undefined } }).event?.id).toBe('shelter')
  expect(roadWindow(route, { ...after, run: { ...run, wins: 20 } }).event?.id).toBe('camp')
})

it('randomizes three distinct merchant chapters reproducibly across runs', () => {
  const { run } = start()
  const chapters = new Set<number>()
  for (let i = 0; i < 32; i++) {
    const state = { ...run, seed: 'merchant-' + i, path: areas }
    const visits = Array.from({ length: 56 }, (_, i) => i + 1).filter(wins => visitingMerchant({ ...state, wins }))
    expect(visits).toHaveLength(3)
    const selected = visits.map(wins => chapterFor(wins - 1))
    expect(new Set(selected).size).toBe(3)
    for (const chapter of selected) chapters.add(chapter)
    for (const wins of visits) {
      const path = areas.slice(0, chapterFor(wins - 1) + 1)
      expect(visitingMerchant({ ...state, path, wins })).toBe(true)
    }
  }
  expect(chapters.size).toBe(6)
})

it('opens a separate merchant stall after supplies and resumes the road after leaving', () => {
  const c = start()
  const path: string[] = []
  while (path.length < areas.length) path.push(exits(world, c.run.seed, path)[0])
  const wins = Array.from({ length: 56 }, (_, i) => i + 1).find(wins => visitingMerchant({ ...c.run, path, wins }))
  if (wins === undefined) throw Error('Missing merchant')
  c.run.path = path.slice(0, chapterFor(wins - 1) + 1)
  c.run.wins = wins
  c.run.coins = 10_000
  c.run.phase = { kind: 'reward', round: 0, sequence: 0 }
  const market = marketWindow(game, c)
  expect(market.actions.checkpoint.state.run.phase).toMatchObject({
    offers: { free: expect.arrayContaining([expect.any(String)]) },
  })
  market.actions.execute(market.pass())
  const onRoad = market.actions.checkpoint.state
  expect(roadWindow(game, { ...onRoad, run: { ...onRoad.run, coins: 0 } }).merchant).toBeUndefined()
  const stalls = merchantStalls(game, onRoad)
  const prices = stalls.map(({ next }) => {
    if (next.run.phase.kind !== 'reward') throw Error('Expected merchant stock')
    return Math.min(
      ...next.run.phase.offers!.shelf.map(id => game.rewards.price(next.run, game.rewards.item(id), false)),
    )
  })
  const coins = Math.min(...prices)
  expect(merchantStalls(game, { ...onRoad, run: { ...onRoad.run, coins: coins - 1 } })).toHaveLength(0)
  expect(merchantStalls(game, { ...onRoad, run: { ...onRoad.run, coins } }).map(s => s.key)).toEqual(
    stalls.filter((_, i) => prices[i] === coins).map(s => s.key),
  )
  const restored = journey(restore(game, owner, checkpointFor(game, owner, 1, onRoad)).campaign)
  const road = roadWindow(game, restored)
  expect(road.merchant?.id).toBe('visiting-merchant')
  expect(continueOrdinaryEncounter(game, onRoad)).toBe(onRoad)
  const stall = road.merchant!.options.find(o => o.key !== 'leave')!
  road.actions.execute(road.visitMerchant(stall.key))
  const after = road.actions.checkpoint.state
  expect(after.run.phase).toMatchObject({ merchant: true, counter: stall.key, offers: { free: [] } })
  const saved = checkpointFor(game, owner, 1, after)
  const loaded = journey(restore(game, owner, JSON.parse(JSON.stringify(saved))).campaign)
  expect(loaded).toEqual(after)
  expect(restore(game, owner, saved, 'audit')).toEqual(saved)

  // Players can finish an open stall even if its scheduled stop changes.
  const shifted = { ...after, run: { ...after.run, wins: wins + 1, merchantVisitedAt: wins + 1 } }
  expect(visitingMerchant(shifted.run)).toBe(false)
  const open = checkpointFor(game, owner, 1, shifted)
  const resumedShop = marketWindow(game, journey(restore(game, owner, open).campaign))
  expect(resumedShop.actions.canExecute(resumedShop.pass())).toBe(true)
  expect(() => restore(game, owner, open, 'audit')).toThrow('Invalid merchant counter')

  const specialty = marketWindow(game, loaded)
  expect(specialty.actions.canExecute(specialty.reroll())).toBe(false)
  const enhanced = {
    ...loaded,
    run: { ...game.rewards.grantRelic(loaded.run, 'hourglass'), coins: 100_000 },
  }
  const enhancedMarket = marketWindow(game, enhanced)
  if (enhanced.run.phase.kind !== 'reward') throw Error('Expected merchant stock')
  const beforeShelf = [...enhanced.run.phase.offers!.shelf]
  expect(enhancedMarket.qualityPrice(enhanced)).toBeDefined()
  enhancedMarket.actions.execute(enhancedMarket.lockQuality())
  const rerolled = enhancedMarket.actions.checkpoint.state
  if (rerolled.run.phase.kind !== 'reward') throw Error('Expected merchant stock')
  expect(rerolled.run.phase.offers!.shelf.map(key => game.rewards.item(key).rarity)).toEqual(
    beforeShelf.map(key => game.rewards.item(key).rarity),
  )
  expect(rerolled.run.phase.offers!.shelf.every(key => game.rewards.item(key).category === stall.key)).toBe(true)
  expect(rerolled.run.phase.offers!.shelf.some(key => !beforeShelf.includes(key))).toBe(true)
  if (loaded.run.phase.kind !== 'reward') throw Error('Expected merchant stock')
  const [item] = loaded.run.phase.offers!.shelf
  const [target] = specialty.targets(loaded, item)
  specialty.actions.execute(specialty.buy(item, target, 'shop'))
  expect(specialty.actions.checkpoint.state.run.coins).toBe(loaded.run.coins - specialty.price(loaded, item, false))
  expect(specialty.actions.canExecute(specialty.buy(item, target, 'shop'))).toBe(false)
  specialty.actions.execute(specialty.pass())
  const resumed = specialty.actions.checkpoint.state
  expect(resumed.run.wins).toBe(wins)
  expect(roadWindow(game, resumed).merchant).toBeUndefined()

  const skip = roadWindow(game, onRoad)
  skip.actions.execute(skip.visitMerchant('leave'))
  expect(roadWindow(game, skip.actions.checkpoint.state).merchant).toBeUndefined()
})

it('continues only common wild fights and uses exactly the manual road transition', () => {
  const c = start()
  const next = (wins: number) => ({ ...c, run: { ...c.run, path: roadWindow(game, c).offers[0].path, wins } })
  const common = next(1)
  const manual = roadWindow(game, common)
  manual.actions.execute(manual.proceed(manual.offers[0].key))
  const auto = continueOrdinaryEncounter(game, common)
  expect(auto).toEqual(manual.actions.checkpoint.state)
  expect(auto.run.phase.kind).toBe('battle')
  expect(restore(game, owner, checkpointFor(game, owner, 1, auto)).campaign).toEqual(auto)
  const beforeTrial = thirdChapterTrial(c)
  expect(continueOrdinaryEncounter(game, next(8)).run.phase.kind).toBe('battle')
  for (const state of [c, next(3), next(7), beforeTrial, next(9), next(10), auto]) {
    expect(continueOrdinaryEncounter(game, state)).toBe(state)
  }
})

it('limits double boosts to about 1% only for ordinary wild encounters on new journeys', () => {
  const natures = readNatureCatalog(data.natures).map(n => n.id)
  const content = registerExpedition(index, groups, { ...config, families: game.families, natures }, undefined, spec)
  const stop = {
    id: 'test',
    region: 'grass',
    location: 'grass',
    kind: 'wild' as const,
    roster: ['pet_dilan'],
    level: 10,
  }
  const { wildNatures } = start().run
  expect(wildNatures).toBe(1)
  const draw = (i: number, ordinary: boolean, version?: 1) =>
    encounterFor(content, { seed: String(i), wins: 0, wildNatures: version }, { ...stop, ordinary }).enemies[0].nature
  const boosted = (n: string) => content.wildNaturePools.doubleBoost.includes(n)
  expect(content.wildNaturePools.doubleBoost).toHaveLength(10)
  const rolls = Array.from({ length: 5000 }, (_, i) => draw(i, true, wildNatures))
  const count = rolls.filter(boosted).length
  expect(count).toBeGreaterThan(25)
  expect(count).toBeLessThan(75)
  for (let i = 0; i < 50; i++) expect(draw(i, false, wildNatures)).toBe(draw(i, true))
})

const game = register(spec)
const world = game.world!
const owner = { platform: 'toy', account: 'route' } as const
function start() {
  const choice = { family: 'dilan', name: '迪兰', skills: ['skill_paida'], nature: 'Hardy' }
  const profile = collect(game, newProfile('collection'), { ...choice, ivs: individualValueSpread(24) }, 'starter')
  return launch(game, { attempts: 0, profile, run: null }, 'route', [choice])
}

it('offers a treasure only on the first board after a qualifying SPT finish', async () => {
  const route = register({ ...spec, regions: spec.regions.map(r => ({ ...r, leaders: [site('pet_bulutuo')] })) })
  const content = { ...route, rewards: await campRewards() }
  const c = start()
  const run = { ...c.run, wins: 9, coins: 10_000, path: exits(route.world!, c.run.seed, []).slice(0, 1) }
  const encounter = encounterFor(content, run, schedule(route.world!, run, run.path)[0])
  const finish = (finisher: string, captured = false) =>
    advanceRoute(run, {
      content,
      encounter,
      captured,
      facts: [
        { member: run.lead, defeats: 1, direct: [finisher], finisher, moves: [finisher], indirect: 0, shieldDamage: 0 },
      ],
    })
  const earned = finish('skill_wabao')
  expect(content.rewards.benefits(earned).treasure).toBe(true)
  expect(content.rewards.benefits(finish('skill_wabao', true)).treasure).toBeUndefined()
  expect(content.rewards.benefits(finish('skill_paida')).treasure).toBeUndefined()
  expect(advanceRoute(earned).modifiers).toEqual(run.modifiers)
  earned.phase = { kind: 'reward', round: 0, sequence: 0 }
  const shop = marketWindow(content, { ...c, run: earned })
  const board = () => {
    const phase = shop.actions.checkpoint.state.run.phase
    if (phase.kind !== 'reward') throw Error('Expected a reward board')
    return phase.offers!
  }
  expect(board().treasure).toBe('emblem')
  expect(board().free).toContain('emblem')
  const seen = shop.actions.checkpoint.state
  expect(marketWindow(content, seen).actions.checkpoint.state).toEqual(seen)
  shop.actions.execute(shop.reroll())
  expect(board().treasure).toBeUndefined()
  expect(board().free).toHaveLength(5)
})

it('applies nectar immediately from both market rows, refreshes its own duration and records each discovery', () => {
  const c = start()
  c.run.path = exits(world, c.run.seed, [])
  c.run.wins = 10
  c.run.coins = 10_000
  c.run.team.push({ ...c.run.team[0], id: identity('partner') })
  c.run.modifiers['nectar.sweet'] = 1
  c.run.phase = {
    kind: 'reward',
    sequence: 0,
    round: 0,
    offers: { free: ['nectar.sweet'], shelf: ['nectar.honey', 'nectar.gardenia'], bound: {}, sold: [] },
  }
  const market = marketWindow(game, c)
  market.actions.execute(market.take('nectar.sweet', 'party'))
  expect(market.actions.checkpoint.state.run.modifiers).toEqual({ relics: {}, 'nectar.sweet': 3 })
  for (const key of ['nectar.honey', 'nectar.gardenia']) market.actions.execute(market.buy(key, 'party', 'shop'))
  const next = market.actions.checkpoint.state
  expect(next.run.modifiers).toEqual({ relics: {}, 'nectar.sweet': 3, 'nectar.honey': 5, 'nectar.gardenia': 10 })
  const save = checkpointFor(game, owner, 1, next)
  const loaded = journey(restore(game, owner, JSON.parse(JSON.stringify(save))).campaign)
  expect(loaded.run.modifiers).toEqual(next.run.modifiers)
  for (const key of ['nectar.sweet', 'nectar.honey', 'nectar.gardenia']) {
    expect(knownExpeditionItems(c.profile, loaded.run).has(key)).toBe(true)
    expect(knownExpeditionItems(loaded.profile).has(key)).toBe(true)
    expect(game.rewards.item(key).targets(loaded.run)).toEqual([])
  }
})

it('only offers nectar with an upcoming ordinary wild encounter within its duration', () => {
  const c = start()
  c.run.wins = 10
  const sweet = game.rewards.item('nectar.sweet')
  expect(sweet.targets(c.run)).toEqual([])
  c.run.team.push({ ...c.run.team[0], id: identity('partner') })
  expect(sweet.targets({ ...c.run, wildDoubles: undefined })).toEqual([])
  expect(sweet.targets({ ...c.run, wins: 9 })).toEqual([])
  expect(sweet.validTargets!(c, game)).toEqual(['party'])
  c.run.path = areas
  c.run.wins = 54
  expect(sweet.validTargets!(c, game)).toEqual(['party'])
  c.run.contract = reserve(c.run, 'challenge', 'accept', {
    stages: [{ at: 54, title: '约战', location: '路口', detail: '约战', roster: ['pet_qilu'] }],
  })
  expect(sweet.validTargets!(c, game)).toEqual([])
  expect(sweet.targets({ ...c.run, wins: 55 })).toEqual([])
})

it('lets the party use the garden nectar as a lure at the bug-region exit', () => {
  const route = register(spec, [...fieldNoteEvents])
  const c = start()
  c.run.wins = 30
  c.run.modifiers.relics = { atlas: 1 }
  c.run.path = exits(world, c.run.seed, [])
  c.run.path.push(exits(world, c.run.seed, c.run.path)[0], 'bug')
  c.run.spentInvites = ['starlight-pollen']
  c.run.team.push({ ...c.run.team[0], id: identity('partner') })
  const old = roadWindow(route, { ...c, run: { ...c.run, wildDoubles: undefined } })
  expect(old.event?.options.map(o => o.key)).not.toContain('lure')
  const road = roadWindow(route, c)
  expect(road.event?.id).toBe('starlight-bloom')
  road.actions.execute(road.choose('lure'))
  const next = road.actions.checkpoint.state
  expect(next.run.modifiers).toEqual({ relics: { atlas: 1 }, 'nectar.sweet': 3 })
  expect(next.run.modifiers.rally).toBeUndefined()
  expect(knownExpeditionItems(next.profile).has('nectar.sweet')).toBe(true)
})

it('swaps only equipped normal moves and saves their order', () => {
  const c = start()
  const member = c.run.team[0]
  const first = 'skill_paida'
  const second = 'skill_shuipao'
  const climax = 'skill_dixiulazhinu'
  member.skills = [first, climax, second]
  const road = roadWindow(game, c)
  const swap = (other: string) => road.swapMoves(member.id, first, other)
  for (const other of [first, climax, 'skill_shuihuajianshe']) {
    expect(road.actions.canExecute(swap(other))).toBe(false)
  }
  road.actions.execute(swap(second))
  const saved = checkpointFor(game, owner, 1, road.actions.checkpoint.state)
  const loaded = journey(restore(game, owner, saved).campaign)
  expect(loaded.run.team[0].skills).toEqual([second, climax, first])
  const next = roadWindow(game, loaded)
  next.actions.execute(next.proceed(next.offers[0].key))
  const battle = journeyBattleInput(game, next.actions.checkpoint.state)
  expect(battle.players[0]).toMatchObject({ team: [{ skills: [second, climax, first] }] })
  expect(member.skills).toEqual([first, climax, second])
})

it('moves a party member by position and persists the new opening order', () => {
  const c = start()
  const [a] = c.run.team
  const b = { ...a, id: identity('party', 1) }
  const last = { ...a, id: identity('party', 2) }
  c.run.team = [a, b, last]
  const road = roadWindow(game, c)
  expect(road.actions.canExecute(road.reorder(a.id, 3))).toBe(false)
  road.actions.execute(road.reorder(last.id, 1))
  road.actions.execute(road.reorder(a.id, 2))
  const saved = checkpointFor(game, owner, 1, road.actions.checkpoint.state)
  const { run } = journey(restore(game, owner, saved).campaign)
  expect(run.team.map(m => m.id)).toEqual([last.id, b.id, a.id])
  expect(run.lead).toBe(last.id)
  expect(c.run.team).toEqual([a, b, last])
})

it.each([false, true])('evolves a max-level gift on placement, full party %s', full => {
  const route = register(spec, [
    {
      id: 'gift-test',
      recruits: [{ species: 'pet_dilan', source: '湖边' }],
      offer: ctx => ({ title: '湖边', text: '迪兰', options: [join(ctx, 'pet_dilan', '湖边', 'take', '同行')] }),
    },
  ])
  const c = start()
  c.run.path = exits(route.world!, c.run.seed, []).slice(0, 1)
  c.run.wins = 2
  const lead = c.run.team[0]
  c.run.team = Array.from({ length: full ? 6 : 1 }, (_, i) => ({
    ...lead,
    level: 100,
    experience: experienceAt(100),
    id: i ? identity('party', i) : lead.id,
  }))
  const road = roadWindow(route, c, 'gift-test')
  road.actions.execute(road.choose('take'))
  const saved = checkpointFor(route, owner, 1, road.actions.checkpoint.state)
  let next = journey(restore(route, owner, saved).campaign)
  if (full) {
    expect(next.run.phase).toMatchObject({ kind: 'recruit', target: { species: 'pet_dilan' } })
    const swap = captureWindow(route, next)
    swap.actions.execute(swap.recruit(lead.id))
    next = journey(restore(route, owner, checkpointFor(route, owner, 2, swap.actions.checkpoint.state)).campaign)
    expect(next.run.lead).toBe(next.run.team[0].id)
  }
  expect(next.run.team[full ? 0 : 1]).toMatchObject({
    species: 'pet_dilante',
    level: 100,
    ability: index.getSpecies('pet_dilante').ability[0],
  })
})

it('lists playable forms in family order even when the content index loads final forms first', () => {
  const reversed = { ...game, index: { ...game.index, species: [...game.index.species].reverse() } }
  const guide = collectionGuide(reversed, newProfile('empty'))

  expect(guide.find(entry => entry.family === 'dilan')?.forms).toEqual(['pet_dilan', 'pet_didilan', 'pet_dilante'])
  expect(guide.find(entry => entry.family === 'sadan')?.forms).toEqual(['pet_sadan'])
})

it('derives locked and unlocked guides from acquisition lines and actual gates', () => {
  const c = start()
  const guide = collectionGuide(game, c.profile)
  const dilan = guide.find(e => e.family === 'dilan')!
  expect(dilan.forms).toEqual(['pet_dilan', 'pet_didilan', 'pet_dilante'])
  expect(dilan.moves.find(m => m.id === 'skill_dixiulazhinu')).toMatchObject({
    unlocked: false,
    hint: '在场赢得邀战',
  })
  expect(guide.find(e => e.family === 'sadan')?.gate).toEqual({ owned: 1, total: 2, missing: ['xiuxiu'], ready: false })
  const p = collect(
    game,
    c.profile,
    { family: 'xiuxiu', nature: 'Hardy', ivs: individualValueSpread(10) },
    'capture',
    '邀战',
  )
  expect(collectionGuide(game, p).find(e => e.family === 'sadan')?.gate?.ready).toBe(true)
  const duplicate = collect(game, p, { family: 'xiuxiu', nature: 'Hardy', ivs: individualValueSpread(31) }, 'hatch')
  expect(duplicate.collection.xiuxiu.origin).toBe('邀战')
})

it('lists form-specific unlock conditions alongside hatch and capture sources before recruitment', () => {
  const habitat = { ...spec, regions: spec.regions.map(r => ({ ...r, common: [...r.common, site('pet_dilante')] })) }
  const content = register(habitat, [], installedTrials(index))
  const guide = collectionGuide(content, newProfile('empty'))
  const moves = guide.find(entry => entry.family === 'dilan')!.moves

  expect(moves.find(move => move.id === 'skill_shuihuajianshe')).toMatchObject({
    unlocked: false,
    hint: '精元孵化或捕捉携带此招的伙伴',
    formHints: [{ species: 'pet_dilante', hint: '参战并获胜 · 累计 50 次' }],
  })
  expect(moves.find(move => move.id === 'skill_yanmo')?.formHints).toContainEqual({
    species: 'pet_dilante',
    hint: '雨天时击倒对手',
  })
})

it('archives the final build exactly once without replaying progress', () => {
  const c = start()
  for (let wins = 0; wins < 60; wins++) {
    c.run.wins = wins
    const window = roadWindow(game, c)
    c.run.path = window.offers[0].path
  }
  c.run.phase = { kind: 'cleared' }
  c.run.wins = 60
  c.run.modifiers.relics = { 'treasure-bowl': 2 }
  const archived = archiveJourney(c)
  expect(archiveJourney(archived)).toBe(archived)
  const save = checkpointFor(game, owner, 1, archived)
  expect(restore(game, owner, save).campaign.profile.history).toHaveLength(1)
  const newer = launch(game, archived, 'again', [starterOptions(game, c.profile, 'dilan').choice])
  expect(newer.run.team[0].level).toBe(spec.startLevel)
  expect(newer.run.modifiers.relics).toEqual({})
  c.run.modifiers.relics['treasure-bowl'] = 5
  expect(newer.profile.history[0].relics).toEqual({ 'treasure-bowl': 2 })
  const corrupt = structuredClone(save)
  corrupt.campaign.profile.history.push(corrupt.campaign.profile.history[0])
  expect(() => restore(game, owner, corrupt, 'audit')).toThrow()
})

it('plays the saved encounter and audits mismatches with the seeded route', () => {
  const c = start()
  const road = roadWindow(game, c)
  const [option] = road.offers
  expect(road.offers).toHaveLength(1)
  expect(road.actions.canExecute(road.proceed('unknown'))).toBe(false)
  expect(road.actions.canExecute(road.equip(c.run.lead, 'skill_shuihuajianshe'))).toBe(false)
  road.actions.execute(road.equip(c.run.lead, 'skill_shuipao'))
  road.actions.execute(road.proceed(option.key))
  const next = road.actions.checkpoint.state
  expect(next.run.team[0].skills).toEqual(['skill_paida', 'skill_shuipao'])
  expect(c.run.path).toEqual([])
  const saved = checkpointFor(game, owner, 1, next)
  const loaded = journey(restore(game, owner, JSON.parse(JSON.stringify(saved))).campaign)
  expect(journeyBattleInput(game, loaded)).toEqual(journeyBattleInput(game, next))
  const phase = loaded.run.phase
  if (phase.kind !== 'battle') throw Error('Missing battle')
  phase.encounter.enemies[0].level++
  const changed = checkpointFor(game, owner, 2, loaded)
  const resumed = journey(readCheckpoint(game, owner, changed).save.campaign)
  expect(journeyBattleInput(game, resumed).players[1]).toHaveProperty('team.0.level', phase.encounter.enemies[0].level)
  expect(() => restore(game, owner, changed, 'audit')).toThrow(/Encounter/)
  expect(() => auditCampaign(game, { ...next, run: { ...next.run, path: ['wind'] } })).toThrow(/path/)
  expect(() => auditCampaign(game, { ...next, run: { ...next.run, story: 'another' } })).toThrow(/Story/)
})

function thirdChapterTrial(c: ReturnType<typeof start>) {
  const path: string[] = []
  for (let i = 0; i < 3; i++) path.push(exits(world, c.run.seed, path)[0])
  return { ...c, run: { ...c.run, path, wins: 28 } }
}

it('honors the announced uncommon site even with trainers and makes the invitation optional', () => {
  const c = start()
  const [option] = roadWindow(game, c).offers
  const at = (n: number) => schedule(world, { ...c.run, wins: n - 1 }, option.path)
  expect(at(4)[0].kind).toBe('trainer')
  expect(at(3)[0].roster).not.toEqual(at(5)[0].roster)
  expect(option.clue).toEqual({ battle: 8, location: 'pet_lanmiao', species: 'pet_lanmiao' })
  expect(at(8)[0].roster).toEqual([option.clue!.species])
  expect(at(9).map(o => o.invitation)).toEqual([undefined])
  expect(at(10)).toEqual([option.preview])
  const beforeTrial = thirdChapterTrial(c)
  const second = schedule(world, { ...c.run, wins: 18 }, beforeTrial.run.path.slice(0, 2))
  expect(second.map(o => o.invitation)).toEqual([undefined])
  const trial = schedule(world, beforeTrial.run, beforeTrial.run.path)
  expect(trial.map(o => o.invitation)).toEqual([undefined, true])
  const saved = checkpointFor(game, owner, 9, beforeTrial)
  const loaded = journey(restore(game, owner, JSON.parse(JSON.stringify(saved))).campaign)
  expect(roadWindow(game, loaded).offers.map(o => o.stop)).toEqual(trial)
})

function doubleRoad() {
  const current = start()
  const [first] = current.run.team
  const path = exits(world, current.run.seed, [])
  path.push(exits(world, current.run.seed, path)[0])
  return {
    ...current,
    run: {
      ...current.run,
      wins: 11,
      path,
      coins: 0,
      team: [first, { ...first, id: identity('double-road') }],
      modifiers: { ...current.run.modifiers, 'nectar.sweet': 1, 'nectar.honey': 1 },
    },
  }
}

it('adds a second local family only to ordinary wild battles in chapters two through six', () => {
  const { run } = doubleRoad()
  expect(run.wildDoubles).toBe(1)
  for (let wins = 0; wins < 60; wins++) {
    const position = { ...run, wins }
    const [wild, ...others] = schedule(world, position, areas)
    const [old, ...oldOthers] = schedule(
      world,
      { ...position, wildDoubles: undefined, modifiers: { relics: {} } },
      areas,
    )
    expect(others).toEqual(oldOthers)
    if (wins < 10 || !old.ordinary) {
      expect(wild).toEqual(old)
      continue
    }
    expect(wild.roster).toHaveLength(2)
    expect(new Set(wild.roster)).toEqual(new Set(world.region(old.region).common.map(s => s.species)))
    expect({ ...wild, roster: wild.roster.slice(0, 1) }).toEqual(old)
    expect(encounterFor(game, position, wild).enemies[0]).toEqual(encounterFor(game, position, old).enemies[0])
  }
  const dream = { wins: 10, source: 8, species: 'pet_qilu' }
  expect(schedule(world, { ...run, dream, wins: 10 }, areas)[0].roster).toEqual([dream.species])
  const solo = { ...run, team: run.team.slice(0, 1) }
  const hurt = { ...run, team: [run.team[0], { ...run.team[1], hp: 0 }] }
  expect(schedule(world, solo, run.path)[0].roster).toHaveLength(1)
  expect(schedule(world, hurt, run.path)).toEqual(schedule(world, solo, run.path))
  const recovered = { ...hurt, team: [...hurt.team, { ...run.team[1], id: identity('reserve') }] }
  expect(schedule(world, recovered, run.path)).toEqual(schedule(world, run, run.path))
  expect(savedStops(world, { ...hurt, modifiers: { relics: {} } }, run.path, 'settled')).toEqual(
    schedule(world, run, run.path),
  )
})

it('uses the same seeded double roll with or without nectar and never rerolls a wild pair', () => {
  const { run } = doubleRoad()
  let base = 0
  let boosted = 0
  for (let i = 0; i < 1024; i++) {
    const position = { ...run, seed: 'pair-' + i }
    const [ordinary] = schedule(world, { ...position, modifiers: { relics: {} } }, run.path)
    const [one] = schedule(world, { ...position, modifiers: { relics: {}, 'nectar.sweet': 1 } }, run.path)
    const [both] = schedule(world, position, run.path)
    expect(both.roster).toHaveLength(2)
    if (ordinary.roster.length === 2) {
      base++
      expect(ordinary).toEqual(one)
    }
    if (one.roster.length === 2) {
      boosted++
      expect(one).toEqual(both)
    }
  }
  expect(base).toBeGreaterThan(90)
  expect(base).toBeLessThan(170)
  expect(boosted).toBeGreaterThan(450)
  expect(boosted).toBeLessThan(580)
})

it('auto-enters a wild pair, or pauses to show both scanner readings from the same encounter', () => {
  const current = doubleRoad()
  const auto = continueOrdinaryEncounter(game, current)
  if (auto.run.phase.kind !== 'battle') throw Error('Expected a wild battle')
  const { enemies } = auto.run.phase.encounter
  expect(enemies).toHaveLength(2)
  const saved = checkpointFor(game, owner, 1, auto)
  expect(restore(game, owner, JSON.parse(JSON.stringify(saved))).campaign).toEqual(auto)
  const scanned = { ...current, run: game.rewards.grantRelic(current.run, 'scanner') }
  expect(continueOrdinaryEncounter(game, scanned)).toBe(scanned)
  const road = roadWindow(game, scanned)
  const [offer] = road.offers
  for (const [i, rows] of [offer.scan, offer.secondScan].entries()) {
    expect(Object.fromEntries(rows!.map(row => [row.stat, row.value]))).toEqual(enemies[i].ivs)
  }
  road.actions.execute(road.reorder(current.run.team[1].id, 0))
  road.actions.execute(road.proceed(offer.key))
  expect(road.actions.checkpoint.state.run.phase).toEqual(auto.run.phase)
})

it('marks only scanner readings above an existing family record', () => {
  const current = doubleRoad()
  const run = game.rewards.grantRelic(current.run, 'scanner')
  const [stop] = schedule(world, run, current.run.path)
  const [first, second] = encounterFor(game, run, stop).enemies
  const family = game.forSpecies(second.species)!.id
  const profile = collect(
    game,
    current.profile,
    { family, nature: second.nature, ivs: { ...second.ivs, hp: 0, atk: 31 } },
    'capture',
  )
  const [pair] = roadWindow(game, { ...current, profile, run }).offers
  expect(profile.collection[game.forSpecies(first.species)!.id]).toBeUndefined()
  expect(pair.scan!.some(row => row.improves)).toBe(false)
  expect(pair.secondScan!.filter(row => row.improves)).toEqual([
    { stat: 'hp', value: second.ivs.hp, best: 0, improves: true },
  ])
})

it('continues a saved single battle from a journey launched before wild doubles', () => {
  const { run, ...campaign } = doubleRoad()
  const old = continueOrdinaryEncounter(game, {
    ...campaign,
    run: { ...run, wildDoubles: undefined, modifiers: { relics: {} } },
  })
  const save = JSON.parse(JSON.stringify(checkpointFor(game, owner, 1, old)))
  const loaded = journey(restore(game, owner, save).campaign)
  expect(loaded.run.wildDoubles).toBeUndefined()
  if (loaded.run.phase.kind !== 'battle') throw Error('Expected a wild battle')
  expect(loaded.run.phase.encounter.enemies).toHaveLength(1)
  expect(journeyBattleInput(game, loaded).options?.format).toBeUndefined()
})

it('restores the second catch after the last scent fades and a teammate faints, rejecting a substituted pet', () => {
  const battle = continueOrdinaryEncounter(game, doubleRoad())
  const { run } = battle
  if (run.phase.kind !== 'battle') throw Error('Expected a wild battle')
  const { enemies, capture } = run.phase.encounter
  const settled = {
    ...run,
    wins: run.wins + 1,
    team: [run.team[0], { ...run.team[1], hp: 0 }],
    modifiers: { relics: {} },
  }
  const caught = recordCapture(game, { ...battle, run: settled }, enemies[1], 1, capture?.secondHidden)
  expect(caught.run.phase).toMatchObject({ kind: 'recruit', wildPair: true, target: enemies[1] })
  const save = JSON.parse(JSON.stringify(checkpointFor(game, owner, 1, caught)))
  expect(restore(game, owner, save).campaign).toEqual(caught)
  save.campaign.run.phase.target.id = identity('different-individual')
  expect(() => restore(game, owner, save, 'audit')).toThrow('Partner does not belong to this route')
})

it('keeps a reserved wild guest single and restores the original pair when declining', () => {
  const route = register(spec, [{ id: 'guest', contracts: true, offer: () => undefined }])
  const current = doubleRoad()
  const guest = 'pet_lanmiao'
  const contract = reserve(current.run, 'guest', 'book', {
    stages: [
      {
        at: current.run.wins,
        title: '约战',
        detail: '山路',
        location: '山路',
        roster: [guest],
        optional: true,
        wild: true,
        recruit: guest,
        moves: [index.getSpecies(guest).learnable_skills[0].skill_id],
      },
    ],
  })
  const booked = { ...current, run: { ...current.run, contract, contracts: 1 as const } }
  const accept = roadWindow(route, booked)
  accept.actions.execute(accept.choose('accept'))
  const next = accept.actions.checkpoint.state
  expect(next.run.phase).toMatchObject({ kind: 'battle', encounter: { kind: 'wild', enemies: [{ species: guest }] } })
  expect(restore(route, owner, checkpointFor(route, owner, 1, next)).campaign).toEqual(next)
  const decline = roadWindow(route, booked)
  decline.actions.execute(decline.choose('decline'))
  const [offer] = roadWindow(route, decline.actions.checkpoint.state).offers
  expect(offer.stop.roster).toHaveLength(2)
  expect(offer.stop).toEqual(schedule(world, current.run, current.run.path)[0])
})

it('offers both directions from chapter three and keeps a stable finale', () => {
  const { run } = start()
  for (let i = 0; i < 64; i++) {
    const seed = 'journey-' + i
    const path: string[] = []
    for (let j = 0; j < 6; j++) {
      const options = exits(world, seed, path)
      expect(options.length).toBeGreaterThan(0)
      if (j < 2) expect(options.every(id => north.includes(id))).toBe(true)
      else {
        expect(options).toHaveLength(2)
        expect(options.filter(id => north.includes(id))).toHaveLength(1)
        const all = exits(world, seed, path, true)
        expect(new Set(all)).toEqual(new Set(areas.filter(id => id !== path.at(-1))))
        expect(options.every(id => all.includes(id))).toBe(true)
      }
      path.push(options[i % options.length])
    }
    expect(path[4]).not.toBe(path[5])
    expect(path.every((id, j) => id !== path[j - 1])).toBe(true)
    expect(exits(world, seed, path.slice(0, 2), true)).toContain(path[0])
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
  const member = { ...c.run.team[0], level: 15, hp: 0.4, gems: { heavy: ['skill_paida'] } }
  const next = grow(game, { ...c.run, wins: 4, team: [member] }).team[0]
  expect(next).toMatchObject({ id: member.id, species: 'pet_didilan', level: 17, gems: member.gems, hp: 0.4 })
  expect(next.skills).toContain('skill_paida')
  expect(next.ability).toBe(index.getSpecies('pet_didilan').ability[0])
  const rest = (hp: number) => grow(game, { ...c.run, wins: 10, team: [{ ...next, hp }] }).team[0].hp
  expect(rest(0)).toBe(1)
  expect(rest(0.4)).toBe(1)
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

it('replays a single camp choice and reconstructs a missed wild partner from the previous path prefix', async () => {
  const { standardEvents } = await import('../src/standard/events')
  const rewards = await campRewards()
  const events = standardEvents(new Map()).filter(x => x.id === 'camp')
  const route = registerExpedition(
    index,
    groups,
    { ...config, families: game.families },
    rewards,
    spec,
    undefined,
    events,
    [{ ability: index.getSpecies('pet_dilan').ability[0], dream: true }],
  )
  const c = start()
  c.run.path = roadWindow(route, c).offers[0].path
  const species = schedule(route.world!, c.run, c.run.path)[0].roster[0]
  c.run.missed = { wins: 1, species }
  c.run.wins = 10
  const road = roadWindow(route, c)
  expect(road.event?.options.some(o => o.key === 'dream')).toBe(true)
  expect(road.actions.canExecute(road.choose('not-an-option'))).toBe(false)
  const selected = road.event!.options.find(o => o.emblem)!
  const equipment = roadWindow(route, c)
  equipment.actions.execute(equipment.choose(selected.key))
  const equipped = equipment.actions.checkpoint.state
  expect(equipped.run.team[0].emblem).toBe(selected.emblem)
  expect(equipped.run.team[0]).not.toHaveProperty('blessing')
  expect(equipped.profile).toEqual({
    ...c.profile,
    itemDiscoveries: [...(c.profile.itemDiscoveries ?? []), 'emblem'],
  })
  expect(roadWindow(route, equipped).event).toBeUndefined()
  expect(() => equipment.actions.execute(equipment.choose('dream'))).toThrow(/closed/)
  const saved = checkpointFor(route, owner, 1, equipped)
  saved.campaign.run!.team[0].emblem = 'mark_emblem_mingbian'
  expect(() => restore(route, owner, saved, 'audit')).toThrow('Incompatible emblem')
  road.actions.execute(road.choose('dream'))
  const replay = roadWindow(route, journey(restore(route, owner, checkpointFor(route, owner, 1, c)).campaign))
  replay.actions.replay(road.actions.records[0])
  expect(replay.actions.checkpoint.state).toEqual(road.actions.checkpoint.state)
  const cross = roadWindow(route, replay.actions.checkpoint.state)
  expect(cross.event).toBeUndefined()
  for (const option of cross.offers) {
    expect(option.stop.roster).toEqual([species])
    expect(option.stop.location).toBe('精灵梦境')
    expect(option.clue).toEqual(road.offers.find(o => o.region === option.region)!.clue)
  }
  cross.actions.execute(cross.proceed(cross.offers[0].key))
  const encounter = checkpointFor(route, owner, 2, cross.actions.checkpoint.state)
  const resumed = journey(restore(route, owner, JSON.parse(JSON.stringify(encounter))).campaign)
  expect(resumed.run.path).toHaveLength(2)
  expect(journeyBattleInput(route, resumed)).toEqual(journeyBattleInput(route, cross.actions.checkpoint.state))
  encounter.campaign.run!.dream!.species = 'pet_sadan'
  expect(() => restore(route, owner, encounter, 'audit')).toThrow(/dream/)
})

it('rejects duplicate event definitions and stale targets after a loadout change', () => {
  const event = {
    id: 'recovery',
    offer: () => ({
      title: '回复',
      text: '泉水',
      options: [{ key: 'water', label: '喝水', apply: (c: ReturnType<typeof start>) => c }],
    }),
  }
  expect(() =>
    registerExpedition(index, groups, { ...config, families: game.families }, undefined, spec, undefined, [
      event,
      event,
    ]),
  ).toThrow(/Duplicate event/)
  const content = registerExpedition(
    index,
    groups,
    { ...config, families: game.families },
    undefined,
    spec,
    undefined,
    [event],
  )
  const c = start()
  c.run.path = roadWindow(content, c).offers[0].path
  c.run.wins = 10
  const window = roadWindow(content, c)
  expect(window.actions.canExecute(window.choose('water'))).toBe(true)
  window.actions.execute(window.equip(c.run.lead, 'skill_shuipao'))
  expect(window.actions.canExecute(window.choose('water'))).toBe(false)
})

it('only offers a native ordinary hidden move in the wild and awards a trial to the active member before and after evolution', async () => {
  const { encounterFor } = await import('../src/world/roster')
  const { achieveTrial } = await import('../src/profile/trials')
  const c = start()
  const stop = {
    id: 'wild',
    kind: 'wild' as const,
    region: 'water',
    location: 'water',
    roster: ['pet_dilante'],
    level: 65,
    capture: 0.45,
  }
  const draws = Array.from({ length: 40 }, (_, i) => encounterFor(game, { ...c.run, seed: String(i) }, stop))
  const hit = draws.find(e => e.capture?.hidden)!
  expect(hit.enemies[0].skills).toContain(hit.capture!.hidden)
  expect(game.family('dilan').common).toContain(hit.capture!.hidden)
  expect(draws.every(e => !e.enemies[0].skills.includes('skill_dixiulazhinu'))).toBe(true)
  expect(encounterFor(game, { seed: '0', wins: 0 }, stop).capture?.hidden).toBeUndefined()
  const member = grow(game, { ...c.run, wins: 15, team: [{ ...c.run.team[0], level: 31 }] }).team[0]
  const run = { ...c.run, wins: 19, team: [member] }
  const duel = { id: 'duel', kind: 'leader' as const, invitation: true, enemies: hit.enemies }
  expect(achieveTrial(game, c.profile, run, member.id, hit)).toBeUndefined()
  expect(achieveTrial(game, c.profile, run, 'not-on-field', duel)).toBeUndefined()
  expect(achieveTrial(game, c.profile, c.run, member.id, duel)?.unlock.skill).toBe('skill_dixiulazhinu')
  const earned = achieveTrial(game, c.profile, run, member.id, duel)!
  expect(earned.unlock).toEqual({ family: 'dilan', skill: 'skill_dixiulazhinu', wins: 19 })
  expect(achieveTrial(game, earned.profile, run, member.id, duel)).toBeUndefined()
  expect(starterOptions(game, earned.profile, 'dilan').moves).toContain(earned.unlock.skill)
  expect(c.profile.collection.dilan.hidden).toEqual([])
})

it('counts bench income once per ability, applies accelerated training only to its owner, and never multiplies purse rewards', async () => {
  const { registerCompanions } = await import('../src/run/companions')
  const { standardCompanions } = await import('../src/standard/companions')
  const companions = registerCompanions(standardCompanions)
  const c = start()
  const row = c.run.team[0]
  const run = {
    ...c.run,
    wins: 5,
    team: [row, { ...row, ability: 'mark_ability_caibao' }, { ...row, ability: 'mark_ability_caibao' }],
  }
  expect(companions.income(run)).toBe(20)
  expect(game.rewards.victory(run, 'trainer', companions.income(run)).run.coins - run.coins).toBe(336)
  expect(game.rewards.benefits(run).incomePercent).toBe(0)
  expect(companions.gain(row, 2, 2)).toBe(2)
  const yite = { ...row, ability: 'mark_ability_sucheng' }
  expect(companions.gain(yite, 2, 2)).toBe(3)
  expect(companions.gain(yite, 1, 41) + companions.gain(yite, 1, 42)).toBe(3)
  expect(companions.dream(run)).toBe(false)
  expect(companions.dream({ ...run, team: [row, { ...row, ability: 'mark_ability_rumeng' }] })).toBe(true)
})

it('offers a branch only to its explicit parent and keeps identity, damage and equipped moves', async () => {
  const { standardEvents } = await import('../src/standard/events')
  const { emblemReward } = await import('../src/standard/emblem')
  const { registerRewards, standardEconomy, createMember } = await import('../src')
  const rewards = registerRewards({
    ...standardEconomy,
    weights: { ...standardEconomy.weights, emblem: 8 },
    items: [...standardEconomy.items, emblemReward(index)],
  })
  const events = standardEvents(new Map([['pet_fengyite', { from: 'pet_yite', level: 24 }]])).filter(
    e => e.id === 'camp',
  )
  const family = { ...config.families[1], id: 'yite', starter: 'pet_yite', common: ['skill_fengzhilingyu'] }
  const route = registerExpedition(
    index,
    [
      ...groups.filter((g: { id: string }) => g.id !== 'yite'),
      { id: 'yite', species: ['pet_yite', 'pet_fengyite'], branches: ['pet_fengyite'] },
    ],
    { ...config, families: [...game.families, family] },
    rewards,
    spec,
    undefined,
    events,
  )
  const c = start()
  const root = createMember(route, 'branch', {
    name: '伊特',
    species: 'pet_yite',
    skills: ['skill_zhuangji'],
    level: 28,
    nature: 'Hardy',
    ivs: individualValueSpread(20),
  })
  c.profile = collect(
    route,
    c.profile,
    { family: family.id, nature: root.nature, ivs: root.ivs, hidden: 'skill_fengzhilingyu' },
    'capture',
  )
  expect(starterOptions(route, c.profile, 'yite').moves).not.toContain('skill_fengzhilingyu')
  c.run.path = roadWindow(route, c).offers[0].path
  c.run.wins = 10
  c.run.team.push({ ...root, hp: 0.45 })
  const road = roadWindow(route, c)
  expect(road.actions.canExecute(road.choose(c.run.lead + '/pet_fengyite'))).toBe(false)
  road.actions.execute(road.choose(root.id + '/pet_fengyite'))
  const next = road.actions.checkpoint.state
  expect(next.run.report?.growth.find(row => row.member === root.id)?.moves).toContain('skill_fengzhilingyu')
  expect(roadWindow(route, next).moveOptions(next.run.team[1], 'skill_fengzhilingyu').equip).toBe(true)
  expect(next.run.team[1]).toMatchObject({
    id: root.id,
    species: 'pet_fengyite',
    ability: 'mark_ability_qiliu',
    hp: 0.45,
    skills: root.skills,
  })
  expect(next.profile).toEqual({
    ...c.profile,
    itemDiscoveries: [...(c.profile.itemDiscoveries ?? []), 'chip.pet_fengyite'],
  })
  expect(restore(route, owner, checkpointFor(route, owner, 2, next)).campaign).toEqual(next)
})

it('binds travel and teamwork relics to the actual encounter, lead and participating members', () => {
  const c = start()
  const m = c.run.team[0]
  expect(roadWindow(game, c).revealEnemies).toBeFalsy()
  c.run.modifiers.relics = { scanner: 1, potential: 4, battery: 3, baton: 2, dew: 3, homebell: 1 }
  c.run.previousLead = '123456789012345678901'
  const road = roadWindow(game, c)
  const [o] = road.offers
  road.actions.execute(road.proceed(o.key))
  const next = road.actions.checkpoint.state
  if (next.run.phase.kind !== 'battle') throw Error('Expected encounter')
  expect(road.revealEnemies).toBe(true)
  expect(o.scan).toHaveLength(6)
  const enemy = next.run.phase.encounter.enemies[0]
  expect(Object.fromEntries(o.scan!.map(row => [row.stat, row.value]))).toEqual(enemy.ivs)
  const battle = journeyBattleInput(game, next)
  const opening = (relics: Record<string, number>, previousLead?: string) =>
    Object.values(
      journeyBattleInput(game, { ...next, run: { ...next.run, modifiers: { relics }, previousLead } }).options!.opening!
        .players!,
    )[0].rage
  expect(opening({ battery: 1 })).toBe(35)
  expect(opening({ baton: 1 }, c.run.lead)).toBeUndefined()
  expect(opening({ baton: 1 }, '123456789012345678901')).toBe(45)
  const scanned = structuredClone(c)
  const family = game.forSpecies(enemy.species)!.id
  if (family !== 'dilan')
    scanned.profile = collect(game, scanned.profile, { family, ivs: enemy.ivs, nature: enemy.nature }, 'capture')
  scanned.profile.collection[family].best = { ...enemy.ivs, hp: 0 }
  const rows = roadWindow(game, scanned).offers[0].scan!
  expect(rows.filter(row => row.improves).map(row => row.stat)).toEqual(enemy.ivs.hp > 0 ? ['hp'] : [])
  expect(Object.values(battle.options!.opening!.players!).some(p => p.rage === 100)).toBe(true)
  const boosted = structuredClone(next)
  boosted.run.modifiers = { ...boosted.run.modifiers, 'potion.rage': 3, rally: true, fatigue: true }
  const capped = journeyBattleInput(game, boosted)
  expect(Object.values(capped.options!.opening!.players!)[0].rage).toBe(85)
  const again = journey(restore(game, owner, checkpointFor(game, owner, 4, next)).campaign)
  expect(journeyBattleInput(game, again)).toEqual(battle)
  const rest = grow(
    game,
    {
      ...c.run,
      wins: 10,
      team: [
        { ...m, hp: 0.1 },
        { ...m, id: 'bench', hp: 0.1 },
        { ...m, id: 'fallen', hp: 0 },
        { ...m, id: 'out', hp: 0 },
      ],
    },
    [{ member: m.id, defeats: 1, direct: ['skill_paida'], moves: ['skill_paida'], indirect: 0, shieldDamage: 0 }],
  )
  expect(rest.team.map(member => member.hp)).toEqual([1, 1, 1, 1])
})

it('fully restores the entire team at every region boundary without relics', () => {
  const { run } = start()
  const [member] = run.team
  const team = [member, { ...member, id: 'a', hp: 0 }, { ...member, id: 'b', hp: 0 }]
  const after = (wins: number) => grow(game, { ...run, team, wins }).team.map(m => m.hp)
  for (const wins of [10, 20, 30, 40, 48, 56]) {
    expect(after(wins - 1)).toEqual([1, 0, 0])
    expect(after(wins)).toEqual([1, 1, 1])
  }
})

it('triggers homebells only at region midpoints, once per stack, without extra dew healing', () => {
  const { run } = start()
  const [member] = run.team
  const team = ['bench', 'a', 'b', 'c'].map(id => ({ ...member, id, hp: id === 'bench' ? 0.4 : 0 }))
  const after = (wins: number, homebell: number) =>
    grow(game, { ...run, team, wins, modifiers: { relics: { homebell, dew: 1 } } }, []).team.map(m => m.hp)
  for (const wins of [5, 15, 25, 35, 44, 52]) {
    expect(after(wins - 1, 2)).toEqual([0.45, 0, 0, 0])
    expect(after(wins, 1)).toEqual([0.45, 0.3, 0, 0])
    expect(after(wins, 2)).toEqual([0.45, 0.3, 0.3, 0])
    expect(after(wins + 1, 2)).toEqual([0.45, 0, 0, 0])
  }
})

it('reserves only an ordinary slot for a chosen ambush and restores the exact opponent', async () => {
  const { standardEvents } = await import('../src/standard/events')
  const events = standardEvents(new Map()).filter(e => e.id === 'false-guardian')
  const guards = ['dayandujiao', 'fengyong'].map(id => ({
    id,
    starter: 'pet_' + id,
    cost: 2,
    discounts: [],
    common: [],
    rare: [],
    trial: [],
  }))
  const route = registerExpedition(
    index,
    groups,
    { ...config, families: [...game.families, ...guards] },
    undefined,
    spec,
    undefined,
    events,
  )
  const c = start()
  const skill = 'skill_dixiulazhinu'
  c.profile.collection.dilan.hidden.push(skill)
  c.run.modifiers = { relics: {}, 'potion.rage': 1, 'nectar.sweet': 1, rally: true, fatigue: true, tailwind: true }
  c.profile = discoverHeldItems(c.profile, c.run)
  const pending = structuredClone(c.run.modifiers)
  const outcomes = new Set<string>()
  for (let i = 0; i < 160 && outcomes.size < 3; i++) {
    const seed = 'ambush-' + i
    const path = exits(route.world!, seed, [])
    if (path[0] !== 'grass') continue
    for (let wins = 2; wins <= 5; wins++) {
      const unlock = { family: 'dilan', skill, wins }
      const state = { ...c, run: { ...c.run, seed, path, wins, unlock } }
      const safe = roadWindow(route, state)
      if (!safe.event) continue
      checkpointFor(route, owner, 0, state)
      expect(safe.offers[0].stop.ordinary).toBe(true)
      expect(safe.actions.canExecute(safe.proceed(safe.offers[0].key))).toBe(false)
      safe.actions.execute(safe.choose('patrol'))
      const safePage = roadWindow(route, safe.actions.checkpoint.state)
      expect(safePage.event?.options.map(o => o.label)).toEqual(['继续'])
      safePage.actions.execute(safePage.choose('patrol'))
      const peaceful = safePage.actions.checkpoint.state
      expect(peaceful.run).toMatchObject({ wins: wins + 1, peacefulStops: 1, phase: { kind: 'road' } })
      expect(peaceful.run.modifiers).toEqual({ ...pending, scout: 10 })
      expect(state.run.modifiers).toEqual(pending)
      expect(peaceful.profile).toEqual(state.profile)
      const saved = checkpointFor(route, owner, 0, peaceful)
      expect(restore(route, owner, saved).campaign).toEqual(peaceful)
      expect(roadWindow(route, peaceful).event).toBeUndefined()
      expect(roadWindow(route, peaceful).offers[0].key).not.toBe(safe.offers[0].key)
      outcomes.add('patrol')
      const track = roadWindow(route, state)
      track.actions.execute(track.choose('pursue'))
      const trackPage = roadWindow(route, track.actions.checkpoint.state)
      expect(trackPage.event?.options.map(o => o.label)).toEqual(['继续'])
      trackPage.actions.execute(trackPage.choose('pursue'))
      const next = trackPage.actions.checkpoint.state
      expect(next.run.wins).toBe(wins + Number(next.run.phase.kind === 'road'))
      outcomes.add(next.run.phase.kind)
      const save = checkpointFor(route, owner, 0, next)
      expect(restore(route, owner, save).campaign).toEqual(next)
      if (next.run.phase.kind === 'battle') {
        expect(next.run.phase.encounter).toMatchObject({ kind: 'trainer', location: '异蘑谷' })
        expect(next.run.phase.encounter.enemies.map(m => m.species)).toEqual(['pet_zhongjiadujiao', 'pet_qingfeng'])
        expect(next.run.phase.encounter.capture).toBeUndefined()
        save.campaign.run!.visit!.choice = 'patrol'
        expect(() => restore(route, owner, save, 'audit')).toThrow('Encounter')
      } else expect(next.run.peacefulStops).toBe(1)
    }
  }
  expect(outcomes).toEqual(new Set(['road', 'battle', 'patrol']))
})

async function sandRoute() {
  const { standardEvents } = await import('../src/standard/events')
  const events = standardEvents(new Map()).filter(e => e.id === 'sand-bottle' || e.id === 'camp')
  const families = [...game.families, { ...config.families[1], id: 'lulu', starter: 'pet_lulu' }]
  const lulu = (relations as { kind: string; from: string; to: string; level: number }[])
    .filter(r => r.kind === 'evolution' && (r.from === 'pet_lulu' || r.from === 'pet_luboli'))
    .map(({ from, to, level }) => ({ from, to, level }))
  const world = { ...spec, growth: [...spec.growth, ...naturalGrowth(lulu)] }
  return registerExpedition(index, groups, { ...config, families }, await campRewards(), world, undefined, events)
}

it('rolls a warm heart at camp, remembers it through restore and spends it once in sand', async () => {
  const route = await sandRoute()
  const c = start()
  const outcomes = new Set<boolean>()
  for (let i = 0; i < 64; i++) {
    const seed = 'heart-' + i
    const path = exits(route.world!, seed, [])
    if (!exits(route.world!, seed, path).includes('sand')) continue
    const state = { ...c, run: { ...c.run, seed, path, wins: 10, storyFlags: ['uniform'] } }
    const camp = roadWindow(route, state)
    const offered = camp.actions.canExecute(camp.choose('warm-heart'))
    const replay = roadWindow(route, journey(restore(route, owner, checkpointFor(route, owner, 1, state)).campaign))
    expect(replay.actions.canExecute(replay.choose('warm-heart'))).toBe(offered)
    if (outcomes.has(offered)) continue
    outcomes.add(offered)
    if (!offered) continue
    camp.actions.execute(camp.choose('warm-heart'))
    const saved = checkpointFor(route, owner, 1, camp.actions.checkpoint.state)
    const ready = journey(restore(route, owner, saved).campaign)
    expect(ready.run.storyFlags).toContain('warm-heart')
    const sand = { ...ready, run: { ...ready.run, path: [...path, 'sand'], wins: 11 } }
    const guest = roadWindow(route, sand)
    expect(guest.event?.id).toBe('sand-bottle')
    guest.actions.execute(guest.choose('guest'))
    const invited = guest.actions.checkpoint.state
    expect(invited.run.team.at(-1)?.species).toBe('pet_lulu')
    expect(invited.run.storyFlags).toEqual(['uniform'])
    expect(invited.run.modifiers.relics.hourglass).toBeUndefined()
    expect(invited.profile.collection.lulu).toBeDefined()
    const member = invited.run.team.at(-1)!
    const withLulu = { ...sand, run: { ...sand.run, storyFlags: [], team: invited.run.team } }
    const bottle = roadWindow(route, withLulu, 'sand-bottle')
    expect(bottle.actions.canExecute(bottle.choose('guest'))).toBe(false)
    expect(bottle.actions.canExecute(bottle.choose(member.id))).toBe(false)
    bottle.actions.execute(bottle.choose('keep'))
    expect(bottle.actions.checkpoint.state.run.team.at(-1)).toEqual(member)
    const before = advanceMember(route, member, experienceAt(20))
    expect(before.species).toBe('pet_lulu')
    const evolved = advanceMember(route, before, experienceAt(21))
    expect(evolved).toMatchObject({ id: member.id, species: 'pet_luboli' })
    expect(advanceMember(route, evolved, experienceAt(40)).species).toBe('pet_luboli')
    expect(advanceMember(route, evolved, experienceAt(41)).species).toBe('pet_lubohali')
    for (const [level, species] of [
      [21, 'pet_luboli'],
      [41, 'pet_lubohali'],
    ] as const) {
      const team = sand.run.team.map(m => advanceMember(route, m, experienceAt(level)))
      const late = roadWindow(route, { ...sand, run: { ...sand.run, team } })
      late.actions.execute(late.choose('guest'))
      expect(late.actions.checkpoint.state.run.team.at(-1)).toMatchObject({ level, species })
    }
  }
  expect(outcomes).toEqual(new Set([true, false]))
})

it('only offers a new heart at the last eligible camp when sand is among the actual exits', async () => {
  const route = await sandRoute()
  const c = start()
  const reachable = new Set<boolean>()
  for (let i = 0; i < 64; i++) {
    const seed = 'last-camp-' + i
    const path: string[] = []
    while (path.length < 3) path.push(exits(route.world!, seed, path)[0])
    const run = { ...c.run, seed, path, wins: 30 }
    const camp = roadWindow(route, { ...c, run })
    const canVisit = camp.offers.some(o => o.path.at(-1) === 'sand')
    const offered = camp.actions.canExecute(camp.choose('warm-heart'))
    if (!canVisit) expect(offered).toBe(false)
    if (!canVisit || offered) reachable.add(canVisit)
    if (!offered) continue
    const carrying = roadWindow(route, { ...c, run: { ...run, storyFlags: ['warm-heart'] } })
    expect(carrying.actions.canExecute(carrying.choose('warm-heart'))).toBe(false)
    const resolved = roadWindow(route, { ...c, run: { ...run, seenEvents: ['sand-bottle'] } })
    expect(resolved.actions.canExecute(resolved.choose('warm-heart'))).toBe(false)
  }
  expect(reachable).toEqual(new Set([true, false]))
})

it('blocks awakening without a heart and grants regional rerolls only with the early bottle', async () => {
  const route = await sandRoute()
  const c = start()
  for (let i = 0; i < 128; i++) {
    const seed = 'bottle-' + i
    const path = exits(route.world!, seed, [])
    if (path[0] !== 'sand') continue
    for (let wins = 2; wins <= 5; wins++) {
      const state = { ...c, run: { ...c.run, seed, path, wins } }
      const choice = roadWindow(route, state)
      if (!choice.event) continue
      expect(choice.event.options.find(o => o.key === 'guest')).toMatchObject({ disabled: true })
      expect(choice.actions.canExecute(choice.choose('guest'))).toBe(false)
      expect(() => choice.actions.execute(choice.choose('guest'))).toThrow()
      choice.actions.execute(choice.choose('keep'))
      const kept = choice.actions.checkpoint.state
      expect(route.rewards.benefits(kept.run).lockQuality).toBe(true)
      const reward = {
        ...kept,
        run: { ...kept.run, wins: wins + 1, phase: { kind: 'reward' as const, round: 0, sequence: 0 } },
      }
      const first = marketWindow(route, reward)
      const before = first.actions.checkpoint.state
      expect(first.rerollPrice(before)).toBe(0)
      const quality = marketWindow(route, { ...before, run: { ...before.run, coins: 100_000 } })
      const price = quality.qualityPrice(quality.actions.checkpoint.state)!
      expect(price).toBeGreaterThan(0)
      quality.actions.execute(quality.lockQuality())
      const locked = quality.actions.checkpoint.state
      expect(locked.run.coins).toBe(100_000 - price)
      expect(quality.rerollPrice(locked)).toBe(0)
      expect(first.previewRoad().run.modifiers.hourglass).toEqual({ since: wins })
      expect(marketWindow(route, before).rerollPrice(before)).toBe(0)
      first.actions.execute(first.reroll())
      const used = first.actions.checkpoint.state
      expect(used.run.modifiers.hourglass).toEqual({ since: wins, usedAt: wins + 1 })
      expect(before.run.modifiers.hourglass).toEqual({ since: wins })
      expect(used.run.coins).toBe(kept.run.coins)
      expect(used.run.phase).toMatchObject({
        kind: 'reward',
        round: 0,
        offers: { shelf: before.run.phase.kind === 'reward' && before.run.phase.offers!.shelf },
      })
      const reloaded = journey(restore(route, owner, checkpointFor(route, owner, 1, used)).campaign)
      expect(marketWindow(route, reloaded).rerollPrice(reloaded)).toBe(route.rewards.rerollBase(wins + 1))
      expect(first.rerollPrice({ ...used, run: { ...used.run, wins: 10 } })).toBeGreaterThan(0)
      expect(first.rerollPrice({ ...used, run: { ...used.run, wins: 11 } })).toBe(0)
      expect(first.rerollPrice({ ...used, run: { ...used.run, wins: 57 } })).toBeGreaterThan(0)
      const at40 = { ...kept.run, wins: 40 }
      const regular = route.rewards.victory({ ...at40, modifiers: { relics: {} } }, 'leader').run
      expect(route.rewards.benefits(regular).lockQuality).toBe(true)
      expect(regular.modifiers.hourglass).toBeUndefined()
      expect(route.rewards.victory(at40, 'leader').run.coins - regular.coins).toBe(3 * route.rewards.base(40))
      return
    }
  }
  throw Error('Missing sand event')
})

it('reveals the third reachable route with the atlas and restores a battle entered from it', () => {
  const c = start()
  c.run.path = roadWindow(game, c).offers[0].path
  c.run.wins = 10
  const standard = roadWindow(game, c)
  expect(standard.offers).toHaveLength(2)
  c.run.modifiers.relics = { atlas: 1 }
  const mapped = roadWindow(game, c)
  expect(mapped.offers).toHaveLength(3)
  const extra = mapped.offers.find(offer => !standard.offers.some(old => old.key === offer.key))!
  mapped.actions.execute(mapped.proceed(extra.key))
  const next = mapped.actions.checkpoint.state
  expect(next.run.path).toEqual(extra.path)
  expect(restore(game, owner, checkpointFor(game, owner, 1, next)).campaign).toEqual(next)
})

it('increases the availability of native common hidden moves without leaking trial or rare moves', () => {
  const c = start()
  const stop = {
    kind: 'wild' as const,
    id: 'potential',
    location: 'water',
    region: 'water',
    roster: ['pet_dilante'],
    level: 60,
    capture: 0.5,
  }
  const counts = [0, 1, 4].map(stacks => {
    const relics: Record<string, number> = stacks ? { potential: stacks } : {}
    return Array.from({ length: 96 }, (_, i) =>
      encounterFor(game, { ...c.run, seed: 'potential-' + i, modifiers: { relics } }, stop),
    ).filter(e => {
      const hidden = e.capture?.hidden
      if (hidden) {
        expect(game.family('dilan').common).toContain(hidden)
        expect(e.enemies[0].skills).toContain(hidden)
      }
      return !!hidden
    }).length
  })
  expect(counts[0]).toBeGreaterThan(0)
  expect(counts[1]).toBeGreaterThan(counts[0])
  expect(counts[2]).toBe(96)
})

it('exposes the selected encounter location before a player picks an option', () => {
  const route = register(spec, [
    {
      id: 'site-test',
      offer: () => ({
        title: '博士的实战课',
        text: '啾啾已经站上训练台。',
        location: '实验室',
        options: [{ key: 'leave', label: '离开', apply: state => state }],
      }),
    },
  ])
  const c = start()
  c.run.path = roadWindow(route, c).offers[0].path
  c.run.wins = 1
  expect(roadWindow(route, c, 'site-test').event).toMatchObject({ id: 'site-test', location: '实验室' })
})

it('keeps a marked exit through restore and shares the clue stop with a regular event', async () => {
  const { standardEvents } = await import('../src/standard/events')
  const route = register(spec, [
    ...standardEvents(new Map()).filter(e => e.trial && north.includes(e.trial.region)),
    {
      id: 'ordinary',
      offer: ({ camp }) =>
        camp ? undefined : { title: '路人', text: '借过', options: [{ key: 'go', label: '走', apply: c => c }] },
    },
  ])
  const c = start()
  c.run.contracts = 1
  c.run.eventPace = { gap: 25, history: [] }
  for (let i = 0; i < 100; i++) {
    c.run.seed = 'marked-' + i
    c.run.wins = 10
    c.run.path = exits(route.world!, c.run.seed, [])
    const second = roadWindow(route, c)
    expect(second.offers.every(o => !o.trial)).toBe(true)
    c.run.path = second.offers[0].path
    c.run.wins = 20
    const road = roadWindow(route, c)
    const marked = road.offers.find(o => o.trial)
    if (!marked?.trial) continue
    expect(marked.trial.hint).toBeTruthy()
    road.actions.execute(road.proceed(marked.key))
    const entered = road.actions.checkpoint.state
    const saved = checkpointFor(route, owner, 1, entered)
    const next = journey(restore(route, owner, JSON.parse(JSON.stringify(saved))).campaign)
    const plan = marked.trial.plan
    expect(next.run.trialPlan).toEqual(plan)
    next.run.phase = { kind: 'road' }
    next.run.wins = plan.at
    const clue = roadWindow(route, next)
    expect(clue.event?.id).toBe(plan.id)
    expect(clue.actions.canExecute(clue.proceed(clue.offers[0].key))).toBe(false)
    const task = reserve(next.run, 'ordinary', 'go', {
      stages: [{ at: plan.at, title: '约战', detail: '切磋', location: '路口', roster: ['pet_qilu'], optional: true }],
    })
    const parallel = roadWindow(route, { ...next, run: { ...next.run, contract: task } })
    expect(parallel.event?.id).toBe(plan.id)
    parallel.actions.execute(parallel.choose('track'))
    const both = parallel.actions.checkpoint.state
    expect(both.run.contract).toEqual(task)
    expect(both.run.trialBooking?.stages[0].at).toBe(plan.battle)
    const due = roadWindow(route, journey(restore(route, owner, checkpointFor(route, owner, 2, both)).campaign))
    expect(due.event?.id).toBe('ordinary')
    due.actions.execute(due.choose('decline'))
    expect(due.actions.checkpoint.state.run.trialBooking).toEqual(both.run.trialBooking)
    const decline = roadWindow(route, next)
    decline.actions.execute(decline.choose('decline'))
    const passed = decline.actions.checkpoint.state
    expect(passed.run.spentInvites).toContain(plan.id)
    expect(passed.run.trialPlan).toBeUndefined()
    expect(passed.run.eventPace).toEqual(c.run.eventPace)
    expect(roadWindow(route, passed).event?.id).toBe('ordinary')
    clue.actions.execute(clue.choose('track'))
    const booked = clue.actions.checkpoint.state
    expect(booked.run.wins).toBe(plan.at)
    expect(booked.run.trialBooking?.stages[0].at).toBe(plan.battle)
    expect(booked.run.eventPace).toEqual(c.run.eventPace)
    expect(roadWindow(route, booked).event?.id).toBe('ordinary')
    booked.run.wins = plan.battle
    const challenge = roadWindow(route, booked)
    expect(challenge.contract?.arrived).toBe(true)
    expect(challenge.event?.text).not.toContain('全队倒下')
    expect(challenge.event?.options[0].detail).toContain('全队倒下则结束远征')
    const accept = roadWindow(route, booked)
    accept.actions.execute(accept.choose('accept'))
    expect(accept.actions.checkpoint.state.run.phase.kind).toBe('battle')
    challenge.actions.execute(challenge.choose('decline'))
    expect(roadWindow(route, challenge.actions.checkpoint.state).event?.id).toBe('ordinary')
    return
  }
  throw Error('No marked exit')
})

it('boosts eligible rare events without raising the independent clue threshold', () => {
  const option = { key: 'leave', label: '离开', apply: (state: ReturnType<typeof start>) => state }
  const offer = (title: string) => ({ title, text: title, options: [option] })
  const events: RoadEvent[] = [
    { id: 'trace-fire', trial: { region: 'fire', hint: '神壶' }, offer: () => offer('线索') },
    { id: 'rare-test', rare: true, offer: () => offer('稀有') },
    { id: 'common-test', offer: () => offer('普通') },
  ]
  const route = register(spec, events)
  const c = start()
  const origin = (seed: string) => roadWindow(route, { ...c, run: { ...c.run, seed } }).offers[0].path
  const road = (seed: string, wins: number, stacks: number) =>
    roadWindow(route, {
      ...c,
      run: { ...c.run, seed, wins, path: origin(seed), modifiers: { relics: stacks ? { radar: stacks } : {} } },
    })
  const counts = [0, 3].map(
    stacks =>
      Array.from({ length: 120 }, (_, i) => road('radar-' + i, 10, stacks)).filter(
        window => window.event?.id === 'rare-test',
      ).length,
  )
  expect(counts[1]).toBeGreaterThan(counts[0])
  const path = ['grass', 'water', 'fire']
  const clues = (radar: number, itinerary = path) =>
    Array.from(
      { length: 120 },
      (_, i) =>
        regionalTrial(
          route,
          { ...c.run, contracts: 1, seed: 'trace-' + i, modifiers: { relics: { radar } } },
          itinerary,
        )?.plan,
    )
  expect(clues(0).some(Boolean)).toBe(true)
  expect(clues(3)).toEqual(clues(0))
  expect(clues(0, ['fire', 'water', 'fire'])).toEqual(clues(0))
  expect(trialChance(c.run, ['grass'], false)).toBe(0)
  expect(trialChance(c.run, ['grass', 'fire'], true)).toBe(0)
  expect(trialChance(c.run, path, false)).toBe(15)
  expect(trialChance(c.run, areas.slice(0, 4), false)).toBe(20)
  expect(trialChance(c.run, areas, false)).toBe(30)
  expect(trialChance(c.run, areas, true)).toBe(37.5)
  expect(trialChance({ ...c.run, spentInvites: ['trace-bug'] }, areas, false)).toBe(15)
  expect(trialPositions([10, 11, 13], 2)).toEqual([{ at: 11, battle: 13 }])
})

it('keeps standard encounters close to a starter growing without items', () => {
  const route = register({ ...spec, ...standardProgression })
  let run = start().run
  const levels: number[] = []
  for (let wins = 0; wins < 60; wins++) {
    const [stop] = schedule(route.world!, { ...run, wins }, areas)
    levels.push(stop.level)
    expect(stop.level).toBeLessThanOrEqual(wins === 59 ? 105 : 100)
    expect(run.team[0].level - stop.level, 'battle ' + (wins + 1)).toBeLessThanOrEqual(wins < 10 ? 4 : 2)
    run = grow(route, { ...run, wins: wins + 1 })
  }
  expect(levels[51]).toBe(97)
  expect(levels.slice(55)).toEqual([100, 100, 100, 100, 105])
})

it('splits participation and defeat rewards independently and shares uncredited captures', () => {
  const content = { ...game, experienceYields: new Map([['pet_qilu', 70]]) }
  const { run } = start()
  const team = ['lead', 'assist', 'bench'].map(id => ({ ...run.team[0], id: identity(id), level: 20 }))
  const encounter = encounterFor(content, run, {
    kind: 'wild',
    level: 20,
    roster: ['pet_qilu'],
    id: 'test',
    region: 'grass',
    location: 'grass',
  })
  const foe = encounter.enemies[0].id
  const xp = (defeated: string[], relics: Record<string, number> = {}, solo = false) => {
    const state = { ...run, team, wins: 20, modifiers: { relics } }
    const facts = team.slice(0, solo ? 1 : 2).map(({ id }, i) => ({
      member: id,
      defeats: i ? 0 : defeated.length,
      defeated: i ? [] : defeated,
      direct: [],
      moves: [],
      indirect: 0,
      shieldDamage: 0,
    }))
    return experienceAwards(content, state, encounter, facts, content.rewards.benefits(state))
  }
  // 70 * 20 / 7 = 200, multiplied by 9.4 for this encounter.
  expect(xp([foe])).toEqual([1692, 1504, 1316])
  expect(xp([foe, foe])).toEqual(xp([foe]))
  expect(xp([])).toEqual([1598, 1598, 1316])
  expect(xp([], {}, true)).toEqual(xp([foe], {}, true))
  expect(xp([foe], { 'experience-share': 1 })).toEqual([1786, 1598, 1504])
  expect(xp([foe], { 'experience-share': 2 })).toEqual([1880, 1692, 1692])
  expect(xp([foe], { 'experience-charm': 1 }, true)[0]).toBe(2068)
})

it('favors the first learning device through chapter two without changing its tier', () => {
  const { run } = start()
  const device = game.rewards.item('experience-share')
  expect(device.rarity).toBe('rare')
  expect(device.variantWeight?.({ ...run, wins: 20 })).toBe(2)
  expect(device.variantWeight?.({ ...run, wins: 21 })).toBe(1)
  const equipped = game.rewards.grantRelic(run, device.id)
  expect(device.variantWeight?.(equipped)).toBe(1)
  expect(device.targets(equipped)).toEqual(['party'])
  expect(device.targets(game.rewards.grantRelic(equipped, device.id))).toEqual([])
})

it('only boosts trailing members and caps the catch-up multiplier at two', () => {
  const content = { ...game, experienceYields: new Map([['pet_qilu', 70]]) }
  const { run } = start()
  const encounter = encounterFor(content, run, {
    kind: 'wild',
    level: 50,
    roster: ['pet_qilu'],
    id: 'test',
    region: 'grass',
    location: 'grass',
  })
  const levels = [50, 51, 50, 48, 40]
  const team = levels.map((level, i) => ({ ...run.team[0], id: identity(String(i)), level }))
  const facts = [{ member: team[0].id, defeats: 0, defeated: [], direct: [], moves: [], indirect: 0, shieldDamage: 0 }]
  const awards = experienceAwards(content, { ...run, team, wins: 24 }, encounter, facts, content.rewards.benefits(run))
  const raw = 500 * 19
  expect(awards).toEqual(
    levels.map((level, i) =>
      Math.floor(raw * (i === 0 ? 1 : 0.7) * (110 / (level + 60)) ** 2.5 * [1, 1, 1, 1.3, 2][i]),
    ),
  )
})

it('honors a chip already offered in a saved reward board', () => {
  const c = start()
  c.run.wins = 1
  c.run.path = exits(world, c.run.seed, [])
  c.run.phase = {
    kind: 'reward',
    round: 0,
    sequence: 0,
    offers: { free: ['exp.200201'], shelf: [], sold: [], bound: {} },
  }
  const saved = checkpointFor(game, owner, 1, c)
  const market = marketWindow(game, journey(restore(game, owner, saved).campaign))
  const m = c.run.team[0]
  market.actions.execute(market.take('exp.200201', m.id))
  expect(market.actions.checkpoint.state.run.team[0].experience).toBe((m.experience ?? experienceAt(m.level)) + 1000)
})

it('preserves progress, evolves on item use and validates the resulting save', () => {
  const c = start()
  const starter = c.run.team[0]
  const target = starter.id
  c.run.team[0] = { ...starter, level: 15, experience: experienceAt(15) + 50 }
  c.run.wins = 1
  c.run.path = exits(world, c.run.seed, [])
  c.run.report = { growth: [], income: 0, tickets: {}, hatched: [] }
  const fruit = game.rewards.item('training.level')
  const raised = fruit.apply(c, target, game.rewards.benefits(c.run), game)
  const m = raised.run.team[0]
  expect(m).toMatchObject({ level: 16, species: 'pet_didilan' })
  expect(m.experience).toBe(
    experienceAt(16) + Math.floor((50 * (experienceAt(17) - experienceAt(16))) / (experienceAt(16) - experienceAt(15))),
  )
  expect(raised.run.report!.growth[0]).toMatchObject({ member: target, from: 'pet_dilan', species: m.species })
  expect(game.rewards.items.filter(d => d.category === 'experience').map(d => d.id)).toEqual(['training.level'])
  // An old save may still contain an unclaimed chip.
  const chip = game.rewards.item('exp.200201')
  expect(chip.targets({ ...raised.run, wins: 11 })).toEqual([])
  const next = chip.apply(
    raised,
    target,
    game.rewards.benefits({ modifiers: { relics: { 'experience-amplifier': 1 } } }),
    game,
  )
  expect(next.run.team[0].experience).toBe(m.experience! + 1300)
  const save = checkpointFor(game, owner, 1, next)
  expect(restore(game, owner, JSON.parse(JSON.stringify(save))).campaign.run!.team).toEqual(next.run.team)
  next.run.team[0].experience = experienceAt(100)
  expect(() => auditCampaign(game, next)).toThrow(/Experience/)
  expect(experienceAt(59)).toBe(199999)
  expect(experienceAt(100)).toBe(1059860)
})

it('weights the experience pool by route slot and the needs of all six members', () => {
  const world = { ...spec, ...standardProgression }
  const { rewards } = prepareExpedition(
    { config: { ...config, families: game.families }, groups, world },
    data,
    index.revision,
    index.effectIds,
  )
  const member = start().run.team[0]
  const weight = (wins: number, levels: number[], id = 'training.level') =>
    rewards.drawWeight!(
      rewards.item(id),
      wins,
      levels.map(level => ({ ...member, level, hp: 1 })),
    )
  const full = (level: number) => Array(6).fill(level)
  expect(rewards.item('training.level').category).toBe('experience')
  expect(rewards.item('training.iv.basic').category).toBe('training')
  expect([1, 10, 11, 20, 21, 30, 31, 40, 41, 48, 49, 56, 57, 59].map(n => weight(n, full(97)))).toEqual([
    0.8, 0.8, 1, 1, 1.2, 1.2, 1.3, 1.3, 1.5, 1.5, 1, 1, 0.5, 0.5,
  ])
  // Slot 52 is a level 97 trainer.
  expect(weight(52, [92, 93, 93, 93, 93, 93])).toBe(1)
  expect(weight(52, [92, 92, 93, 93, 93, 93])).toBe(1.25)
  expect(weight(52, full(92), 'training.level')).toBe(1.5)
  expect(weight(52, [98, 98, 99, 100, 97, 97])).toBe(0.5)
  expect(weight(52, full(100))).toBe(0)
  expect(weight(52, full(92), 'training.iv.basic')).toBe(1)
})

it('offers to swap the pony after a trial unlock with a full party', async () => {
  const { guestStories } = await import('../src/standard/guestStories')
  const guests = ['mika', 'yingfei', 'xiaoma', 'xiaoxiang', 'yuemi', 'semi'].map(id => ({
    id,
    starter: 'pet_' + id,
    cost: 2,
    discounts: [],
    common: [],
    rare: [],
    trial: [],
  }))
  const route = registerExpedition(
    index,
    groups,
    { ...config, families: [...game.families, ...guests] },
    undefined,
    spec,
    undefined,
    [{ id: guestStories.id, offer: ctx => guestStories.offer({ ...ctx, region: 'psychic' }) }],
  )
  const c = start()
  const skill = 'skill_dixiulazhinu'
  c.profile.collection.dilan.hidden.push(skill)
  const team = Array.from({ length: 6 }, (_, i) => ({
    ...c.run.team[0],
    id: i ? identity('party', i) : c.run.team[0].id,
  }))
  for (let i = 0; i < 100; i++) {
    const seed = 'pony-' + i
    const path = exits(route.world!, seed, [])
    const run = { ...c.run, seed, path, team, wins: 2, unlock: { family: 'dilan', skill, wins: 2 } }
    const road = roadWindow(route, { ...c, run }, guestStories.id)
    if (road.event?.title !== '我画你猜') continue
    checkpointFor(route, owner, 0, { ...c, run })
    road.actions.execute(road.choose('pet_xiaoma'))
    const saved = checkpointFor(route, owner, 1, road.actions.checkpoint.state)
    const next = journey(restore(route, owner, saved).campaign)
    expect(next.run.peacefulStops).toBe(1)
    expect(next.run.team).toHaveLength(6)
    expect(next.run.phase).toMatchObject({ kind: 'recruit', target: { species: 'pet_xiaoma' } })
    const swap = captureWindow(route, next)
    swap.actions.execute(swap.recruit(team[5].id))
    const swapped = journey(checkpointFor(route, owner, 2, swap.actions.checkpoint.state).campaign)
    expect(swapped.run.team[5].species).toBe('pet_xiaoma')
    expect(swapped.run.lead).toBe(team[0].id)
    expect(swapped.run.phase.kind).toBe('road')
    expect(swapped.profile.collection.xiaoma.captured).toBe(1)
    expect(next.profile.collection.xiaoma.captured).toBe(1)
    expect(next.profile.collection.dilan.hidden).toContain(skill)
    return
  }
  throw Error('Missing pony event')
})

it('keeps the compatible encounter when another slot and an archived team are obsolete', () => {
  const road = roadWindow(game, start())
  road.actions.execute(road.proceed(road.offers[0].key))
  const next = road.actions.checkpoint.state
  const old = checkpointFor({ ...game, revision: 'old' }, owner, 3, next)
  const loaded = readCheckpoint(game, owner, {
    ...old,
    parked: [{ run: { serial: 2 } }],
    campaign: { ...old.campaign, profile: { ...old.campaign.profile, history: [{ serial: 3 }] } },
  })
  expect(loaded.losses.sort()).toEqual(['history', 'runs'])
  expect(loaded.save.parked).toBeUndefined()
  expect(loaded.save.campaign).toEqual(old.campaign)
  expect(journeyBattleInput(game, journey(loaded.save.campaign))).toEqual(journeyBattleInput(game, next))
})

it('unlocks a medicine nature on the evolved member’s family and keeps the previous starter options', async () => {
  const { emblemReward } = await import('../src/standard/emblem')
  const { registerRewards, standardEconomy } = await import('../src')
  const emblem = emblemReward(index)
  const rewards = registerRewards({
    ...standardEconomy,
    weights: { ...standardEconomy.weights, emblem: 8, nature: 10 },
    items: [...standardEconomy.items, emblem, ...specialtyItems(readNatureCatalog(data.natures), emblem)],
  })
  const content = { ...game, rewards }
  const c = start()
  c.run.team[0].species = 'pet_dilante'
  c.run.phase = {
    kind: 'reward',
    sequence: 0,
    round: 0,
    offers: { free: ['nature.Modest'], shelf: [], bound: {}, sold: [] },
  }
  const market = marketWindow(content, c)
  market.actions.execute(market.take('nature.Modest', c.run.team[0].id))
  const next = market.actions.checkpoint.state
  expect(next.run.team[0].nature).toBe('Modest')
  const saved = checkpointFor(content, owner, 1, next)
  const profile = restore(content, owner, saved).campaign.profile
  expect(starterOptions(content, profile, 'dilan').natures).toEqual(['Hardy', 'Modest'])
  expect(c.profile.collection.dilan.natures).toEqual(['Hardy'])
  expect(profile.collection.dilan.candy).toBe(0)
})
