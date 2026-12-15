import { z } from 'zod'

export type ParameterScalar = number | string | boolean

export type ScalarParameterConstraint =
  | {
      readonly kind: 'number'
      readonly integer?: boolean
      readonly minimum?: number
      readonly maximum?: number
      readonly exclusiveMinimum?: number
      readonly exclusiveMaximum?: number
      readonly multipleOf?: number
    }
  | {
      readonly kind: 'string'
      readonly minLength?: number
      readonly maxLength?: number
      readonly startsWith?: string
      readonly endsWith?: string
      readonly includes?: string
    }
  | { readonly kind: 'boolean' }
  | { readonly kind: 'literal'; readonly value: ParameterScalar }
  | { readonly kind: 'enum'; readonly values: readonly [ParameterScalar, ...ParameterScalar[]] }
  | {
      readonly kind: 'union'
      readonly options: readonly [ScalarParameterConstraint, ScalarParameterConstraint, ...ScalarParameterConstraint[]]
    }
  | {
      readonly kind: 'intersection'
      readonly left: ScalarParameterConstraint
      readonly right: ScalarParameterConstraint
    }

/** Defaults are declared on the complete schema, after any union or intersection. */
export type ScalarParameterSchemaSpec = ScalarParameterConstraint & { readonly default?: ParameterScalar }

type ConstraintValue<S extends ScalarParameterConstraint> = ScalarParameterConstraint extends S
  ? ParameterScalar
  : S extends { readonly kind: 'number' }
    ? number
    : S extends { readonly kind: 'string' }
      ? string
      : S extends { readonly kind: 'boolean' }
        ? boolean
        : S extends { readonly kind: 'literal'; readonly value: infer T extends ParameterScalar }
          ? T
          : S extends { readonly kind: 'enum'; readonly values: readonly (infer T extends ParameterScalar)[] }
            ? T
            : S extends {
                  readonly kind: 'union'
                  readonly options: readonly (infer T extends ScalarParameterConstraint)[]
                }
              ? ConstraintValue<T>
              : S extends {
                    readonly kind: 'intersection'
                    readonly left: infer L extends ScalarParameterConstraint
                    readonly right: infer R extends ScalarParameterConstraint
                  }
                ? ConstraintValue<L> & ConstraintValue<R>
                : never

declare const scalarParameterSchemaValue: unique symbol
/** Opaque schema handle shared by native and sandboxed effect authors. */
export interface ScalarParameterSchema<T extends ParameterScalar = ParameterScalar> {
  readonly [scalarParameterSchemaValue]: T
}

const validators = new WeakMap<ScalarParameterSchema, z.ZodType<ParameterScalar>>()
const numberBounds = new WeakMap<ScalarParameterSchema, Extract<ScalarParameterConstraint, { kind: 'number' }>>()

export function scalarNumberBounds(schema: ScalarParameterSchema) {
  return numberBounds.get(schema)
}

export function scalarParameterValidator(schema: ScalarParameterSchema): z.ZodType<ParameterScalar> | undefined {
  return validators.get(schema)
}

const scalar = z.union([z.number(), z.string(), z.boolean()])
const length = z.int().nonnegative().optional()
const constraints = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('number'),
    integer: z.boolean().optional(),
    minimum: z.number().optional(),
    maximum: z.number().optional(),
    exclusiveMinimum: z.number().optional(),
    exclusiveMaximum: z.number().optional(),
    multipleOf: z.number().positive().optional(),
  }),
  z.strictObject({
    kind: z.literal('string'),
    minLength: length,
    maxLength: length,
    startsWith: z.string().optional(),
    endsWith: z.string().optional(),
    includes: z.string().optional(),
  }),
  z.strictObject({ kind: z.literal('boolean') }),
  z.strictObject({ kind: z.literal('literal'), value: scalar }),
  z.strictObject({ kind: z.literal('enum'), values: z.array(scalar).min(1) }),
  z.strictObject({ kind: z.literal('union'), options: z.array(z.unknown()).min(2) }),
  z.strictObject({ kind: z.literal('intersection'), left: z.unknown(), right: z.unknown() }),
])

