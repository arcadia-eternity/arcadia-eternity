import {
  conditions,
  numberParam,
  ops,
  scalarParameterSchema,
  type BaseMark,
  type Pet,
  type Selector,
} from '@arcadia-eternity/battle/authoring'
import { onSkillHit } from '../skills/skill-events'

type Mark = Parameters<typeof ops.addMark>[0]
type Options = Parameters<typeof ops.addMark>[1]

export function markCount(amount: number, markId?: string) {
  return numberParam({
    default: amount,
    markId,
    schema: scalarParameterSchema({ kind: 'number', integer: true, minimum: 0 }),
  })
}

export function markFactor(factor: number, markId: string) {
  return numberParam({ default: factor, markId, schema: scalarParameterSchema({ kind: 'number', minimum: 0 }) })
}

export function stackAmount(amount: number, markId: string | undefined, ...tags: string[]) {
  return numberParam({
    default: amount,
    markId,
    schema: scalarParameterSchema({ kind: 'number', integer: true, minimum: 0 }),
    tags: ['skill_effect_stack', ...tags],
  })
}

function markApplication(target: Selector<Pet>, mark: Mark, options?: Options) {
  const stack =
    typeof options?.stack === 'number' ? stackAmount(options.stack, 'id' in mark ? mark.id : undefined) : undefined
  const parameters: Record<string, ReturnType<typeof numberParam>> = {}
  if (stack) parameters.stack = stack
  return {
    apply: target.apply(ops.addMark(mark, stack ? { ...options, stack } : options)),
    parameters,
  }
}

export function markOnHit(target: Selector<Pet>, mark: Mark, options?: Options) {
  const { apply, parameters } = markApplication(target, mark, options)
  return { ...onSkillHit(apply), parameters }
}

// The parameter key and aliases are also used by existing parameter profiles.
export function chanceToMarkOnHit(
  target: Selector<Pet>,
  mark: Mark,
  percent: number,
  options?: Options,
  aliases: string[] = [],
) {
  const chance = numberParam({
    default: percent,
    markId: 'id' in mark ? mark.id : undefined,
    tags: ['skill_effect_probability'],
    legacyAliases: aliases,
  })
  const { apply, parameters } = markApplication(target, mark, options)
  return {
    ...onSkillHit(apply, conditions.chance(chance)),
    parameters: { ...parameters, condition_1_percent: chance },
  }
}

export function stackedMarkOnHit(target: Selector<Pet>, mark: BaseMark, amount: number, stackTag: string) {
  const stack = stackAmount(amount, mark.id, stackTag)
  return { ...markOnHit(target, mark, { stack }), parameters: { stack } }
}
