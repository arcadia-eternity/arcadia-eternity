import type { ExpeditionContent } from '../content'
import type { Encounter } from '../run/state'
import { breaks } from '../world/registry'
// Southern substitutes are ordinary elites, even though they close a chapter.
const sptNumbers = new Set([17, 57, 31, 38, 82, 80, 127, 157, 248, 401, 895, 997])
export function treasureEligible(content: ExpeditionContent, e: Encounter, wins: number) {
  if (
    !content.world ||
    !e.region ||
    !breaks.slice(1).some(n => n === wins) ||
    e.kind !== 'leader' ||
    e.invitation ||
    e.enemies.length !== 1
  )
    return false
  const foe = e.enemies[0]
  const form = content.index.getSpecies(foe.species)
  return (
    !foe.species.includes(':') &&
    form.num !== undefined &&
    sptNumbers.has(form.num) &&
    content.world.region(e.region).leaders.some(site => site.species === foe.species)
  )
}
