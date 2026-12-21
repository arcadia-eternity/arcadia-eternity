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
import { chapterFor, schedule, type Stop } from './schedule'

export interface EventOption {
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
        weight?: number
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
export function eventCursor(world: World, run: Run, chapter: number) {
  return eventSlot(world, run, chapter, new GameRng(identity(run.seed, 'event', chapter, run.path![chapter])))
}
function eventSlot(world: World, run: Run, chapter: number, rng: GameRng): number | undefined {
  const cursor = breaks[chapter] + rng.nextInt(2, 5)
  return openSlots(world, run, cursor)[0]
}
function draw(content: ExpeditionContent, world: World, current: Journey, forcedEvent?: string) {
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
  const region = run.path![chapter]
  const seed = identity(run.seed, 'event', chapter, region)
  const rng = new GameRng(seed)
  const scheduled = camp || run.wins === eventSlot(world, run, chapter, rng)
  const milestones = new Set(
    run.phase.kind === 'road'
      ? content.events
          .filter(def => def.milestone?.(run) && !run.spentInvites?.includes(def.once ?? def.id))
          .map(def => def.id)
      : [],
  )
  if (!forcedEvent && !scheduled && !milestones.size) return
  const luck = content.companions.benefits(run).lucky ? 25 : 0
  // Radar improves the weighted pool of eligible events. Trace rolls have their own gate.
  const discovery = content.rewards.benefits(run).discovery + luck
  const slots = camp ? [] : openSlots(world, run)
  const pool = content.events.flatMap(def => {
    if (forcedEvent ? def.id !== forcedEvent : !scheduled && !milestones.has(def.id)) return []
    if (follow && def.followUp !== follow) return []
    if (
      !forcedEvent &&
      def.chance &&
      new GameRng(identity(seed, def.id, 'trace')).nextInt(1, 10000) > def.chance * (100 + luck)
    )
      return []
    if (!def.repeatable && run.seenEvents?.includes(def.id)) return []
    if (def.once && run.spentInvites?.includes(def.once)) return []
    if (def.ambush && !def.allowNoSlot && !openSlot(world, run)) return []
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
    if (!offer?.options.length) return []
    const options = offer.options.filter(
      o =>
        !o.contract ||
        (!pending &&
          (!o.contract.once || !run.spentInvites?.includes(o.contract.once)) &&
          o.contract.stages.every(s => slots.includes(s.at))),
    )
    if (!options.length) return []
    const weight = offer.weight ?? 1
    if (
      !Number.isSafeInteger(weight) ||
      weight <= 0 ||
      new Set(offer.options.map(o => id.parse(o.key))).size !== offer.options.length
    )
      throw Error('Invalid event: ' + def.id)
    return [
      {
        ...offer,
        options,
        id: def.id,
        priority: def.chance !== undefined,
        once: def.once,
        repeatable: def.repeatable,
        replacePick: def.replacePick,
        milestone: milestones.has(def.id),
        weight: discovery ? weight * (def.rare ? 100 + discovery : 100) : weight,
      },
    ]
  })
  if (forcedEvent) return pool[0]
  const milestone = pool.find(offer => milestones.has(offer.id))
  if (milestone) return milestone
  const guaranteed = pool.find(x => x.priority)
  if (guaranteed) return guaranteed
  if (!pool.length) return
  let roll: number = rng.nextInt(
    1,
    pool.reduce((n, o) => n + o.weight, 0),
  )
  for (const candidate of pool) {
    roll -= candidate.weight
    if (roll <= 0) return candidate
  }
  throw Error('Invalid event weights')
}
type Visit = Pick<RoadEvent, 'id' | 'once' | 'repeatable'>

function recordVisit(run: Run, event: Visit, used = event.once): Run {
  return {
    ...run,
    ...(!event.repeatable && { seenEvents: [...(run.seenEvents ?? []), event.id] }),
    ...(used && { spentInvites: [...(run.spentInvites ?? []), used] }),
  }
}

function resolveOption(content: ExpeditionContent, world: World, state: Journey, event: Visit, o: EventOption) {
  const next = o.apply(state)
  if (next.run.phase.kind !== state.run.phase.kind || next.run.wins !== state.run.wins)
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
    detail: option.detail ?? offer.text,
    apply(state: Journey): Journey {
      const current = draw(content, world, state)
      if (!current?.replacePick || current.id !== offer.id || state.run.phase.kind !== 'reward')
        throw Error('Stale clue')
      const next = resolveOption(content, world, state, current, current.options[0])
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
    return offer ? recordVisit(run, offer) : run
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
      const next = resolveOption(content, world, state, encounter!, options.get(key)!)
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
        ] as Omit<EventOption, 'apply' | 'contract'>[],
      }
    : encounter && {
        speaker: encounter.speaker,
        location: encounter.location,
        id: encounter.id,
        title: encounter.title,
        text: encounter.text,
        options: encounter.options.map(({ apply: _apply, contract: _contract, ...option }) => ({
          ...option,
          detail:
            companionAmbush(content, world, current.run, encounter.id, option, openSlot(world, current.run)) ??
            option.detail,
        })),
      }
  return { choose, event, skip, occupiesSlot }
}
