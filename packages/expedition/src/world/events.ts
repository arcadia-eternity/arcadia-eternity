import { arenaActions } from '../standard/arena'
import type { EncounterRules } from '../run/encounters'
import { eventChance, initialEventPace, pickEvent, type EventGroup, type EventTiming } from './eventPacing'
import { regionRecovery } from './roster'
import { companionAmbush, rollAmbush } from '../run/companions'
import { beforeChapterLeader, due, reserve, reservation, openSlots, reservedStop, validateContract } from './contracts'
import type { Booking, Stage } from './contractSchema'
export type { Stage } from './contractSchema'
import { GameRng } from '@arcadia-eternity/battle/engine'
import { defineAction } from '@arcadia-eternity/battle/systems'
import type { StatType } from '@arcadia-eternity/const'
import { z } from 'zod'
import { advanceRoute } from '../modifiers/runtime'
import type { ExpeditionContent } from '../content'
import { id } from '../profile/eggs'
import { discoverExpeditionItems, discoverHeldItems } from '../profile/itemDiscoveries'
import { identity } from '../run/party'
import {
  enterBattle,
  maxEventDepth,
  lineupOrder,
  validLineup,
  type Journey,
  type Run,
  type Encounter,
} from '../run/state'
import { breaks, type World } from './registry'
import type { RegionalTrial } from './regionalTrial'
import { chapterFor, schedule, type Stop } from './schedule'

export interface EventOption {
  // Intermediate choices only navigate. Effects run once, on the terminal choice.
  next?: {
    text: string
    options: EventOption[]
    speaker?: string
    title?: string
    location?: string
    cast?: readonly string[]
  }
  returnToRoot?: boolean
  chip?: { member: string; species: string }
  /** Actual gains after applying reward modifiers and individual and total caps. */
  effort?: { member: string; gains: Partial<Record<StatType, number>> }
  // Only the ordered participants enter this battle. The travelling party stays intact.
  lineup?: { limit: number; starters: number; fixedLead?: string }
  bookLineup?: (ids: string[]) => Booking
  disabled?: boolean
  contract?: Booking
  key: string
  label: string
  detail?: string
  /** Catalog reward granted by this choice, also used to show its artwork. */
  rewardId?: string
  skill?: string
  emblem?: string
  apply: (state: Journey) => Journey
}
export interface EventContext {
  openSlots: number[]
  content: ExpeditionContent
  world: World
  current: Journey
  region: string
  chapter: number
  camp: boolean
  rng: GameRng
}
export interface RoadEvent {
  battle?: (encounter: Encounter, stage: Stage) => EncounterRules | undefined
  /** Fixed stops such as camp can recur. Story flags remain independent of event IDs. */
  repeatable?: boolean
  group?: EventGroup
  timing?: EventTiming
  /** This milestone needs an ordinary wild stop and consumes it on resolution. */
  replacesWild?: boolean
  /** An optional diversion returns to the original, unconsumed road stop. */
  keepsStop?: boolean
  // Story milestones can appear outside the ordinary regional event slot.
  milestone?: (run: Run, profile: Journey['profile']) => boolean
  // The match replaces neither the scheduled opponent nor the expedition party.
  friendly?: {
    policy?: string
    seenKey?: string
    choice: string
    lineup?: EventOption['lineup'] | ((run: Run) => EventOption['lineup'])
    build: (content: ExpeditionContent, run: Run) => Encounter
    onVictory?: (content: ExpeditionContent, current: Journey) => Journey
  }
  /** Two participants chosen by the player, facing this fixed roster. */
  doublesRoster?: readonly [string, string]
  // A fixed duo fights without reserves. Defeat returns to this road stop.
  pairChallenge?: {
    chapter: number
    choice: string
    partners: readonly [string, string]
    roster: readonly string[]
  }
  trial?: RegionalTrial
  contracts?: boolean
  once?: string
  recruitOnMiss?: (choice: string) => boolean
  reward?: (c: Journey, stage: number, def: Stage, content: ExpeditionContent) => Journey
  invitationLabel?: string
  invitationText?: (run: Run) => string | undefined
  allowNoSlot?: boolean
  /** Independent admission roll per ordinary stop. Forced and saved pages bypass it. */
  oneIn?: number
  rare?: boolean
  id: string
  // A selected option can replace only the current unreserved wild slot.
  // Rebuild the encounter from the saved visit on restore, including the roll.
  ambush?: (ctx: {
    world: World
    stop: Stop
    rng: GameRng
    choice: string
  }) => { name: string; location: string; roster: string[] } | undefined
  recruits?: readonly { species: string; source: string }[]
  offer: (context: EventContext) =>
    | {
        title: string
        text: string
        /** Present a single immediate invitation alongside the scheduled wild battle. */
        asRoute?: true
        options: EventOption[]
        seenKey?: string
        guest?: NonNullable<Run['eventPage']>['guest']
        cast?: readonly string[]
        speaker?: string
        location?: string
      }
    | undefined
}

