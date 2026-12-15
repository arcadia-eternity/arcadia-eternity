import {
  actions,
  attributeModifierPoints,
  checks,
  compileEffect,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  selectFrom,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { activeOpponentMarks, requireMark } from '../../shared/marks/mark-queries'

const ILLUSION = 'mark_huanshu'
const SLEEP = 'mark_shuimian'
const MIRROR = 'mark_jingtiandizhuan'
const ABILITY = 'mark_ability_huantong'

@effectGroup({ id: 'duyazhishou' })
export class DuyazhishouEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const illusion = requireMark(marks, ILLUSION)
    const sleep = requireMark(marks, SLEEP)
    const mirror = requireMark(marks, MIRROR)
    const circling = requireMark(marks, 'mark_panxuan')
    const clones = requireMark(marks, 'mark_duyafenshen')
    const { ownerPet, opponentActive, sourceMark } = targets
    const opponentHasIllusion = activeOpponentMarks(ILLUSION).condition(checks.exists())
    const opponentAsleep = activeOpponentMarks(SLEEP).condition(checks.exists())
    const selfHit = conditions.selfUsesSkill
    const speedDropChance = numberParam({
      default: 25,
      tags: ['skill_effect_probability'],
    })
    const pendingMark = contexts.addMark
    const applySleepBonus = compileEffect({
      id: 'effect_skill_deal_100_fixed_damage_on_hit',
      triggers: [EffectTrigger.OnHit],
      when: selfHit,
      apply: opponentActive.apply(ops.dealDamage(100)),
    })

    return {
      ...defineEffects({
        effect_skill_add_mark_opponent_huanshu: {
          triggers: [EffectTrigger.OnHit],
          when: selfHit,
          apply: opponentActive.apply(ops.addMark(illusion)),
        },
        effect_skill_increase_damage_50_percent_if_opponent_has_mark_huanshu: {
          triggers: [EffectTrigger.OnBeforeCalculateDamage],
          when: conditions.all(selfHit, opponentHasIllusion),
          apply: changeDamagePercent(50),
        },
        effect_skill_add_rage_20_if_opponent_has_mark_huanshu: {
          triggers: [EffectTrigger.OnHit],
          when: conditions.all(selfHit, opponentHasIllusion),
          apply: ownerPet.apply(ops.addRage(20)),
        },
        effect_skill_deal_100_fixed_damage_if_opponent_asleep_before_hit: {
          triggers: [EffectTrigger.BeforeHit],
          when: conditions.all(selfHit, opponentAsleep),
          apply: targets.sourceSkill.apply(ops.addTemporaryEffect(selectFrom([applySleepBonus]).first())),
        },
        effect_skill_sure_hit_if_opponent_has_mark_zhongdu: {
          triggers: [EffectTrigger.AfterUseSkillCheck],
          when: conditions.all(selfHit, activeOpponentMarks('mark_zhongdu').condition(checks.exists())),
          apply: contexts.skillUse.apply(ops.setSureHit()),
        },
        effect_skill_add_mark_self_panxuan: {
          triggers: [EffectTrigger.OnHit],
          when: selfHit,
          apply: ownerPet.apply(ops.addMark(circling)),
        },
        effect_skill_reduce_opponent_spe_1_stage_25_percent: {
          triggers: [EffectTrigger.BeforeHit],
          parameters: { chance: speedDropChance },
          when: conditions.all(selfHit, conditions.chance(speedDropChance)),
          apply: opponentActive.apply(ops.changeStatStage('spe', -1)),
        },
        effect_skill_add_mark_opponent_duyafenshen: {
          triggers: [EffectTrigger.OnHit],
          when: selfHit,
          apply: opponentActive.apply(ops.addMark(clones)),
        },
        effect_skill_reduce_opponent_def_or_spe_1_stage: {
          triggers: [EffectTrigger.BeforeHit],
          when: selfHit,
          apply: actions.choose(
            conditions.chance(50),
            opponentActive.apply(ops.changeStatStage('def', -1)),
            opponentActive.apply(ops.changeStatStage('spe', -1)),
          ),
        },
        effect_skill_add_mark_self_jingtiandizhuan: {
          triggers: [EffectTrigger.OnHit],
          when: selfHit,
          apply: ownerPet.apply(ops.addMark(mirror)),
        },
        effect_mark_add_sleep_on_expiry: {
          triggers: [EffectTrigger.OnMarkDurationEnd],
          apply: ownerPet.apply(ops.addMark(sleep)),
        },
        effect_mark_reduce_owner_speed_35_if_opponent_has_huantong_ability: {
          triggers: [EffectTrigger.OnMarkCreated],
          apply: ownerPet.apply(
            ops.bindAttribute({
              key: 'illusion-speed-penalty',
              attribute: 'spe',
              operation: 'delta',
              value: opponentActive
                .select(pet =>
                  attributeModifierPoints(pet.marks.some(mark => mark.baseId === ABILITY && mark.isActive) ? -35 : 0),
                )
                .first()
                .follow({ key: 'opponent-illusion-speed-penalty' }),
              lifetime: 'sourceMark',
              missing: 'detach',
            }),
          ),
        },
        effect_mark_add_owner_skill_priority_2_and_remove_on_attempt: {
          triggers: [EffectTrigger.BeforeSort, EffectTrigger.OnSkillAttempt],
          when: conditions.ownerUsesSkill,
          apply: actions.choose<EffectTrigger.BeforeSort | EffectTrigger.OnSkillAttempt>(
            ctx => ctx.trigger === EffectTrigger.BeforeSort,
            contexts.skillUse.property('priority').apply(ops.add(2)),
            sourceMark.apply(ops.removeMark()),
          ),
        },
        effect_mark_deal_owner_100_fixed_damage_and_consume_1_stack_at_turn_end: {
          triggers: [EffectTrigger.TurnEnd],
          when: conditions.ownerIsActive,
          apply: actions.sequence(ownerPet.apply(ops.dealDamage(100)), sourceMark.apply(ops.consumeStacks(1))),
        },
        effect_mark_reflect_status_marks_to_their_applier: {
          triggers: [EffectTrigger.OnBeforeAddMark],
          when: conditions.all(
            conditions.ownerReceivesMark,
            pendingMark.condition((ctx, events) =>
              events.some(
                event =>
                  event.parent.source.owner === ctx.read(opponentActive.first()) &&
                  event.parent.source.baseId !== MIRROR &&
                  event.parent.source.baseId !== 'mark_xinlingfanshe' &&
                  (event.baseMark.tags.includes('status') || event.baseMark.tags.includes('exceptional')),
              ),
            ),
          ),
          apply: actions.sequence(
            pendingMark.apply(ops.disableContext()),
            opponentActive.apply(
              ops.addMark(pendingMark.select(event => event.baseMark).first(), {
                stack: pendingMark.select(event => event.requestedStack).first(),
                duration: pendingMark.select(event => event.requestedDuration).first(),
              }),
            ),
          ),
        },
        effect_emblem_heal_self_12_5_percent_max_hp_if_opponent_asleep_at_turn_end: {
          triggers: [EffectTrigger.TurnEnd],
          when: conditions.all(conditions.ownerIsActive, opponentAsleep),
          apply: ownerPet.apply(ops.heal(ownerPet.select(pet => Math.floor(pet.stat.maxHp / 8)).first())),
        },
      }),
      [applySleepBonus.id]: applySleepBonus,
    }
  }
}
