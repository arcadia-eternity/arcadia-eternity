import { afterEach, beforeAll, expect, expectTypeOf, it, vi } from 'vitest'
import { z } from 'zod'
import { numberParameterSchema, scalarParameterSchema, type ScalarParameterSchema } from '../../authoring'
import {
  normalizeParams,
  defineParameter,
  ParameterCatalog,
  parameterAddress,
  ConfigModifier,
  ConfigModifierType,
  ConfigDurationType,
  type Battle,
  setGlobalLogger,
} from '@arcadia-eternity/battle/engine'
import { makeScenario } from './scenario'

beforeAll(() => setGlobalLogger({ debug() {}, info() {}, warn() {}, error() {} }))
const battles: Battle[] = []
afterEach(async () => {
  for (const battle of battles.splice(0)) await battle.cleanup()
})

it('uses schema defaults while preserving zero/false and rejecting unknown or invalid input', () => {
  const schema = z.strictObject({ ratio: z.number().min(0).max(1).prefault(0.1), enabled: z.boolean().prefault(true) })
  expect(normalizeParams(schema, {})).toEqual({ ratio: 0.1, enabled: true })
  const input = { ratio: 0, enabled: false }
  const normalized = normalizeParams(schema, input)
  expect(normalized).toEqual(input)
  expect(Object.isFrozen(normalized)).toBe(true)
  expect(normalized).not.toBe(input)
  expect(() => normalizeParams(schema, { ratio: '0.2' })).toThrow()
  expect(() => normalizeParams(schema, { ratio: Infinity })).toThrow()
  expect(() => normalizeParams(schema, { ratio: 2 })).toThrow()
  expect(() => normalizeParams(schema, { extra: 1 })).toThrow()
  expect(() => normalizeParams(z.strictObject({ ratio: z.number().max(1).prefault(2) }), {})).toThrow()
  expect(() => normalizeParams(z.strictObject({ ratio: z.number().max(1).default(2) }), {})).toThrow()
})

it('isolates two uses of a parameter and reads scoped modifiers through the real battle config', () => {
  const { battle, a } = makeScenario()
  battles.push(battle)
  const schema = z.number().min(0).max(1).prefault(0.1)
  const first = defineParameter({
    address: parameterAddress('heal', 'first', 'ratio'),
    schema,
    effectiveSchema: schema,
    value: 0.2,
    operations: [ConfigModifierType.delta],
    aliases: ['old.heal'],
  })
  const second = defineParameter({
    address: parameterAddress('heal', 'second', 'ratio'),
    schema,
    effectiveSchema: schema,
    value: 0.4,
    operations: [ConfigModifierType.delta],
  })
  const catalog = new ParameterCatalog([first, second])
  catalog.install(battle.configSystem)
  expect(catalog.read(battle.configSystem, first.address, a.activePet)).toBe(0.2)
  const remove = catalog.modify(
    battle.configSystem,
    first.address,
    new ConfigModifier(ConfigDurationType.binding, 'ratio-increase', 0.1, ConfigModifierType.delta, 0),
    a.activePet,
  )
  expect(catalog.read(battle.configSystem, 'old.heal', a.activePet)).toBeCloseTo(0.3)
  expect(catalog.read(battle.configSystem, second.address, a.activePet)).toBe(0.4)
  expect(catalog.read(battle.configSystem, first.address, a.team[1])).toBe(0.2)
  remove()
  expect(catalog.read(battle.configSystem, first.address, a.activePet)).toBe(0.2)
  expect(() =>
    catalog.modify(
      battle.configSystem,
      first.address,
      new ConfigModifier(ConfigDurationType.binding, 'invalid-op', 1, ConfigModifierType.override, 0),
    ),
  ).toThrow('operation')
  expect(() => catalog.install(battle.configSystem)).toThrow('already registered')
})