export function friendlyLineup(match: NonNullable<RoadEvent['friendly']>, run: Run) {
  return typeof match.lineup === 'function' ? match.lineup(run) : match.lineup
}

export function registerEvents(events: readonly RoadEvent[]) {
  const keys = new Set<string>()
  for (const event of events) {
    if (keys.has(id.parse(event.id))) throw Error('Duplicate event: ' + event.id)
    keys.add(event.id)
  }
  return Object.freeze(events.map(e => Object.freeze({ ...e })))
}
function openSlot(world: World, run: Run) {
  if (!run.path || run.wins >= 56 || breaks.some(n => n === run.wins)) return
  const stops = schedule(world, run, run.path)
  return stops.length === 1 && stops[0].ordinary && stops[0].kind === 'wild' ? stops[0] : undefined
}
export function eventBattle(content: ExpeditionContent, world: World, run: Run): Stop | undefined {
  const reserved = reservedStop(world, run)
  if (reserved) return reserved
  const visit = run.visit
  if (!visit || visit.wins !== run.wins) return
  const event = content.events.find(e => e.id === visit.id)
  if (!event?.ambush) return
  const stop = openSlot(world, run)
  if (!stop) return
  const result = rollAmbush(content, world, run, visit.id, visit.choice, stop)
  if (!result) return
  return {
    id: result.name,
    location: result.location,
    region: stop.region,
    level: stop.level,
    roster: result.roster,
    kind: 'trainer',
  }
}
function drawRoot(content: ExpeditionContent, world: World, current: Journey, forcedEvent?: string) {
  const { run } = current
  const pending = reservation(run)
  const result = run.visit?.wins === run.wins && run.visit.result ? run.visit.id : undefined
  const plan = run.trialPlan
  const trial = forcedEvent
    ? content.events.find(e => e.id === forcedEvent && e.trial)?.id
    : plan?.at === run.wins && !run.spentInvites?.includes(plan.id)
      ? plan.id
      : undefined
  if (!result && !trial && pending && (!pending.trial || pending.arrived)) return
  if (!result && !trial && run.visit?.wins === run.wins) {
    // A story at the border can precede the night's camp, but camp settles only once.
    if (run.visit.id === 'camp' || !breaks.slice(1, 6).some(n => n === run.wins) || !content.companions.dream(run))
      return
    if (!['grass', 'water'].includes(run.path?.at(-1) ?? '')) return
    forcedEvent = 'camp'
  }
  if (!run.wins || run.wins > breaks[6]) return
  const next = chapterFor(run.wins)
  const camp = breaks[next] === run.wins
  const chapter = next - Number(camp)
  const region = run.path?.[chapter]
  if (!region) return
  const seed = identity(run.seed, 'event', chapter, region)
  const pace = run.eventPace ?? initialEventPace()
  const eligible = !camp && !!openSlot(world, run)
  const slotRng = new GameRng(identity(seed, 'slot', run.wins))
  const scheduled =
    camp || (run.phase.kind === 'road' && eligible && slotRng.nextInt(1, 100) <= eventChance(pace, run.wins))
  const milestones = new Set(
    run.phase.kind === 'road'
      ? content.events
          .filter(def => def.milestone?.(run, current.profile) && !run.spentInvites?.includes(def.once ?? def.id))
          .map(def => def.id)
      : [],
  )
  if (!result && !forcedEvent && !scheduled && !trial && !milestones.size) return
  const luck = content.companions.benefits(run).lucky ? 25 : 0
  // Radar improves the weighted pool of eligible events. Trace rolls have their own gate.
  const discovery = content.rewards.benefits(run).discovery + luck
  // A planned trial protects one future battle, not the intervening road.
  // Both kinds of booking may coexist, but cannot claim the same slot.
  const protectedAt = run.trialBooking?.stages[0].at ?? (plan && run.wins < plan.at ? plan.battle : undefined)
  const slots = camp
    ? []
    : openSlots(world, run).filter(at =>
        trial ? !run.contract?.stages.some(stage => stage.at === at) : at !== protectedAt,
      )
  const pool = content.events.flatMap(def => {
    const requested = result ?? forcedEvent ?? trial
    if (requested ? def.id !== requested : def.trial || (!scheduled && !milestones.has(def.id))) return []
    if (!result && !def.repeatable && run.seenEvents?.includes(def.id)) return []
    if (def.once && run.spentInvites?.includes(def.once)) return []
    if (!requested && def.oneIn && new GameRng(identity(seed, def.id, run.wins)).nextInt(1, def.oneIn) !== 1) return []
    const beforeLeader = def.pairChallenge && milestones.has(def.id) && beforeChapterLeader(run.wins)
    if (!eligible && !beforeLeader && (def.replacesWild || (def.ambush && !def.allowNoSlot))) return []
    const eventSlots = beforeLeader ? [run.wins] : slots
    const offer = def.offer({
      content,
      world,
      current,
      openSlots: eventSlots,
      region,
      chapter,
      camp,
      rng: new GameRng(identity(seed, def.id)),
    })
    if (!offer?.options.length || (offer.seenKey && run.seenEvents?.includes(offer.seenKey))) return []
    // A regional event can mix friendly matches with ordinary contracts.
    const friendly =
      !def.friendly?.seenKey || def.friendly.seenKey === offer.seenKey || result ? def.friendly : undefined
    function available(choices: EventOption[], depth: number): EventOption[] {
      const keys = new Set<string>()
      return choices.flatMap(o => {
        const key = id.parse(o.key)
        if (keys.has(key)) throw Error('Duplicate event choice: ' + def.id)
        keys.add(key)
        if (o.next) {
          if (depth >= maxEventDepth || o.contract) throw Error('Invalid event branch: ' + def.id)

          const options = available(o.next.options, depth + 1)
          return options.length ? [{ ...o, next: { ...o.next, options } }] : []
        }
        if (
          o.contract &&
          ((o.contract.once && run.spentInvites?.includes(o.contract.once)) ||
            !o.contract.stages.every(s => eventSlots.includes(s.at)))
        )
          return []
        if (!result && friendly?.lineup && o.key === friendly.choice)
          return [{ ...o, lineup: friendlyLineup(friendly, run) }]
        return [o]
      })
    }
    const options = available(offer.options, 0)
    if (!options.length) return []
    return [
      {
        ...offer,
        options,
        id: def.id,
        timing: def.timing,
        keepsStop: def.keepsStop,
        group: def.group ?? 'story',
        friendly,
        ordinary: !result && !camp && !def.trial && !milestones.has(def.id),
        trial: !!def.trial,
        once: def.once,
        repeatable: !!result || def.repeatable,
        milestone: !!def.trial || (milestones.has(def.id) && !def.replacesWild),
        weight: def.rare ? 100 + discovery : 100,
      },
    ]
  })
  if (result || forcedEvent || trial) return pool[0]
  const milestone = pool.find(offer => milestones.has(offer.id))
  if (milestone) return milestone
  if (!pool.length) return
  return pickEvent(pace, pool, slotRng, run.wins + 1)
}
function draw(content: ExpeditionContent, world: World, current: Journey, forcedEvent?: string) {
  const page = current.run.eventPage
  if (!page) return drawRoot(content, world, current, forcedEvent)
  const run = current.run
  if (page.wins !== run.wins || run.phase.kind !== 'road') throw Error('Invalid event page')
  const root = drawRoot(content, world, current, page.id)
  if (!root || (page.guest && !root.guest)) throw Error('Missing event page')
  let offer = root
  for (const key of page.path) {
    const next = offer.options.find(o => o.key === key)?.next
    if (!next) throw Error('Invalid event choice path')
    offer = { ...offer, ...next }
  }
  return offer
}

