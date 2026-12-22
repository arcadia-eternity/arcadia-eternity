import {
  actions,
  conditions,
  contexts,
  defineEffects,
  defineEffectState,
  EffectTrigger,
  numberParam,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { markOnHit } from '../../shared/marks/apply-mark'
import { requireMark } from '../../shared/marks/mark-queries'
import { multiplySkillPower } from '../../shared/skills/power'
import { afterSkillCheck, onSkillHit } from '../../shared/skills/skill-events'
import { modifySkills } from '../../shared/skills/skill-modifiers'

const nailPunchSkills = new Set([
  'skill_kuaisudingquan',
  'skill_erliandingquan',
  'skill_sanliandingquan',
  'skill_wuliandingquan',
  'skill_shiliandingquan',
])

function defenseDrop(probability: number) {
  const chance = numberParam({ default: probability, tags: ['skill_effect_probability'] })
  return {
    triggers: [EffectTrigger.BeforeHit] as const,
    priority: 0,
    parameters: { chance },
    when: conditions.all(conditions.selfUsesSkill, conditions.chance(chance)),
    apply: targets.opponentActive.apply(ops.changeStatStage('def', -1)),
  }
}

@effectGroup({ id: 'leijin' })
export class LeijinEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const nailPunch = requireMark(marks, 'mark_dingquan')
    const dizzy = requireMark(marks, 'mark_xuanyun')
    const primalRage = requireMark(marks, 'mark_yuanshinuhuo')
    const adamantRage = requireMark(marks, 'mark_jingangnuhuo')

    const boosted = defineEffectState({ id: 'base:miss-atk-boosted', type: 'boolean', default: false })

    return defineEffects({
      effect_ability_add_opponent_dingquan_on_nail_punch_hit: onSkillHit(
        targets.opponentActive.apply(ops.addMark(nailPunch, { stack: 1 })),
        contexts.skillUse.condition((_, events) => events.some(event => nailPunchSkills.has(event.skill.baseId))),
      ),
      effect_mark_consume_dingquan_21_stacks_and_add_self_xuanyun: {
        triggers: [EffectTrigger.OnStack],
        priority: 0,
        when: ctx => ctx.parent.existingMark === ctx.read(targets.sourceMark.first()) && ctx.parent.stacksAfter >= 21,
        apply: actions.sequence(
          targets.ownerPet.apply(ops.addMark(dizzy)),
          targets.sourceMark.apply(ops.consumeStacks(21)),
        ),
      },
      effect_emblem_reduce_yuanshinuhuo_and_jingangnuhuo_cost_5: modifySkills(
        { baseId: ['skill_yuanshinuhuo', 'skill_jingangnuhuo'] },
        'rage',
        'delta',
        -5,
      ),
      effect_skill_add_mark_self_yuanshinuhuo: markOnHit(targets.ownerPet, primalRage),
      effect_skill_add_mark_self_jingangnuhuo: markOnHit(targets.ownerPet, adamantRage),
      effect_mark_add_rage_15_per_turn: {
        triggers: [EffectTrigger.TurnEnd],
        priority: 0,
        when: conditions.ownerIsActive,
        apply: targets.ownerPet.apply(ops.addRage(15)),
      },
      effect_skill_power2x_if_lighter: multiplySkillPower(
        2,
        contexts.skillUse.condition((_, events) =>
          events.some(
            event => event.actualTarget !== undefined && event.pet.stat.weight < event.actualTarget.stat.weight,
          ),
        ),
      ),
      effect_skill_sure_hit_if_heavier: afterSkillCheck(
        contexts.skillUse.apply(ops.setSureHit()),
        contexts.skillUse.condition((_, events) =>
          events.some(
            event => event.actualTarget !== undefined && event.pet.stat.weight > event.actualTarget.stat.weight,
          ),
        ),
      ),
      effect_skill_raise_self_atk_1_stage_50_percent_per_miss_once: {
        triggers: [EffectTrigger.BeforeMultiHit, EffectTrigger.OnMiss],
        priority: 0,
        when: conditions.selfUsesSkill,
        apply: ctx => {
          if (ctx.trigger === EffectTrigger.BeforeMultiHit) {
            ctx.ops.setEffectState(boosted, false)
            return
          }
          if (ctx.getEffectState(boosted) || !conditions.chance(50)(ctx)) return
          ctx.ops.setEffectState(boosted, true)
          targets.ownerPet.apply(ops.changeStatStage('atk', 1))(ctx)
        },
      },
      effect_skill_reduce_opponent_def_1_stage_30_percent: defenseDrop(30),
    })
  }
}
