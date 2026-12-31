import type { ExpeditionContent } from '../content'
import { afterCapture, standardLength, type Journey } from '../run/state'
import { breaks } from './registry'
import { encounterFor } from './roster'
import { schedule } from './schedule'

// Only explicitly archived species trigger recovery. Missing pack data may be temporary.
export function resumeRetiredEncounter(content: ExpeditionContent, { run, profile }: Journey) {
  const retired = (id: string) => content.forSpecies(id)?.archived === true
  const phase = run.phase
  const battle = phase.kind === 'battle' && phase.encounter.enemies.some(m => retired(m.species))
  const pending = (phase.kind === 'capture' || phase.kind === 'recruit') && retired(phase.target.species)
  let cancelBattle = battle

  for (const key of ['contract', 'trialBooking'] as const) {
    const booking = run[key]
    if (!booking) continue
    const stage = booking.stages.find(s => s.at >= run.wins)
    const blocked =
      stage &&
      (stage.roster.some(retired) ||
        (stage.recruit && retired(stage.recruit)) ||
        (stage.twinGate && retired(stage.twinGate.secondRecruit)))
    const due = stage?.at === run.wins
    const settled = pending && booking.stages.some(s => s.at === run.wins - 1 && s.recruit === phase.target.species)
    if (!blocked && !(battle && due) && !settled) continue
    delete run[key]
    if (due && phase.kind === 'battle') cancelBattle = true
    // Never replay paid stages or grant a second invitation after victory.
    if (settled || booking.stages.some(s => s.at < run.wins)) continue
    const { id } = booking
    if (run.visit?.id === id) delete run.visit
    const once = content.events.find(e => e.id === id)?.once ?? id
    run.seenEvents = run.seenEvents?.filter(k => k !== id)
    run.spentInvites = run.spentInvites?.filter(k => k !== once)
  }

  if (cancelBattle) run.phase = { kind: 'road' }
  if (!pending) return
  if (phase.kind === 'recruit' && phase.gift) {
    run.phase = { kind: 'road' }
    return
  }
  // Only a fixed, single wild finale encounter has an unambiguous replacement.
  const world = content.world
  if (
    phase.kind === 'capture' &&
    world &&
    run.path &&
    run.wins > breaks[6] &&
    run.wins < standardLength &&
    world.spec.stories.some(s => s.id === run.story)
  ) {
    const previous = { ...run, wins: run.wins - 1 }
    const [stop, other] = schedule(world, previous, run.path)
    if (!other && stop?.kind === 'wild' && stop.capture && stop.roster.length === 1) {
      const family = content.forSpecies(stop.roster[0])
      if (family && content.canCapture(family, profile, 'wild')) {
        const encounter = encounterFor(content, previous, stop)
        phase.target = encounter.enemies[0]
        if (encounter.capture?.hidden) phase.hidden = encounter.capture.hidden
        else delete phase.hidden
        return
      }
    }
  }
  run.phase = afterCapture(run)
}
