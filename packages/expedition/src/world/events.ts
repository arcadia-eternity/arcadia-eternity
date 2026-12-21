import { eventChance, initialEventPace, pickEvent, type EventGroup } from './eventPacing'
import { regionRecovery } from './roster'
import { companionAmbush } from '../run/companions'
import { due, reserve, reservation, openSlots, reservedStop, validateContract } from './contracts'
import type { Booking, Stage } from './contractSchema'
export type { Stage } from './contractSchema'
import { GameRng } from '@arcadia-eternity/battle/engine'
import { defineAction } from '@arcadia-eternity/battle/systems'
import { z } from 'zod'
import type { ExpeditionContent } from '../content'
import { id } from '../profile/eggs'
import { discoverExpeditionItems, discoverHeldItems } from '../profile/itemDiscoveries'
import { identity } from '../run/party'
import type { Journey, Run } from '../run/state'
import { breaks, type World } from './registry'
import { chapterFor, firstTrialChapter, schedule, type Stop } from './schedule'

export interface EventOption {
  // Intermediate choices only navigate. Effects run once, on the terminal choice.
  next?: { text: string; options: EventOption[]; speaker?: string }
  chip?: { member: string; species: string }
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
  /** Fixed stops such as camp can recur. Story flags remain independent of event IDs. */
  repeatable?: boolean
  group?: EventGroup
  /** This milestone needs an ordinary wild stop and consumes it on resolution. */
  replacesWild?: boolean
  // Story milestones can appear outside the ordinary regional event slot.
  milestone?: (run: Run) => boolean
  chance?: number
  contracts?: boolean
  once?: string
  reward?: (c: Journey, stage: number, def: Stage, content: ExpeditionContent) => Journey
  invitationLabel?: string
  allowNoSlot?: boolean
  replacePick?: boolean
  followUp?: string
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
        options: EventOption[]
        seenKey?: string
        speaker?: string
        location?: string
      }
    | undefined
}

