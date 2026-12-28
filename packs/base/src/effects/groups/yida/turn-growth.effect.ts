import {
  conditions,
  contexts,
  defineEffects,
  defineEffectState,
  EffectTrigger,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { requireMark, sourceMarkStacks } from '../../shared/marks/mark-queries'

const recovery = defineEffectState({ id: 'base:mianxi-recovery', type: 'number', default: 0 })

@effectGroup({ id: 'yida-turn-growth' })
export class TurnGrowthEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const waterfall = requireMark(marks, 'mark_baopu')
    return defineEffects({
      effect_ability_heal_10_more_each_turn_up_to_30: {
        operations: [{ operation: 'heal', target: 'self' }],
        triggers: [EffectTrigger.TurnEnd, EffectTrigger.OnSwitchOut],
        when: ctx =>
          ctx.trigger === EffectTrigger.OnSwitchOut ? conditions.ownerSwitchesOut(ctx) : conditions.ownerIsActive(ctx),
        apply: ctx => {
          if (ctx.trigger === EffectTrigger.OnSwitchOut) {
            ctx.ops.setEffectState(recovery, 0)
            return
          }
          const amount = Math.min(30, ctx.getEffectState(recovery) + 10)
          ctx.ops.setEffectState(recovery, amount)
          targets.ownerPet.apply(ops.heal(amount))(ctx)
        },
      },
      effect_emblem_gain_one_baopu_each_turn: {
        triggers: [EffectTrigger.TurnEnd],
        when: conditions.ownerIsActive,
        apply: targets.ownerPet.apply(ops.addMark(waterfall, { stack: 1 })),
      },
      effect_mark_add_cangbaizhipu_power_20_per_stack: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: ctx => conditions.ownerUsesSkill(ctx) && ctx.parent.skill.baseId === 'skill_cangbaizhipu',
        apply: contexts.skillUse.apply(ops.addPower(sourceMarkStacks.map(stack => stack * 20))),
      },
    })
  }
}
