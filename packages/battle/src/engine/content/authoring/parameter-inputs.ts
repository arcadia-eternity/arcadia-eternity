import { scalarParameterSchema } from '../scalar-parameter-schema'
import type { AuthoredOperation, SkillParameterRole, ops, MarkRelationDeclaration } from './contracts'
import { declareParameter, declaredDefault } from './parameters'
import { bounds, type Role } from './parameter-roles'

const schemas = new Map(
  Object.entries(bounds).map(
    ([role, limits]) => [role, limits && scalarParameterSchema({ kind: 'number', ...limits })] as const,
  ),
)
type Input = { ref: object; role: Role; markId?: string; initial?: number; negate?: boolean }
export type OperationInput = { ref: object; role?: Role; branch?: object }
const inputs = new WeakMap<object, readonly Input[]>()
const branches = new WeakMap<object, readonly unknown[]>()
const formulas = new WeakMap<object, readonly object[]>()
export const literalValues = new WeakMap<object, number>()

export function numericLiteral(input: unknown) {
  if (typeof input !== 'number' || !Number.isFinite(input)) return input
  const token = {}
  literalValues.set(token, input)
  return token
}

export function trackBranches(result: object, yes: unknown, no: unknown) {
  branches.set(result, [...new Set([...alternatives(yes), ...alternatives(no)])])
}

export function alternatives(input: unknown): readonly unknown[] {
  return input && typeof input === 'object' ? (branches.get(input) ?? [input]) : [input]
}

export function trackFormula(result: object, parts: readonly object[]) {
  const refs = parts.flatMap(alternatives).flatMap(part => {
    if (!part || typeof part !== 'object') return []
    return typeof declaredDefault(part) === 'number' ? [part] : (formulas.get(part) ?? [])
  })
  if (refs.length) formulas.set(result, [...new Set(refs)])
}

export function collectInputs(result: object, ...parts: unknown[]) {
  const found = parts.flatMap(part =>
    part && (typeof part === 'function' || typeof part === 'object') ? (inputs.get(part) ?? []) : [],
  )
  if (found.length) inputs.set(result, [...new Set(found)])
}

const operatorInputs = {
  castSkill: 'none',
  deferSkillDamage: 'delay',
  setSkill: 'none',
  executeKill: 'none',
  addTemporaryEffect: 'none',
  setIgnoreShield: 'none',
  setSkillSureHit: 'none',
  addAttributeModifier: 'none',
  addSkillAttributeModifier: 'none',
  disableContext: 'none',
  win: 'none',
  disableSelections: 'none',
  addMark: 'markOptions',
  setMarkDuration: 'duration',
  setMarkStack: 'stack',
  setStatLevelMarkLevel: 'stageLevel',
  setMarkMaxStack: 'stackLimit',
  setMarkTransferOnSwitch: 'none',
  setMinimumTypeMultiplier: 'minimumTypeMultiplier',
  setSureHit: 'none',
  setSureMiss: 'none',
  setSureCrit: 'none',
  setSureNoCrit: 'none',
  setActualTarget: 'none',
  setIgnoreStageStrategy: 'none',
  cancelDamage: 'none',
  preventDamage: 'prevention',
  preventDamagePoints: ['preventionPoints', 'cost'],
  preventDamageFraction: ['preventionFraction', 'cost'],
  replaceDamageWithHeal: ['damageHealFraction', 'cost'],
  surviveDamage: ['survivalHp', 'cost'],
  redirectDamage: 'none',
  spendRageForHit: 'rageDamageCoefficient',
  payDamageStacks: 'damagePayment',
  modifyDamage: 'damageChange',
  modifyHeal: 'healChange',
  modifyRage: 'rageChange',
  setDamageThreshold: 'threshold',
  setMinimumRageBalance: 'rageFloor',
  limitRageGain: 'rageGainLimit',
  setRage: 'rage',
  addRage: 'rageGain',
  reduceRage: 'rageLoss',
  heal: 'heal',
  lifesteal: 'lifestealPercent',
  healByMaxHp: 'healMaxHpPercent',
  healByLostHp: 'healLostHpPercent',
  reflectDamage: 'reflectDamagePercent',
  dealDamage: 'damage',
  addPower: 'powerDelta',
  amplifyPower: 'powerMultiplier',
  addCritRate: 'critRateDelta',
  addMultihitResult: 'hitCountDelta',
  setMultihit: 'hitCount',
  addAccuracy: 'accuracyDelta',
  setAccuracy: 'accuracy',
  addMarkDuration: 'durationDelta',
  addStacks: 'stack',
  consumeStacks: 'cost',
  removeMark: 'none',
  refreshMarkDuration: 'none',
  reverseStatStages: 'none',
  clearStatStages: 'none',
  transferMarks: 'transfer',
  transferStatStages: 'none',
  changeStatStage: [null, 'stageDelta'],
  add: 'none',
  assign: 'none',
  setParameter: 'none',
  addParameterModifier: 'none',
  addTaggedParameterModifier: 'none',
  addSkillParameterModifier: 'none',
  addEffectParameterModifier: 'none',
  addSkillModifier: 'none',
  addMarkModifier: 'none',
  addEventModifier: 'none',
  bindTaggedParameter: 'none',
  shareEffort: 'none',
  fuse: 'none',
  separate: 'none',
  requireFusionPartner: 'none',
  transformPet: 'none',
  replaceSkill: 'none',
  transformSkill: 'none',
  removeSkillTransformation: 'none',
  bindAttribute: 'none',
  bindSkillAttribute: 'none',
} as const satisfies Record<
  keyof typeof ops,
  | Role
  | readonly (Role | null)[]
  | 'none'
  | 'delay'
  | 'transfer'
  | 'markOptions'
  | 'prevention'
  | 'damagePayment'
  | 'threshold'
  | 'damageChange'
  | 'healChange'
  | 'rageChange'
