import { z } from 'zod'
import { ConfigModifierType, type ConfigSystem, type ScopeObject } from '../../config'
import {
  defineParameter,
  parameterAddress,
  ParameterCatalog,
  parameterDefault,
  parameterTypeIncludes,
  setParameterBounds,
  type ParameterDefinition,
} from '../parameters'
import { scalarNumberBounds, scalarParameterValidator, type ParameterScalar } from '../scalar-parameter-schema'
import type { AuthoredParameterOptions, SkillParameterRole, SkillEffectParameter } from './contracts'
import { roleBounds } from './parameter-roles'

type Options = AuthoredParameterOptions<ParameterScalar> & { readonly legacyAddress?: string }
export const compiledParameters = new WeakMap<object, AuthoringParameters>()
export function activationCost(effect: { consumesStacks?: number | 'all' }, config: ConfigSystem, source: ScopeObject) {
  const params = compiledParameters.get(effect)
  if (!params?.activation) return effect.consumesStacks
  const cost = params.read(params.activation, config, source)
  if (typeof cost !== 'number') throw new Error('Invalid activation cost')
  return cost
}
const declarations = new WeakMap<object, Options & { readonly default: ParameterScalar }>()
export function declaredDefault(parameter: object) {
  return declarations.get(parameter)?.default
}

const scalarSchemas = { number: z.number(), string: z.string(), boolean: z.boolean() }
const invalidDefault = {
  number: 'Non-finite parameter default',
  string: 'Expected string parameter default',
  boolean: 'Expected boolean parameter default',
}

/** Own declaration metadata; a reusable parameter gets its address from each containing effect. */
export function declareParameter(parameter: object, options: Options, kind: keyof typeof scalarSchemas): void {
  for (const schema of [options.schema, options.effectiveSchema]) {
    if (schema === undefined) continue
    if (!scalarParameterValidator(schema)) throw new Error('Expected an SDK-created parameter schema')
    if (!parameterTypeIncludes(scalarSchemas[kind], schema)) throw new Error(`Expected a ${kind} parameter schema`)
  }
  const initial = options.default === undefined && options.schema ? parameterDefault(options.schema) : options.default
  if (typeof initial !== kind || (kind === 'number' && !Number.isFinite(initial))) throw new Error(invalidDefault[kind])
  declarations.set(parameter, {
    role: options.role,
    schema: options.schema,
    effectiveSchema: options.effectiveSchema,
    operations: options.operations && [...options.operations],
    default: initial as ParameterScalar,
    legacyAddress: options.legacyAddress,
    markId: options.markId,
    tags: [...(options.tags ?? [])],
    legacyAliases: [...(options.legacyAliases ?? [])],
  })
}

/** Reuses the existing configuration contracts; contains no per-battle values. */
export class AuthoringParameters {
  readonly catalog: ParameterCatalog
  readonly descriptions: readonly SkillEffectParameter[]
  private readonly references = new Map<object, ParameterDefinition>()

  constructor(
    effectId: string,
    parameters: Readonly<Record<string, object>>,
    contracts: {
      readonly parameterSchemas?: Readonly<Record<string, z.ZodType>>
      readonly rejectLegacyAliases?: boolean
      readonly parameterValues?: Readonly<Record<string, string | number | boolean>>
    } = {},
    roles: ReadonlyMap<object, ReadonlySet<SkillParameterRole>> = new Map(),
    private readonly negated?: ReadonlySet<object>,
    readonly activation?: object,
  ) {
    const descriptions: SkillEffectParameter[] = []
    for (const name of Object.keys(contracts.parameterSchemas ?? {}))
      if (!Object.hasOwn(parameters, name)) throw new Error(`Missing authored public parameter: ${name}`)
    for (const [name, parameter] of Object.entries(parameters)) {
      const options = declarations.get(parameter)
      if (!options) throw new Error(`Expected an authored parameter: ${name}`)
      if (
        contracts.parameterValues &&
        Object.hasOwn(contracts.parameterValues, name) &&
        contracts.parameterValues[name] !== options.default
      )
        throw new Error(`Authored public parameter does not match its use: ${name}`)
      if (contracts.rejectLegacyAliases && options.legacyAliases?.length)
        throw new Error(`Behavior parameters cannot expose legacy aliases: ${name}`)
      if (contracts.rejectLegacyAliases && options.legacyAddress !== undefined)
        throw new Error(`Behavior parameters cannot expose legacy addresses: ${name}`)
      if (this.references.has(parameter)) throw new Error('One parameter cannot have multiple names in an effect')
      const publishedSchema = contracts.parameterSchemas?.[name]
      if (publishedSchema && (options.schema || options.effectiveSchema))
        throw new Error(`Cannot replace a published behavior parameter schema: ${name}`)
      const numeric = typeof options.default === 'number'
      const kind = typeof options.default as keyof typeof scalarSchemas
      const schema: z.ZodType = scalarSchemas[kind]
      const definition = defineParameter({
        address: options.legacyAddress ?? parameterAddress(effectId, 'parameters', name),
        schema: publishedSchema ?? options.schema ?? schema.prefault(options.default),
        effectiveSchema: publishedSchema ?? options.effectiveSchema ?? options.schema ?? schema,
        value: options.default,
        operations:
          publishedSchema?.type === 'literal'
            ? []
            : (options.operations ??
              (numeric
                ? [ConfigModifierType.delta, ConfigModifierType.percent, ConfigModifierType.override]
                : [ConfigModifierType.override])),
        aliases: [...(options.legacyAliases ?? [])],
        markId: options.markId,
        tags: [...(options.tags ?? [])],
      })
      this.references.set(parameter, definition)
      const bound = new Set(roles.get(parameter))
      if (options.role) bound.add(options.role)
      if (numeric && definition.tags.includes('skill_effect_probability')) bound.add('triggerChance')
      if (numeric && definition.tags.includes('skill_effect_consume_stack')) bound.add('cost')
      if (numeric && definition.tags.includes('skill_effect_stack')) bound.add('stack')
      if (numeric && !publishedSchema) {
        const effective = options.effectiveSchema ?? options.schema
        const limits = roleBounds(bound, effective && scalarNumberBounds(effective))
        if (limits) {
          const permanent = bound.has('duration') && options.default === -1
          setParameterBounds(definition, permanent ? { ...limits, minimum: -1 } : limits)
        }
      }
      descriptions.push(
        Object.freeze({
          effectId,
          name,
          address: definition.address,
          defaultValue: options.default,
          tags: definition.tags,
          ...(definition.markId !== undefined && { markId: definition.markId }),
          operations: definition.operations,
          ...(bound.size && { roles: Object.freeze([...bound]) }),
        }),
      )
    }
    this.descriptions = Object.freeze(descriptions)
    this.catalog = new ParameterCatalog([...this.references.values()])
  }

  has(parameter: object) {
    return this.references.has(parameter)
  }

  read(parameter: object, config: ConfigSystem, source: ScopeObject): unknown {
    const definition = this.references.get(parameter)
    if (!definition) throw new Error('Parameter is not declared by this effect')
    const value = this.catalog.read(config, definition, source)
    return typeof value === 'number' && this.negated?.has(parameter) ? -value : value
  }
}
