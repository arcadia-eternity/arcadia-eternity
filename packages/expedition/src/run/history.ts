import { historyRecord, journeyKey } from '../profile/profile'
import type { Journey } from './state'

// Snapshot only player-facing facts. Never keep a live battle, an open action
// window or a reference to the mutable team in the permanent collection.
export function archiveJourney(c: Journey): Journey {
  const { run, profile } = c
  if (run.phase.kind !== 'cleared' && run.phase.kind !== 'failed') return c
  const key = journeyKey(run)
  if (profile.history.some(record => journeyKey(record) === key)) return c
  const record = historyRecord.parse({
    ...(run.statistics && { statistics: run.statistics }),
    serial: run.serial,
    seed: run.seed,
    story: run.story,
    wins: run.wins,
    ...(run.peacefulStops && { peacefulStops: run.peacefulStops }),
    cleared: run.phase.kind === 'cleared',
    path: run.path ?? [],
    team: run.team,
    starters: run.starters,
    relics: run.modifiers.relics,
  })
  return { ...c, profile: { ...profile, history: [record, ...profile.history].sort((a, b) => b.serial - a.serial) } }
}
