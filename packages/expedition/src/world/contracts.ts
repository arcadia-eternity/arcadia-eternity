import { findPair } from '../run/pairs'
import { sha256Hex } from '@arcadia-eternity/const'
import { z } from 'zod'
import type { ExpeditionContent } from '../content'
import type { Journey, Run } from '../run/state'
import { breaks, type World } from './registry'
import { chapterFor, schedule, type Stop } from './schedule'
import { encounterFor } from './roster'

import { plan, type Booking } from './contractSchema'

// A pair completed after the last open wild slot can still fight before the leader.
export function beforeChapterLeader(wins: number) {
  return wins + 1 === breaks[chapterFor(wins) + 1]
}

export function openSlots(world: World, run: Run, from = run.wins) {
  if (!run.path || from >= 56) return []
  const chapter = chapterFor(from)
  const path = run.path.slice(0, chapter + 1)
  if (!path[chapter]) return []
  const slots: number[] = []
  for (let wins = from; wins < breaks[chapter + 1] - 1; wins++) {
    const [stop, second] = schedule(world, { ...run, wins }, path)
    if (!second && stop?.ordinary && stop.kind === 'wild') slots.push(wins)
  }
  return slots
}

function fingerprint(run: Run, p: z.infer<typeof plan>) {
  return sha256Hex(JSON.stringify([run.seed, run.serial, run.path?.[chapterFor(p.since)], plan.parse(p)]))
}
export function reserve(run: Run, id: string, choice: string, booking: Booking) {
  // Older signed bookings omit form and must replay their original roster.
  const stages = booking.stages.map(s => ({ ...s, form: s.form ?? 'natural' }))
  const p = plan.parse({ id, choice, since: run.wins, stages })
  return { ...p, digest: fingerprint(run, p) }
}

export function validateContract(content: ExpeditionContent, world: World, run: Run) {
  validateBooking(content, world, run, run.contract)
  const trial = run.trialBooking
  if (!trial) return
  const [stage] = trial.stages
  const region = run.path?.[chapterFor(trial.since)]
  if (
    !region ||
    !content.events.some(e => e.id === trial.id && e.trial?.region === region) ||
    trial.stages.length !== 1 ||
    !stage.challenge ||
    stage.recruit !== world.region(region).trial?.species ||
    run.contract?.stages.some(s => s.at === stage.at)
  )
    throw Error('Invalid regional trial')
  validateBooking(content, world, run, trial)
}
function validateBooking(content: ExpeditionContent, world: World, run: Run, record: Run['contract']) {
  if (!record) return
  const { digest, ...data } = record
  const event = content.events.find(e => e.id === record.id)
  if (!event || record.since > run.wins || fingerprint(run, data) !== digest) throw Error('Invalid event contract')
  const challenge = event.pairChallenge
  const eligible = openSlots(world, run, record.since)
  if (challenge && beforeChapterLeader(record.since)) eligible.push(record.since)
  let previous = -1
  for (const s of record.stages) {
    if (s.at <= previous || !eligible.includes(s.at)) throw Error('Invalid event reservation')
    previous = s.at
    if (
      s.wild &&
      (s.roster.length !== 1 || s.recruit !== s.roster[0] || s.challenge || s.recruitHidden || !s.moves || s.objective)
    )
      throw Error('Invalid wild invitation')
    if (s.moves && s.roster.length !== 1) throw Error('Shared event move set')
    if (s.pair && !challenge) {
      const roster = event.doublesRoster
      if (
        !roster ||
        record.stages.length !== 1 ||
        s.at !== record.since ||
        s.form !== 'fixed' ||
        s.wild ||
        s.challenge ||
        s.twinGate ||
        s.roster.length !== 2 ||
        roster.some((key, i) => s.roster[i] !== key) ||
        (s.at === run.wins && s.pair.some(id => !run.team.some(m => m.id === id && m.hp > 0))) ||
        (s.objective?.kind === 'protect' && !s.pair.includes(s.objective.member))
      )
        throw Error('Unexpected challenge participants')
    }
    const pair = challenge && s.at === run.wins ? findPair(run.team, challenge.partners) : undefined
    if (
      challenge &&
      (record.stages.length !== 1 ||
        !s.pair ||
        record.choice !== challenge.choice ||
        s.at !== record.since ||
        chapterFor(s.at) !== challenge.chapter ||
        s.form !== 'fixed' ||
        s.recruit ||
        s.wild ||
        s.challenge ||
        s.objective ||
        s.roster.length !== challenge.roster.length ||
        s.roster.some((key, i) => key !== challenge.roster[i]) ||
        (s.at === run.wins && (!pair || s.pair.some((id, i) => pair[i].id !== id))))
    ) {
      throw Error('Invalid pair challenge')
    }
    if (s.twinGate) {
      const { pair, secondRecruit } = s.twinGate
      if (
        record.id !== 'ingvar' ||
        record.stages.length !== 1 ||
        s.at !== record.since ||
        s.roster.length !== 2 ||
        s.challenge ||
        s.wild ||
        !s.recruit ||
        s.recruit === secondRecruit ||
        (s.at === run.wins && pair.some(id => !run.team.some(m => m.id === id && m.hp > 0)))
      )
        throw Error('Invalid Twin Gate challenge')
    }
    for (const key of s.roster) content.index.getSpecies(key)
    for (const move of [...(s.moves ?? []), ...(s.recruitMoves ?? [])]) content.index.getSkill(move)
    if (!s.recruit && (s.recruitHidden || s.recruitMoves)) throw Error('Missing event recruit')
    for (const species of [s.recruit, s.twinGate?.secondRecruit]) {
      if (!species) continue
      const line = content.forSpecies(species)
      if (!line || line.finale || content.index.getSpecies(species).battleOnly) throw Error('Invalid event recruit')
      if (
        species === s.recruit &&
        s.recruitHidden &&
        (content.trial(s.recruitHidden)?.exclusive || ![...line.common, ...line.rare].includes(s.recruitHidden))
      )
        throw Error('Invalid event hidden move')
    }
    const objective = s.objective
    if (
      objective?.kind === 'protect' &&
      s.at >= run.wins &&
      run.phase.kind !== 'failed' &&
      !run.team.some(m => m.id === objective.member && m.hp > 0)
    )
      throw Error('Unavailable protection target')
  }
}
export function due(run: Run) {
  return run.trialBooking?.stages.find(s => s.at === run.wins) ?? run.contract?.stages.find(s => s.at === run.wins)
}
export function challengeTeam(run: Run) {
  const stage = due(run)
  return participants(run, stage?.pair ?? stage?.twinGate?.pair)
}
export function twinGateTeam(run: Run) {
  return participants(run, due(run)?.twinGate?.pair)
}
function participants(run: Run, ids?: readonly string[]) {
  return ids?.map(id => {
    const member = run.team.find(m => m.id === id && m.hp > 0)
    if (!member) throw Error('Unavailable challenge participant')
    return member
  })
}
export function reservation(run: Run) {
  const regular = upcoming(run, run.contract)
  const trial = upcoming(run, run.trialBooking)
  return trial && (!regular || trial.remaining < regular.remaining) ? trial : regular
}
function upcoming(run: Run, record: Run['contract']) {
  const pending = record?.stages.find(s => s.at >= run.wins)
  if (!record || !pending) return
  return {
    trial: record === run.trialBooking,
    id: record.id,
    stage: pending,
    arrived: pending.at === run.wins,
    remaining: pending.at - run.wins,
  }
}

