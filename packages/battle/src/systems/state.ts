import { Signal } from '../engine/reactiveValue'

export interface StateValues {
  number: number
  boolean: boolean
  string: string
}
export interface StateDefinition<K extends keyof StateValues = keyof StateValues> {
  /** Package-qualified identity, normally supplied by the module factory's id(). */
  readonly id: string
  readonly type: K
  readonly default: StateValues[K]
}
const definitions = new WeakSet<object>()
const validId = (id: unknown): id is string =>
  typeof id === 'string' && id.length <= 200 && /^[A-Za-z0-9@_./-]+:[A-Za-z0-9_./-]+$/.test(id)
export function validValue(type: keyof StateValues, value: unknown): value is StateValues[keyof StateValues] {
  return (
    typeof value === type &&
    (type !== 'number' || Number.isFinite(value)) &&
    (type !== 'string' || (value as string).length <= 16_384)
  )
}
export function assertDefinition(value: StateDefinition): void {
  if (
    !value ||
    !validId(value.id) ||
    !['number', 'boolean', 'string'].includes(value.type) ||
    !validValue(value.type, value.default)
  )
    throw new Error('Invalid state definition or ID')
}
export function defineState<K extends keyof StateValues>(input: StateDefinition<K>): StateDefinition<K> {
  assertDefinition(input)
  const definition = Object.freeze({ id: input.id, type: input.type, default: input.default })
  definitions.add(definition)
  return definition
}

export function isStateDefinition(definition: StateDefinition): boolean {
  return definitions.has(definition)
}

type Scalar = StateValues[keyof StateValues]
export type StateEntry = StateDefinition & { readonly value: Scalar }

export class EntityState {
  private readonly entries = new Map<string, { definition: StateDefinition; value: Signal<Scalar> }>()

  private field(definition: StateDefinition) {
    if (!isStateDefinition(definition)) throw new Error('Expected state definition')
    const existing = this.entries.get(definition.id)
    if (existing) {
      if (existing.definition.type !== definition.type || existing.definition.default !== definition.default)
        throw new Error(`Conflicting state definition: ${definition.id}`)
      return existing.value
    }
    const value = new Signal(definition.default)
    this.entries.set(definition.id, { definition, value })
    return value
  }

  get<K extends keyof StateValues>(definition: StateDefinition<K>): StateValues[K] {
    return this.field(definition).value as StateValues[K]
  }

  set<K extends keyof StateValues>(definition: StateDefinition<K>, value: NoInfer<StateValues[K]>): void {
    if (!validValue(definition.type, value)) throw new Error(`Invalid state value: ${definition.id}`)
    this.field(definition).next(value)
  }

  snapshot(): StateEntry[] {
    return Array.from(this.entries.values(), ({ definition, value }) => ({ ...definition, value: value.value }))
  }

  static restore(snapshot: unknown): EntityState {
    if (!Array.isArray(snapshot)) throw new Error('Invalid state snapshot')
    const state = new EntityState()
    for (const entry of snapshot) {
      const definition = defineState(entry)
      if (state.entries.has(definition.id)) throw new Error(`Duplicate state entry: ${definition.id}`)
      state.set(definition, entry.value)
    }
    return state
  }
}
