import {
  markRelationTypes,
  markTargets,
  matchesMarkFilter,
  matchesMarkRelation,
  normalizeMarkSelection,
} from '@arcadia-eternity/const'
import { BaseMark } from '../../mark'
import { alternatives, collectInputs, literalValues, trackBranches } from './parameter-inputs'
import { declaredDefault } from './parameters'
import type {
  MarkIds,
  MarkFilter,
  MarkRelationFilter,
  MarkOperation,
  MarkParameterRole,
  MarkRelationDeclaration,
  MarkTarget,
  SkillEffectParameter,
  SkillMarkRelation,
  ops,
} from './contracts'

export interface MarkSelection {
  target?: MarkTarget
  ids?: ReadonlySet<string>
  filters?: readonly MarkFilter[]
  reads?: readonly Operation[]
  candidates?: readonly string[]
  ordered?: boolean
  filtered?: boolean
}

export function markIds(input: MarkIds): ReadonlySet<string> {
  if (typeof input !== 'string' && !Array.isArray(input) && !(input instanceof Set))
    throw new Error('Expected mark IDs')
  const ids = new Set(typeof input === 'string' ? [input] : input)
  for (const id of ids) if (typeof id !== 'string' || !id.trim()) throw new Error('Expected a mark ID')
  return ids
}

export function snapshotMarkRelations(rows?: readonly MarkRelationDeclaration[]) {
  if (!rows) return
  return Object.freeze(
    rows.map((row): MarkRelationDeclaration => {
      const parameters = row.parameters && Object.freeze({ ...row.parameters })
      if (row.mark !== undefined) {
        if (row.markId !== undefined) throw new Error('Choose either markId or mark')
        return Object.freeze({ ...row, mark: normalizeMarkSelection(row.mark), parameters })
      }
      const markId = typeof row.markId === 'string' ? row.markId : Object.freeze([...markIds(row.markId)])
      return Object.freeze({ ...row, markId, parameters })
    }),
  )
}

interface Operation {
  from?: MarkTarget
  target?: MarkTarget
  markId?: string
  filters?: readonly MarkFilter[]
  operation: MarkOperation
  parameters?: Partial<Record<MarkParameterRole, unknown>>
}

const operations = new WeakMap<object, readonly Operation[]>()
const markLists = new WeakMap<object, readonly Operation[]>()
const choices = new WeakMap<object, readonly string[]>()
const chances = new WeakMap<object, readonly unknown[]>()
type MarkCatalog = ReadonlyMap<string, BaseMark>
const catalogs = new WeakMap<object, MarkCatalog>()
const relations = new WeakMap<object, (marks?: MarkCatalog) => readonly SkillMarkRelation[]>()

export function bindMarkCatalog(skill: object, marks: MarkCatalog) {
  catalogs.set(skill, marks)
}

export function effectRelations(effect: object, base: object) {
  return relations.get(effect)?.(catalogs.get(base)) ?? []
}

export function matchesRelation(base: object, row: SkillMarkRelation, filter: MarkRelationFilter) {
  return matchesMarkRelation(row, filter, filter.mark && catalogs.get(base)?.get(row.markId))
}

export function effectHasRelation(
  effect: object,
  base: object,
  filter: MarkRelationFilter,
  accepts?: (row: SkillMarkRelation) => boolean,
) {
  return effectRelations(effect, base).some(row => (!accepts || accepts(row)) && matchesRelation(base, row, filter))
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
  collectInputs(result, ...inputs)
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
  trackBranches(result, yes, no)
  const lists = [yes, no].flatMap(value => (value && typeof value === 'object' ? (markLists.get(value) ?? []) : []))
  if (lists.length) markLists.set(result, lists)
  return markChoices(result, [...new Set([...candidates(yes), ...candidates(no)])])
}

export function chanceCondition<Result extends object>(result: Result, probability: unknown): Result {
  if (typeof probability === 'object') chances.set(result, alternatives(probability))
  return combineRelations(result, probability)
}

export function combinedConditions<Result extends object>(result: Result, conditions: readonly object[]): Result {
  const probabilities = conditions.flatMap(condition => chances.get(condition) ?? [])
  if (probabilities.length) chances.set(result, [...new Set(probabilities)])
  return combineRelations(result, ...conditions)
}

function gatedOperations(condition: object | undefined, action: object) {
  const probability = condition && chances.get(condition)
  const rows = operations.get(action) ?? []
  if (!probability) return rows
  return rows.map(row => {
    if (row.operation === 'check') return row
    const inner = row.parameters?.probability
    return {
      ...row,
      parameters: { ...row.parameters, probability: Array.isArray(inner) ? [...inner, ...probability] : probability },
    }
  })
}

