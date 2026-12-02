import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import {
  actions,
  checks,
  conditions,
  contexts,
  defineEffects,
  defineEffectState,
  EffectTrigger,
  ops,
  targets,
  values,
  type Condition,
} from '@arcadia-eternity/battle/authoring'
import { nonEffectStrikeDamage, skillDamageBonus } from './damage-conditions'
import { activeOwnerMarks, requireMark, sourceMarkOnNextRound } from './mark-queries'
import { healingOnHit } from './shared-plans'

const charged = 'mark_xingfen'
const steady = 'mark_danding'
const restless = 'mark_jiaolv'
const emblem = 'mark_emblem_xuanxie'

@effectGroup({ id: 'cyclic-combat-states' })
export class CyclicCombatStateEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const has = (id: string) => activeOwnerMarks(id).condition(checks.exists())
    const hasCharged = has(charged)
    const hasSteady = has(steady)
    const hasRestless = has(restless)
    const resetRequested = defineEffectState({
      id: 'base:three-state-cycle-reset-requested',
      type: 'boolean',
      default: false,
    })
    const climax = contexts.skillUse.condition((_, uses) => uses.some(use => use.skill.baseId === 'skill_bogutazhinu'))
    const hasEmblem = has(emblem)
    const owner = targets.ownerPet
    const add = (id: string) => owner.apply(ops.addMark(requireMark(marks, id)))
    const remove = (id: string) => activeOwnerMarks(id).apply(ops.removeMark())
    const setCharged = add(charged)
    const setSteady = add(steady)
    const setRestless = add(restless)
    const removeCycle = actions.sequence(remove(charged), remove(steady), remove(restless))
    const resetCycle = actions.sequence(removeCycle, setCharged, ctx => {
      ctx.ops.setEffectState(resetRequested, false)
    })
    const advanceCycle = actions.choose(
      hasCharged,
      actions.sequence(remove(charged), setSteady),
      actions.choose(
        hasSteady,
        actions.sequence(remove(steady), setRestless),
        actions.sequence(remove(restless), setCharged),
      ),
    )
    const addConfusion = targets.opponentActive.apply(ops.addMark(requireMark(marks, 'mark_hunluan')))
    const buffDamageWhen = (percent: number, ...requirements: Condition[]) => ({
      triggers: [EffectTrigger.OnBeforeCalculateDamage] as const,
      when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage, ...requirements),
      apply: contexts.damage.apply(ops.modifyDamage({ percent, delta: 0 })),
    })
    const onHit = (apply: ReturnType<typeof actions.sequence>) => ({
      triggers: [EffectTrigger.OnHit] as const,
      when: conditions.selfUsesSkill,
      apply,
    })

    return defineEffects({
      effect_ability_start_three_state_cycle_on_entry: {
        triggers: [EffectTrigger.OnBattleStart, EffectTrigger.OnSwitchIn],
        when: ctx =>
          ctx.trigger === EffectTrigger.OnBattleStart ? conditions.ownerIsActive(ctx) : conditions.ownerSwitchesIn(ctx),
        apply: resetCycle,
      },
      effect_ability_advance_three_state_cycle_at_turn_end: {
        triggers: [EffectTrigger.TurnEnd],
        priority: -10,
        when: conditions.ownerIsActive,
        apply: actions.choose(ctx => ctx.getEffectState(resetRequested), resetCycle, advanceCycle),
      },
      effect_ability_request_three_state_cycle_reset_on_climax_hit: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.all(conditions.selfUsesSkill, climax),
        apply: ctx => {
          ctx.ops.setEffectState(resetRequested, true)
        },
      },
      effect_mark_increase_outgoing_strike_damage_20_percent: buffDamageWhen(20),
      effect_mark_evade_incoming_attacks_next_round_if_steady: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: conditions.all(
          conditions.ownerIsSkillTarget,
          sourceMarkOnNextRound,
          hasSteady,
          contexts.skillUse.condition((_, uses) => uses.some(use => use.skill.base.category !== 'Status')),
        ),
        apply: contexts.skillUse.apply(ops.setSureMiss()),
      },
      effect_mark_double_outgoing_strike_damage_next_round_if_restless: buffDamageWhen(
        100,
        sourceMarkOnNextRound,
        hasRestless,
      ),
      effect_mark_raise_skill_priority_1_next_round_if_charged: {
        triggers: [EffectTrigger.BeforeSort],
        when: conditions.all(conditions.selfUsesSkill, sourceMarkOnNextRound, hasCharged),
        apply: contexts.skillUse.property('priority').apply(ops.add(1)),
      },
      effect_skill_raise_atk_spd_or_spe_by_cycle_state: {
        triggers: [EffectTrigger.BeforeHit],
        when: conditions.selfUsesSkill,
        apply: actions.choose(
          hasCharged,
          owner.apply(ops.changeStatStage('atk', 1)),
          actions.choose(
            hasSteady,
            owner.apply(ops.changeStatStage('spd', 1)),
            actions.choose(hasRestless, owner.apply(ops.changeStatStage('spe', 1))),
          ),
        ),
      },
      effect_skill_prepare_next_round_evasion_if_steady: onHit(add('mark_kailiu')),
      effect_skill_add_50_strike_damage_if_restless: skillDamageBonus(50, hasRestless),
      effect_skill_self_damage_25_on_hit_unless_restless: {
        ...onHit(owner.apply(ops.dealDamage(25))),
        when: conditions.all(conditions.selfUsesSkill, conditions.not(hasRestless)),
      },
      effect_skill_heal_owner_120_hp_if_steady_else_60: healingOnHit(values.choose(hasSteady, 120, 60)),
      effect_skill_prepare_next_round_double_damage_if_restless: onHit(add('mark_qiji')),
      effect_skill_sure_crit_if_charged_else_reduce_accuracy_15: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: conditions.selfUsesSkill,
        apply: actions.choose(
          hasCharged,
          contexts.skillUse.apply(ops.setSureCrit()),
          contexts.skillUse.apply(ops.addAccuracy(-15)),
        ),
      },
      effect_skill_apply_self_action_and_damage_immunity_if_restless: {
        ...onHit(add('mark_taobi')),
        when: conditions.all(conditions.selfUsesSkill, hasRestless),
      },
      effect_skill_prepare_next_round_priority_if_charged: onHit(add('mark_dingwei')),
      effect_skill_set_multihit_2_3_or_4_by_cycle_state: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: conditions.selfUsesSkill,
        apply: actions.choose(
          hasCharged,
          contexts.skillUse.apply(ops.setMultihit(4)),
          actions.choose(
            hasRestless,
            contexts.skillUse.apply(ops.setMultihit(3)),
            contexts.skillUse.apply(ops.setMultihit(2)),
          ),
        ),
      },
      effect_skill_add_owner_50_rage_if_charged: {
        ...onHit(owner.apply(ops.addRage(50))),
        when: conditions.all(conditions.selfUsesSkill, hasCharged),
      },
      effect_skill_confuse_opponent_10_percent_without_climax_confusion_emblem: {
        ...onHit(addConfusion),
        when: conditions.all(conditions.selfUsesSkill, conditions.not(hasEmblem), conditions.chance(10)),
      },
      effect_emblem_confuse_opponent_15_percent_on_cycle_reset_climax_hit: {
        ...onHit(addConfusion),
        when: conditions.all(conditions.selfUsesSkill, climax, conditions.chance(15)),
      },
      effect_skill_raise_def_and_spd_1_stage: {
        triggers: [EffectTrigger.BeforeHit],
        when: conditions.selfUsesSkill,
        apply: actions.sequence(owner.apply(ops.changeStatStage('def', 1)), owner.apply(ops.changeStatStage('spd', 1))),
      },
      effect_skill_heal_owner_quarter_max_hp_plus_30: healingOnHit(
        owner
          .first()
          .attribute('maxHp')
          .map(hp => Math.floor(hp / 4) + 30),
      ),
      effect_skill_add_owner_60_rage_on_hit: onHit(owner.apply(ops.addRage(60))),
    })
  }
}
