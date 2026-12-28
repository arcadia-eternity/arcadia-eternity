import { GameRng } from '@arcadia-eternity/battle/engine'
import { defineAction, openActionWindow } from '@arcadia-eternity/battle/systems'
import { z } from 'zod'
import type { ExpeditionContent } from '../content'
import { collect } from '../profile/profile'
import { archiveJourney } from './history'
import { identity } from './party'
import { afterCapture, isWildDouble, standardLength, capsule, type Capsule, type Journey } from './state'
import { encounterFor, joiningMember } from '../world/roster'
import { due, promisedMember } from '../world/contracts'

import { capsuleSupply } from '@arcadia-eternity/expedition-assets/battle/run/capsules'
export { capsuleSupply }
export function addCapsules(c: Journey, key: Capsule): Journey {
  const capsules = { ...c.run.capsules, [key]: Math.min(99, c.run.capsules[key] + capsuleSupply[key].amount) }
  return { ...c, run: { ...c.run, capsules } }
}
export function recordCapture(
  content: ExpeditionContent,
  c: Journey,
  target: Journey['run']['team'][number],
  attempt: number,
  hidden?: string,
): Journey {
  const family = content.forSpecies(target.species)
  const source = c.run.wins === standardLength ? 'final' : attempt === 0 ? 'recruit' : 'wild'
  if (!family || !content.canCapture(family, c.profile, source)) throw Error('Unknown partner')
  if (family.recruitFirst && source === 'recruit') {
    const stage = due({ ...c.run, wins: c.run.wins - 1 })
    if (stage?.recruit !== target.species || stage.wild) throw Error('Missing event recruitment')
  }
  // A reservation can advertise a specific reward. Ordinary catches must
  // actually carry the move. Neither path draws from the family pool.
  if (hidden && attempt > 0 && !target.skills.includes(hidden)) throw Error('Capture move is not equipped')
  const origin = [
    attempt === 0 ? '邀战' : family.finale ? '终章捕捉' : '捕捉',
    target.name,
    '第 ' + c.run.wins + ' 战',
  ].join(' · ')
  return receivePartner(content, c, family.id, origin, { kind: 'recruit', target, attempt, hidden })
}

type Recruitment = Extract<Journey['run']['phase'], { kind: 'recruit' }>
type Gift = NonNullable<Recruitment['gift']>

export function eventPartner(content: ExpeditionContent, run: Journey['run'], species: string, gift: Gift) {
  return encounterFor(content, run, {
    id: gift.location,
    kind: 'wild',
    ...gift,
    roster: [species],
    level: Math.min(...run.team.map(m => m.level)),
  }).enemies[0]
}

export function receiveGift(
  content: ExpeditionContent,
  c: Journey,
  species: string,
  origin: string,
  gift: Gift,
): Journey {
  const family = content.forSpecies(species)
  if (!family || family.finale) throw Error('Unavailable expedition guest')
  const target = eventPartner(content, c.run, species, gift)
  return receivePartner(content, c, family.id, origin, { kind: 'recruit', target, attempt: 0, gift })
}

// Register exactly once, before the player decides who travels with them.
function receivePartner(
  content: ExpeditionContent,
  c: Journey,
  family: string,
  origin: string,
  offer: Recruitment,
): Journey {
  const { target, hidden, gift, attempt } = offer
  const learned = c.profile.collection[family]?.hidden ?? []
  const profile = collect(
    content,
    c.profile,
    { family, ivs: target.ivs, nature: target.nature, gender: target.gender, hidden },
    'capture',
    origin,
  )
  const run = {
    ...c.run,
    recruited: [...new Set([...(c.run.recruited ?? []), family])],
    missed: !gift && c.run.missed?.wins === c.run.wins ? undefined : c.run.missed,
  }
  if (gift && run.team.length < 6) return { ...c, profile, run: placePartner(content, run, target, 'append') }
  return {
    ...c,
    profile,
    run: {
      ...run,
      phase: {
        kind: 'recruit',
        ...(c.run.phase.kind === 'battle' && isWildDouble(c.run.phase.encounter) && { wildPair: true as const }),
        target,
        attempt,
        ...(gift && { gift }),
        ...(hidden && !learned.includes(hidden) ? { hidden } : {}),
      },
    },
  }
}