it('reads global and battle-scoped parameters through owned pets without a false scope cycle', () => {
  const warn = vi.fn()
  setGlobalLogger({ debug() {}, info() {}, warn, error() {} })
  try {
    const { battle, a } = makeScenario()
    battles.push(battle)
    const definition = defineParameter({
      address: parameterAddress('scope-root', 'a', 'amount'),
      schema: z.number(),
      effectiveSchema: z.number(),
      value: 2,
      operations: [ConfigModifierType.delta],
    })
    const catalog = new ParameterCatalog([definition])
    catalog.install(battle.configSystem)
    expect(catalog.read(battle.configSystem, definition.address, a.activePet)).toBe(2)
    const remove = catalog.modify(
      battle.configSystem,
      definition.address,
      new ConfigModifier(ConfigDurationType.binding, 'root-delta', 3, ConfigModifierType.delta, 0),
      battle,
    )
    expect(catalog.read(battle.configSystem, definition.address, a.activePet)).toBe(5)
    remove()
    expect(catalog.read(battle.configSystem, definition.address, a.activePet)).toBe(2)
    expect(warn).not.toHaveBeenCalled()
  } finally {
    setGlobalLogger({ debug() {}, info() {}, warn() {}, error() {} })
  }
})

it('rejects ambiguous aliases before installation and reports invalid effective results without clamping', () => {
  const { battle } = makeScenario()
  battles.push(battle)
  const schema = z.number().min(0).max(1)
  const make = (node: string) =>
    defineParameter({
      address: parameterAddress('effect', node, 'ratio'),
      schema,
      effectiveSchema: schema,
      value: 0.5,
      operations: [ConfigModifierType.delta],
      aliases: ['legacy.ratio'],
    })
  expect(() => new ParameterCatalog([make('a'), make('b')])).toThrow('alias')
  const definition = make('a')
  const catalog = new ParameterCatalog([definition])
  catalog.install(battle.configSystem)
  const remove = catalog.modify(
    battle.configSystem,
    definition.address,
    new ConfigModifier(ConfigDurationType.binding, 'out-of-range', 1, ConfigModifierType.delta, 0),
  )
  expect(() => catalog.read(battle.configSystem, definition.address)).toThrow('effective')
  remove()
  expect(catalog.read(battle.configSystem, definition.address)).toBe(0.5)
  expect(parameterAddress('a/b', 'c', 'd')).not.toBe(parameterAddress('a', 'b/c', 'd'))
})

it('preflights all registrations and snapshots mutable definition inputs', async () => {
  const { battle } = makeScenario()
  battles.push(battle)
  const schema = z.number().min(0).max(1).prefault(0)
  const first = defineParameter({
    address: parameterAddress('effect', 'a', 'ratio'),
    schema,
    effectiveSchema: z.number().min(0).max(2),
    operations: [ConfigModifierType.delta],
  })
  const mutable = { ...first, aliases: ['old'], operations: [ConfigModifierType.delta] }
  const catalog = new ParameterCatalog([mutable])
  mutable.aliases.push('added-later')
  mutable.operations.length = 0
  catalog.install(battle.configSystem)
  expect(() => catalog.read(battle.configSystem, 'added-later')).toThrow('Unknown')
  const remove = catalog.modify(
    battle.configSystem,
    mutable,
    new ConfigModifier(ConfigDurationType.binding, 'beyond-content-range', 1.5, ConfigModifierType.delta, 0),
  )
  const result: number = catalog.read(battle.configSystem, mutable)
  expect(result).toBe(1.5)
  remove()
  const second = defineParameter({ ...first, address: parameterAddress('effect', 'b', 'ratio') })
  const conflict = new ParameterCatalog([second, first])
  expect(() => conflict.install(battle.configSystem)).toThrow('already registered')
  expect(battle.configSystem.hasRegisteredConfig(second.address)).toBe(false)
  await battle.cleanup()
  expect(() => conflict.install(battle.configSystem)).toThrow('disposed')
})

it('rejects operations incompatible with the entire effective scalar domain', () => {
  const make = (schema: z.ZodBoolean, operations: ConfigModifierType[]) =>
    defineParameter({ address: 'flag', schema, effectiveSchema: schema, value: false, operations })
  expect(() => make(z.boolean(), [ConfigModifierType.delta])).toThrow('operation')
  expect(() => make(z.boolean(), [ConfigModifierType.append])).toThrow('operation')
  expect(() => make(z.boolean(), [ConfigModifierType.override])).not.toThrow()
  expect(() =>
    defineParameter({
      address: 'mixed',
      schema: z.number(),
      effectiveSchema: z.union([z.number(), z.boolean()]),
      value: 1,
      operations: [ConfigModifierType.delta],
    }),
  ).toThrow('operation')
  expect(() =>
    defineParameter({
      address: 'text',
      schema: z.literal('a'),
      effectiveSchema: z.string(),
      value: 'a',
      operations: [ConfigModifierType.append, ConfigModifierType.prepend],
    }),
  ).not.toThrow()
  expect(() =>
    defineParameter({
      address: 'literal',
      schema: z.literal(1),
      effectiveSchema: z.union([z.literal(1), z.literal(2)]),
      operations: [ConfigModifierType.delta],
      value: 1,
    }),
  ).not.toThrow()
})

