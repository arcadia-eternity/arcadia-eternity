import { z } from 'zod'

type Pass = 'default' | 'clean' | 'convert'

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function clone(value: unknown): unknown {
  // Proxies are common in callers and cannot be passed through structuredClone.
  if (Array.isArray(value)) return value.map(clone)
  if (value instanceof Map) return new Map([...value].map(([key, item]) => [clone(key), clone(item)]))
  if (value instanceof Set) return new Set([...value].map(clone))
  if (value instanceof Date || ArrayBuffer.isView(value)) return structuredClone(value)
  if (isObject(value))
    return Object.fromEntries(Reflect.ownKeys(value).map(key => [key, clone(Reflect.get(value, key))]))
  return value
}

function toBoolean(value: unknown): unknown {
  const normalized = typeof value === 'string' ? value.toLowerCase() : value
  if (normalized === 'true' || normalized === '1' || normalized === 1 || normalized === 1n) return true
  if (normalized === 'false' || normalized === '0' || normalized === '-0' || normalized === 0 || normalized === 0n) {
    return false
  }
  return value
}

function toNumber(value: unknown, integer = false): unknown {
  if (typeof value === 'string' && !Number.isNaN(Number(value)) && !Number.isNaN(parseFloat(value))) {
    return integer ? parseInt(value) : parseFloat(value)
  }
  if (typeof value === 'number') return integer ? Math.trunc(value) : value
  const boolean = toBoolean(value)
  return typeof boolean === 'boolean' ? Number(boolean) : value
}

function toString(value: unknown): unknown {
  if (typeof value === 'symbol') return value.description ?? value
  return typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint' ? String(value) : value
}

function visitUnion(schema: z.ZodUnion, value: unknown, pass: Pass): unknown {
  const options = schema.options
  if (pass === 'clean' || pass === 'convert') {
    const match = options.find(option => z.core.safeEncode(option, value).success)
    if (match) return pass === 'clean' ? visit(match, value, pass) : value
    if (pass === 'clean') return value
  }
  for (const option of options) {
    const candidate = visit(option, value, pass)
    if (z.core.safeEncode(option, candidate).success) return candidate
  }
  return value
}

function visit(schema: z.core.$ZodType, value: unknown, pass: Pass): unknown {
  if (schema instanceof z.ZodDefault) {
    if (pass === 'default') {
      const fallback = clone(schema.def.defaultValue)
      if (value === undefined) value = fallback
      else if (typeof value === 'object' && value !== null && typeof fallback === 'object' && fallback !== null) {
        // Merge positions in a supplied tuple while retaining defaults for missing positions.
        value = Object.defineProperties(fallback, Object.getOwnPropertyDescriptors({ ...value }))
      }
    }
    return visit(schema.unwrap(), value, pass)
  }
  if (schema instanceof z.ZodOptional || schema instanceof z.ZodNullable) {
    if (pass === 'convert' && schema instanceof z.ZodOptional && value === undefined) return value
    return visit(schema.unwrap(), value, pass)
  }
  if (schema instanceof z.ZodObject && isObject(value)) {
    const fields = Object.entries<z.core.$ZodType>(schema.shape).flatMap(([key, field]) => {
      const present = Object.hasOwn(value, key)
      if (!present && pass !== 'default') return []
      const parsed = visit(field, present ? value[key] : undefined, pass)
      return present || parsed !== undefined ? [[key, parsed] as const] : []
    })
    const known = Object.fromEntries(fields)
    return pass === 'clean' ? known : { ...value, ...known }
  }
  if (schema instanceof z.ZodRecord && isObject(value)) {
    if (value instanceof Date || value instanceof Uint8Array) return value
    if (pass === 'default' && !(schema.valueType instanceof z.ZodDefault)) return value
    const entries = Object.entries(value)
    const known = pass === 'clean' ? entries.filter(([key]) => z.core.safeParse(schema.keyType, key).success) : entries
    return Object.fromEntries(known.map(([key, item]) => [key, visit(schema.valueType, item, pass)]))
  }
  if (schema instanceof z.ZodArray) {
    const items = Array.isArray(value) ? value : pass === 'convert' ? [value] : undefined
    return items?.map(item => visit(schema.element, item, pass)) ?? value
  }
  if (schema instanceof z.ZodTuple && Array.isArray(value)) {
    const fields = schema.def.items
    const items = pass === 'clean' && !schema.def.rest ? value.slice(0, fields.length) : value.slice()
    const length = pass === 'default' ? Math.max(items.length, fields.length) : items.length
    for (let index = 0; index < length; index++) {
      const field = fields[index] ?? schema.def.rest
      if (field) items[index] = visit(field, items[index], pass)
    }
    return items
  }
  if (schema instanceof z.ZodUnion) return visitUnion(schema, value, pass)
  if (pass !== 'convert') return value

  if (schema instanceof z.ZodBoolean) return toBoolean(value)
  if (schema instanceof z.ZodNumber) return toNumber(value, schema.isInt || schema.meta()?.type === 'integer')
  if (schema instanceof z.ZodString) return toString(value)
  if (schema instanceof z.ZodNull && typeof value === 'string' && value.toLowerCase() === 'null') return null
  if (schema instanceof z.ZodEnum || schema instanceof z.ZodLiteral) {
    if (schema.safeParse(value).success) return value
    const values = schema instanceof z.ZodEnum ? schema.options : schema.values
    for (const target of values) {
      const converted =
        typeof target === 'string'
          ? toString(value)
          : typeof target === 'number'
            ? toNumber(value)
            : typeof target === 'boolean'
              ? toBoolean(value)
              : value
      if (converted === target) return converted
    }
  }
  return value
}

/** Apply the historical content parser's defaults, cleanup and coercion before Zod validates. */
export function normalizeForParsing(schema: z.ZodType, input: unknown): unknown {
  const defaulted = visit(schema, clone(input), 'default')
  const cleaned = visit(schema, defaulted, 'clean')
  return visit(schema, cleaned, 'convert')
}
