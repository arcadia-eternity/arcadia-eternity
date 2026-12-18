import { GameRng } from '@arcadia-eternity/battle/engine'
import { defineAction, openActionWindow } from '@arcadia-eternity/battle/systems'
import { z } from 'zod'
import type { ExpeditionContent } from '../content'
import { collect } from '../profile/profile'
import { archiveJourney } from './history'
import { identity } from './party'
import { afterCapture, standardLength, capsule, type Capsule, type Journey } from './state'
import { due } from '../world/contracts'

export const capsuleSupply = {
  regular: { amount: 5, weight: 6, multiplier: 1 },
  great: { amount: 5, weight: 6, multiplier: 1.5 },
  ultra: { amount: 5, weight: 15, multiplier: 2 },
  rogue: { amount: 5, weight: 16, multiplier: 3 },
  master: { amount: 1, weight: 24, multiplier: null },
} as const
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
  // Partners outside the egg pools have no hatch to roll their family moves.
  // Keep the actual wild move when present. An invitation or finale grants
  // a remaining family move without changing the encounter or its loadout.
  const learned = c.profile.collection[family.id]?.hidden ?? []
  if (!family.egg && !hidden) {
    const pool = [...family.common, ...family.rare].filter(id => !content.trial(id)?.exclusive && !learned.includes(id))
    const rng = new GameRng(identity(c.run.seed, c.run.wins, target.id, 'recruit-move'))
    hidden = rng.shuffle(pool)[0]
  }
  const profile = collect(
    content,
    c.profile,
    { family: family.id, ivs: target.ivs, nature: target.nature, hidden },
    'capture',
    [attempt === 0 ? '邀战' : family.finale ? '终章捕捉' : '捕捉', target.name, '第 ' + c.run.wins + ' 战'].join(' · '),
  )
  return {
    ...c,
    profile,
    run: {
      ...c.run,
      recruited: [...new Set([...(c.run.recruited ?? []), family.id])],
      missed: c.run.missed?.wins === c.run.wins ? undefined : c.run.missed,
      phase: { kind: 'recruit', target, attempt, ...(hidden && !learned.includes(hidden) ? { hidden } : {}) },
    },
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
      const run = { ...c.run, capsules: stock }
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
      const { team, phase } = c.run
      if (phase.kind !== 'recruit') throw Error('No recruit')
      const next =
        choice === 'keep'
          ? team
          : choice === 'append'
            ? [...team, phase.target]
            : team.map(m => (m.id === choice ? phase.target : m))
      return archiveJourney({
        ...c,
        run: {
          ...c.run,
          team: next,
          trialProgress:
            c.run.trialProgress &&
            Object.fromEntries(
              Object.entries(c.run.trialProgress).filter(([member]) => next.some(m => m.id === member)),
            ),
          lead: choice === c.run.lead ? phase.target.id : c.run.lead,
          phase: afterCapture(c.run),
        },
      })
    },
    {
      canExecute: (c, key) =>
        c.run.phase.kind === 'recruit' &&
        (key === 'keep' || (key === 'append' && c.run.team.length < 6) || c.run.team.some(m => m.id === key)),
    },
  )
  const window = identity(content.revision, c.run.seed, c.run.serial, c.run.wins, 'capture')
  const actions = openActionWindow(
    { window, sequence, state: c },
    [throwBall, pass, recruit],
    s => !['capture', 'recruit'].includes(s.run.phase.kind),
  )
  return { actions, throwBall, pass, recruit }
}
