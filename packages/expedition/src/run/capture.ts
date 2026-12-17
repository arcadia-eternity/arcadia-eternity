import { GameRng } from '@arcadia-eternity/battle/engine'
import { defineAction, openActionWindow } from '@arcadia-eternity/battle/systems'
import { z } from 'zod'
import type { ExpeditionContent } from '../content'
import { collect } from '../profile/profile'
import { identity } from './party'
import { afterCapture, standardLength, capsule, type Capsule, type Journey } from './state'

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
        return {
          ...c,
          run: {
            ...run,
            phase: Object.values(stock).some(Boolean) ? { ...phase, attempt: phase.attempt + 1 } : afterCapture(run),
          },
        }
      }
      const family = content.forSpecies(phase.target.species)
      if (!family || !content.canCapture(family, c.profile, run.wins === standardLength ? 'final' : 'wild'))
        throw Error('Unknown partner')
      const profile = collect(
        content,
        c.profile,
        { family: family.id, ivs: phase.target.ivs, nature: phase.target.nature, hidden: phase.hidden },
        'capture',
      )
      return {
        ...c,
        profile,
        run: { ...run, phase: { kind: 'recruit', target: phase.target, attempt: phase.attempt + 1 } },
      }
    },
    { canExecute: (c, key) => c.run.phase.kind === 'capture' && c.run.capsules[key] > 0 },
  )
  const pass = defineAction(
    'capture.pass',
    z.tuple([]),
    (c: Journey): Journey => ({ ...c, run: { ...c.run, phase: afterCapture(c.run) } }),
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
      return {
        ...c,
        run: {
          ...c.run,
          team: next,
          lead: choice === c.run.lead ? phase.target.id : c.run.lead,
          phase: afterCapture(c.run),
        },
      }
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