export function registerEvents(events: readonly RoadEvent[]) {
  const keys = new Set<string>()
  for (const event of events) {
    if (event.chance !== undefined && (!Number.isSafeInteger(event.chance) || event.chance < 1 || event.chance > 100))
      throw Error('Invalid event chance: ' + event.id)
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
  const result = event.ambush({
    world,
    stop,
    choice: visit.choice,
    rng: new GameRng(identity(run.seed, visit.wins, visit.id, 'ambush')),
  })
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
// One independent regional trial roll per chapter. Ordinary events roll at every eligible stop.
export function trialCursor(world: World, run: Run, chapter: number) {
  const rng = new GameRng(identity(run.seed, 'event', chapter, run.path![chapter]))
  return openSlots(world, run, breaks[chapter] + rng.nextInt(2, 5))[0]
}
function drawRoot(content: ExpeditionContent, world: World, current: Journey, forcedEvent?: string) {
  const { run } = current
  const pending = reservation(run)
  const follow =
    pending && pending.remaining > 0 && run.visit?.wins === run.wins && run.visit.id === pending.id
      ? pending.id
      : undefined
  if (!follow && (pending || run.visit?.wins === run.wins)) return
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
  const trialSlot = eligible && chapter >= firstTrialChapter && run.wins === trialCursor(world, run, chapter)
  const milestones = new Set(
    run.phase.kind === 'road'
      ? content.events
          .filter(def => def.milestone?.(run) && !run.spentInvites?.includes(def.once ?? def.id))
          .map(def => def.id)
      : [],
  )
  if (!forcedEvent && !scheduled && !trialSlot && !milestones.size) return
  const luck = content.companions.benefits(run).lucky ? 25 : 0
  // Radar improves the weighted pool of eligible events. Trace rolls have their own gate.
  const discovery = content.rewards.benefits(run).discovery + luck
  const slots = camp ? [] : openSlots(world, run)
  const pool = content.events.flatMap(def => {
    const dueNow = milestones.has(def.id) || (def.chance ? trialSlot : scheduled)
    if (forcedEvent ? def.id !== forcedEvent : !dueNow) return []
    if (follow && def.followUp !== follow) return []
    if (
      !forcedEvent &&
      def.chance &&
      new GameRng(identity(seed, def.id, 'trace')).nextInt(1, 10000) > def.chance * (100 + luck)
    )
      return []
    if (!def.repeatable && run.seenEvents?.includes(def.id)) return []
    if (def.once && run.spentInvites?.includes(def.once)) return []
    if (!eligible && (def.replacesWild || (def.ambush && !def.allowNoSlot))) return []
    const offer = def.offer({
      content,
      world,
      current,
      openSlots: slots,
      region,
      chapter,
      camp,
      rng: new GameRng(identity(seed, def.id)),
    })
    if (!offer?.options.length || (offer.seenKey && run.seenEvents?.includes(offer.seenKey))) return []
    function available(choices: EventOption[], depth: number): EventOption[] {
      const keys = new Set<string>()
      return choices.flatMap(o => {
        const key = id.parse(o.key)
        if (keys.has(key)) throw Error('Duplicate event choice: ' + def.id)
        keys.add(key)
        if (o.next) {
          if (depth >= 4 || o.contract || def.replacePick) throw Error('Invalid event branch: ' + def.id)
          if (pending) return []
          const options = available(o.next.options, depth + 1)
          return options.length ? [{ ...o, next: { ...o.next, options } }] : []
        }
        if (
          o.contract &&
          (pending ||
            (o.contract.once && run.spentInvites?.includes(o.contract.once)) ||
            !o.contract.stages.every(s => slots.includes(s.at)))
        )
          return []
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
        group: def.group ?? 'story',
        ordinary: !camp && !def.chance && !milestones.has(def.id),
        priority: def.chance !== undefined,
        once: def.once,
        repeatable: def.repeatable,
        replacePick: def.replacePick,
        milestone: milestones.has(def.id) && !def.replacesWild,
        weight: def.rare ? 100 + discovery : 100,
      },
    ]
  })
  if (forcedEvent) return pool[0]
  const milestone = pool.find(offer => milestones.has(offer.id))
  if (milestone) return milestone
  const guaranteed = pool.find(x => x.priority)
  if (guaranteed) return guaranteed
  if (!pool.length) return
  return pickEvent(pace, pool, slotRng)
}
function draw(content: ExpeditionContent, world: World, current: Journey, forcedEvent?: string) {
  const page = current.run.eventPage
  if (!page) return drawRoot(content, world, current, forcedEvent)
  const run = current.run
  if (page.wins !== run.wins || run.phase.kind !== 'road' || run.contract) throw Error('Invalid event page')
  const root = drawRoot(content, world, current, page.id)
  if (!root || root.replacePick) throw Error('Missing event page')
  let offer = root
  for (const key of page.path) {
    const next = offer.options.find(o => o.key === key)?.next
    if (!next) throw Error('Invalid event choice path')
    offer = { ...offer, ...next }
  }
  return offer
}

export function validateEventPage(content: ExpeditionContent, current: Journey) {
  if (!current.run.eventPage) return
  if (!content.world) throw Error('Missing event world')
  draw(content, content.world, current)
}

type Visit = Pick<RoadEvent, 'id' | 'once' | 'repeatable'> & { seenKey?: string; ordinary: boolean; group: EventGroup }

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
  const run = { ...next.run, visit: { wins: state.run.wins, id: event.id, choice: o.key } }
  if (o.contract) {
    run.contract = reserve(run, event.id, o.key, o.contract)
    validateContract(content, world, run)
  }
  const profile = discoverHeldItems(next.profile, run)
  return {
    ...next,
    run: recordVisit(run, event, o.contract?.once),
    profile: o.rewardId ? discoverExpeditionItems(profile, [o.rewardId]) : profile,
  }
}

// The torn page is a competing reward. Buying supplies cannot turn it into
// an additional draw, or close the shop when a player selects it.
export function grassReward(content: ExpeditionContent, c: Journey) {
  const world = content.world
  if (!world || c.run.phase.kind !== 'reward') return
  const offer = draw(content, world, c)
  if (!offer?.replacePick) return
  const [option] = offer.options
  return {
    title: offer.title,
    detail: offer.text,
    choices: offer.options.map(({ key, label, detail }) => ({ key, label, detail })),
    apply(state: Journey, key = option.key): Journey {
      const current = draw(content, world, state)
      if (!current?.replacePick || current.id !== offer.id || state.run.phase.kind !== 'reward')
        throw Error('Stale clue')
      const selected = current.options.find(o => o.key === key)
      if (!selected) throw Error('Stale clue choice')
      const next = resolveOption(content, world, state, current, selected)
      return { ...next, run: { ...next.run, forfeitPick: state.run.wins } }
    },
  }
}

export function eventActions(
  content: ExpeditionContent,
  world: World,
  current: Journey,
  engage: (c: Journey, stop: Stop) => Journey,
  forcedEvent?: string,
) {
  const pending = reservation(current.run)
  const invite = pending?.arrived && pending.stage.optional ? pending : undefined
  const offer = draw(content, world, current, forcedEvent)
  const encounter = offer?.replacePick && !forcedEvent ? undefined : offer
  const occupiesSlot = !!encounter && !encounter.milestone && !invite && !!openSlot(world, current.run)
  function skip(run: Run): Run {
    if (invite) return { ...run, contract: undefined }
    if (offer) return recordVisit(run, offer)
    if (!pending && run.visit?.wins !== run.wins && openSlot(world, run)) {
      const pace = run.eventPace ?? initialEventPace()
      return { ...run, eventPace: { ...pace, gap: pace.gap + 1 } }
    }
    return run
  }
  const options = new Map(encounter?.options.map(o => [o.key, o]))
  const choose = defineAction(
    'road.event',
    z.tuple([id]),
    (state: Journey, key): Journey => {
      if (invite) {
        if (key === 'accept') return engage(state, reservedStop(world, state.run)!)
        return { ...state, run: { ...skip(state.run), visit: { wins: state.run.wins, id: invite.id, choice: key } } }
      }
      const option = options.get(key)!
      if (option.next) {
        const path = [...(state.run.eventPage?.path ?? []), key]
        if (path.length > 4 || state.run.contract || option.contract) throw Error('Invalid event transition')
        return { ...state, run: { ...state.run, eventPage: { id: encounter!.id, wins: state.run.wins, path } } }
      }
      const base = state.run.eventPage ? { ...state, run: { ...state.run, eventPage: undefined } } : state
      const next = resolveOption(content, world, base, encounter!, option)
      const stop = eventBattle(content, world, next.run)
      if (stop && !due(next.run)?.optional) return engage(next, stop)
      // Keep a current optional challenge on this slot until the player answers it.
      if (!occupiesSlot || stop) return next
      return {
        ...next,
        run: regionRecovery(content, {
          ...next.run,
          wins: next.run.wins + 1,
          peacefulStops: (next.run.peacefulStops ?? 0) + 1,
          report: undefined,
          unlock: undefined,
          otherUnlocks: undefined,
        }),
      }
    },
    {
      canExecute: (state, key) =>
        state.run === current.run && (invite ? key === 'accept' || key === 'decline' : options.has(key)),
    },
  )
  const event = invite
    ? {
        speaker: invite.stage.roster[0],
        location: invite.stage.location,
        id: invite.id,
        title: invite.stage.title,
        text: invite.stage.detail,
        options: [
          {
            key: 'accept',
            label: content.events.find(def => def.id === invite.id)?.invitationLabel ?? '应战',
            detail: invite.stage.location,
          },
          { key: 'decline', label: '谢绝', detail: '沿原路前进' },
        ] as Omit<EventOption, 'apply' | 'contract' | 'next'>[],
      }
    : encounter && {
        speaker: encounter.speaker,
        location: encounter.location,
        id: encounter.id,
        title: encounter.title,
        text: encounter.text,
        options: encounter.options.map(({ apply: _apply, contract: _contract, next: _next, ...option }) => ({
          ...option,
          detail:
            companionAmbush(content, world, current.run, encounter.id, option, openSlot(world, current.run)) ??
            option.detail,
        })),
      }
  return { choose, event, skip, occupiesSlot }
}
