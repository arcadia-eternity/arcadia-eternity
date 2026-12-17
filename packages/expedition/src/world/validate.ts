import {validateContract,due,promisedMember} from './contracts'
import { encounterCatalog } from '../standard/journey8'
import type { ExpeditionContent } from '../content'
import type { Run } from '../run/state'
import { drawStory } from '../run/party'
import { breaks } from './registry'
import { chapterFor, exits, schedule } from './schedule'
import { eventBattle } from './events'
import { encounterFor } from './roster'

export function validateRoute(registered: ExpeditionContent, r: Run) {
  const content = encounterCatalog(registered,r)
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
  if (
    !path ||
    path.length !== visited ||
    path.some((key, i) => !exits(world, r.seed, path.slice(0, i), content.rewards.benefits(r).mapRoutes).includes(key))
  )
    throw Error('Invalid path')
  if (r.recruited)for(const family of r.recruited)content.family(family)
  validateContract(content,world,r)
  const ordinary = (wins: number, species: string) => {
    if (!wins || wins > r.wins || wins > 56) return false
    const [stop] = schedule(world, { ...r, wins: wins - 1, dream: undefined }, path.slice(0, chapterFor(wins - 1) + 1))
    return stop.ordinary && stop.roster[0] === species
  }
  if (r.missed && !ordinary(r.missed.wins, r.missed.species)) throw Error('Invalid missed encounter')
  if (r.dream) {
    const { wins, species, source } = r.dream
    const chapter = breaks.findIndex(n => n === wins)
    if (chapter < 1 || wins > r.wins || source <= breaks[chapter - 1] || source > wins || !ordinary(source, species))
      throw Error('Invalid dream encounter')
  }
  if (r.visit && (r.visit.wins > r.wins || !content.events.some(e => e.id === r.visit?.id)))
    throw Error('Invalid event visit')
  if (r.phase.kind === 'battle') {
    const saved = JSON.stringify(r.phase.encounter)
    const battle = eventBattle(content, world, r)
    const stops = battle ? [battle] : schedule(world, r, path)
    if (!stops.some(s => JSON.stringify(encounterFor(content, r, s)) === saved))
      throw Error('Encounter does not belong to this route')
  }
  const phase = r.phase
  if (phase.kind === 'capture' || phase.kind === 'recruit') {
    const previous = { ...r, wins: r.wins - 1 }
    const stage=due(previous)
    if(stage){
      const promised=promisedMember(content,previous)
      const valid=stage.wild ? phase.kind==='capture' ? !phase.hidden : phase.attempt>0 : phase.kind==='recruit' && phase.attempt===0
      if(!promised||!valid||JSON.stringify(promised)!==JSON.stringify(phase.target))
        throw Error('Invalid reserved recruit')
      return
    }
    const valid = schedule(world, previous, path).some(stop => {
      if (!stop.capture && !(stop.invitation && phase.kind === 'recruit')) return false
      const expected = encounterFor(content, previous, stop)
      if (phase.kind === 'capture' && phase.hidden !== expected.capture?.hidden) return false
      const [target] = expected.enemies
      return JSON.stringify(target) === JSON.stringify(phase.target)
    })
    if (!valid) throw Error('Partner does not belong to this route')
  }
}
