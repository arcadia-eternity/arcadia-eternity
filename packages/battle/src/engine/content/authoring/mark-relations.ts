import { markRelationTypes, markTargets } from '@arcadia-eternity/const'
import { BaseMark } from '../../mark'
import type {
  MarkIds,
  MarkOperation,
  MarkParameterRole,
  MarkRelationDeclaration,
  MarkTarget,
  SkillEffectParameter,
  SkillMarkRelation,
} from './contracts'

export interface MarkSelection {
  target?: MarkTarget
  ids?: ReadonlySet<string>
  candidates?: readonly string[]
  ordered?: boolean
}

export function markIds(input: MarkIds): ReadonlySet<string> {
  if (typeof input !== 'string' && !Array.isArray(input) && !(input instanceof Set))
    throw new Error('Expected mark IDs')
  const ids = new Set(typeof input === 'string' ? [input] : input)
  for (const id of ids) if (typeof id !== 'string' || !id.trim()) throw new Error('Expected a mark ID')
  return ids
}

export function snapshotMarkRelations(rows?: readonly MarkRelationDeclaration[]) {
  return (
    rows &&
    Object.freeze(
      rows.map(row =>
        Object.freeze({
          ...row,
          markId: typeof row.markId === 'string' ? row.markId : Object.freeze([...markIds(row.markId)]),
          parameters: row.parameters && Object.freeze({ ...row.parameters }),
        }),
      ),
    )
  )
}

interface Operation {
  target?: MarkTarget
  markId?: string
  operation: MarkOperation
  parameters?: Partial<Record<MarkParameterRole, unknown>>
}

const operations = new WeakMap<object, readonly Operation[]>()
const choices = new WeakMap<object, readonly string[]>()
const chances = new WeakMap<object, unknown>()
const relations = new WeakMap<object, readonly SkillMarkRelation[]>()

export function effectRelations(effect: object) {
  return relations.get(effect) ?? []
}

function candidates(input: unknown): readonly string[] {
  if (input instanceof BaseMark) return [input.id]
  return input && typeof input === 'object' ? (choices.get(input) ?? []) : []
}

export function markChoices<Result extends object>(result: Result, ids?: readonly string[]): Result {
  if (ids?.length) choices.set(result, ids)
  return result
}

export function combineRelations<Result extends object>(result: Result, ...inputs: unknown[]): Result {
  const rows = inputs.flatMap(input =>
    input && (typeof input === 'object' || typeof input === 'function') ? (operations.get(input) ?? []) : [],
  )
  if (rows.length) operations.set(result, rows)
  return result
}

export function chooseValue<Result extends object>(
  result: Result,
  condition: object,
  yes: unknown,
  no: unknown,
): Result {
  combineRelations(result, condition, yes, no)
  return markChoices(result, [...new Set([...candidates(yes), ...candidates(no)])])
}

export function chanceCondition<Result extends object>(result: Result, probability: unknown): Result {
  if (typeof probability === 'object') chances.set(result, probability)
  return combineRelations(result, probability)
}

export function allConditions<Result extends object>(result: Result, conditions: readonly object[]): Result {
  const probabilities = conditions.flatMap(condition => (chances.has(condition) ? [chances.get(condition)] : []))
  if (probabilities.length === 1) chances.set(result, probabilities[0])
  return combineRelations(result, ...conditions)
}

function gatedOperations(condition: object | undefined, action: object) {
  const probability = condition && chances.get(condition)
  const rows = operations.get(action) ?? []
  if (!probability) return rows
  return rows.map(row =>
    row.operation === 'check' || row.parameters?.probability
      ? row
      : { ...row, parameters: { ...row.parameters, probability } },
  )
}

export function branchRelations(action: object, condition: object, yes: object, no?: object) {
  const rows = [
    ...(operations.get(condition) ?? []),
    ...gatedOperations(condition, yes),
    ...(no ? (operations.get(no) ?? []) : []),
  ]
  if (rows.length) operations.set(action, rows)
}

export function checkMark<Result extends object>(result: Result, selection: MarkSelection): Result {
  if (selection.ids?.size)
    operations.set(
      result,
      Array.from(selection.ids, markId => ({ operation: 'check', markId, target: selection.target })),
    )
  return result
}

export function describeOperator(operator: object, name: string, args: readonly unknown[]) {
  const [input, options] = args
  if (name === 'addMark') {
    const { stack, duration } = (options ?? {}) as { stack?: unknown; duration?: unknown }
    combineRelations(operator, input, stack, duration)
    const rows = candidates(input).map(markId => ({
      operation: 'add' as const,
      markId,
      parameters: { stack, duration },
    }))
    if (rows.length) operations.set(operator, [...(operations.get(operator) ?? []), ...rows])
  } else if (name === 'consumeStacks') {
    combineRelations(operator, input, options)
  } else if (args.some(item => item && typeof item === 'object' && operations.has(item)))
    combineRelations(operator, ...args)
  if (
    name === 'removeMark' ||
    name === 'consumeStacks' ||
    name === 'addStacks' ||
    name === 'addMarkDuration' ||
    name === 'refreshMarkDuration'
  )
    markOperators.set(
      operator,
      name === 'removeMark'
        ? { operation: 'remove' }
        : name === 'consumeStacks'
          ? { operation: 'consume', parameters: { cost: input } }
          : { operation: 'modify', parameters: name === 'addStacks' ? { stack: input } : { duration: input } },
    )
}

