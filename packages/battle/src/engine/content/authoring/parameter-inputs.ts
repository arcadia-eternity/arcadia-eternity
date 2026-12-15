import { scalarParameterSchema } from '../scalar-parameter-schema'
import type { EffectParameterRole, MarkParameterRole, ops } from './contracts'
import { declareParameter } from './parameters'

const integer = scalarParameterSchema({ kind: 'number', integer: true })
const count = scalarParameterSchema({ kind: 'number', integer: true, minimum: 0 })
const positive = scalarParameterSchema({ kind: 'number', integer: true, minimum: 1 })
const magnitude = scalarParameterSchema({ kind: 'number', minimum: 0 })

export const effectRoles = {
  rageGain: magnitude,
  rageLoss: magnitude,
  heal: magnitude,
  damage: magnitude,
  damageDelta: undefined,
  damagePercent: undefined,
  powerDelta: undefined,
  powerMultiplier: magnitude,
  stageDelta: integer,
  hitCount: positive,
  hitCountDelta: integer,
  critRateDelta: undefined,
  accuracyDelta: undefined,
  accuracy: magnitude,
  triggerChance: undefined,
}

const schemas = { ...effectRoles, stack: count, duration: integer, cost: positive }
type Role = keyof typeof schemas
type Input = { ref: object; role: Role; markId?: string; initial?: number }
const inputs = new WeakMap<object, readonly Input[]>()
const branches = new WeakMap<object, readonly unknown[]>()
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

export function collectInputs(result: object, ...parts: unknown[]) {
  const found = parts.flatMap(part =>
    part && (typeof part === 'function' || typeof part === 'object') ? (inputs.get(part) ?? []) : [],
  )
  if (found.length) inputs.set(result, [...new Set(found)])
}

const amounts = {
  addRage: 'rageGain',
  reduceRage: 'rageLoss',
  heal: 'heal',
  dealDamage: 'damage',
  addPower: 'powerDelta',
  amplifyPower: 'powerMultiplier',
  addCritRate: 'critRateDelta',
  addMultihitResult: 'hitCountDelta',
  setMultihit: 'hitCount',
  addAccuracy: 'accuracyDelta',
  setAccuracy: 'accuracy',
  addMarkDuration: 'duration',
  addStacks: 'stack',
  consumeStacks: 'cost',
  payDamageStacks: 'cost',
} as const satisfies Partial<Record<keyof typeof ops, Role>>

export function prepareInputs(name: keyof typeof ops | 'chance', args: unknown[]) {
  const found: Input[] = []
  function bind(input: unknown, role: Role, markId?: string) {
    const value = numericLiteral(input)
    for (const ref of alternatives(value)) {
      if (!ref || typeof ref !== 'object') continue
      const initial = literalValues.get(ref)
      if (initial !== undefined || 'parameter' in ref) found.push({ ref, role, initial, markId })
    }
    return value
  }
  function damage(input: unknown) {
    const change = input as Parameters<typeof ops.modifyDamage>[0]
    return {
      percent: change.percent === 0 ? 0 : bind(change.percent, 'damagePercent'),
      delta: change.delta === 0 ? 0 : bind(change.delta, 'damageDelta'),
    }
  }
  if (name === 'chance') args[0] = bind(args[0], 'triggerChance')
  else if (name === 'changeStatStage') args[1] = bind(args[1], 'stageDelta')
  else if (name === 'modifyDamage') args[0] = damage(args[0])
  else if (name === 'addMark' && args[1]) {
    const [mark, options] = args as Parameters<typeof ops.addMark>
    const id = 'id' in mark ? mark.id : undefined
    const stack = options?.stack
    args[1] = {
      ...options,
      stack: stack === 1 && 'config' in mark && (mark.config.maxStacks ?? 1) === 1 ? stack : bind(stack, 'stack', id),
      duration: bind(options?.duration, 'duration', id),
    }
  } else if (Object.hasOwn(amounts, name)) {
    args[0] = bind(args[0], amounts[name as keyof typeof amounts])
    if (name === 'payDamageStacks') {
      if (args[1]) args[1] = damage(args[1])
      if (args[2]) args[2] = damage(args[2])
    }
  }
  return (operator: object) => {
    if (found.length) inputs.set(operator, [...(inputs.get(operator) ?? []), ...found])
  }
}

export function resolveInputs(definition: {
  when?: object
  apply: object
  parameters?: Readonly<Record<string, object>>
}) {
  const parameters = { ...definition.parameters }
  const roles = new Map<object, Set<EffectParameterRole>>()
  let negated: Set<object> | undefined
  const seen = new Set<object>()
  for (const root of [definition.when, definition.apply]) {
    if (!root) continue
    for (const { ref, role: inputRole, initial, markId } of inputs.get(root) ?? []) {
      const negate = inputRole === 'rageGain' && initial !== undefined && initial < 0
      const role = negate ? 'rageLoss' : inputRole
      if (initial !== undefined && !seen.has(ref)) {
        seen.add(ref)
        let name: string = role
        let suffix = 1
        while (Object.hasOwn(parameters, name)) name = `${role}${++suffix}`
        parameters[name] = ref
        if (negate) (negated ??= new Set()).add(ref)
        declareParameter(ref, { default: negate ? -initial : initial, markId, schema: schemas[role] }, 'number')
      }
      if (!isEffectRole(role)) continue
      const bound = roles.get(ref) ?? new Set<EffectParameterRole>()
      bound.add(role)
      roles.set(ref, bound)
    }
  }
  return { parameters, roles, negated }
}

export function isEffectRole(role: EffectParameterRole | MarkParameterRole): role is EffectParameterRole {
  return Object.hasOwn(effectRoles, role)
}
