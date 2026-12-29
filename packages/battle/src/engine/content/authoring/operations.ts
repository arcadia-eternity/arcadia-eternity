import { markTargets, StatTypeWithoutHp } from '@arcadia-eternity/const'
import type {
  AuthoredOperation,
  EffectOperation,
  MarkTarget,
  OperationDeclaration,
  OperationFilter,
  OperationName,
  SkillEffectParameter,
  SkillParameterRole,
} from './contracts'
import { operatorDescriptions } from './mark-relations'
import { alternatives, literalValues, type OperationInput } from './parameter-inputs'
import { bounds } from './parameter-roles'
import { declaredDefault } from './parameters'

type BoundOperation = { row: OperationDeclaration; inputs: readonly OperationInput[] }
const increments = new WeakMap<object, number>()
const operators = new WeakMap<object, { rows: BoundOperation[]; nested: BoundOperation[] }>()
const actions = new WeakMap<object, readonly BoundOperation[]>()
const compiled = new WeakMap<object, readonly EffectOperation[]>()
const bindings = new WeakMap<EffectOperation, { role?: SkillParameterRole; entry: SkillEffectParameter }[]>()

export function normalizeOperation(input: OperationFilter): OperationDeclaration {
  const row: OperationDeclaration = typeof input === 'string' ? { operation: input } : input
  if (
    !row ||
    typeof row !== 'object' ||
    Array.isArray(row) ||
    Object.keys(row).some(
      key =>
        key !== 'operation' &&
        key !== 'target' &&
        !(row.operation === 'changeStatStage' && (key === 'stat' || key === 'direction')),
    ) ||
    typeof row.operation !== 'string' ||
    !Object.hasOwn(operatorDescriptions, row.operation) ||
    (row.target !== undefined && !markTargets.includes(row.target))
  )
    throw new Error('Invalid effect operation or target')
  const { operation, target, stat, direction } = row
  if (operation === 'changeStatStage') {
    if (
      (stat !== undefined && (typeof stat !== 'string' || !Object.hasOwn(StatTypeWithoutHp, stat))) ||
      (direction !== undefined && direction !== 'up' && direction !== 'down')
    )
      throw new Error('Invalid stat stage operation')
    return Object.freeze({
      operation,
      ...(target && { target }),
      ...(stat && { stat }),
      ...(direction && { direction }),
    })
  }
  return Object.freeze({ operation, ...(target && { target }) })
}

export function snapshotOperations(rows?: readonly AuthoredOperation[]) {
  if (rows === undefined) return
  if (!Array.isArray(rows)) throw new Error('Expected effect operations')
  return Object.freeze(
    rows.map((input: AuthoredOperation) => {
      if (!input || typeof input !== 'object' || !('parameters' in input)) return normalizeOperation(input)
      const { parameters, ...row } = input
      if (parameters === undefined) return normalizeOperation(row)
      if (
        !parameters ||
        typeof parameters !== 'object' ||
        Array.isArray(parameters) ||
        Object.keys(parameters).some(role => !Object.hasOwn(bounds, role))
      )
        throw new Error('Invalid operation parameters')
      return Object.freeze({ ...normalizeOperation(row), parameters: Object.freeze({ ...parameters }) })
    }),
  )
}

function nestedActions(parts: readonly unknown[]) {
  return parts.flatMap(part => (typeof part === 'function' ? (actions.get(part) ?? []) : []))
}

export function registerOperator(
  operator: object,
  name: OperationName,
  args: readonly unknown[],
  inputs: readonly OperationInput[],
) {
  const rows: BoundOperation[] = []
  if (name === 'changeStatStage') {
    const stat = args[0] as keyof typeof StatTypeWithoutHp
    for (const input of alternatives(args[1])) {
      const initial = input && typeof input === 'object' ? (literalValues.get(input) ?? declaredDefault(input)) : input
      const direction = typeof initial === 'number' && initial !== 0 ? (initial > 0 ? 'up' : 'down') : undefined
      const row = normalizeOperation({ operation: name, stat, ...(direction && { direction }) })
      rows.push({ row, inputs: inputs.filter(entry => (entry.branch ?? entry.ref) === input) })
    }
  } else rows.push({ row: { operation: name }, inputs })
  if (name === 'add' && typeof args[0] === 'number') increments.set(operator, args[0])
  operators.set(operator, { rows, nested: nestedActions(args) })
}

