import { markTargets, StatTypeWithoutHp } from '@arcadia-eternity/const'
import type { EffectOperation, MarkTarget, OperationDeclaration, OperationFilter, OperationName } from './contracts'
import { operatorDescriptions } from './mark-relations'
import { alternatives, literalValues } from './parameter-inputs'
import { declaredDefault } from './parameters'

const operators = new WeakMap<
  object,
  { rows: readonly OperationDeclaration[]; nested: readonly OperationDeclaration[] }
>()
const actions = new WeakMap<object, readonly OperationDeclaration[]>()
const compiled = new WeakMap<object, readonly EffectOperation[]>()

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

export function snapshotOperations(rows?: readonly OperationFilter[]) {
  if (rows === undefined) return
  if (!Array.isArray(rows)) throw new Error('Expected effect operations')
  return Object.freeze(rows.map(normalizeOperation))
}

function nestedActions(parts: readonly unknown[]) {
  return parts.flatMap(part => (typeof part === 'function' ? (actions.get(part) ?? []) : []))
}

export function registerOperator(operator: object, name: OperationName, args: readonly unknown[]) {
  const rows: OperationDeclaration[] = []
  if (name === 'changeStatStage') {
    const stat = args[0] as keyof typeof StatTypeWithoutHp
    for (const input of alternatives(args[1])) {
      const initial = input && typeof input === 'object' ? (literalValues.get(input) ?? declaredDefault(input)) : input
      const direction = typeof initial === 'number' && initial !== 0 ? (initial > 0 ? 'up' : 'down') : undefined
      rows.push(normalizeOperation({ operation: name, stat, ...(direction && { direction }) }))
    }
  } else rows.push({ operation: name })
  operators.set(operator, { rows, nested: nestedActions(args) })
}

export function applyOperation(action: object, operator: object, target?: MarkTarget) {
  const entry = operators.get(operator)
  if (entry) actions.set(action, [...entry.rows.map(row => (target ? { ...row, target } : row)), ...entry.nested])
}

export function combineOperations(action: object, parts: readonly unknown[]) {
  const rows = nestedActions(parts)
  if (rows.length) actions.set(action, rows)
}

export function compileOperations(
  effect: object,
  definition: { id: string; apply: object; operations?: readonly OperationFilter[] },
) {
  const rows = new Map<string, EffectOperation>()
  function add(row: OperationDeclaration) {
    const key = `${row.operation}:${row.target ?? ''}:${row.stat ?? ''}:${row.direction ?? ''}`
    if (!rows.has(key)) rows.set(key, Object.freeze({ effectId: definition.id, ...row }))
  }
  const declarations = definition.operations ?? []
  for (const input of [...(actions.get(definition.apply) ?? []), ...declarations]) {
    const row = typeof input === 'string' ? normalizeOperation(input) : input
    if (
      row.operation === 'changeStatStage' &&
      !row.direction &&
      declarations.some(
        declared =>
          typeof declared === 'object' &&
          declared.direction &&
          declared.stat === row.stat &&
          declared.target === row.target,
      )
    )
      continue
    add(row)
    if (row.operation === 'lifesteal' || row.operation === 'healByMaxHp' || row.operation === 'healByLostHp')
      add({ ...row, operation: 'heal' })
    if (row.operation === 'reflectDamage') add({ ...row, operation: 'dealDamage' })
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
