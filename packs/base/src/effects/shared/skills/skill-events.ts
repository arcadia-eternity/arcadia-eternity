import {
  conditions,
  EffectTrigger,
  type Action,
  type Condition,
  type Trigger,
} from '@arcadia-eternity/battle/authoring'

function onOwnSkill<T extends Trigger>(trigger: T) {
  return (apply: Action<T>, ...requirements: Condition<T>[]) => ({
    triggers: [trigger] as const,
    when: conditions.all(conditions.selfUsesSkill, ...requirements),
    apply,
  })
}

export const afterSkillCheck = onOwnSkill(EffectTrigger.AfterUseSkillCheck)
export const beforeSkillHit = onOwnSkill(EffectTrigger.BeforeHit)
export const onSkillHit = onOwnSkill(EffectTrigger.OnHit)
