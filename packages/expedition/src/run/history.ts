import { historyRecord } from '../profile/profile'
import type { Journey } from './state'

// Snapshot only player-facing facts. Never keep a live battle, an open action
// window or a reference to the mutable team in the permanent collection.
export function archiveJourney(c: Journey): Journey {
  const { run, profile } = c
  if (run.phase.kind !== 'cleared' && run.phase.kind !== 'failed') return c
  const latest = profile.history[0]
  if (latest && latest.serial === run.serial) return c
  if (latest && latest.serial > run.serial) throw Error('Out of order expedition')
  const record = historyRecord.parse({
    serial: run.serial,
    seed: run.seed,
    story: run.story,
    wins: run.wins,
    ...(run.peacefulStops && { peacefulStops: run.peacefulStops }),
    cleared: run.phase.kind === 'cleared',
    path: run.path ?? [],
    team: run.team,
    starters: run.starters,
    relics: run.relics,
  })
  return { ...c, profile: { ...profile, history: [record, ...profile.history] } }
}
