import { markTargets } from '@arcadia-eternity/const'
import type { EffectOperation, MarkTarget, OperationDeclaration, OperationFilter, OperationName } from './contracts'
import { operatorDescriptions } from './mark-relations'

const operators = new WeakMap<object, { name: OperationName; nested: readonly OperationDeclaration[] }>()
const actions = new WeakMap<object, readonly OperationDeclaration[]>()
const compiled = new WeakMap<object, readonly EffectOperation[]>()

export function normalizeOperation(input: OperationFilter): OperationDeclaration {
  const row = typeof input === 'string' ? { operation: input } : input
  if (
    !row ||
    typeof row !== 'object' ||
    Array.isArray(row) ||
    Object.keys(row).some(key => key !== 'operation' && key !== 'target') ||
    typeof row.operation !== 'string' ||
    !Object.hasOwn(operatorDescriptions, row.operation) ||
    (row.target !== undefined && !markTargets.includes(row.target))
  )
    throw new Error('Invalid effect operation or target')
  const { operation, target } = row
  return Object.freeze(target ? { operation, target } : { operation })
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
  operators.set(operator, { name, nested: nestedActions(args) })
}

export function applyOperation(action: object, operator: object, target?: MarkTarget) {
  const entry = operators.get(operator)
  if (entry) actions.set(action, [{ operation: entry.name, ...(target && { target }) }, ...entry.nested])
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
  for (const input of [...(actions.get(definition.apply) ?? []), ...(definition.operations ?? [])]) {
    const row = typeof input === 'string' ? { operation: input } : input
    const key = `${row.operation}:${row.target ?? ''}`
    if (!rows.has(key)) rows.set(key, Object.freeze({ effectId: definition.id, ...row }))
  }
  if (rows.size) compiled.set(effect, Object.freeze([...rows.values()]))
}

export function effectOperations(effect: object): readonly EffectOperation[] {
  return compiled.get(effect) ?? []
}

export function matchesOperation(row: EffectOperation, filter: OperationFilter) {
  if (typeof filter === 'string') return row.operation === filter
  return row.operation === filter.operation && (filter.target === undefined || row.target === filter.target)
}

export function effectHasOperation(effect: object, filter: OperationFilter) {
  return effectOperations(effect).some(row => matchesOperation(row, filter))
}
