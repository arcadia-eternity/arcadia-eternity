import { GameRng } from '@arcadia-eternity/battle/engine'
import type { ExpeditionContent } from '../content'
import type { World } from '../world/registry'
import type { Stop } from '../world/schedule'
import type { EventOption } from '../world/events'
import { identity } from './party'
import type { Member, Run } from './state'

export interface CompanionBenefits {
  lucky: boolean
  incubation: number
  embers: number
  alert: boolean
  scout: boolean
  bounty: boolean
  supply: boolean
  redraw: boolean
}
export interface Companion {
  ability: string
  hint?: string
  // An existing mark can occur on earlier forms. Some expedition talents only
  // belong to the evolved companion, even when the combat mark is unchanged.
  species?: readonly string[]
  grant?: Partial<CompanionBenefits>
  gain?: (base: number, wins: number) => number
  incomePercent?: number
  dream?: boolean
}
export function registerCompanions(entries: readonly Companion[]) {
  const byAbility = new Map(entries.map(e => [e.ability, Object.freeze({ ...e })]))
  if (byAbility.size !== entries.length) throw Error('Duplicate companion effect')
  function definition(m: Pick<Member, 'ability' | 'species'>) {
    const def = byAbility.get(m.ability ?? '')
    return !def?.species || def.species.includes(m.species) ? def : undefined
  }
  const active = (run: Run) => new Set(run.team.map(definition).filter(e => e !== undefined))
  return Object.freeze({
    hint: (m: Pick<Member, 'ability' | 'species'>) => definition(m)?.hint,
    benefits(run: Run): CompanionBenefits {
      const benefits: CompanionBenefits = {
        lucky: false,
        incubation: 0,
        embers: 0,
        alert: false,
        scout: false,
        bounty: false,
        supply: false,
        redraw: false,
      }
      for (const def of active(run)) Object.assign(benefits, def.grant)
      return benefits
    },
    income: (run: Run) => [...active(run)].reduce((value, def) => value + (def.incomePercent ?? 0), 0),
    dream: (run: Run) => [...active(run)].some(e => e.dream),
    gain: (m: Member, base: number, wins: number) => definition(m)?.gain?.(base, wins) ?? base,
  })
}

// Replay the actual encounter draw with a private stream, never advance the
// event generator or keep a live battle when showing the warning.
export function companionAmbush(
  content: ExpeditionContent,
  world: World,
  run: Run,
  id: string,
  option: Pick<EventOption, 'key' | 'detail'>,
  stop?: Stop,
) {
  if (!stop || !content.companions.benefits(run).alert) return
  const enemy = rollAmbush(content, world, run, id, option.key, stop)
  if (!enemy) return
  return [option.detail, '费德提克预警 · ' + enemy.roster.map(world.name).join('、')].filter(Boolean).join(' · ')
}

export function rollAmbush(content: ExpeditionContent, world: World, run: Run, id: string, choice: string, stop: Stop) {
  const def = content.events.find(e => e.id === id)
  if (!def?.ambush) return
  const enemy = def.ambush({
    world,
    stop,
    choice,
    rng: new GameRng(identity(run.seed, run.wins, id, 'ambush')),
  })
  if (!enemy || enemy.form === 'fixed') return enemy
  return { ...enemy, roster: enemy.roster.map(key => world.grow(key, stop.level)) }
}
