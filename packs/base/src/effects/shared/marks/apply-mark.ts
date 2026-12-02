import { conditions, numberParam, ops, type Pet, type Selector } from '@arcadia-eternity/battle/authoring'
import { onSkillHit } from '../skills/skill-events'

type Mark = Parameters<typeof ops.addMark>[0]
type Options = Parameters<typeof ops.addMark>[1]

export function markOnHit(target: Selector<Pet>, mark: Mark, options?: Options) {
  return onSkillHit(target.apply(ops.addMark(mark, options)))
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
  return {
    ...onSkillHit(target.apply(ops.addMark(mark, options)), conditions.chance(chance)),
    parameters: { condition_1_percent: chance },
  }
}

export function stackedMarkOnHit(target: Selector<Pet>, mark: Mark, amount: number, stackTag: string) {
  const stack = numberParam({ default: amount, tags: ['skill_effect_stack', stackTag], legacyAliases: [] })
  return { ...markOnHit(target, mark, { stack }), parameters: { stack } }
}