export function restoreEventPage(content: ExpeditionContent, current: Journey) {
  const page = current.run.eventPage
  if (!page) return
  if (!content.world) throw Error('Missing event world')
  // Resolve open pages against their own saved profile before another slot changes the collection.
  const event = draw(content, content.world, current)
  if (event?.guest) page.guest = event.guest
}

type Visit = Pick<RoadEvent, 'id' | 'once' | 'repeatable'> & {
  seenKey?: string
  ordinary: boolean
  group: EventGroup
  trial: boolean
}

function recordVisit(run: Run, event: Visit, used = event.once): Run {
  return {
    ...run,
    ...(event.ordinary && { eventPace: { gap: 0, history: [...(run.eventPace?.history ?? []), event.group] } }),
    ...((event.seenKey || !event.repeatable) && { seenEvents: [...(run.seenEvents ?? []), event.seenKey ?? event.id] }),
    ...(used && { spentInvites: [...(run.spentInvites ?? []), used] }),
  }
}

function resolveOption(content: ExpeditionContent, world: World, state: Journey, event: Visit, o: EventOption) {
  const next = o.apply(state)
  const gift = state.run.phase.kind === 'road' && next.run.phase.kind === 'recruit' && next.run.phase.gift
  if ((!gift && next.run.phase.kind !== state.run.phase.kind) || next.run.wins !== state.run.wins)
    throw Error('Invalid event transition')
  const run = { ...next.run }
  if (event.trial || (o.contract?.once && o.contract.once === run.trialPlan?.id)) delete run.trialPlan
  if (!event.trial) run.visit = { wins: state.run.wins, id: event.id, choice: o.key }
  if (o.contract) {
    run[event.trial ? 'trialBooking' : 'contract'] = reserve(run, event.id, o.key, o.contract)
    validateContract(content, world, run)
  }
  const profile = discoverHeldItems(next.profile, run)
  return {
    ...next,
    run: recordVisit(run, event, o.contract?.once),
    profile: o.rewardId ? discoverExpeditionItems(profile, [o.rewardId]) : profile,
  }
}