const markOperators = new WeakMap<object, Operation>()
export function applyRelations(action: object, operator: object, selection: MarkSelection) {
  const operation = markOperators.get(operator)
  const rows = (operations.get(operator) ?? []).map(row =>
    !operation && row.operation === 'add' && !row.target ? { ...row, target: selection.target } : row,
  )
  if (operation && selection.ids)
    rows.unshift(...Array.from(selection.ids, markId => ({ ...operation, markId, target: selection.target })))
  if (rows.length) operations.set(action, rows)
}

type Bindings = Partial<Record<MarkParameterRole, SkillEffectParameter[]>>
const roles: Record<MarkParameterRole, readonly MarkOperation[]> = {
  stack: ['add', 'modify'],
  probability: ['add', 'consume', 'remove', 'modify'],
  cost: ['consume'],
  duration: ['add', 'modify'],
}

export function compileMarkRelations(
  effect: object,
  definition: {
    id: string
    parameters?: Readonly<Record<string, object>>
    markRelations?: readonly MarkRelationDeclaration[]
    when?: object
    apply: object
  },
  descriptions: readonly SkillEffectParameter[],
) {
  const parameters = new Map<unknown, SkillEffectParameter>(
    descriptions.map(entry => [definition.parameters?.[entry.name], entry]),
  )
  const rows = new Map<string, SkillMarkRelation & { parameters: Bindings }>()
  const fail = (reason: string): never => {
    throw new Error(`Invalid mark relation in ${definition.id}: ${reason}`)
  }
  function include({ operation, markId, target, parameters: refs }: Operation, explicit = false) {
    if (!markId || typeof markId !== 'string' || !markId.trim()) return fail('missing mark ID')
    if (!Object.hasOwn(markRelationTypes, operation) || (target !== undefined && !markTargets.includes(target)))
      fail('unknown operation or target')
    if (explicit && !target) {
      const inferred = [...rows.values()].filter(row => row.operation === operation && row.markId === markId)
      if (inferred.length > 1) fail(`ambiguous target for ${operation} ${markId}`)
      target = inferred[0]?.target
    }
    const key = JSON.stringify([operation, markId, target])
    const row = rows.get(key) ?? {
      effectId: definition.id,
      operation,
      markId,
      ...(target && { target }),
      parameters: {} as Bindings,
    }
    for (const [name, ref] of Object.entries(refs ?? {})) {
      const role = name as MarkParameterRole
      const entry = parameters.get(ref)
      if (!entry) {
        if (explicit) fail(`undeclared ${name} parameter for ${markId}`)
        continue
      }
      if (!Object.hasOwn(roles, role) || !roles[role].includes(operation) || typeof entry.defaultValue !== 'number')
        fail(`invalid ${name} binding for ${operation}`)
      if (entry.markId && entry.markId !== markId) {
        if (explicit) fail(`${entry.name} refers to ${entry.markId}, not ${markId}`)
        continue
      }
      const bound = (row.parameters[role] ??= [])
      if (explicit && bound.length && !bound.includes(entry)) fail(`conflicting ${name} binding for ${markId}`)
      if (!bound.includes(entry)) bound.push(entry)
    }
    rows.set(key, row)
  }
  for (const row of gatedOperations(definition.when, definition.apply)) include(row)
  if (definition.when) for (const row of operations.get(definition.when) ?? []) include(row)
  for (const row of definition.markRelations ?? []) {
    const ids = markIds(row.markId)
    if (!ids.size) fail('missing mark ID')
    for (const markId of ids) include({ ...row, markId }, true)
  }
  for (const entry of descriptions) {
    if (!entry.markId) continue
    const role = entry.tags.includes('skill_effect_consume_stack')
      ? 'cost'
      : entry.tags.includes('skill_effect_stack')
        ? 'stack'
        : entry.tags.includes('skill_effect_probability')
          ? 'probability'
          : undefined
    if (!role) continue
    const operation = role === 'cost' ? 'consume' : 'add'
    const related = [...rows.values()].filter(row => row.markId === entry.markId)
    if (related.some(row => row.parameters[role]?.includes(entry))) continue
    const matches = related.filter(row => row.operation === operation)
    if (!matches.length || (matches.length === 1 && !matches[0].parameters[role]?.length))
      include({
        operation,
        markId: entry.markId,
        target: matches[0]?.target,
        parameters: { [role]: definition.parameters?.[entry.name] },
      })
  }
  for (const row of rows.values()) {
    for (const bindings of Object.values(row.parameters)) Object.freeze(bindings)
    Object.freeze(row.parameters)
    Object.freeze(row)
  }
  if (rows.size) relations.set(effect, Object.freeze([...rows.values()]))
}
