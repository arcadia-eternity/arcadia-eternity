import { legacyMultihit } from '../../shared/skills/legacy-multihit'
import {
  actions,
  attributeModifierPoints,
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
import { markOnHit } from '../../shared/marks/apply-mark'
import { activeOwnerMarks, ownerHasActiveMark, requireMark } from '../../shared/marks/mark-queries'
import { multiplySkillPower } from '../../shared/skills/power'
import { beforeSkillHit, onSkillHit } from '../../shared/skills/skill-events'
import { nonStatusSkillUse } from '../../shared/skills/skill-queries'
import { stageOperations } from '../../shared/stat-stages/stage-operations'

const owner = targets.ownerPet
const target = targets.skillTarget
const malice = activeOwnerMarks('mark_xienian')
const amount = malice.first().map(mark => mark.stack)
const hasMalice = malice.condition(checks.exists())
const delusion = targets.skillTargetMarks.byMarkId('mark_miwang').where(m => m.isActive && !m.isSuppressed)
const deluded = delusion.condition(checks.exists())
const removeDelusion = delusion.apply(ops.removeMark())
const injuredTurn = defineEffectState({ id: 'base:last-injured-turn', type: 'number', default: -1 })
const strike = conditions.all(
  conditions.selfUsesSkill,
  nonEffectStrikeDamage,
  conditions.damageTargetBelongsToOtherPlayer,
)
const loss = contexts.damageResult.select(hit => hit.hpLoss).first()

@effectGroup({ id: 'malice-and-delusion' })
export class MaliceEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const mark = (id: string) => requireMark(marks, id)
    const evil = mark('mark_xienian')
    const confused = mark('mark_miwang')
    const fear = mark('mark_haipa')
    const waiveRage = contexts.skillUse.property('rage').apply(ops.assign(0))
    const chance = numberParam({ default: 70, markId: 'mark_hunluan', tags: ['skill_effect_probability'] })
    const rate = values.choose(ownerHasActiveMark('mark_emblem_weishe'), 50, 30)
    const attackPenalty = targets.sourceMark
      .first()
      .capture({ key: 'source', scope: 'binding' })
      .attribute('stack')
      .follow({ key: 'hits' })
      .map(n => attributeModifierPoints(-30 * n))
    return defineEffects({
      // 世间万恶 replaces the normal rate. 幻象白昼 releases the full reserve after its strike.
      effect_ability_gain_xienian_from_strike_damage: {
        triggers: [EffectTrigger.OnDamage],
        when: conditions.all(
          strike,
          contexts.skillUse.condition((_, casts) => casts.some(c => c.skill.baseId !== 'skill_shijianwane')),
        ),
        apply: owner.apply(
          ops.addMark(evil, { stack: values.combine(loss, rate, (n, p) => Math.floor((n * p) / 100)) }),
        ),
      },
      effect_skill_gain_xienian_equal_to_damage: {
        triggers: [EffectTrigger.OnDamage],
        when: strike,
        apply: owner.apply(ops.addMark(evil, { stack: loss })),
      },
      effect_skill_add_mark_opponent_miwang: markOnHit(target, confused),
      effect_mark_lose_30_atk_per_received_strike_max_300: {
        triggers: [EffectTrigger.OnMarkCreated],
        apply: owner.apply(
          ops.bindAttribute({
            key: 'attack-penalty',
            attribute: 'atk',
            operation: 'delta',
            value: attackPenalty,
            stacking: 'append',
            lifetime: 'sourceMark',
            missing: 'detach',
          }),
        ),
      },
      effect_mark_count_received_strikes: {
        triggers: [EffectTrigger.OnDamage],
        when: conditions.all(
          conditions.selfBeDamaged,
          nonEffectStrikeDamage,
          contexts.damageResult.condition((_, hits) => hits.some(h => h.hpLoss > 0)),
        ),
        apply: targets.sourceMark.apply(ops.addStacks(1)),
      },
      effect_mark_remove_xuwei_on_destroy: {
        triggers: [EffectTrigger.OnMarkDestroy],
        apply: activeOwnerMarks('mark_xuwei').apply(ops.removeMark()),
      },
      effect_skill_confuse_target_70_percent_if_miwang: {
        ...onSkillHit(target.apply(ops.addMark(mark('mark_hunluan'))), deluded, conditions.chance(chance)),
        parameters: { chance },
      },
      effect_skill_consume_target_miwang_for_xienian_damage: onSkillHit(
        actions.sequence(removeDelusion, target.apply(ops.dealDamage(amount))),
        deluded,
      ),
      effect_skill_apply_heimu_if_miwang: onSkillHit(target.apply(ops.addMark(mark('mark_heimu'))), deluded),
      effect_mark_disable_voluntary_switch: {
        triggers: [EffectTrigger.OnDetermineSelections],
        when: ctx => ctx.parent.player.activePet === ctx.read(owner.first()),
        apply: targets.selfPlayer.apply(ops.disableSelections(option => option.type === 'switch-pet')),
      },
      effect_skill_halve_power_without_xienian: multiplySkillPower(0.5, conditions.not(hasMalice)),
      effect_skill_clear_xienian_and_gain_miwang: onSkillHit(
        actions.sequence(malice.apply(ops.consumeStacks('all')), owner.apply(ops.addMark(confused))),
      ),
      effect_skill_reverse_target_atk_def: beforeSkillHit(
        target.apply(ops.reverseStatStages({ stats: ['atk', 'def'], strategy: 'all' })),
      ),
      effect_skill_remove_target_shields_after_hit: onSkillHit(
        targets.skillTargetMarks.byMark({ isShield: true }).apply(ops.removeMark()),
      ),
      effect_skill_raise_atk_def_by_xienian_tier: {
        ...beforeSkillHit(ctx => {
          const n = ctx.read(amount) ?? 0
          if (!n) return
          const stages = n > 500 ? 3 : n > 200 ? 2 : 1
          owner.apply(ops.changeStatStage('atk', stages))(ctx)
          owner.apply(ops.changeStatStage('def', stages))(ctx)
        }),
        operations: stageOperations('self', 'up', ['atk', 'def']),
      },
      effect_skill_apply_xuwei_if_miwang: onSkillHit(target.apply(ops.addMark(mark('mark_xuwei'))), deluded),
      effect_mark_limit_attacks_to_one_hit: {
        triggers: [EffectTrigger.BeforeMultiHit],
        priority: -100,
        when: conditions.all(conditions.selfUsesSkill, nonStatusSkillUse),
        apply: contexts.skillUse.apply(
          legacyMultihit.addMultihitResult(contexts.skillUse.select(c => 1 - c.multihitResult).first()),
        ),
      },
      effect_skill_add_mark_self_zhuzhouweinue: markOnHit(owner, mark('mark_zhuzhouweinue')),
      effect_mark_pass_half_xienian_on_voluntary_switch: {
        triggers: [EffectTrigger.OnOwnerSwitchOut],
        when: ctx =>
          ctx.parent.parent.type === 'turn' && !!ctx.parent.switchOutPet?.isAlive && (ctx.read(amount) ?? 0) >= 2,
        apply: contexts.switchPet
          .select(event => event.switchInPet)
          .apply(ops.addMark(evil, { stack: amount.map(n => Math.floor(n / 2)) })),
      },
      effect_skill_gain_dixian_if_miwang: onSkillHit(
        owner.apply(ops.addMark(mark('mark_dixian'), { start: 'nextRound' })),
        ownerHasActiveMark('mark_miwang'),
      ),
      effect_skill_gain_10_rage_per_100_xienian: onSkillHit(
        owner.apply(ops.addRage(amount.map(n => Math.floor(n / 100) * 10))),
        hasMalice,
      ),
      effect_skill_survive_2_rounds_if_xienian_and_outnumbered_by_2: onSkillHit(
        owner.apply(ops.addMark(mark('mark_busi_lianghuihe'))),
        hasMalice,
        ctx => {
          const allies = ctx.read(targets.selfPlayer.first())!.team.filter(p => p.isAlive).length
          const foes = ctx.read(targets.opponentPlayer.first())!.team.filter(p => p.isAlive).length
          return foes - allies >= 2
        },
      ),
      effect_mark_survive_lethal_damage: {
        triggers: [EffectTrigger.OnDamageReplacement],
        when: conditions.selfBeDamaged,
        apply: contexts.damage.apply(ops.surviveDamage(1)),
      },
      effect_skill_add_half_hp_gap_max_400: skillDamageBonus(
        values.combine(owner.first(), target.first(), (a, b) =>
          Math.min(400, Math.floor(Math.abs(a.currentHp - b.currentHp) / 2)),
        ),
      ),
      effect_skill_waive_rage_if_unhurt_this_turn: {
        triggers: [EffectTrigger.OnDamage, EffectTrigger.BeforeUseSkillCheck],
        when: ctx =>
          ctx.trigger === EffectTrigger.OnDamage
            ? conditions.selfBeDamaged(ctx) && (ctx.parent.result?.hpLoss ?? 0) > 0
            : conditions.selfUsesSkill(ctx) && ctx.getEffectState(injuredTurn) !== ctx.parent.battle.currentTurn,
        apply: actions.custom([waiveRage], ctx => {
          if (ctx.trigger === EffectTrigger.OnDamage) ctx.ops.setEffectState(injuredTurn, ctx.parent.battle.currentTurn)
          else waiveRage(ctx)
        }),
      },
      effect_skill_consume_miwang_to_fear: onSkillHit(
        actions.sequence(removeDelusion, target.apply(ops.addMark(fear))),
        deluded,
      ),
      effect_skill_spend_third_xienian_heal_two_thirds: {
        ...onSkillHit(ctx => {
          const n = ctx.read(amount) ?? 0
          if (!n) return
          malice.apply(ops.consumeStacks(Math.ceil(n / 3), owner.apply(ops.heal(Math.floor((n * 2) / 3)))))(ctx)
        }),
        markRelations: [{ operation: 'consume', markId: 'mark_xienian', target: 'self' }],
        operations: [
          { operation: 'consumeStacks', target: 'self' },
          { operation: 'heal', target: 'self' },
        ],
      },
    })
  }
}
