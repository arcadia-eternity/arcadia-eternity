import { GameRng } from '@arcadia-eternity/battle/engine'
import { defineAction } from '@arcadia-eternity/battle/systems'
import { z } from 'zod'
import type { ExpeditionContent } from '../content'
import { id } from '../profile/eggs'
import { identity } from '../run/party'
import type { Journey } from '../run/state'
import { breaks, type World } from './registry'
import { chapterFor } from './schedule'

export interface EventOption {
  key: string
  label: string
  detail?: string
  skill?: string
  emblem?: string
  apply: (state: Journey) => Journey
}
export interface EventContext {
  content: ExpeditionContent
  world: World
  current: Journey
  region: string
  chapter: number
  camp: boolean
  rng: GameRng
}
export interface RoadEvent {
  id: string
  recruits?: readonly { species: string; source: string }[]
  offer: (context: EventContext) =>
    | {
        title: string
        text: string
        options: EventOption[]
        weight?: number
      }
    | undefined
}

export function registerEvents(events: readonly RoadEvent[]) {
  const keys = new Set<string>()
  for (const event of events) {
    if (keys.has(id.parse(event.id))) throw Error('Duplicate event: ' + event.id)
    keys.add(event.id)
  }
  return Object.freeze(events.map(e => Object.freeze({ ...e })))
}
function draw(content: ExpeditionContent, world: World, current: Journey) {
  const { run } = current
  if (!run.wins || run.visit?.wins === run.wins || run.wins > breaks[6]) return
  const next = chapterFor(run.wins)
  const camp = breaks[next] === run.wins
  const chapter = next - Number(camp)
  const region = run.path![chapter]
  const seed = identity(run.seed, 'event', chapter, region)
  const rng = new GameRng(seed)
  if (!camp && run.wins !== breaks[chapter] + rng.nextInt(2, 5)) return
  const pool = content.events.flatMap(def => {
    const offer = def.offer({
      content,
      world,
      current,
      region,
      chapter,
      camp,
      rng: new GameRng(identity(seed, def.id)),
    })
    if (!offer?.options.length) return []
    const weight = offer.weight ?? 1
    if (
      !Number.isSafeInteger(weight) ||
      weight <= 0 ||
      new Set(offer.options.map(o => id.parse(o.key))).size !== offer.options.length
    )
      throw Error('Invalid event: ' + def.id)
    return [{ ...offer, id: def.id, weight }]
  })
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
export function eventActions(content: ExpeditionContent, world: World, current: Journey) {
  const offer = draw(content, world, current)
  const actions = new Map(offer?.options.map(o => [o.key, o.apply]))
  const choose = defineAction(
    'road.event',
    z.tuple([id]),
    (state: Journey, key): Journey => {
      const next = actions.get(key)!(state)
      if (next.run.phase.kind !== 'road' || next.run.wins !== state.run.wins) throw Error('Invalid event transition')
      return { ...next, run: { ...next.run, visit: { wins: state.run.wins, id: offer!.id, choice: key } } }
    },
    { canExecute: (state, key) => state.run === current.run && actions.has(key) },
  )
  const event = offer && {
    title: offer.title,
    text: offer.text,
    options: offer.options.map(({ apply: _apply, ...option }) => option),
  }
  return { choose, event }
}
