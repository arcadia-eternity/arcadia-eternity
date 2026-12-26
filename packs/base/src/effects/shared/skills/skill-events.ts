import {
  conditions,
  EffectTrigger,
  targets,
  type Action,
  type Condition,
  type Parameter,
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

export const skillDefeatsOpponent: Condition<EffectTrigger.OnDefeat> = ctx =>
  conditions.selfUsesSkill(ctx) && ctx.parent.target.owner === ctx.read(targets.opponentPlayer.first())

export function chanceAcrossHits(chance: Parameter<number>): Condition<EffectTrigger.BeforeHit | EffectTrigger.OnHit> {
  return ctx => {
    const cast = ctx.parent
    const percent = Math.min(100, Math.max(0, ctx.read(chance)))
    const hits = cast.battle.combineMultihitPower && cast.category !== 'Status' ? 1 : cast.multihitResult
    const perHit = hits > 1 ? 100 * (1 - (1 - percent / 100) ** (1 / hits)) : percent
    return conditions.chance(perHit)(ctx)
  }
}
