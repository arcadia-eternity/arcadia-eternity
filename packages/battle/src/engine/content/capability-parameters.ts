import { z } from 'zod'
import type { ConfigModifierType } from '../config'
import { parameterTypeIncludes, validateParameterContract } from './parameters'

export interface PublicParameterSlot {
  readonly effectiveSchema: z.ZodType
  readonly operations: readonly ConfigModifierType[]
  readonly tags?: readonly string[]
}
interface PublicParameterGroup {
  readonly fields: PublicParameterBindings
}
export type PublicParameterBindings = Readonly<Record<string, PublicParameterSlot | PublicParameterGroup>>
export type ParameterBindingsFor<S extends z.ZodObject> = {
  readonly [K in keyof S['shape']]?: S['shape'][K] extends z.ZodObject
    ? { readonly fields: ParameterBindingsFor<S['shape'][K]> }
    : PublicParameterSlot
}
export function validateParameterSlots(schema: z.ZodObject, slots: PublicParameterBindings): void {
  let nodes = 0
  const visit = (object: z.ZodObject, bindings: PublicParameterBindings, depth: number) => {
    if (depth > 8) throw new Error('Public parameter binding depth exceeded')
    for (const [field, slot] of Object.entries(bindings)) {
      if (++nodes > 128) throw new Error('Public parameter binding count exceeded')
      if (!Object.hasOwn(object.shape, field)) throw new Error(`Unknown public parameter slot: ${field}`)
      const property = object.shape[field]
      if ('fields' in slot) {
        if (!(property instanceof z.ZodObject)) throw new Error(`Nested parameter slots require an object: ${field}`)
        visit(property, slot.fields, depth + 1)
        continue
      }
      validateParameterContract(property, slot.effectiveSchema, slot.operations)
      if (!parameterTypeIncludes(property, slot.effectiveSchema))
        throw new Error(`Effective parameter type widens capability argument: ${field}`)
    }
  }
  visit(schema, slots, 1)
}