export function consumeEventMushroom(
  content: ExpeditionContent,
  state: Journey,
  pending: { event: string; choice: string },
) {
  const road: Journey = { ...state, run: { ...state.run, phase: { kind: 'road' } } }
  const world = content.world!
  const event = draw(content, world, road, pending.event)
  const option = event?.options.find(o => o.key === pending.choice && !o.disabled)
  if (!event || event.id !== pending.event || option?.rewardId !== 'memory-mushroom')
    throw Error('Invalid recall event')
  const next = resolveOption(content, world, { ...road, run: { ...road.run, eventPage: undefined } }, event, option)
  return { ...next, run: { ...next.run, phase: state.run.phase } }
}

export function eventActions(
  content: ExpeditionContent,
  world: World,
  current: Journey,
  engage: (c: Journey, stop: Stop) => Journey,
  forcedEvent?: string,
) {
  const pending = reservation(current.run)
  const desk = current.run.arena ? arenaActions(content, current) : undefined
  const drawn = desk ? undefined : draw(content, world, current, forcedEvent)
  const encounter = drawn?.asRoute ? undefined : drawn
  const invite = !drawn && pending?.arrived && pending.stage.optional ? pending : undefined
  const occupiesSlot = !!encounter && !encounter.milestone && !invite && !!openSlot(world, current.run)
  function skip(run: Run): Run {
    if (invite) return invite.trial ? { ...run, trialBooking: undefined } : { ...run, contract: undefined }
    if (drawn) return recordVisit(run, drawn)
    if ((!pending || pending.trial) && run.visit?.wins !== run.wins && openSlot(world, run)) {
      const pace = run.eventPace ?? initialEventPace()
      return { ...run, eventPace: { ...pace, gap: pace.gap + 1 } }
    }
    return run
  }
  function routeInvitation() {
    if (!drawn?.asRoute) return
    const [option] = drawn.options
    if (drawn.options.length !== 1 || !option.contract || option.disabled) throw Error('Invalid route invitation')
    const contract = reserve(current.run, drawn.id, option.key, option.contract)
    const stop = reservedStop(world, { ...current.run, contract })
    if (!stop?.invitation) throw Error('Expected an immediate invitation')
    return {
      stop,
      preview: { id: drawn.id, title: drawn.title, text: drawn.text, detail: option.detail },
      book: (state: Journey) => resolveOption(content, world, state, drawn, option),
    }
  }
  const options = new Map(encounter?.options.filter(o => !o.disabled).map(o => [o.key, o]))
  const choose = defineAction<'road.event', [string, string[]?], Journey, Journey>(
    'road.event',
    z.union([z.tuple([id]), z.tuple([id, z.array(z.nanoid()).min(1).max(6)])]),
    (state: Journey, key, ids?: string[]): Journey => {
      if (desk) return desk.get(key)!()
      if (invite) {
        if (key === 'accept') return engage(state, reservedStop(world, state.run)!)
        if (invite.trial) return { ...state, run: skip(state.run) }
        return { ...state, run: { ...skip(state.run), visit: { wins: state.run.wins, id: invite.id, choice: key } } }
      }
      const option = options.get(key)!
      if (option.returnToRoot && state.run.eventPage) return { ...state, run: { ...state.run, eventPage: undefined } }
      if (option.next) {
        const path = [...(state.run.eventPage?.path ?? []), key]
        if (path.length > maxEventDepth || option.contract) throw Error('Invalid event transition')
        return {
          ...state,
          run: {
            ...state.run,
            eventPage: {
              id: encounter!.id,
              ...(encounter!.guest && { guest: encounter!.guest }),
              ...(encounter!.id === 'guest-stories' &&
                (!state.run.eventPage || state.run.eventPage.weightedGuests) && { weightedGuests: true as const }),
              wins: state.run.wins,
              path,
            },
          },
        }
      }
      const base = state.run.eventPage ? { ...state, run: { ...state.run, eventPage: undefined } } : state
      if (option.rewardId === 'memory-mushroom') {
        const recall = option.apply(base).run.recall!
        return {
          ...state,
          run: { ...state.run, recall: { ...recall, pending: { event: encounter!.id, choice: key } } },
        }
      }
      const lineup = option.lineup
        ? (ids ?? lineupOrder(base.run, option.lineup.fixedLead).slice(0, option.lineup.limit))
        : undefined
      const chosen = option.bookLineup && lineup ? { ...option, contract: option.bookLineup(lineup) } : option
      const next = resolveOption(content, world, base, encounter!, chosen)
      if (encounter!.keepsStop) return next
      if (encounter!.friendly) {
        if (!state.run.visit?.result && key === encounter!.friendly.choice) {
          const battle = encounter!.friendly.build(content, next.run)
          return enterBattle(next, lineup ? { ...battle, lineup } : battle)
        }
        return next
      }
      if (encounter!.trial && next.run.trialBooking?.stages[0].at !== next.run.wins) return next
      const stop = eventBattle(content, world, next.run)
      if (stop && !due(next.run)?.optional) return engage(next, stop)
      // Keep a current optional challenge on this slot until the player answers it.
      if (!occupiesSlot || stop) return next
      return {
        ...next,
        run: regionRecovery(content, {
          ...advanceRoute(next.run),
          peacefulStops: (next.run.peacefulStops ?? 0) + 1,
          report: undefined,
          unlock: undefined,
          otherUnlocks: undefined,
        }),
      }
    },
    {
      canExecute: (state, key, ids?: string[]) => {
        if (state.run !== current.run) return false
        if (desk) return !ids && desk.has(key)
        if (invite) return !ids && (key === 'accept' || key === 'decline')
        const option = options.get(key)
        if (!option?.lineup) return !!option && !ids
        const { limit, starters, fixedLead } = option.lineup
        return (
          state.run.team.filter(m => m.hp > 0).length >= starters &&
          (!ids || validLineup(state.run, ids, limit, fixedLead))
        )
      },
    },
  )
  const invitation = invite && content.events.find(def => def.id === invite.id)
  const event = invite
    ? {
        cast: undefined,
        speaker: invite.stage.roster[0],
        location: invite.stage.location,
        id: invite.id,
        title: invite.stage.title,
        text: invitation?.invitationText?.(current.run) ?? invite.stage.detail,
        options: [
          {
            key: 'accept',
            label: invitation?.invitationLabel ?? '应战',
            detail: invite.stage.acceptDetail,
          },
          { key: 'decline', label: '谢绝' },
        ] as Omit<EventOption, 'apply' | 'contract' | 'next' | 'bookLineup'>[],
      }
    : encounter && {
        cast: encounter.cast,
        speaker: encounter.speaker,
        location: encounter.location,
        id: encounter.id,
        title: encounter.title,
        text: encounter.text,
        options: encounter.options.map(
          ({ apply: _apply, contract: _contract, next: _next, bookLineup: _book, ...option }) => ({
            ...option,
            detail:
              companionAmbush(content, world, current.run, encounter.id, option, openSlot(world, current.run)) ??
              option.detail,
          }),
        ),
      }
  return {
    choose,
    event,
    skip,
    occupiesSlot,
    ordinary: drawn?.ordinary,
    trialPrompt: encounter?.trial,
    route: routeInvitation(),
  }
}
