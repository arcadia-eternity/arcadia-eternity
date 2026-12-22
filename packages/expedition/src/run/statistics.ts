import { z } from 'zod'
import { count, id } from '../profile/eggs'
import type { BattleEvidence } from './evidence'
import type { Run, Encounter } from './state'

const fighter = z.strictObject({
  species: id,
  battles: count,
  defeats: count,
  damage: count,
  peak: count,
  taken: count,
  healed: count,
  crits: count,
  falls: count,
  switches: count,
  casts: z.record(id, count),
})
export const statistics = z.strictObject({
  throws: count.optional(),
  captures: count.optional(),
  purchases: count.optional(),
  spent: count.optional(),
  refreshes: count.optional(),
  choices: z.record(id, z.strictObject({ shown: count, picked: count })).optional(),
  started: count.optional(),
  updated: count.optional(),
  elapsed: count.optional(),
  battles: count.optional(),
  turns: count.optional(),
  longest: count.optional(),
  fighters: z.record(z.nanoid(), fighter).optional(),
  bosses: z.array(z.strictObject({ species: id, won: z.boolean() })).optional(),
  lostTo: id.optional(),
})
export function battleStatistics(
  run: Run,
  encounter: Encounter,
  facts: BattleEvidence,
  turns: number,
  won: boolean,
  opponent?: string,
) {
  const stats = structuredClone(run.statistics ?? {})
  stats.battles = (stats.battles ?? 0) + 1
  stats.turns = (stats.turns ?? 0) + turns
  stats.longest = Math.max(stats.longest ?? 0, turns)
  const enemy = encounter.enemies.at(-1)!
  if (!won) stats.lostTo = encounter.enemies.find(m => m.id === opponent)?.species
  if (['leader', 'champion', 'final'].includes(encounter.kind))
    (stats.bosses ??= []).push({ species: enemy.species, won })
  const fighters = (stats.fighters ??= {})
  for (const row of facts) {
    const member = run.team.find(m => m.id === row.member)!
    const f = (fighters[row.member] ??= {
      species: member.species,
      battles: 0,
      defeats: 0,
      damage: 0,
      peak: 0,
      taken: 0,
      healed: 0,
      crits: 0,
      falls: 0,
      switches: 0,
      casts: {},
    })
    f.species = member.species
    f.battles++
    f.defeats += row.defeats
    f.damage += row.damage ?? 0
    f.peak = Math.max(f.peak, row.peak ?? 0)
    f.taken += row.taken ?? 0
    f.healed += row.healed ?? 0
    f.crits += row.crits ?? 0
    f.falls += row.knockouts ?? 0
    f.switches += row.switchedIn ?? 0
    for (const [key, n] of Object.entries(row.casts ?? {})) f.casts[key] = (f.casts[key] ?? 0) + n
  }
  return stats
}
