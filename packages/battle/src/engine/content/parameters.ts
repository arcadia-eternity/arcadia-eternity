import { z } from 'zod'
import { ConfigSystem, ConfigModifier, ConfigModifierType, type ScopeObject } from '../config'

import { freezeContent } from './immutable'
import { snapshotParameterSchema } from './parameter-schema-snapshot'
import {
  scalarParameterSchema,
  scalarParameterValidator,
  type ScalarParameterSchema,
  type ParameterScalar,
} from './scalar-parameter-schema'

type Scalar = ParameterScalar
type ParameterSchema = z.ZodType | ScalarParameterSchema
type ParameterValue<S extends ParameterSchema> = S extends z.ZodType
  ? z.output<S>
  : S extends ScalarParameterSchema<infer T>
    ? T
    : never

function parameterValidator(schema: ParameterSchema): z.ZodType {
  const validator = scalarParameterValidator(schema as ScalarParameterSchema)
  if (validator) return validator
  if (schema instanceof z.ZodType) return schema
  throw new Error('Expected a parameter schema')
}

export function parameterDefault(schema: ParameterSchema): unknown {
  const result = z.safeParse(parameterValidator(schema), undefined)
  return result.success ? result.data : undefined
}
function assertJson(value: unknown, ancestors = new Set<object>()): void {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return
  if (typeof value === 'number' && Number.isFinite(value)) return
  if (!value || typeof value !== 'object' || ancestors.has(value))
    throw new Error('Parameters must be finite JSON data')
  if (
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) !== Object.prototype &&
    Object.getPrototypeOf(value) !== null
  )
    throw new Error('Parameters must be plain JSON data')
  ancestors.add(value)
  for (const key of Object.keys(value)) {
    if (key === '__proto__') throw new Error('Invalid parameter name')
    assertJson(Reflect.get(value, key), ancestors)
  }
  ancestors.delete(value)
}

function schemaDefinition(schema: z.core.$ZodType) {
  const def = (schema as z.core.$ZodTypes)._zod.def
  if (('coerce' in def && def.coerce) || def.checks?.some(check => check._zod.def.check === 'overwrite'))
    throw new Error('Parameter schemas must not coerce values')
  return def
}

function assertClosedObjects(schema: z.ZodObject): boolean {
  const visited = new WeakSet<z.core.$ZodType>()
  let usesOutputDefaults = false
  const visit = (node: z.core.$ZodType): void => {
    if (visited.has(node)) return
    visited.add(node)
    const def = schemaDefinition(node)
    switch (def.type) {
      case 'object':
        if (!def.catchall || schemaDefinition(def.catchall).type !== 'never')
          throw new Error('Parameter object schemas must reject unknown fields')
        Object.values(def.shape).forEach(visit)
        break
      case 'array':
        visit(def.element)
        break
      case 'tuple':
        def.items.forEach(visit)
        if (def.rest) visit(def.rest)
        break
      case 'union':
        def.options.forEach(visit)
        break
      case 'intersection':
        visit(def.left)
        visit(def.right)
        break
      case 'record':
        visit(def.keyType)
        visit(def.valueType)
        break
      case 'optional':
      case 'nullable':
      case 'nonoptional':
      case 'prefault':
      case 'readonly':
        visit(def.innerType)
        break
      case 'default':
        usesOutputDefaults = true
        visit(def.innerType)
        break
      case 'string':
      case 'number':
      case 'boolean':
      case 'literal':
      case 'enum':
      case 'null':
      case 'never':
        break
      default:
        throw new Error('Unsupported parameter schema')
    }
  }
  visit(schema)
  return usesOutputDefaults
}

/** One schema controls defaults, validation, editor metadata and the inferred TS shape. */
export function normalizeParams<S extends z.ZodObject>(schema: S, input: unknown): Readonly<z.output<S>> {
  const usesOutputDefaults = assertClosedObjects(schema)
  assertJson(input)
  const result = z.safeParse(schema, input)
  if (!result.success) throw new Error('Invalid content parameters', { cause: result.error })
  assertJson(result.data)
  if (usesOutputDefaults) {
    // Zod output defaults skip the inner schema, so validate the materialized values as well.
    const output = z.safeEncode(schema, result.data)
    if (!output.success) throw new Error('Invalid content parameters', { cause: output.error })
    return freezeContent(structuredClone(result.data))
  }
  return freezeContent(result.data)
}

export function parameterAddress(effectId: string, nodeId: string, parameterId: string): string {
  if (![effectId, nodeId, parameterId].every(part => typeof part === 'string' && part.length > 0))
    throw new Error('Parameter address needs effect, node and parameter identities')
  return `ae:param:${JSON.stringify([effectId, nodeId, parameterId])}`
}
export interface ParameterDefinition<
  S extends ParameterSchema = ParameterSchema,
  E extends ParameterSchema = ParameterSchema,
