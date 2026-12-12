import {
  actions,
  checks,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  ops,
  targets,
  type BaseMark,
} from '@arcadia-eternity/battle/authoring'
import { physicalDamage } from '../../damage/damage-conditions'
import { beforeSkillHit, onSkillHit } from '../../skills/skill-events'
import { skillCategory, skillHasTag } from '../../skills/skill-queries'
import { markOnHit } from '../apply-mark'
import { activeOwnerMarks, fieldHasMark } from '../mark-queries'

export function buildPassiveApplications(resolved: ReadonlyMap<string, BaseMark>) {
  function gainCurrent(category: 'Physical' | 'Special', id: 'mark_shunliu' | 'mark_niliu') {
    const current = activeOwnerMarks(id)
    return {
      ...beforeSkillHit(
        actions.choose(
          current.condition(checks.exists()),
          current.apply(ops.addStacks(1)),
          targets.ownerPet.apply(ops.addMark(resolved.get(id)!, { stack: 1 })),
        ),
        skillCategory(category),
      ),
      priority: 1,
    }
  }

  return defineEffects({
    effect_ability_add_mark_buxieanguang_on_switch: {
      triggers: [EffectTrigger.OnSwitchIn],
      priority: 0,
      when: conditions.ownerSwitchesIn,
      apply: targets.ownerPet.apply(ops.addMark(resolved.get('mark_buxieanguang')!)),
    },
    effect_ability_add_mark_opponent_xifamihuo_if_using_xifa_skill: onSkillHit(
      targets.opponentActive.apply(ops.addMark(resolved.get('mark_xifamihuo')!, { stack: 1 })),
      skillHasTag('xifa'),
    ),
    effect_ability_add_shoufashanghaizengjia_on_lead: {
      triggers: [EffectTrigger.OnBattleStart],
      priority: 0,
      when: conditions.ownerIsActive,
      apply: targets.ownerPet.apply(ops.addMark(resolved.get('mark_shoufashanghaizengjia')!)),
    },
    effect_ability_add_shoufashanghaizengjia_on_switch_in: {
      triggers: [EffectTrigger.OnSwitchIn],
      priority: 0,
      when: conditions.ownerSwitchesIn,
      apply: targets.ownerPet.apply(ops.addMark(resolved.get('mark_shoufashanghaizengjia')!)),
    },
    effect_ability_add_xukongtizhi_on_skill_hit: markOnHit(targets.ownerPet, resolved.get('mark_xukongtizhi')!, {
      stack: 10,
    }),
    effect_ability_atk_skill_add_shabaozhi_1_hit_or_miss: {
      triggers: [EffectTrigger.OnHit, EffectTrigger.OnMiss],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, skillCategory('Physical')),
      apply: targets.ownerPet.apply(ops.addMark(resolved.get('mark_shabaozhili')!, { stack: 1 })),
    },
    effect_ability_atk_skill_add_shunliu_1: gainCurrent('Physical', 'mark_shunliu'),
    effect_ability_set_field_leibaotian_on_lead: {
      triggers: [EffectTrigger.OnBattleStart],
      priority: 0,
      when: conditions.ownerIsActive,
      apply: contexts.battle.apply(ops.addMark(resolved.get('mark_global_leibaotian')!)),
    },
    effect_ability_set_field_leibaotian_on_switch: {
      triggers: [EffectTrigger.OnSwitchIn],
      priority: 0,
      when: conditions.ownerSwitchesIn,
      apply: contexts.battle.apply(ops.addMark(resolved.get('mark_global_leibaotian')!)),
    },
    effect_ability_set_field_yemu_on_switch: {
      triggers: [EffectTrigger.OnSwitchIn],
      priority: 0,
      when: conditions.ownerSwitchesIn,
      apply: contexts.battle.apply(ops.addMark(resolved.get('mark_global_yemu')!)),
    },
    effect_ability_shiguang_climax_add_mark_shiguangchongsheng: onSkillHit(
      targets.ownerPet.apply(ops.addMark(resolved.get('mark_shiguangchongsheng')!)),
      skillCategory('Climax'),
    ),
    effect_ability_spa_skill_add_dadizhi_1_hit_or_miss: {
      triggers: [EffectTrigger.OnHit, EffectTrigger.OnMiss],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, skillCategory('Special')),
      apply: targets.ownerPet.apply(ops.addMark(resolved.get('mark_dadizhiyou')!, { stack: 1 })),
    },
    effect_ability_spa_skill_add_niliu_1: gainCurrent('Special', 'mark_niliu'),
    effect_emblem_add_mark_aideminyi: {
      triggers: [EffectTrigger.OnBattleStart],
      priority: 0,
      when: () => true,
      apply: targets.ownerPet.apply(ops.addMark(resolved.get('mark_aideminyi')!)),
    },
    effect_emblem_add_mark_fenshenhying_when_use_fenshenshu: onSkillHit(
      targets.ownerPet.apply(ops.addMark(resolved.get('mark_fenshenhying')!)),
      contexts.skillUse.condition((_ctx, events) => events[0]?.skill.baseId === 'skill_fenshenshu'),
    ),
    effect_emblem_add_mark_shoudaoshanghaijianshao_15_on_switchin: {
      triggers: [EffectTrigger.OnSwitchOut],
      priority: 0,
      when: conditions.ownerSwitchesIn,
      apply: contexts.switchPet
        .select(event => event.switchInPet)
        .apply(ops.addMark(resolved.get('mark_shoudaoshanghaijianshao')!, { stack: 15 })),
    },
    effect_emblem_add_mark_switchinpet_shoudaoshanghaijianshao_25_on_switchout: {
      triggers: [EffectTrigger.OnSwitchOut],
      priority: 0,
      when: conditions.ownerSwitchesOut,
      apply: contexts.switchPet
        .select(event => event.switchInPet)
        .apply(ops.addMark(resolved.get('mark_shoudaoshanghaijianshao')!, { stack: 25 })),
    },
    effect_emblem_add_xukongtizhi_when_opponent_hit_self: {
      triggers: [EffectTrigger.PostDamage],
      priority: 0,
      when: conditions.selfBeDamaged,
      apply: targets.ownerPet.apply(ops.addMark(resolved.get('mark_xukongtizhi')!, { stack: 5 })),
    },
    effect_mark_add_damage_increase_25_on_switch_in: {
      triggers: [EffectTrigger.OnSwitchOut],
      priority: 0,
      when: conditions.ownerSwitchesOut,
      apply: contexts.switchPet
        .select(event => event.switchInPet)
        .apply(ops.addMark(resolved.get('mark_shanghaizengjia')!, { stack: 25 })),
    },
    effect_mark_on_duration_end_add_mark_penti: {
      triggers: [EffectTrigger.OnMarkDurationEnd],
      priority: 0,
      when: () => true,
      apply: targets.ownerPet.apply(ops.addMark(resolved.get('mark_penti')!)),
    },
    effect_mark_on_duration_end_add_mark_qianglipenti: {
      triggers: [EffectTrigger.OnMarkDurationEnd],
      priority: 0,
      when: () => true,
      apply: targets.ownerPet.apply(ops.addMark(resolved.get('mark_qianglipenti')!)),
    },
    effect_mark_onDestroy_add_mark_tizhongjiangdi: {
      triggers: [EffectTrigger.OnMarkDestroy],
      priority: 0,
      when: () => true,
      apply: targets.ownerPet.apply(ops.addMark(resolved.get('mark_tizhongjiangdi')!)),
    },
    effect_mark_paralyze_on_physical_50_percent: {
      triggers: [EffectTrigger.OnDamage],
      priority: 0,
      when: conditions.all(conditions.selfBeDamaged, physicalDamage, conditions.chance(50)),
      apply: targets.opponentActive.apply(ops.addMark(resolved.get('mark_mabi')!)),
    },
    effect_mark_when_attacked_add_opponent_mark_zhongdu_50_percent: {
      triggers: [EffectTrigger.PostDamage],
      priority: 0,
      when: conditions.all(conditions.selfBeDamaged, conditions.chance(50)),
      apply: targets.opponentActive.apply(ops.addMark(resolved.get('mark_zhongdu')!)),
    },
    effect_mark_yingfeng_heal_50_on_evasion_in_yemu: {
      triggers: [EffectTrigger.OnMiss],
      priority: 0,
      when: conditions.all(conditions.ownerIsHitTarget, fieldHasMark('mark_global_yemu')),
      apply: targets.ownerPet.apply(ops.addMark(resolved.get('mark_huifu_50_per_turn')!, { duration: 3 })),
    },
  })
}
