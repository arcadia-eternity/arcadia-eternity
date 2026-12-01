import { z } from 'zod'
import { normalizeForParsing } from './parseInput'

function isInteger(schema: z.core.$ZodType | undefined): boolean {
  return schema instanceof z.ZodNumber && (schema.isInt || schema.meta()?.type === 'integer')
}

function formatIssue(issue: z.core.$ZodRawIssue): string | undefined {
  switch (issue.code) {
    case 'invalid_type':
      if (issue.expected === 'int' || isInteger(issue.schema)) return 'Expected integer'
      return `Expected ${issue.expected === 'record' ? 'object' : issue.expected}`
    case 'invalid_union':
      return 'Expected union value'
    case 'invalid_value': {
      const [value] = issue.values
      if (!(issue.inst instanceof z.ZodLiteral) || issue.values.length !== 1) return 'Expected union value'
      return `Expected ${typeof value === 'string' ? `'${value}'` : String(value)}`
    }
    case 'invalid_format':
      if (issue.format === 'regex') return `Expected string to match '${issue.pattern?.slice(1, -1)}'`
      break
    case 'too_big':
    case 'too_small': {
      if (issue.inst instanceof z.ZodTuple) return `Expected tuple to have ${issue.inst.def.items.length} elements`
      const minimum = issue.code === 'too_small'
      const limit = minimum ? issue.minimum : issue.maximum
      const comparison = minimum ? 'greater' : 'less'
      const equality = issue.inclusive ? ' or equal' : ''
      if (issue.origin === 'string') return `Expected string length ${comparison}${equality} to ${limit}`
      if (issue.origin === 'array') return `Expected array length to be ${comparison}${equality} to ${limit}`
      if (issue.origin === 'number' || issue.origin === 'int') {
        const kind = isInteger(issue.schema) ? 'integer' : 'number'
        return `Expected ${kind} to be ${comparison}${equality} ${issue.inclusive ? 'to' : 'than'} ${limit}`
      }
      break
    }
  }
}

function pointer(path: readonly PropertyKey[]): string {
  return path.map(key => `/${String(key).replaceAll('~', '~0').replaceAll('/', '~1')}`).join('')
}

function issueLocation(schema: z.core.$ZodType, path: readonly PropertyKey[]) {
  let current: z.core.$ZodType | undefined = schema
  let depth = 0
  while (current) {
    if (current instanceof z.ZodOptional || current instanceof z.ZodNullable || current instanceof z.ZodDefault) {
      current = current.unwrap()
      continue
    }
    if (current instanceof z.ZodUnion || depth === path.length) break
    const key = path[depth++]
    if (current instanceof z.ZodObject) current = Reflect.get(current.shape, key)
    else if (current instanceof z.ZodRecord) current = current.valueType
    else if (current instanceof z.ZodArray) current = current.element
    else if (current instanceof z.ZodTuple) current = current.def.items[Number(key)] ?? current.def.rest ?? undefined
    else break
  }
  return { schema: current, path: path.slice(0, depth) }
}

function missingProperties(schema: z.ZodType, input: unknown, issues: readonly z.core.$ZodIssue[]) {
  const byParent = new Map<string, string[]>()
  for (const issue of issues) {
    const key = issue.path.at(-1)
    if (key === undefined) continue
    const parentPath = issue.path.slice(0, -1)
    if (!(issueLocation(schema, parentPath).schema instanceof z.ZodObject)) continue
    const parent = parentPath.reduce<unknown>(
      (value, property) => (typeof value === 'object' && value !== null ? Reflect.get(value, property) : undefined),
      input,
    )
    if (typeof parent !== 'object' || parent === null || Object.hasOwn(parent, key)) continue
    const parentPointer = pointer(parentPath)
    const messages = byParent.get(parentPointer) ?? []
    messages.push(`${pointer(issue.path)}: Expected required property`)
    byParent.set(parentPointer, messages)
  }
  return byParent
}

export function parseWithErrors<T extends z.ZodType>(schema: T, data: unknown): z.output<T> {
  const input = normalizeForParsing(schema, data)
  const result = schema.safeParse(input, { error: formatIssue })
  if (result.success) return result.data

  const missing = missingProperties(schema, input, result.error.issues)
  const errors = new Set<string>()
  for (const issue of result.error.issues) {
    for (let depth = 0; depth < issue.path.length; depth++) {
      const parent = pointer(issue.path.slice(0, depth))
      for (const message of missing.get(parent) ?? []) errors.add(message)
      missing.delete(parent)
    }
    // Zod can report a single union branch's issues directly. Keep the public error at the union path.
    const location = issueLocation(schema, issue.path)
    if (location.schema instanceof z.ZodUnion) {
      errors.add(`${pointer(location.path)}: Expected union value`)
      continue
    }
    if (issue.code === 'unrecognized_keys') {
      for (const key of issue.keys) errors.add(`${pointer([...issue.path, key])}: Unexpected property`)
      continue
    }
    errors.add(`${pointer(issue.path)}: ${issue.message}`)
  }
  throw new Error(`Validation failed: ${[...errors].join('; ')}`)
}

export function StringEnum<T extends string>(values: readonly T[]) {
  return z.enum(values)
}

export function NativeEnum<T extends Record<string, string | number>>(enumObj: T) {
  const strings = Object.values(enumObj).filter(value => typeof value === 'string')
  // Numeric TypeScript enums expose their reverse names through Object.values.
  const values: (string | number)[] = strings.length ? strings : Object.values(enumObj)
  return z.literal(values, { error: 'Expected union value' })
}
