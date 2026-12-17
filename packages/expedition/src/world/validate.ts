import type { ExpeditionContent } from '../content'
import type { Run } from '../run/state'
import { drawStory } from '../run/party'
import { breaks } from './registry'
import { exits, schedule } from './schedule'
import { encounterFor } from './roster'

export function validateRoute(content: ExpeditionContent, r: Run) {
  const world = content.world
  if (!world) {
    if (r.path) throw Error('Unexpected path')
    return
  }
  const stories = world.spec.stories.map(s => s.id)
  if (r.story !== drawStory(r.seed, stories)) throw Error('Story does not match the expedition seed')
  const path = r.path
  const entered = r.wins + Number(r.phase.kind === 'battle' || r.phase.kind === 'failed')
  const visited = breaks.slice(0, -1).filter(start => entered > start).length
  if (!path || path.length !== visited || path.some((key, i) => !exits(world, r.seed, path.slice(0, i)).includes(key)))
    throw Error('Invalid path')
  if (r.phase.kind === 'battle') {
    const saved = JSON.stringify(r.phase.encounter)
    if (!schedule(world, r, path).some(s => JSON.stringify(encounterFor(content, r, s)) === saved))
      throw Error('Encounter does not belong to this route')
  }
  const phase = r.phase
  if (phase.kind === 'capture' || phase.kind === 'recruit') {
    const previous = { ...r, wins: r.wins - 1 }
    const valid = schedule(world, previous, path).some(stop => {
      if (!stop.capture && !(stop.invitation && phase.kind === 'recruit')) return false
      const [target] = encounterFor(content, previous, stop).enemies
      return JSON.stringify(target) === JSON.stringify(phase.target)
    })
    if (!valid) throw Error('Partner does not belong to this route')
  }
}