export function reservedStop(world: World, run: Run): Stop | undefined {
  const s = due(run)
  if (!s) return
  const chapter = chapterFor(run.wins)
  const local = schedule(world, run, run.path!)[0]
  const level = s.challenge ? world.spec.chapters[chapter].challenge : local.level
  return {
    kind: s.wild ? 'wild' : s.challenge ? 'leader' : 'trainer',
    ...(s.wild && { capture: local.capture }),
    id: s.title,
    location: s.location,
    region: local.region,
    level,
    roster: s.form === 'natural' ? s.roster.map(key => world.grow(key, level)) : s.roster,
    ...(s.moves && { moves: s.moves }),
    ...(s.challenge && s.recruit && s.roster.length === 1 && { invitation: true as const }),
  }
}
export function promisedMember(content: ExpeditionContent, run: Run, slot: 'first' | 'second' = 'first') {
  const s = due(run)
  const species = slot === 'first' ? s?.recruit : s?.twinGate?.secondRecruit
  if (!s || !species) return
  const world = content.world!
  const stop = reservedStop(world, run)!
  const local = schedule(world, run, run.path!)[0]
  return encounterFor(content, run, { ...stop, roster: [species], moves: s.recruitMoves, level: local.level })
    .enemies[0]
}
export function resolveContract(content: ExpeditionContent, prior: Run, current: Journey) {
  const s = due(prior)
  const p = reservation(prior)?.trial ? prior.trialBooking : prior.contract
  if (!s || !p) return current
  const reward = content.events.find(e => e.id === p.id)?.reward
  const next = reward?.(current, p.stages.indexOf(s), s, content) ?? current
  if (next.run.wins !== current.run.wins || next.run.phase.kind !== current.run.phase.kind)
    throw Error('Invalid event reward')
  return next
}