> {
  readonly address: string
  readonly schema: S
  readonly effectiveSchema: E
  readonly value: ParameterValue<S>
  readonly operations: readonly ConfigModifierType[]
  readonly aliases: readonly string[]
  readonly tags: readonly string[]
  readonly markId?: string
}
export type NumericBounds = { readonly minimum?: number; readonly maximum?: number; readonly integer?: boolean }
const parameterValidators = new WeakMap<
  object,
  { schema: z.ZodType; effectiveSchema: z.ZodType; bounds?: NumericBounds }
>()

export function setParameterBounds(definition: ParameterDefinition, bounds: NumericBounds) {
  parameterValidators.get(definition)!.bounds = bounds
}
type ScalarKind = 'number' | 'string' | 'boolean'
type ScalarDomain = { readonly kind: ScalarKind; readonly value?: Scalar }

function covers(domain: ScalarDomain, member: ScalarDomain): boolean {
  return domain.kind === member.kind && (domain.value === undefined || domain.value === member.value)
}

function scalarDomain(schema: z.core.$ZodType): readonly ScalarDomain[] {
  const def = schemaDefinition(schema)
  switch (def.type) {
    case 'number':
    case 'string':
    case 'boolean':
      return [{ kind: def.type }]
    case 'literal':
    case 'enum': {
      const values = def.type === 'literal' ? def.values : (schema._zod.values ?? [])
      return Array.from(values, value => {
        if (!isParameterScalar(value)) throw new Error('Public battle parameters require scalar schemas')
        return { kind: typeof value as ScalarKind, value }
      })
    }
    case 'prefault':
    case 'default':
      return scalarDomain(def.innerType)
    case 'union':
      return def.options.flatMap(scalarDomain)
    case 'intersection': {
      const left = scalarDomain(def.left)
      const right = scalarDomain(def.right)
      return [...left.filter(a => right.some(b => covers(b, a))), ...right.filter(b => left.some(a => covers(a, b)))]
    }
    default:
      throw new Error('Public battle parameters require scalar schemas')
  }
}

export function parameterTypeIncludes(schema: ParameterSchema, effectiveSchema: ParameterSchema): boolean {
  const domain = scalarDomain(parameterValidator(schema))
  return scalarDomain(parameterValidator(effectiveSchema)).every(member =>
    domain.some(candidate => covers(candidate, member)),
  )
}
export function isParameterScalar(value: unknown): value is Scalar {
  return (
    typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))
  )
}
export function acceptsParameterValue(schema: ParameterSchema, value: unknown): boolean {
  const result = z.safeParse(parameterValidator(schema), value)
  return result.success && Object.is(result.data, value)
}
/** A finite operation-domain check, not schema subtyping or range inference. */
function supportsOperation(domain: readonly ScalarDomain[], operation: ConfigModifierType): boolean {
  if (operation === ConfigModifierType.override) return true
  if (operation === ConfigModifierType.delta || operation === ConfigModifierType.percent)
    return domain.every(member => member.kind === 'number')
  if (operation === ConfigModifierType.append || operation === ConfigModifierType.prepend)
    return domain.every(member => member.kind === 'string')
  return false
}
export function validateParameterContract(
  schema: ParameterSchema,
  effectiveSchema: ParameterSchema,
  operations: readonly ConfigModifierType[],
): void {
  scalarDomain(parameterValidator(schema))
  const domain = scalarDomain(parameterValidator(effectiveSchema))
  for (const operation of operations)
    if (!supportsOperation(domain, operation)) throw new Error(`Incompatible parameter operation: ${operation}`)
}
/** Construct an opaque numeric parameter schema. */
export function numberParameterSchema(defaultValue?: number): ScalarParameterSchema<number> {
  if (defaultValue !== undefined && !Number.isFinite(defaultValue))
    throw new Error('Expected a finite numeric parameter default')
  return scalarParameterSchema({ kind: 'number', default: defaultValue })
}
export function defineParameter<S extends ParameterSchema, E extends ParameterSchema>(input: {
  address: string
  schema: S
  effectiveSchema: E
  value?: NoInfer<ParameterValue<S>>
  operations: readonly ConfigModifierType[]
  aliases?: readonly string[]
  tags?: readonly string[]
  markId?: string
}): ParameterDefinition<S, E> {
  if (!input.address) throw new Error('Missing parameter address')
  if (input.markId !== undefined && (typeof input.markId !== 'string' || !input.markId.trim()))
    throw new Error('Expected a parameter mark ID')
  const validators = parameterValidators.get(input) ?? {
    schema: snapshotParameterSchema(parameterValidator(input.schema)),
    effectiveSchema: snapshotParameterSchema(parameterValidator(input.effectiveSchema)),
  }
  validateParameterContract(validators.schema, validators.effectiveSchema, input.operations)
  const value = input.value === undefined ? parameterDefault(validators.schema) : input.value
  if (
    !isParameterScalar(value) ||
    !acceptsParameterValue(validators.schema, value) ||
    !acceptsParameterValue(validators.effectiveSchema, value)
  )
    throw new Error(`Invalid base parameter: ${input.address}`)
  const definition = Object.freeze({
    ...input,
    value: value as ParameterValue<S>,
    operations: Object.freeze([...input.operations]),
    aliases: Object.freeze([...(input.aliases ?? [])]),
    tags: Object.freeze([...(input.tags ?? [])]),
  })
  parameterValidators.set(definition, validators)
  return definition
}

