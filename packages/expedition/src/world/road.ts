import { configureFusion } from '../run/fusion'
import { merchantStalls } from '../rewards/market'
import { reservation, reservedStop } from './contracts'
import { initialEventPace } from './eventPacing'
import { regionalTrial } from './regionalTrial'
import { eventActions } from './events'
import { bossForecast } from '../standard/bosses'
import { defineAction, openActionWindow } from '@arcadia-eternity/battle/systems'
import { StatType } from '@arcadia-eternity/const'
import { z } from 'zod'
import type { ExpeditionContent } from '../content'
import { id } from '../profile/eggs'
import { discoverHeldItems } from '../profile/itemDiscoveries'
import { depart, identity, type Starter } from '../run/party'
import { enterBattle } from '../run/battle'
import {
  fusionSetup,
  moveMember,
  writtenRunSchema,
  type Run,
  type Journey,
  type Campaign,
  type Encounter,
} from '../run/state'
import { breaks, type World } from './registry'
import { chapterFor, routeExits, schedule, forecast, clue, seahorseJourney } from './schedule'
import { equipMemberMove, slots } from './slots'
import { encounterFor, learnable, newlyLearnedMoves } from './roster'

function requiredWorld(content: ExpeditionContent) {
  if (!content.world) throw Error('No itinerary installed')
  return content.world
}
export function launch(
  content: ExpeditionContent,
  c: Campaign,
  seed: string,
  choices: readonly Starter[],
  selected?: string,
): Journey {
  const { spec } = requiredWorld(content)
  const journey = depart(
    content,
    c,
    seed,
    choices,
    {
      stories: spec.stories.map(s => s.id),
      budget: spec.budget,
      level: spec.startLevel,
    },
    selected,
  )
  const collection = { ...journey.profile.collection }
  for (const { family, nature, gender, skills } of choices) {
    collection[family] = {
      ...collection[family],
      lastStarter: { nature, ...(gender && { gender }), skills: [...skills] },
    }
  }
  // Already launched saves retain their original deterministic wild loadouts.
  return {
    ...journey,
    profile: discoverHeldItems(
      { ...journey.profile, collection, lastStarters: [...journey.run.starters] },
      journey.run,
    ),
    run: {
      ...journey.run,
      wildNatures: 1 as const,
      wildDoubles: 1 as const,
      eventPace: initialEventPace(),
      ...(spec.revision === 'standard-route-1' && { themedTrainers: 2 as const, openingPool: 1 as const }),
      ...(content.events.some(e => e.contracts) && { contracts: 1 as const }),
    },
  }
}

function routes(world: World, r: Run, all: boolean) {
  const path = r.path!
  const chapter = chapterFor(r.wins)
  if (chapter === 6 || path.length > chapter) return [path]
  const choices = routeExits(world, r, path, all)
  return (seahorseJourney(r)?.waterbound ? choices.filter(id => id === 'water') : choices).map(id => [...path, id])
}

// A quick departure is still the same road action. Never choose a new chapter,
// an event, a scout report or a special encounter for the player.
export function continueOrdinaryEncounter(content: ExpeditionContent, c: Journey) {
  const r = c.run
  if (r.arena || r.recall || r.phase.kind !== 'road' || !r.wins || r.wins >= 56 || breaks.some(n => n === r.wins))
    return c
  const road = roadWindow(content, c)
  const [o] = road.offers
  if (
    road.event ||
    road.merchant ||
    road.offers.length !== 1 ||
    o.scan ||
    !o.stop.ordinary ||
    o.stop.kind !== 'wild' ||
    o.stop.invitation
  )
    return c
  road.actions.execute(road.proceed(o.key))
  return road.actions.checkpoint.state
}

