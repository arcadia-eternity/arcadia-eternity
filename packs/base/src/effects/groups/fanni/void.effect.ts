import {
  actions,
  checks,
  conditions,
  contexts,
  defineEffects,
  defineEffectState,
  EffectTrigger,
  numberParam,
  ops,
  targets,
  values,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { nonEffectStrikeDamage, skillDamageBonus } from '../../shared/damage/damage-conditions'
import { markOnHit, chanceToMarkOnHit } from '../../shared/marks/apply-mark'
import { activeOwnerMarks, requireMark } from '../../shared/marks/mark-queries'
import { afterSkillCheck, onSkillHit } from '../../shared/skills/skill-events'
import { chanceToChangeStage } from '../../shared/stat-stages/chance-on-hit'

const uses = defineEffectState({ id: 'base:gather-momentum-uses', type: 'number', default: 0 })
const status = targets.skillTargetMarks.byMark({ tag: ['status'] }).where(m => m.isActive && !m.isSuppressed)
const afflicted = status.condition(checks.exists())
const voidMarks = targets.skillTargetMarks.byMarkId('mark_lingnengxukong').where(m => m.isActive && !m.isSuppressed)
const owner = targets.ownerPet
const target = targets.skillTarget
const focus = activeOwnerMarks('mark_jinnian')
const hitCounts = [1, 2, 3, 4] as const

@effectGroup({ id: 'psychic-void' })
export class PsychicVoid {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const mark = (id: string) => requireMark(marks, id)
    const ailments = ['mark_zhongdu', 'mark_liuxie', 'mark_tangshang', 'mark_shiming'].map(id =>
      target.apply(ops.addMark(mark(id))),
    )
    const chance = numberParam({ default: 45, tags: ['skill_effect_probability'] })
    const weaken = () => numberParam({ default: 35, tags: ['skill_effect_probability'] })
    return defineEffects({
      effect_ability_add_lingnengxukong_on_opponent_status: {
        triggers: [EffectTrigger.OnAnyMarkAdded, EffectTrigger.OnStack],
        when: ctx => {
          const event = ctx.trigger === EffectTrigger.OnStack ? ctx.parent.parent : ctx.parent
          return (
            conditions.ownerIsActive(ctx) &&
            event.target === ctx.read(targets.opponentActive.first()) &&
            event.baseMark.tags.includes('status')
          )
        },
        apply: targets.opponentActive.apply(ops.addMark(mark('mark_lingnengxukong'))),
      },
      effect_emblem_refresh_random_status_20_percent_on_damage: {
        triggers: [EffectTrigger.OnDamage],
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage, afflicted, conditions.chance(20)),
        operations: [{ operation: 'refreshMarkDuration', target: 'skillTarget' }],
        apply: ctx => {
          const selected = ctx.read(status.shuffled().first())
          if (selected) status.where(m => m.id === selected.id).apply(ops.refreshMarkDuration())(ctx)
        },
      },
      effect_skill_random_status_45_percent_or_consume_jinnian: {
        ...onSkillHit(
          actions.custom([...ailments, focus.apply(ops.removeMark())], ctx => {
            if (ctx.read(focus.first())) focus.apply(ops.removeMark())(ctx)
            else if (!conditions.chance(chance)(ctx)) return
            ailments[ctx.read(values.randomInt(0, ailments.length - 1))]!(ctx)
          }),
        ),
        parameters: { chance },
      },
      effect_skill_add_mark_self_nengyuanfengbao: markOnHit(owner, mark('mark_nengyuanfengbao')),
      effect_mark_lower_random_attack_on_damage_65_percent: {
        triggers: [EffectTrigger.OnDamage],
        when: conditions.all(conditions.selfBeDamaged, nonEffectStrikeDamage, conditions.chance(65)),
        apply: actions.choose(
          conditions.chance(50),
          targets.damageOriginPet.apply(ops.changeStatStage('atk', -1)),
          targets.damageOriginPet.apply(ops.changeStatStage('spa', -1)),
        ),
      },
      effect_skill_reduce_opponent_atk_1_stage_35_percent: chanceToChangeStage(target, 'atk', -1, weaken()),
      effect_skill_reduce_opponent_spa_1_stage_35_percent: chanceToChangeStage(target, 'spa', -1, weaken()),
      effect_skill_sure_hit_against_status: afterSkillCheck(contexts.skillUse.apply(ops.setSureHit()), afflicted),
      effect_skill_add_mark_self_jinnian: markOnHit(owner, mark('mark_jinnian')),
      effect_skill_add_mark_self_nianlidun: markOnHit(owner, mark('mark_nianlidun')),
      effect_skill_add_crit_15_per_use_max_45: {
        ...afterSkillCheck(ctx => {
          const count = Math.min(3, ctx.getEffectState(uses) + 1)
          ctx.ops.setEffectState(uses, count)
          contexts.skillUse.apply(ops.addCritRate(count * 15))(ctx)
        }),
        operations: ['addCritRate'],
      },
      effect_skill_add_hit_per_target_boost_max_4: {
        ...afterSkillCheck(ctx => {
          const layers =
            ctx.parent.actualTarget?.marks.reduce(
              (sum, m) => sum + (m.isActive && !m.isSuppressed && /^stat_stage_.*_up$/.test(m.baseId) ? m.stack : 0),
              0,
            ) ?? 0
          contexts.skillUse.apply(ops.setMultihit(hitCounts[Math.min(3, layers)]!))(ctx)
        }),
        operations: ['setMultihit'],
      },
      effect_skill_confuse_target_15_percent: chanceToMarkOnHit(target, mark('mark_hunluan'), 15),
      effect_skill_add_mark_self_nianzhou: markOnHit(owner, mark('mark_nianzhou')),
      effect_mark_remove_after_next_attack: {
        triggers: [EffectTrigger.SkillUseEnd],
        when: ctx => conditions.selfUsesSkill(ctx) && ctx.parent.category !== 'Status',
        apply: targets.sourceMark.apply(ops.removeMark()),
      },
      effect_skill_add_30_damage_against_no_status: skillDamageBonus(30, conditions.not(afflicted)),
      effect_skill_consume_lingnengxukong_for_40_power_per_stack: afterSkillCheck(
        actions.sequence(
          contexts.skillUse.apply(ops.addPower(voidMarks.first().map(m => 40 * m.stack))),
          voidMarks.apply(ops.consumeStacks('all')),
        ),
        voidMarks.condition(checks.exists()),
      ),
    })
  }
}