/** Immutable content-side addresses. Values and modifiers live in the existing per-battle ConfigSystem. */
export class ParameterCatalog {
  private readonly definitions = new Map<string, ParameterDefinition>()
  private readonly aliases = new Map<string, string>()
  private readonly references = new WeakMap<ParameterDefinition, ParameterDefinition>()
  constructor(definitions: readonly ParameterDefinition[]) {
    for (const definition of definitions) {
      if (this.definitions.has(definition.address))
        throw new Error(`Duplicate parameter address: ${definition.address}`)
      const copy = defineParameter(definition)
      this.definitions.set(copy.address, copy)
      this.references.set(definition, copy)
    }
    for (const definition of this.definitions.values())
      for (const alias of definition.aliases) {
        if (!alias || this.definitions.has(alias) || this.aliases.has(alias))
          throw new Error(`Ambiguous parameter alias: ${alias}`)
        this.aliases.set(alias, definition.address)
      }
  }
  private resolve(reference: string | ParameterDefinition): ParameterDefinition {
    const key = typeof reference === 'string' ? reference : reference.address
    const definition =
      typeof reference === 'string'
        ? this.definitions.get(this.aliases.get(key) ?? key)
        : this.references.get(reference)
    if (!definition) throw new Error(`Unknown parameter: ${key}`)
    return definition
  }
  /** Resolve a trusted content reference without installing or reading battle state. */
  addressOf(reference: string): string {
    return this.resolve(reference).address
  }
  install(config: ConfigSystem): void {
    if (config.isDisposed) throw new Error('Cannot install parameters into disposed config')
    // Check the whole candidate before mutating any existing battle configuration.
    for (const definition of this.definitions.values())
      if (config.hasRegisteredConfig(definition.address))
        throw new Error(`Parameter already registered: ${definition.address}`)
    for (const definition of this.definitions.values())
      config.registerTaggedConfig(
        definition.address,
        definition.value as Scalar,
        [...definition.tags],
        definition.markId,
        definition.operations,
      )
  }
  read<S extends ParameterSchema, E extends ParameterSchema>(
    config: ConfigSystem,
    reference: ParameterDefinition<S, E>,
    scope?: ScopeObject,
  ): ParameterValue<E>
  read(config: ConfigSystem, reference: string, scope?: ScopeObject): Scalar
  read(config: ConfigSystem, reference: string | ParameterDefinition, scope?: ScopeObject): Scalar {
    const definition = this.resolve(reference)
    let value = config.get(definition.address, scope)
    const { effectiveSchema, bounds } = parameterValidators.get(definition)!
    if (bounds && typeof value === 'number' && Number.isFinite(value)) {
      if (bounds.integer) value = Math.trunc(value)
      if (bounds.minimum !== undefined) value = Math.max(bounds.minimum, value)
      if (bounds.maximum !== undefined) value = Math.min(bounds.maximum, value)
    }
    if (!isParameterScalar(value) || !acceptsParameterValue(effectiveSchema, value))
      throw new Error(`Invalid effective parameter: ${definition.address}`)
    return value
  }
  /** Replace a registered base value, preserving the existing modifier composition. */
  set(config: ConfigSystem, reference: string, value: Scalar, scope?: ScopeObject): void {
    const definition = this.resolve(reference)
    if (!isParameterScalar(value) || !acceptsParameterValue(parameterValidators.get(definition)!.schema, value))
      throw new Error(`Invalid base parameter: ${definition.address}`)
    if (config.isDisposed || !config.isRegistered(definition.address))
      throw new Error(`Parameter is not installed: ${definition.address}`)
    config.set(definition.address, value, scope)
  }
  /** The returned cleanup must be attached to the operation's source/phase lifetime by its caller. */
  modify(
    config: ConfigSystem,
    reference: string | ParameterDefinition,
    modifier: ConfigModifier,
    scope?: ScopeObject,
  ): () => void {
    const definition = this.resolve(reference)
    if (!definition.operations.includes(modifier.type))
      throw new Error(`Unsupported parameter operation: ${modifier.type}`)
    return config.addScopedConfigModifier(definition.address, modifier, scope)
  }
}