export function branchRelations(action: object, condition: object, yes: object, no?: object) {
  collectInputs(action, condition, yes, no)
  const rows = [
    ...(operations.get(condition) ?? []),
    ...gatedOperations(condition, yes),
    ...(no ? (operations.get(no) ?? []) : []),
  ]
  if (rows.length) operations.set(action, rows)
}

function selectionRows({ target, ids, filters }: MarkSelection, operation: Operation) {
  const row = { ...operation, target, filters }
  return ids ? Array.from(ids, markId => ({ ...row, markId })) : filters ? [row] : []
}

export function projectedMarks(selection: MarkSelection) {
  return { reads: [...(selection.reads ?? []), ...selectionRows(selection, { operation: 'check' })] }
}

export function checkMark<Result extends object>(result: Result, selection: MarkSelection): Result {
  const rows = projectedMarks(selection).reads
  if (rows.length) operations.set(result, rows)
  return result
}

export function markList<Result extends object>(result: Result, selection: MarkSelection): Result {
  const members = selectionRows(selection, { operation: 'check' })
  const reads = [...(selection.reads ?? []), ...members]
  if (reads.length) operations.set(result, reads)
  if (members.length) markLists.set(result, members)
  else if (selection.target && !selection.ids && !selection.filtered)
    markLists.set(result, [{ operation: 'check', target: selection.target, filters: [] }])
  return result
}

const markOperators = new WeakMap<object, Operation>()

function addRelation(operator: object, input: unknown, target?: MarkTarget, stack?: unknown, duration?: unknown) {
  combineRelations(operator, input, stack, duration)
  const rows = candidates(input).map(markId => ({
    operation: 'add' as const,
    target,
    markId,
    parameters: { stack, duration },
  }))
  if (rows.length) operations.set(operator, [...(operations.get(operator) ?? []), ...rows])
}

function transferRelations(operator: object, input: object) {
  const members = markLists.get(input) ?? []
  const reads = (operations.get(input) ?? []).filter(row => !members.includes(row))
  const transfers = members.map(({ target, markId, filters }) => ({
    operation: 'transfer' as const,
    from: target,
    markId,
    filters,
  }))
  operations.set(operator, [...reads, ...transfers])
}

function selectedMark(operation: MarkOperation, role?: MarkParameterRole) {
  return (operator: object, ...args: unknown[]) => {
    combineRelations(operator, ...args)
    markOperators.set(operator, { operation, parameters: role && { [role]: args[0] } })
  }
}

function readFields(operator: object, fields: object = {}) {
  combineRelations(operator, ...Object.values(fields))
}

type OperatorDescriptions = {
  [Name in keyof typeof ops]: 'none' | ((operator: object, ...args: Parameters<(typeof ops)[Name]>) => void)
}