it('requires explicit closed nested objects, including inside arrays and unions', () => {
  const open = z.object({ ratio: z.number().prefault(0.1) })
  for (const nested of [open, z.array(open), z.union([z.string(), open])]) {
    const schema = z.strictObject({ nested })
    expect(() => normalizeParams(schema, { nested: { typo: 2 } })).toThrow('reject unknown fields')
  }
  const closed = z.strictObject({ ratio: z.number().prefault(0.1) })
  const schema = z.strictObject({ nested: closed })
  expect(normalizeParams(schema, { nested: {} })).toEqual({ nested: { ratio: 0.1 } })
  expect(() => normalizeParams(schema, { nested: { typo: 2 } })).toThrow('Invalid content parameters')
})

it('rejects coercing validators in scalar contracts and nested strict object inputs', () => {
  const coerce = z.coerce.boolean()
  const schema = z.strictObject({ items: z.array(z.strictObject({ enabled: z.union([coerce, z.literal('auto')]) })) })
  expect(() => normalizeParams(schema, { items: [{ enabled: 'false' }] })).toThrow('must not coerce')
  expect(() =>
    defineParameter({ address: 'enabled', schema: z.boolean(), effectiveSchema: coerce, value: false, operations: [] }),
  ).toThrow('must not coerce')
})

it('detaches trusted Zod check state from catalog registration without freezing caller checks', () => {
  const { battle } = makeScenario()
  battles.push(battle)
  const schema = z.number().max(3)
  const effectiveSchema = z.number().max(4)
  const definition = defineParameter({ address: 'limit', schema, effectiveSchema, value: 2, operations: [] })
  expect(Reflect.set(schema.def.checks![0]._zod.def, 'value', 9)).toBe(true)
  expect(schema.safeParse(9).success).toBe(true)

  const catalog = new ParameterCatalog([definition])
  catalog.install(battle.configSystem)
  expect(Reflect.set(effectiveSchema.def.checks![0]._zod.def, 'value', 10)).toBe(true)
  expect(effectiveSchema.safeParse(10).success).toBe(true)
  expect(() => catalog.set(battle.configSystem, 'limit', 5)).toThrow('Invalid base parameter')
  battle.configSystem.set('limit', 5)
  expect(() => catalog.read(battle.configSystem, 'limit')).toThrow('Invalid effective parameter')
})

it('infers scalar enum and intersection outputs through the public schema and definition types', () => {
  const schema = scalarParameterSchema({
    kind: 'intersection',
    left: { kind: 'union', options: [{ kind: 'literal', value: false }, { kind: 'string' }] },
    right: { kind: 'enum', values: ['fast', 'slow', 3] },
    default: 'slow',
  })
  const definition = defineParameter({ address: 'speed', schema, effectiveSchema: schema, operations: [] })
  expectTypeOf(definition.value).toEqualTypeOf<'fast' | 'slow'>()
  expect(definition.value).toBe('slow')
  expect(() =>
    scalarParameterSchema({ kind: 'number', integer: true, exclusiveMinimum: 0, multipleOf: 2, default: 3 }),
  ).toThrow('Invalid scalar parameter default')
})

it('exposes the numeric helper as an opaque schema with a numeric definition value', () => {
  const schema = numberParameterSchema()
  const defaulted = numberParameterSchema(0)
  expectTypeOf(schema).toEqualTypeOf<ScalarParameterSchema<number>>()
  expectTypeOf(defaulted).toEqualTypeOf<ScalarParameterSchema<number>>()
  expect(Reflect.get(schema, 'min')).toBeUndefined()
  const definition = defineParameter({ address: 'amount', schema: defaulted, effectiveSchema: schema, operations: [] })
  expectTypeOf(definition.value).toEqualTypeOf<number>()
  expect(definition.value).toBe(0)
})