function placePartner(
  content: ExpeditionContent,
  run: Journey['run'],
  incoming: Recruitment['target'],
  choice: string,
): Journey['run'] {
  if (choice === 'keep') return run
  const target = joiningMember(content, incoming)
  if (choice === 'append') return { ...run, team: [...run.team, target] }
  const team = run.team.map(m => (m.id === choice ? target : m))
  return {
    ...run,
    team,
    ...(run.fusion?.members.includes(choice) && { fusion: undefined }),
    lead: team[0].id,
    trialProgress:
      run.trialProgress &&
      Object.fromEntries(Object.entries(run.trialProgress).filter(([member]) => team.some(m => m.id === member))),
  }
}
export function captureWindow(content: ExpeditionContent, c: Journey) {
  const p = c.run.phase
  if (p.kind !== 'capture' && p.kind !== 'recruit') throw Error('Not a capture phase')
  const sequence = p.attempt
  const throwBall = defineAction(
    'capture.throw',
    z.tuple([capsule]),
    (c: Journey, key): Journey => {
      const { phase, capsules } = c.run
      if (phase.kind !== 'capture') throw Error('Capture unavailable')
      const stock = { ...capsules, [key]: capsules[key] - 1 }
      const run = {
        ...c.run,
        capsules: stock,
        statistics: {
          ...c.run.statistics,
          throws: (c.run.statistics?.throws ?? 0) + 1,
          captures: c.run.statistics?.captures ?? 0,
        },
      }
      const m = capsuleSupply[key].multiplier
      const rng = new GameRng(identity(run.seed, run.wins, phase.target.id, phase.attempt, 'capture'))
      if (m !== null && rng.next() >= phase.baseChance * m) {
        return archiveJourney({
          ...c,
          run: {
            ...run,
            phase: Object.values(stock).some(Boolean) ? { ...phase, attempt: phase.attempt + 1 } : afterCapture(run),
          },
        })
      }
      run.statistics.captures++
      return recordCapture(content, { ...c, run }, phase.target, phase.attempt + 1, phase.hidden)
    },
    { canExecute: (c, key) => c.run.phase.kind === 'capture' && c.run.capsules[key] > 0 },
  )
  const pass = defineAction(
    'capture.pass',
    z.tuple([]),
    (c: Journey): Journey => archiveJourney({ ...c, run: { ...c.run, phase: afterCapture(c.run) } }),
    { canExecute: c => c.run.phase.kind === 'capture' },
  )
  const recruit = defineAction(
    'capture.recruit',
    z.tuple([z.union([z.literal('keep'), z.literal('append'), z.nanoid()])]),
    (c: Journey, choice): Journey => {
      const { phase } = c.run
      if (phase.kind !== 'recruit') throw Error('No recruit')
      const run = placePartner(content, c.run, phase.target, choice)
      if (phase.gift) return { ...c, run: { ...run, phase: { kind: 'road' } } }
      // The first decision, including keeping the old team, always leads to the other twin.
      const previous = { ...run, wins: run.wins - 1 }
      const stage = due(previous)
      if (stage?.twinGate && phase.target.species === stage.recruit) {
        const second = promisedMember(content, previous, 'second')!
        return recordCapture(content, { ...c, run }, second, 0)
      }
      return archiveJourney({ ...c, run: { ...run, phase: afterCapture(run) } })
    },
    {
      canExecute: (c, key) =>
        c.run.phase.kind === 'recruit' &&
        (key === 'keep' || (key === 'append' && c.run.team.length < 6) || c.run.team.some(m => m.id === key)),
    },
  )
  const window = identity(content.revision, c.run.seed, c.run.serial, c.run.wins, 'capture', p.target.id)
  const actions = openActionWindow(
    { window, sequence, state: c },
    [throwBall, pass, recruit],
    ({ run: { phase } }) => (phase.kind !== 'capture' && phase.kind !== 'recruit') || phase.target.id !== p.target.id,
  )
  return { actions, throwBall, pass, recruit }
}