export function applyOperation(action: object, operator: object, target?: MarkTarget, property?: string) {
  const priorityDelta = property === 'priority' ? increments.get(operator) : undefined
  const entry = operators.get(operator)
  if (entry)
    actions.set(action, [
      ...entry.rows.map(({ row, inputs }) => ({
        row: { ...row, ...(target && { target }), ...(priorityDelta !== undefined && { priorityDelta }) },
        inputs,
      })),
      ...entry.nested,
    ])
}

export function combineOperations(action: object, parts: readonly unknown[]) {
  const rows = nestedActions(parts)
  if (rows.length) actions.set(action, rows)
}

export function compileOperations(
  effect: object,
  definition: { id: string; apply: object; operations?: readonly AuthoredOperation[] },
  parameters: ReadonlyMap<object, SkillEffectParameter>,
) {
  const rows = new Map<string, EffectOperation>()
  function add(row: OperationDeclaration, inputs: readonly OperationInput[]) {
    const key = `${row.operation}:${row.target ?? ''}:${row.stat ?? ''}:${row.direction ?? ''}`
    let operation = rows.get(key)
    if (!operation) {
      operation = Object.freeze({ effectId: definition.id, ...row })
      rows.set(key, operation)
    }
    for (const { ref, role } of inputs) {
      const entry = parameters.get(ref)
      if (!entry || typeof entry.defaultValue !== 'number')
        throw new Error(`Invalid ${role ?? 'formula'} parameter for ${row.operation} in ${definition.id}`)
      const entries = bindings.get(operation) ?? []
      if (!entries.some(bound => bound.role === role && bound.entry === entry)) entries.push({ role, entry })
      bindings.set(operation, entries)
    }
  }
  const declarations: BoundOperation[] = (definition.operations ?? []).map(input => {
    if (typeof input === 'string') return { row: normalizeOperation(input), inputs: [] }
    const { parameters, ...row } = input
    const inputs = Object.entries(parameters ?? {}).map(([role, ref]) => ({ role: role as SkillParameterRole, ref }))
    return { row, inputs }
  })
  for (const { row, inputs } of [...(actions.get(definition.apply) ?? []), ...declarations]) {
    if (row.operation === 'changeStatStage' && !row.direction) {
      const matches = declarations.filter(
        ({ row: declared }) => declared.direction && declared.stat === row.stat && declared.target === row.target,
      )
      if (matches.length) {
        const first = matches[0]!.row
        if (matches.every(match => match.row.direction === first.direction)) add(first, inputs)
        continue
      }
    }
    add(row, inputs)
    if (row.operation === 'lifesteal' || row.operation === 'healByMaxHp' || row.operation === 'healByLostHp')
      add({ ...row, operation: 'heal' }, inputs)
    if (row.operation === 'reflectDamage') add({ ...row, operation: 'dealDamage' }, inputs)
  }
  if (rows.size) compiled.set(effect, Object.freeze([...rows.values()]))
}

export function effectOperations(effect: object): readonly EffectOperation[] {
  return compiled.get(effect) ?? []
}

export function matchesOperation(row: EffectOperation, filter: OperationFilter) {
  if (typeof filter === 'string') return row.operation === filter
  return (
    row.operation === filter.operation &&
    (filter.target === undefined || row.target === filter.target) &&
    (filter.stat === undefined || row.stat === filter.stat) &&
    (filter.direction === undefined || row.direction === filter.direction)
  )
}

export function effectHasOperation(effect: object, filter: OperationFilter) {
  return effectOperations(effect).some(row => matchesOperation(row, filter))
}

export function* operationParameters(effect: object, filter: OperationFilter, role?: SkillParameterRole) {
  for (const row of effectOperations(effect)) {
    if (!matchesOperation(row, filter)) continue
    for (const bound of bindings.get(row) ?? [])
      if (!role || (bound.role ? bound.role === role : bound.entry.roles?.includes(role))) yield bound.entry
  }
}
