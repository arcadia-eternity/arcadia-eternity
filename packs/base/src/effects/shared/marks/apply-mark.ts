import { conditions, numberParam, ops, type Pet, type Selector } from '@arcadia-eternity/battle/authoring'
import { onSkillHit } from '../skills/skill-events'

type Mark = Parameters<typeof ops.addMark>[0]
type Options = Parameters<typeof ops.addMark>[1]

function markApplication(target: Selector<Pet>, mark: Mark, options?: Options) {
  const stack =
    typeof options?.stack === 'number'
      ? numberParam({ default: options.stack, tags: ['skill_effect_stack'] })
      : undefined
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
  const chance = numberParam({ default: percent, tags: ['skill_effect_probability'], legacyAliases: aliases })
  const { apply, parameters } = markApplication(target, mark, options)
  return {
    ...onSkillHit(apply, conditions.chance(chance)),
    parameters: { ...parameters, condition_1_percent: chance },
  }
}

export function stackedMarkOnHit(target: Selector<Pet>, mark: Mark, amount: number, stackTag: string) {
  const stack = numberParam({ default: amount, tags: ['skill_effect_stack', stackTag], legacyAliases: [] })
  return { ...markOnHit(target, mark, { stack }), parameters: { stack } }
}