/** Admit bounded data before passing any of it to the validator compiler. */
function copySchemaData(input: unknown): unknown {
  let nodes = 0
  let characters = 0
  const countText = (value: string): void => {
    characters += value.length
    if (characters > 65536) throw new Error('Scalar parameter schema exceeds text limit')
  }
  const visit = (value: unknown, depth: number): unknown => {
    if (++nodes > 256 || depth > 16) throw new Error('Scalar parameter schema exceeds size or depth limit')
    if (typeof value === 'string') {
      countText(value)
      return value
    }
    if (value === undefined || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value)))
      return value
    if (!value || typeof value !== 'object') throw new Error('Scalar parameter schema requires plain data')
    const array = Array.isArray(value)
    const prototype = Object.getPrototypeOf(value)
    if (array ? prototype !== Array.prototype : prototype !== Object.prototype && prototype !== null)
      throw new Error('Scalar parameter schema requires plain data')
    const keys = Reflect.ownKeys(value)
    if (keys.length > 256) throw new Error('Scalar parameter schema exceeds size or depth limit')
    const copy: Record<string, unknown> | unknown[] = array ? [] : Object.create(null)
    for (const key of keys) {
      if (array && key === 'length') continue
      if (typeof key !== 'string' || key === '__proto__' || (array && !/^(0|[1-9]\d*)$/.test(key)))
        throw new Error('Scalar parameter schema requires plain data')
      countText(key)
      const field = Object.getOwnPropertyDescriptor(value, key)
      if (!field?.enumerable || !('value' in field)) throw new Error('Scalar parameter schema requires plain data')
      Object.defineProperty(copy, key, { value: visit(field.value, depth + 1), enumerable: true })
    }
    if (Array.isArray(copy) && keys.length !== copy.length + 1)
      throw new Error('Scalar parameter schema requires dense arrays')
    return copy
  }
  return visit(input, 0)
}

function compileConstraint(input: unknown): z.ZodType<ParameterScalar> {
  const result = constraints.safeParse(input)
  if (!result.success) throw new Error('Invalid scalar parameter schema', { cause: result.error })
  const spec = result.data
  switch (spec.kind) {
    case 'number': {
      let schema = z.number()
      if (spec.minimum !== undefined) schema = schema.min(spec.minimum)
      if (spec.maximum !== undefined) schema = schema.max(spec.maximum)
      if (spec.exclusiveMinimum !== undefined) schema = schema.gt(spec.exclusiveMinimum)
      if (spec.exclusiveMaximum !== undefined) schema = schema.lt(spec.exclusiveMaximum)
      if (spec.multipleOf !== undefined) schema = schema.multipleOf(spec.multipleOf)
      if (spec.integer) schema = schema.refine(Number.isInteger)
      return schema
    }
    case 'string': {
      let schema = z.string()
      if (spec.minLength !== undefined) schema = schema.min(spec.minLength)
      if (spec.maxLength !== undefined) schema = schema.max(spec.maxLength)
      if (spec.startsWith !== undefined) schema = schema.startsWith(spec.startsWith)
      if (spec.endsWith !== undefined) schema = schema.endsWith(spec.endsWith)
      if (spec.includes !== undefined) schema = schema.includes(spec.includes)
      return schema
    }
    case 'boolean':
      return z.boolean()
    case 'literal':
      return z.literal(spec.value)
    case 'enum':
      return z.literal(spec.values)
    case 'union':
      return z.union(spec.options.map(compileConstraint))
    case 'intersection':
      return z.intersection(compileConstraint(spec.left), compileConstraint(spec.right))
  }
}

/** Compile data-only constraints. Host matching uses literal string checks with predictable cost. */
export function scalarParameterSchema<const S extends ScalarParameterSchemaSpec>(
  spec: S & { readonly default?: NoInfer<ConstraintValue<S>> },
): ScalarParameterSchema<ConstraintValue<S>> {
  const data = copySchemaData(spec)
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid scalar parameter schema')
  const { default: initial, ...constraint } = data as ScalarParameterSchemaSpec
  let validator = compileConstraint(constraint)
  if (initial !== undefined) {
    if (!validator.safeParse(initial).success) throw new Error('Invalid scalar parameter default')
    validator = validator.prefault(initial)
  }
  const schema = Object.freeze(Object.create(null)) as ScalarParameterSchema<ConstraintValue<S>>
  validators.set(schema, validator)
  if (constraint.kind === 'number') numberBounds.set(schema, Object.freeze(constraint))
  return schema
}
