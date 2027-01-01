import {
  actions,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  targets,
  values,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { ownerPetValues } from '../../shared/attributes/pet-values'
import { changeDamageAmount } from '../../shared/damage/damage-actions'
import { nonEffectStrikeDamage, skillDamageBonus } from '../../shared/damage/damage-conditions'
import { markOnHit } from '../../shared/marks/apply-mark'
import { requireMark } from '../../shared/marks/mark-queries'
import { afterSkillCheck, beforeSkillHit } from '../../shared/skills/skill-events'
import { combatStats } from '../../shared/stat-stages/stage-operations'

const spa = ownerPetValues.statWithoutStages('spa')
const below100 = conditions.all(
  conditions.selfUsesSkill,
  nonEffectStrikeDamage,
  contexts.damageResult.condition((_, hits) => hits.some(hit => hit.dealtDamage < 100)),
)
const nextSkill = {
  triggers: [EffectTrigger.AfterUseSkillCheck] as const,
  when: conditions.selfUsesSkill,
  consumesStacks: 1 as const,
}

@effectGroup({ id: 'moth-strikes' })
export class MothStrikes {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const mark = (id: string) => requireMark(marks, id)
    const owner = targets.ownerPet
    const chance = numberParam({ default: 50, tags: ['skill_effect_probability'] })
    return defineEffects({
      effect_ability_reduce_strike_by_spa_tenth: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfBeDamaged, nonEffectStrikeDamage),
        apply: changeDamageAmount(spa.map(n => -Math.floor(n / 10))),
      },
      effect_emblem_add_spa_twelfth_to_strike: skillDamageBonus(spa.map(n => Math.floor(n / 12))),
      effect_skill_add_spa_sixth_to_strike_50_percent: {
        ...skillDamageBonus(
          spa.map(n => Math.floor(n / 6)),
          conditions.chance(chance),
        ),
        parameters: { chance },
      },
      effect_skill_gain_30_rage_and_chongnu_below_100_damage: {
        triggers: [EffectTrigger.OnDamage],
        when: below100,
        apply: actions.sequence(owner.apply(ops.addRage(30)), owner.apply(ops.addMark(mark('mark_chongnu')))),
      },
      effect_mark_add_power_30_to_next_skill: { ...nextSkill, apply: contexts.skillUse.apply(ops.addPower(30)) },
      effect_skill_clear_one_random_positive_opponent_stage: {
        ...beforeSkillHit(ctx => {
          const target = ctx.parent.actualTarget
          const stats = combatStats.filter(stat =>
            target?.marks.some(m => m.isActive && m.baseId === 'stat_stage_' + stat + '_up'),
          )
          if (!stats.length) return
          const stat = stats[ctx.read(values.randomInt(0, stats.length - 1))]!
          targets.skillTarget.apply(ops.clearStatStages({ stats: [stat], strategy: 'positive' }))(ctx)
        }),
        operations: [{ operation: 'clearStatStages', target: 'skillTarget' }],
      },
      effect_skill_gain_eqiming_above_100_damage: {
        triggers: [EffectTrigger.OnDamage],
        when: conditions.all(
          conditions.selfUsesSkill,
          nonEffectStrikeDamage,
          contexts.damageResult.condition((_, hits) => hits.some(hit => hit.dealtDamage > 100)),
        ),
        apply: owner.apply(ops.addMark(mark('mark_eqiming'))),
      },
      effect_mark_waive_next_non_climax_cost: {
        triggers: [EffectTrigger.OnMarkCreated],
        apply: owner.apply(ops.addSkillModifier({ exceptCategory: 'Climax' }, 'rage', 'override', 0)),
      },
      effect_mark_remove_after_non_climax_check: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: ctx => conditions.selfUsesSkill(ctx) && ctx.parent.category !== 'Climax',
        apply: targets.sourceMark.apply(ops.removeMark()),
      },
      effect_skill_add_mark_self_yuhua: markOnHit(owner, mark('mark_yuhua')),
      effect_skill_clear_negative_stages_below_100_damage: {
        triggers: [EffectTrigger.OnDamage],
        when: below100,
        apply: owner.apply(ops.clearStatStages({ strategy: 'negative' })),
      },
      effect_skill_add_mark_self_xifuzhili_3: markOnHit(owner, mark('mark_xifuzhili'), { stack: 3 }),
      effect_mark_lifesteal_quarter_per_strike: {
        triggers: [EffectTrigger.OnDamage],
        when: conditions.all(
          conditions.selfUsesSkill,
          nonEffectStrikeDamage,
          conditions.damageTargetBelongsToOtherPlayer,
        ),
        consumesStacks: 1,
        // Paying the third charge detaches the mark before the heal resolves.
        apply: targets.damageOriginPet.apply(ops.lifesteal(25)),
      },
      effect_skill_add_mark_opponent_xuanyi: markOnHit(targets.skillTarget, mark('mark_xuanyi')),
      effect_mark_reduce_def_50: {
        triggers: [EffectTrigger.OnMarkCreated],
        apply: owner.apply(ops.addAttributeModifier('def', 'delta', -50)),
      },
      effect_skill_double_power_and_hit_fire_flying_ice_shadow_fighting: afterSkillCheck(
        actions.sequence(contexts.skillUse.apply(ops.amplifyPower(2)), contexts.skillUse.apply(ops.setSureHit())),
        ctx =>
          ctx.parent.actualTarget?.elements.some(element =>
            ['Fire', 'Flying', 'Ice', 'Shadow', 'Fighting'].includes(element),
          ) ?? false,
      ),
      effect_skill_add_mark_self_baofazhiming: markOnHit(owner, mark('mark_baofazhiming')),
      effect_mark_add_100_crit_to_next_skill: { ...nextSkill, apply: contexts.skillUse.apply(ops.addCritRate(100)) },
    })
  }
}
