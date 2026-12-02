import {
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { requireMark } from './mark-queries'

const nailPunchSkills = new Set([
  'skill_kuaisudingquan',
  'skill_erliandingquan',
  'skill_sanliandingquan',
  'skill_wuliandingquan',
  'skill_shiliandingquan',
])
const rageBuffSkills = new Set(['skill_yuanshinuhuo', 'skill_jingangnuhuo'])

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

    return defineEffects({
      effect_ability_add_opponent_dingquan_on_nail_punch_hit: {
        triggers: [EffectTrigger.OnHit],
        priority: 0,
        when: conditions.all(
          conditions.selfUsesSkill,
          contexts.skillUse.condition((_, events) => events.some(event => nailPunchSkills.has(event.skill.baseId))),
        ),
        apply: targets.opponentActive.apply(ops.addMark(nailPunch, { stack: 1 })),
      },
      effect_mark_consume_dingquan_21_stacks_and_add_self_xuanyun: {
        triggers: [EffectTrigger.OnStack],
        priority: 0,
        when: ctx => ctx.parent.existingMark === ctx.read(targets.sourceMark.first()) && ctx.parent.stacksAfter >= 21,
        apply: ctx => {
          targets.ownerPet.apply(ops.addMark(dizzy))(ctx)
          targets.sourceMark.apply(ops.consumeStacks(21))(ctx)
        },
      },
      effect_emblem_reduce_yuanshinuhuo_and_jingangnuhuo_cost_5: {
        triggers: [EffectTrigger.BeforeUseSkillCheck],
        priority: 0,
        when: conditions.all(
          conditions.sourceOwnsEvent,
          contexts.skillUse.condition((_, events) => events.some(event => rageBuffSkills.has(event.skill.baseId))),
        ),
        apply: contexts.skillUse
          .property('rage')
          .apply(ops.assign(contexts.skillUse.select(event => Math.max(0, event.rage - 5)).first())),
      },
      effect_skill_add_mark_self_yuanshinuhuo: {
        triggers: [EffectTrigger.OnHit],
        priority: 0,
        when: conditions.selfUsesSkill,
        apply: targets.ownerPet.apply(ops.addMark(primalRage)),
      },
      effect_skill_add_mark_self_jingangnuhuo: {
        triggers: [EffectTrigger.OnHit],
        priority: 0,
        when: conditions.selfUsesSkill,
        apply: targets.ownerPet.apply(ops.addMark(adamantRage)),
      },
      effect_mark_add_rage_15_per_turn: {
        triggers: [EffectTrigger.TurnEnd],
        priority: 0,
        when: conditions.ownerIsActive,
        apply: targets.ownerPet.apply(ops.addRage(15)),
      },
      effect_skill_power2x_if_lighter: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        priority: 0,
        when: conditions.all(
          conditions.selfUsesSkill,
          contexts.skillUse.condition((_, events) =>
            events.some(
              event => event.actualTarget !== undefined && event.pet.stat.weight < event.actualTarget.stat.weight,
            ),
          ),
        ),
        apply: contexts.skillUse.apply(ops.amplifyPower(2)),
      },
      effect_skill_sure_hit_if_heavier: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        priority: 0,
        when: conditions.all(
          conditions.selfUsesSkill,
          contexts.skillUse.condition((_, events) =>
            events.some(
              event => event.actualTarget !== undefined && event.pet.stat.weight > event.actualTarget.stat.weight,
            ),
          ),
        ),
        apply: contexts.skillUse.apply(ops.setSureHit()),
      },
      effect_skill_raise_self_atk_1_stage_on_miss: {
        triggers: [EffectTrigger.OnMiss],
        priority: 0,
        when: conditions.selfUsesSkill,
        apply: targets.ownerPet.apply(ops.changeStatStage('atk', 1)),
      },
      effect_skill_reduce_opponent_def_1_stage_30_percent: defenseDrop(30),
      effect_skill_reduce_opponent_def_1_stage_75_percent: defenseDrop(75),
    })
  }
}