export const operatorDescriptions: OperatorDescriptions = {
  castSkill: combineRelations,
  deferSkillDamage: (operator, holder) => addRelation(operator, holder, 'field'),
  setSkill: combineRelations,
  executeKill: 'none',
  addTemporaryEffect: combineRelations,
  setRage: combineRelations,
  setIgnoreShield: 'none',
  setSkillSureHit: combineRelations,
  addAttributeModifier: combineRelations,
  addSkillAttributeModifier: (operator, _attribute, _operation, amount, options) =>
    combineRelations(operator, amount, options?.priority),
  disableContext: 'none',
  win: 'none',
  disableSelections: 'none',
  addMark: (operator, input, options) => addRelation(operator, input, undefined, options?.stack, options?.duration),
  setMarkDuration: combineRelations,
  setMarkStack: combineRelations,
  setStatLevelMarkLevel: combineRelations,
  setMarkMaxStack: combineRelations,
  setMarkTransferOnSwitch: combineRelations,
  addPower: combineRelations,
  amplifyPower: combineRelations,
  setMinimumTypeMultiplier: combineRelations,
  addCritRate: combineRelations,
  addMultihitResult: combineRelations,
  setMultihit: combineRelations,
  addAccuracy: combineRelations,
  setAccuracy: combineRelations,
  setSureHit: 'none',
  setSureMiss: 'none',
  setSureCrit: 'none',
  setSureNoCrit: 'none',
  setActualTarget: combineRelations,
  setIgnoreStageStrategy: combineRelations,
  cancelDamage: 'none',
  preventDamage: readFields,
  preventDamagePoints: combineRelations,
  preventDamageFraction: combineRelations,
  replaceDamageWithHeal: combineRelations,
  surviveDamage: combineRelations,
  redirectDamage: combineRelations,
  spendRageForHit: combineRelations,
  payDamageStacks: selectedMark('consume', 'cost'),
  modifyDamage: readFields,
  setDamageThreshold: readFields,
  modifyHeal: readFields,
  modifyRage: readFields,
  setMinimumRageBalance: combineRelations,
  limitRageGain: combineRelations,
  heal: combineRelations,
  lifesteal: combineRelations,
  healByMaxHp: combineRelations,
  healByLostHp: combineRelations,
  reflectDamage: combineRelations,
  dealDamage: combineRelations,
  addRage: combineRelations,
  reduceRage: combineRelations,
  removeMark: selectedMark('remove'),
  refreshMarkDuration: selectedMark('modify'),
  addMarkDuration: selectedMark('modify', 'duration'),
  addStacks: selectedMark('modify', 'stack'),
  consumeStacks: selectedMark('consume', 'cost'),
  reverseStatStages: 'none',
  clearStatStages: 'none',
  transferMarks: transferRelations,
  transferStatStages: combineRelations,
  changeStatStage: combineRelations,
  add: combineRelations,
  assign: combineRelations,
  setParameter: combineRelations,
  addParameterModifier: combineRelations,
  addTaggedParameterModifier: combineRelations,
  addSkillParameterModifier: combineRelations,
  addEffectParameterModifier: combineRelations,
  addSkillModifier: combineRelations,
  addMarkModifier: combineRelations,
  addEventModifier: combineRelations,
  bindTaggedParameter: readFields,
  shareEffort: 'none',
  fuse: 'none',
  separate: 'none',
  requireFusionPartner: 'none',
  transformPet: 'none',
  replaceSkill: 'none',
  transformSkill: combineRelations,
  removeSkillTransformation: 'none',
  bindAttribute: readFields,
  bindSkillAttribute: readFields,
}

export function applyRelations(action: object, operator: object, selection: MarkSelection) {
  collectInputs(action, operator)
  const operation = markOperators.get(operator)
  const rows = (operations.get(operator) ?? []).map(row =>
    !operation && (row.operation === 'add' || row.operation === 'transfer') && !row.target
      ? { ...row, target: selection.target }
      : row,
  )
  if (operation) rows.unshift(...selectionRows(selection, operation))
  if (selection.reads) rows.unshift(...selection.reads)
  if (rows.length) operations.set(action, rows)
}

type Bindings = Partial<Record<MarkParameterRole, SkillEffectParameter[]>>
const roles: Record<MarkParameterRole, readonly MarkOperation[]> = {
  stack: ['add', 'modify'],
  stackMultiplier: ['add', 'modify'],
  stackLimit: ['add', 'modify'],
  probability: ['add', 'consume', 'remove', 'modify', 'transfer'],
  probabilityMultiplier: ['add', 'consume', 'remove', 'modify', 'transfer'],
  cost: ['consume'],
  duration: ['add', 'modify'],
}

export function acceptsMarkParameterRole(role: MarkParameterRole, operation?: MarkOperation) {
  return Object.hasOwn(roles, role) && (operation === undefined || roles[role].includes(operation))
}

function acceptsMark(mark: BaseMark, target?: MarkTarget) {
  if (!target) return true
  if (target === 'selfPlayer' || target === 'opponentPlayer')
    return !mark.config.isShield && (!mark.scope || mark.scope === 'player')
  return !mark.scope || mark.scope === (target === 'field' ? 'battle' : 'pet')
}