>

export function prepareInputs(name: keyof typeof ops | 'chance', args: unknown[]) {
  const found: Input[] = []
  const computed: OperationInput[] = []
  function bind(input: unknown, role: Role, markId?: string) {
    const value = numericLiteral(input)
    for (const ref of alternatives(value)) {
      if (!ref || typeof ref !== 'object') continue
      const initial = literalValues.get(ref)
      if (role === 'duration' && initial === -1) continue
      if (initial !== undefined || 'parameter' in ref) {
        const negate = role === 'rageGain' && initial !== undefined && initial < 0
        found.push({ ref, role: negate ? 'rageLoss' : role, initial, markId, negate })
      } else for (const parameter of formulas.get(ref) ?? []) computed.push({ ref: parameter, branch: ref })
    }
    return value
  }
  function adjustment(input: unknown, kind: 'heal' | 'rage' | 'damage') {
    const change = input as Parameters<typeof ops.modifyDamage>[0]
    return {
      percent: change.percent === 0 ? 0 : bind(change.percent, `${kind}Percent`),
      delta: change.delta === 0 ? 0 : bind(change.delta, `${kind}Delta`),
    }
  }
  const spec = name === 'chance' ? 'triggerChance' : operatorInputs[name]
  if (typeof spec !== 'string') {
    spec.forEach((role, index) => {
      if (role && args[index] !== undefined) args[index] = bind(args[index], role)
    })
  } else if (spec === 'damageChange') args[0] = adjustment(args[0], 'damage')
  else if (spec === 'healChange') args[0] = adjustment(args[0], 'heal')
  else if (spec === 'rageChange') args[0] = adjustment(args[0], 'rage')
  else if (spec === 'threshold') {
    const { min, max } = args[0] as Parameters<typeof ops.setDamageThreshold>[0]
    args[0] = { min: bind(min, 'damageMin'), max: bind(max, 'damageMax') }
  } else if (spec === 'prevention') {
    const [options] = args as Parameters<typeof ops.preventDamage>
    if (options)
      args[0] = {
        amount: bind(options.amount, 'preventionAmount'),
        fraction: bind(options.fraction, 'preventionFraction'),
        stacks: bind(options.stacks, 'cost'),
      }
  } else if (spec === 'delay') {
    const [, timing] = args as Parameters<typeof ops.deferSkillDamage>
    args[1] =
      'afterTurns' in timing
        ? { ...timing, afterTurns: bind(timing.afterTurns, 'delayTurns') }
        : { ...timing, afterActions: bind(timing.afterActions, 'delayActions') }
  } else if (spec === 'transfer') {
    const [, options] = args as Parameters<typeof ops.transferMarks>
    if (options) args[1] = { stackBonus: bind(options.stackBonus, 'transferStackBonus') }
  } else if (spec === 'markOptions') {
    const [mark, options] = args as Parameters<typeof ops.addMark>
    const id = 'id' in mark ? mark.id : undefined
    const stack = options?.stack
    if (options)
      args[1] = {
        ...options,
        stack: stack === 1 && 'config' in mark && (mark.config.maxStacks ?? 1) === 1 ? stack : bind(stack, 'stack', id),
        duration: bind(options?.duration, 'duration', id),
      }
  } else if (spec === 'damagePayment') {
    args[0] = bind(args[0], 'cost')
    if (args[1]) args[1] = adjustment(args[1], 'damage')
    if (args[2]) args[2] = adjustment(args[2], 'damage')
  } else if (spec !== 'none') args[0] = bind(args[0], spec)
  return (operator: object) => {
    if (found.length) inputs.set(operator, [...(inputs.get(operator) ?? []), ...found])
    return computed.length ? [...found, ...computed] : found
  }
}

export function resolveInputs(definition: {
  when?: object
  apply: object
  parameters?: Readonly<Record<string, object>>
  operations?: readonly AuthoredOperation[]
  markRelations?: readonly MarkRelationDeclaration[]
  consumesStacks?: number | 'all'
}) {
  const parameters = { ...definition.parameters }
  const roles = new Map<object, Set<SkillParameterRole>>()
  let negated: Set<object> | undefined
  const seen = new Set<object>()
  const found = [definition.when, definition.apply].flatMap(root => (root ? (inputs.get(root) ?? []) : []))
  let activation: object | undefined
  if (typeof definition.consumesStacks === 'number') {
    activation = {}
    found.push({ ref: activation, role: 'cost', initial: definition.consumesStacks })
  }
  for (const { ref, role, initial, markId, negate } of found) {
    if (initial !== undefined && !seen.has(ref)) {
      seen.add(ref)
      const prefix = role === 'durationDelta' ? 'duration' : role
      let name: string = prefix
      let suffix = 1
      while (Object.hasOwn(parameters, name)) name = `${prefix}${++suffix}`
      parameters[name] = ref
      if (negate) (negated ??= new Set()).add(ref)
      declareParameter(ref, { default: negate ? -initial : initial, markId, schema: schemas.get(role) }, 'number')
    }
    const bound = roles.get(ref) ?? new Set<SkillParameterRole>()
    bound.add(role)
    roles.set(ref, bound)
  }
  for (const relation of [...(definition.markRelations ?? []), ...(definition.operations ?? [])]) {
    if (typeof relation === 'string') continue
    for (const [role, ref] of Object.entries(relation.parameters ?? {})) {
      const bound = roles.get(ref) ?? new Set<SkillParameterRole>()
      bound.add(role as SkillParameterRole)
      roles.set(ref, bound)
    }
  }
  return { parameters, roles, negated, activation }
}
