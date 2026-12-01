import { z } from 'zod'

/** Reconstruct validators so checks close over our copies of their Zod definitions. */
export function snapshotParameterSchema<S extends z.ZodType>(schema: S): S {
  const copies = new WeakMap<object, object>()
  const copy = (value: unknown): unknown => {
    if (!value || typeof value !== 'object') return value
    const existing = copies.get(value)
    if (existing) return existing
    if (value instanceof z.core.$ZodType || value instanceof z.core.$ZodCheck) {
      const { def, constr } = value._zod as {
        def: { type?: string; shape?: unknown }
        constr: new (def: object) => object
      }
      const definition = copy(def) as object
      // Zod supplies object shapes through a lazy accessor that closes over the input shape.
      if (def.type === 'object')
        Object.defineProperty(definition, 'shape', { value: copy(def.shape), enumerable: true })
      const result = new constr(definition)
      copies.set(value, result)
      return result
    }
    if (value instanceof RegExp) {
      const result = new RegExp(value.source, value.flags)
      copies.set(value, result)
      return result
    }
    const prototype = Object.getPrototypeOf(value)
    if (Array.isArray(value) || prototype === Object.prototype || prototype === null) {
      const result: object = Array.isArray(value) ? [] : Object.create(prototype)
      copies.set(value, result)
      for (const key of Reflect.ownKeys(value)) {
        const field = Object.getOwnPropertyDescriptor(value, key)!
        if ('value' in field) field.value = copy(field.value)
        Object.defineProperty(result, key, field)
      }
      return result
    }
    return value
  }
  return copy(schema) as S
}