export function compileMarkRelations(
  effect: object,
  definition: {
    id: string
    markRelations?: readonly MarkRelationDeclaration[]
    when?: object
    apply: object
  },
  refs: Readonly<Record<string, object>>,
  parameters: ReadonlyMap<unknown, SkillEffectParameter>,
) {
  const { id } = definition
  const fail = (reason: string): never => {
    throw new Error(`Invalid mark relation in ${id}: ${reason}`)
  }
  const inferred = [
    ...gatedOperations(definition.when, definition.apply),
    ...(definition.when ? (operations.get(definition.when) ?? []) : []),
  ]
  const declared: Operation[] = []
  for (const row of snapshotMarkRelations(definition.markRelations) ?? []) {
    if (
      !Object.hasOwn(markRelationTypes, row.operation) ||
      (row.operation === 'transfer'
        ? !markTargets.includes(row.from) || !markTargets.includes(row.target)
        : row.from !== undefined) ||
      (row.target !== undefined && !markTargets.includes(row.target))
    )
      fail('unknown operation or target')
    if (row.mark !== undefined) {
      for (const [name, ref] of Object.entries(row.parameters ?? {})) {
        const entry = parameters.get(ref)
        if (!entry) fail(`undeclared ${name} parameter`)
        if (
          !acceptsMarkParameterRole(name as MarkParameterRole, row.operation) ||
          typeof entry?.defaultValue !== 'number'
        )
          fail(`invalid ${name} binding for ${row.operation}`)
      }
      declared.push({ ...row, filters: [row.mark] })
    } else {
      const ids = markIds(row.markId)
      if (!ids.size) fail('missing mark ID')
      for (const markId of ids) declared.push({ ...row, markId })
    }
  }
  const build = (marks?: MarkCatalog) => {
    const rows = new Map<string, SkillMarkRelation & { parameters: Bindings }>()
    const stackAmounts = new Map<string, Set<number | 'default'> | null>()
    function include({ operation, markId, from, target, parameters: refs }: Operation, explicit = false) {
      if (!markId || typeof markId !== 'string' || !markId.trim()) return fail('missing mark ID')
      if (explicit && !target) {
        const inferred = [...rows.values()].filter(row => row.operation === operation && row.markId === markId)
        if (inferred.length > 1) fail(`ambiguous target for ${operation} ${markId}`)
        target = inferred[0]?.target
      }
      const key = JSON.stringify([operation, markId, from, target])
      const row = rows.get(key) ?? {
        effectId: id,
        operation,
        markId,
        ...(from && { from }),
        ...(target && { target }),
        parameters: {} as Bindings,
      }
      for (const [name, input] of Object.entries(refs ?? {})) {
        const role = name as MarkParameterRole
        const options = explicit ? [input] : Array.isArray(input) ? input : alternatives(input)
        for (const ref of options) {
          const entry = parameters.get(ref)
          if (!entry) {
            if (explicit) fail(`undeclared ${name} parameter for ${markId}`)
            continue
          }
          if (!acceptsMarkParameterRole(role, operation) || typeof entry.defaultValue !== 'number')
            fail(`invalid ${name} binding for ${operation}`)
          if (entry.markId && entry.markId !== markId) {
            if (explicit) fail(`${entry.name} refers to ${entry.markId}, not ${markId}`)
            continue
          }
          const bound = (row.parameters[role] ??= [])
          if (explicit && bound.length && !bound.includes(entry)) fail(`conflicting ${name} binding for ${markId}`)
          if (!bound.includes(entry)) bound.push(entry)
        }
      }
      // Descriptive declarations without an amount don't override an inferred amount.
      if (operation === 'add' && (!explicit || refs?.stack !== undefined)) {
        const known = stackAmounts.get(key) ?? new Set<number | 'default'>()
        if (stackAmounts.get(key) !== null) {
          for (const input of alternatives(refs?.stack)) {
            const value =
              input && typeof input === 'object' ? (literalValues.get(input) ?? declaredDefault(input)) : input
            if (input === undefined) known.add('default')
            else if (typeof value === 'number' && Number.isSafeInteger(value)) known.add(value)
            else {
              stackAmounts.set(key, null)
              break
            }
          }
          if (stackAmounts.get(key) !== null) stackAmounts.set(key, known)
        }
      }
      rows.set(key, row)
    }
    function expand(row: Operation, explicit: boolean) {
      if (!row.filters) return include(row, explicit)
      if (!marks) return
      for (const [markId, mark] of marks) {
        if (row.markId && row.markId !== markId) continue
        if (!acceptsMark(mark, row.from) || !acceptsMark(mark, row.target)) continue
        if (row.filters.every(filter => matchesMarkFilter(markId, mark, filter))) include({ ...row, markId }, explicit)
      }
    }
    for (const row of inferred) expand(row, false)
    for (const row of declared) expand(row, true)
    for (const entry of parameters.values()) {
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
          parameters: { [role]: refs[entry.name] },
        })
    }
    return Object.freeze(
      [...rows].map(([key, row]) => {
        for (const bindings of Object.values(row.parameters)) Object.freeze(bindings)
        Object.freeze(row.parameters)
        const amounts = stackAmounts.get(key)
        return Object.freeze({ ...row, ...(amounts?.size && { stackAmounts: Object.freeze([...amounts]) }) })
      }),
    )
  }
  const fixed = build()
  if (![...inferred, ...declared].some(row => row.filters)) {
    if (fixed.length) relations.set(effect, () => fixed)
    return
  }
  const cache = new WeakMap<MarkCatalog, readonly SkillMarkRelation[]>()
  relations.set(effect, marks => {
    if (!marks) return fixed
    const cached = cache.get(marks)
    if (cached) return cached
    const resolved = build(marks)
    cache.set(marks, resolved)
    return resolved
  })
}
