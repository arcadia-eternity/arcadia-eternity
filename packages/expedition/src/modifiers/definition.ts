import { z } from 'zod'
import type { ExpeditionContent } from '../content'
import type { BattleEvidence } from '../run/evidence'
import type { Encounter } from '../run/state'
import type { Benefits } from './benefits'

export interface ModifierView {
  id: string
  group: 'relic' | 'temporary'
  icon: string
  name: string
  detail: string
  stacks?: number
  remaining?: number
  status?: string
}

// Only results the journey actually carries forward reach these hooks.
export type BattleResult = 'victory' | 'defeat' | 'additional'
export interface Victory {
  content: ExpeditionContent
  encounter: Encounter
  captured: boolean
  facts: BattleEvidence
}
export type MarketAction = 'purchase' | 'freeReroll' | 'preserve'
export type RelicSource = 'event' | 'reward' | 'milestone'

interface Rules<T, Args extends unknown[]> {
  read?: z.ZodType<T | undefined>
  acquire?: (current: T | undefined, ...args: Args) => T
  contribute?: (b: Benefits, value: T, wins: number) => void
  battle?: (value: T, result: BattleResult) => T | undefined
  // Route progress also includes peaceful stops. A victory can grant a new effect.
  step?: (value: T | undefined, wins: number, victory?: Victory) => T | undefined
  market?: (value: T, action: MarketAction, wins: number) => T | undefined
  relic?: (value: T | undefined, source: RelicSource, wins: number) => T | undefined
  audit?: (value: T, wins: number, wildDoubles?: 1) => boolean
  view?: (value: T, wins: number) => Omit<ModifierView, 'id' | 'group'>
  status?: (value: T, wins: number) => string | undefined
}

// Bind the key to its schema once. Consumers iterate uniform operations, while
// each definition only sees its own typed value. Missing keys mean inactive.
export function defineModifier<K extends string, S extends z.ZodType, Args extends unknown[] = []>(
  id: K,
  schema: S,
  rules: Rules<z.output<S>, Args>,
) {
  if (!id.trim() || id === 'relics' || Object.hasOwn(Object.prototype, id)) throw Error('Invalid modifier: ' + id)
  type Value = z.output<S>
  type Owner = { modifiers: { relics: Record<string, number> } & Partial<Record<K, Value>> }
  type Position = Owner & { wins: number }
  function get(run: Owner): Value | undefined {
    return run.modifiers[id]
  }
  function set<R extends Owner>(run: R, value: Value | undefined): R {
    if (value === get(run)) return run
    const modifiers = { ...run.modifiers, [id]: value }
    if (value === undefined) delete modifiers[id]
    return { ...run, modifiers }
  }
  function update<C extends { run: Owner }>(c: C, value: Value | undefined): C {
    return { ...c, run: set(c.run, value) }
  }
  return {
    id,
    schema,
    read: rules.read,
    get,
    grant<C extends { run: Owner }>(c: C, ...args: Args): C {
      if (!rules.acquire) throw Error('No direct grant for ' + id)
      return update(c, rules.acquire(get(c.run), ...args))
    },
    remove<C extends { run: Owner }>(c: C): C {
      return update(c, undefined)
    },
    contribute(run: Owner & { wins?: number }, b: Benefits) {
      const value = get(run)
      if (value !== undefined && (!rules.relic || run.modifiers.relics[id])) rules.contribute?.(b, value, run.wins ?? 0)
    },
    battle<R extends Owner>(run: R, result: BattleResult): R {
      const value = get(run)
      return value !== undefined && rules.battle ? set(run, rules.battle(value, result)) : run
    },
    step<R extends Position>(run: R, victory?: Victory): R {
      return rules.step ? set(run, rules.step(get(run), run.wins, victory)) : run
    },
    market<R extends Position>(run: R, action: MarketAction): R {
      const value = get(run)
      return value !== undefined && rules.market ? set(run, rules.market(value, action, run.wins)) : run
    },
    relic<R extends Position>(run: R, source?: RelicSource): R {
      if (!rules.relic) return run
      return set(run, source ? rules.relic(get(run), source, run.wins) : undefined)
    },
    valid(run: Position & { wildDoubles?: 1 }) {
      const value = get(run)
      return (
        value === undefined ||
        ((!rules.relic || !!run.modifiers.relics[id]) && (rules.audit?.(value, run.wins, run.wildDoubles) ?? true))
      )
    },
    view(run: Position): ModifierView | undefined {
      const value = get(run)
      if (value !== undefined && rules.view) return { id, group: 'temporary', ...rules.view(value, run.wins) }
    },
    status(run: Position) {
      const value = get(run)
      if (value !== undefined) return rules.status?.(value, run.wins)
    },
  }
}

export function timedModifier<K extends string>(
  id: K,
  options: {
    name: string
    detail: string
    duration: number
    stackLimit?: number
    clock: 'battle' | 'victory'
    contribute: (b: Benefits) => void
    audit?: Rules<number, []>['audit']
  },
) {
  const { name, detail, duration, stackLimit, clock, contribute, audit } = options
  const limit = stackLimit ?? duration
  if (!Number.isSafeInteger(duration) || duration < 1 || !Number.isSafeInteger(limit) || limit < duration)
    throw Error('Invalid duration: ' + id)
  const effect = defineModifier(id, z.int().positive().max(limit), {
    // A retired duration must not strand a save or grant a fresh timer.
    read: z
      .int()
      .nonnegative()
      .transform(n => (n === 0 ? undefined : Math.min(n, limit))),
    acquire: (current = 0) => (stackLimit ? Math.min(limit, current + duration) : duration),
    battle: (remaining, result) =>
      clock === 'victory' && result !== 'victory' ? remaining : remaining > 1 ? remaining - 1 : undefined,
    contribute,
    audit,
    view: remaining => ({ icon: id, name, detail, remaining }),
  })
  return {
    ...effect,
    name,
    detail,
    duration,
    full: (run: Parameters<typeof effect.get>[0]) => effect.get(run) === limit,
  }
}