export function roadWindow(content: ExpeditionContent, c: Journey, forcedEvent?: string) {
  const world = requiredWorld(content)
  if (c.run.recall || c.run.phase.kind !== 'road') throw Error('Not on the road')
  const bonuses = content.rewards.benefits(c.run)
  const escort = seahorseJourney(c.run)
  const contract = reservation(c.run)
  const forced = contract?.arrived && !contract.stage.optional ? reservedStop(world, c.run) : undefined
  const { choose, event, skip, occupiesSlot, trialPrompt, route } = eventActions(
    content,
    world,
    c,
    (next, stop) => enterBattle(next, encounterFor(content, next.run, stop)),
    forcedEvent,
  )
  const bindings = new Map<string, { path: string[]; trial: ReturnType<typeof regionalTrial>; encounter: Encounter }>()
  const offers = routes(world, c.run, bonuses.mapRoutes).flatMap(path =>
    (forced ? [forced] : schedule(world, c.run, path).concat(route?.stop ?? [])).map(stop => {
      const key = identity(c.run.seed, c.run.story, c.run.wins, JSON.stringify(path), JSON.stringify(stop))
      const chapter = chapterFor(c.run.wins)
      const trial = path.length > c.run.path!.length ? regionalTrial(content, c.run, path) : undefined
      const encounter = encounterFor(content, c.run, stop)
      bindings.set(key, { path: [...path], trial, encounter })
      const area = chapter < 6 ? world.region(path[chapter]) : undefined
      const preview = area ? schedule(world, { ...c.run, wins: breaks[chapter + 1] - 1 }, path)[0] : undefined
      const scans =
        bonuses.scan && stop.kind === 'wild'
          ? encounter.enemies.map(enemy => {
              const record = c.profile.collection[content.forSpecies(enemy.species)!.id]
              return Object.values(StatType).map(stat => {
                const value = enemy.ivs[stat]
                const best = record?.best[stat]
                return { stat, value, best, improves: best !== undefined && value > best }
              })
            })
          : []
      // A scout report covers the chapter ending at the saved boundary.
      const until = bonuses.scoutUntil
      const scouted =
        until !== undefined
          ? Array.from({ length: until - c.run.wins }, (_, i) => c.run.wins + i).flatMap(wins => {
              const next = schedule(world, { ...c.run, wins }, path)[0]
              return next.kind === 'wild'
                ? [{ battle: wins + 1, location: next.location, species: next.roster[0] }]
                : []
            })
          : undefined
      const scout =
        area && path.length > c.run.path!.length && content.companions.benefits(c.run).scout
          ? '诺基博探路 · ' + area.common.map(site => world.name(site.species)).join('、')
          : undefined
      return {
        key,
        path,
        trial,
        stop,
        invitation: route?.stop === stop ? route.preview : undefined,
        scouted,
        preview,
        scan: scans.at(0),
        secondScan: scans.at(1),
        scout,
        clue: clue(world, c.run, path),
        region: area?.name ?? stop.region,
      }
    }),
  )
  const proceed = defineAction(
    'road.proceed',
    z.tuple([id]),
    (state: Journey, key) => {
      const choice = bindings.get(key)!
      if (route && choice.encounter.invitation) return enterBattle(route.book(state), choice.encounter)
      const run = { ...skip(state.run), path: choice.path }
      if (choice.path.length > state.run.path!.length) run.trialPlan = choice.trial?.plan
      return enterBattle({ ...state, run }, choice.encounter)
    },
    { canExecute: (_, key) => !c.run.arena && !c.run.eventPage && !trialPrompt && !occupiesSlot && bindings.has(key) },
  )
  const cancelContract = defineAction(
    'road.cancel-contract',
    z.tuple([]),
    (state: Journey): Journey => ({
      ...state,
      run: {
        ...state.run,
        ...(contract!.trial
          ? { trialBooking: undefined }
          : {
              contract: undefined,
              visit: { wins: state.run.wins, id: contract!.id, choice: 'decline' },
            }),
      },
    }),
    { canExecute: state => state.run === c.run && contract?.stage.optional === true && !contract.arrived },
  )
  const lead = defineAction(
    'road.lead',
    z.tuple([z.nanoid()]),
    (state: Journey, key) => ({ ...state, run: moveMember(state.run, key) }),
    { canExecute: (state, key) => state.run.team[0].id !== key && state.run.team.some(m => m.id === key && m.hp > 0) },
  )
  const reorder = defineAction(
    'road.reorder',
    z.tuple([z.nanoid(), z.number().int().nonnegative()]),
    (state: Journey, key, position) => ({ ...state, run: moveMember(state.run, key, position) }),
    {
      canExecute: ({ run }, key, position) =>
        position < run.team.length && run.team.some((m, i) => m.id === key && i !== position),
    },
  )
  const fusion = defineAction(
    'road.fusion',
    z.tuple([fusionSetup]),
    (state: Journey, setup) => configureFusion(content, state, setup)!,
    { canExecute: (state, setup) => !!configureFusion(content, state, setup) },
  )
  const swapMoves = defineAction(
    'road.swap-moves',
    z.tuple([z.nanoid(), id, id]),
    (state: Journey, key, first, second) => {
      const team = state.run.team.map(member => {
        if (member.id !== key) return member
        const skills = member.skills.map(move => (move === first ? second : move === second ? first : move))
        return { ...member, skills }
      })
      return { ...state, run: { ...state.run, team } }
    },
    {
      canExecute: ({ run }, key, first, second) =>
        first !== second &&
        run.team.some(m => m.id === key && m.skills.includes(first) && m.skills.includes(second)) &&
        slots(content.index, [first, second]).normal === 2,
    },
  )
  function equipMove(state: Journey, key: string, move: string, old?: string) {
    const target = state.run.team.find(m => m.id === key)
    if (!target || !learnable(content, state, target).includes(move)) return
    if (old && !newlyLearnedMoves(state.run, target).includes(move)) return
    const run = equipMemberMove(content, state.run, target, move, old)
    if (run) return { ...state, run }
  }
  const equip = defineAction(
    'road.equip',
    z.tuple([z.nanoid(), id]),
    (state: Journey, key, move) => equipMove(state, key, move)!,
    { canExecute: (state, key, move) => !!equipMove(state, key, move) },
  )
  const replaceNewMove = defineAction(
    'road.replace-new-move',
    z.tuple([z.nanoid(), id, id]),
    (state: Journey, key, move, old) => equipMove(state, key, move, old)!,
    { canExecute: (state, key, move, old) => !!equipMove(state, key, move, old) },
  )
  function moveOptions(member: (typeof c.run.team)[number], move: string) {
    return {
      equip: actions.canExecute(equip(member.id, move)),
      replace: newlyLearnedMoves(c.run, member).includes(move)
        ? member.skills.filter(old => actions.canExecute(replaceNewMove(member.id, move, old)))
        : [],
    }
  }
  // Resolve a friendly match before opening a merchant on the same stop.
  const stalls = forcedEvent || c.run.arena || c.run.eventPage || c.run.visit?.result ? [] : merchantStalls(content, c)
  const merchant = stalls.length
    ? {
        id: 'visiting-merchant',
        cast: undefined,
        speaker: undefined,
        location: undefined,
        title: '巡回商人',
        text: '路边的巡回商人掀开货箱。临走前，他只来得及打开一个专柜。',
        options: [
          ...stalls.map(s => ({ key: s.key, label: '逛' + s.title, detail: s.size + ' 件商品' })),
          { key: 'leave', label: '继续赶路' },
        ] as NonNullable<typeof event>['options'],
      }
    : undefined
  const visitMerchant = defineAction(
    'road.merchant',
    z.tuple([id]),
    (state: Journey, key) =>
      stalls.find(s => s.key === key)?.next ?? { ...state, run: { ...state.run, merchantVisitedAt: state.run.wins } },
    { canExecute: (state, key) => state.run === c.run && !!merchant && merchant.options.some(o => o.key === key) },
  )
  const window = identity(
    content.revision,
    c.run.serial,
    'road',
    JSON.stringify(writtenRunSchema.parse(c.run)),
    ...(forcedEvent ? [forcedEvent] : []),
  )
  const actions = openActionWindow(
    { window, sequence: 0, state: c },
    [lead, reorder, fusion, swapMoves, equip, replaceNewMove, proceed, choose, visitMerchant, cancelContract],
    state =>
      state.run.phase.kind !== 'road' ||
      !!state.run.recall ||
      state.run.fusion !== c.run.fusion ||
      state.run.visit !== c.run.visit ||
      state.run.seenEvents !== c.run.seenEvents ||
      state.run.trialBooking !== c.run.trialBooking ||
      state.run.eventPage !== c.run.eventPage ||
      state.run.arena !== c.run.arena ||
      state.run.merchantVisitedAt !== c.run.merchantVisitedAt,
  )
  return {
    actions,
    offers,
    revealEnemies: bonuses.scan,
    contract,
    cancelContract,
    passengers: escort?.passengers,
    reunionPhoto: escort?.photo ?? false,
    lead,
    reorder,
    fusion,
    swapMoves,
    equip,
    replaceNewMove,
    moveOptions,
    proceed,
    choose,
    event,
    merchant,
    visitMerchant,
    forecast: { ...forecast(world, c.run), mechanics: bossForecast(c.run) },
  }
}
