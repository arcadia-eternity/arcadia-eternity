import { afterOpponentSkill } from './skill-queries'
import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
// Reviewed SDK behavior; edit this TypeScript source directly.
import {
  defineEffects,
  numberParam,
  conditions,
  contexts,
  targets,
  ops,
  stageDelta,
  stageLevel,
  type EffectFrame,
  UseSkillContext,
  ConfigModifierType,
  defineParameter,
  numberParameterSchema,
  parameterAddress,
  ParameterCatalog,
} from '@arcadia-eternity/battle/authoring'
import { EffectTrigger } from '@arcadia-eternity/const'
import { ownerHasMark, opponentHasMark } from './mark-queries'

function extraSpecialDefenseStage(skillId: string) {
  return {
    triggers: [EffectTrigger.OnBeforeAddMark] as const,
    when: conditions.all(
      conditions.ownerAddsMark,
      conditions.ownerReceivesMark,
      conditions.statStageChange('spd', 'up'),
      ctx => {
        const skill = contexts.nearestSkillUse(ctx)?.skill
        return skill?.baseId === skillId && ctx.read(contexts.addMark.first())?.parent.source === skill
      },
      conditions.chance(20),
    ),
    apply: contexts.addMark.apply(
      ops.setStatLevelMarkLevel(contexts.addMark.select(event => stageLevel(event.stack + 1)).first()),
    ),
  }
}

// These legacy stage effects require a direct skill event, even for nested triggers.
const selfUsesSkill = conditions.all(ctx => ctx.parent instanceof UseSkillContext, conditions.selfUsesSkill)
const p0 = defineParameter({
  address: parameterAddress('effect_skill_raise_atk_1_stage_10_percent', 'condition/1/1', 'percent'),
  schema: numberParameterSchema(10),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: [],
})
const p1 = defineParameter({
  address: parameterAddress('effect_skill_raise_atk_1_stage_15_percent', 'condition/1', 'percent'),
  schema: numberParameterSchema(15),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: [],
})
const p2 = defineParameter({
  address: parameterAddress('effect_skill_raise_atk_1_stage_20_percent', 'condition/1', 'percent'),
  schema: numberParameterSchema(20),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: [],
})
const p3 = defineParameter({
  address: parameterAddress('effect_skill_raise_atk_1_stage_5_percent', 'condition/1', 'percent'),
  schema: numberParameterSchema(5),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: [],
})
const p4 = defineParameter({
  address: parameterAddress('effect_skill_raise_atk_20_percent', 'condition/1', 'percent'),
  schema: numberParameterSchema(20),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: [],
})
const p5 = defineParameter({
  address: parameterAddress('effect_skill_raise_def_1_stage_20_percent', 'condition/1', 'percent'),
  schema: numberParameterSchema(20),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: [],
})
const p6 = defineParameter({
  address: parameterAddress('effect_skill_raise_spa_1_stage_10_percent', 'condition/1/1', 'percent'),
  schema: numberParameterSchema(10),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: [],
})
const p7 = defineParameter({
  address: parameterAddress('effect_skill_raise_spa_1_stage_15_percent', 'condition/1', 'percent'),
  schema: numberParameterSchema(15),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: [],
})
const p8 = defineParameter({
  address: parameterAddress('effect_skill_raise_spa_1_stage_20_percent', 'condition/1', 'percent'),
  schema: numberParameterSchema(20),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: [],
})
const p9 = defineParameter({
  address: parameterAddress('effect_skill_raise_spd_1_stage_20_percent', 'condition/1', 'percent'),
  schema: numberParameterSchema(20),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: [],
})
const p10 = defineParameter({
  address: parameterAddress('effect_skill_raise_spe_1_stage_10_percent', 'condition/1/1', 'percent'),
  schema: numberParameterSchema(10),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: [],
})
const p11 = defineParameter({
  address: parameterAddress('effect_skill_raise_spe_1_stage_20_percent', 'condition/1', 'percent'),
  schema: numberParameterSchema(20),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: [],
})
const p12 = defineParameter({
  address: parameterAddress('effect_skill_raise_spe_1_stage_5_percent', 'condition/1/1', 'percent'),
  schema: numberParameterSchema(5),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: [],
})
const p13 = defineParameter({
  address: parameterAddress('effect_skill_raise_spe_1_stage_50_percent', 'condition/1', 'percent'),
  schema: numberParameterSchema(50),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: ['effect_skill_raise_spe_1_stage_50_percent.probability'],
})
const p14 = defineParameter({
  address: parameterAddress('effect_skill_raise_spe_20_percent', 'condition/1', 'percent'),
  schema: numberParameterSchema(20),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: [],
})
const p15 = defineParameter({
  address: parameterAddress('effect_skill_raise_spe_70_percent', 'condition/1', 'percent'),
  schema: numberParameterSchema(70),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: [],
})
const p16 = defineParameter({
  address: parameterAddress('effect_skill_reduce_opponent_atk_1_stage_10_percent', 'condition/1/1', 'percent'),
  schema: numberParameterSchema(10),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: [],
})
const p17 = defineParameter({
  address: parameterAddress('effect_skill_reduce_opponent_atk_1_stage_15_percent', 'condition/1', 'percent'),
  schema: numberParameterSchema(15),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: [],
})
const p18 = defineParameter({
  address: parameterAddress('effect_skill_reduce_opponent_atk_1_stage_20_percent', 'condition/1', 'percent'),
  schema: numberParameterSchema(20),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: [],
})
const p19 = defineParameter({
  address: parameterAddress('effect_skill_reduce_opponent_atk_1_stage_30_percent', 'condition/1', 'percent'),
  schema: numberParameterSchema(30),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: [],
})
const p20 = defineParameter({
  address: parameterAddress('effect_skill_reduce_opponent_atk_1_stage_5_percent', 'condition/1', 'percent'),
  schema: numberParameterSchema(5),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: [],
})
const p21 = defineParameter({
  address: parameterAddress('effect_skill_reduce_opponent_def_1_stage_10_percent', 'condition/1', 'percent'),
  schema: numberParameterSchema(10),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: [],
})
const p22 = defineParameter({
  address: parameterAddress('effect_skill_reduce_opponent_def_1_stage_15_percent', 'condition/1', 'percent'),
  schema: numberParameterSchema(15),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: [],
})
const p23 = defineParameter({
  address: parameterAddress('effect_skill_reduce_opponent_def_1_stage_20_percent', 'condition/1', 'percent'),
  schema: numberParameterSchema(20),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: [],
})
const p24 = defineParameter({
  address: parameterAddress('effect_skill_reduce_opponent_def_1_stage_35_percent', 'condition/1', 'percent'),
  schema: numberParameterSchema(35),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: [],
})
const p25 = defineParameter({
  address: parameterAddress('effect_skill_reduce_opponent_def_1_stage_5_percent', 'condition/1', 'percent'),
  schema: numberParameterSchema(5),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: [],
})
const p26 = defineParameter({
  address: parameterAddress('effect_skill_reduce_opponent_def_1_stage_50_percent', 'condition/1', 'percent'),
  schema: numberParameterSchema(50),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: ['effect_skill_reduce_opponent_def_1_stage_50_percent.probability'],
})
const p27 = defineParameter({
  address: parameterAddress('effect_skill_reduce_opponent_spa_1_stage_10_percent', 'condition/1', 'percent'),
  schema: numberParameterSchema(10),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: [],
})
const p28 = defineParameter({
  address: parameterAddress('effect_skill_reduce_opponent_spa_1_stage_15_percent', 'condition/1', 'percent'),
  schema: numberParameterSchema(15),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: [],
})
const p29 = defineParameter({
  address: parameterAddress('effect_skill_reduce_opponent_spa_1_stage_20_percent', 'condition/1', 'percent'),
  schema: numberParameterSchema(20),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: [],
})
const p30 = defineParameter({
  address: parameterAddress('effect_skill_reduce_opponent_spa_1_stage_5_percent', 'condition/1', 'percent'),
  schema: numberParameterSchema(5),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: [],
})
const p31 = defineParameter({
  address: parameterAddress('effect_skill_reduce_opponent_spd_1_stage_10_percent', 'condition/1', 'percent'),
  schema: numberParameterSchema(10),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: [],
})
const p32 = defineParameter({
  address: parameterAddress('effect_skill_reduce_opponent_spd_1_stage_15_percent', 'condition/1', 'percent'),
  schema: numberParameterSchema(15),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: [],
})
const p33 = defineParameter({
  address: parameterAddress('effect_skill_reduce_opponent_spd_1_stage_20_percent', 'condition/1', 'percent'),
  schema: numberParameterSchema(20),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: [],
})
const p34 = defineParameter({
  address: parameterAddress('effect_skill_reduce_opponent_spd_1_stage_25_percent', 'condition/1', 'percent'),
  schema: numberParameterSchema(25),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: [],
})
const p35 = defineParameter({
  address: parameterAddress('effect_skill_reduce_opponent_spd_1_stage_30_percent', 'condition/1', 'percent'),
  schema: numberParameterSchema(30),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: [],
})
const p36 = defineParameter({
  address: parameterAddress('effect_skill_reduce_opponent_spd_1_stage_5_percent', 'condition/1', 'percent'),
  schema: numberParameterSchema(5),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: [],
})
const p37 = defineParameter({
  address: parameterAddress('effect_skill_reduce_opponent_spd_1_stage_50_percent', 'condition/1', 'percent'),
  schema: numberParameterSchema(50),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: ['effect_skill_reduce_opponent_spd_1_stage_50_percent.probability'],
})
const p38 = defineParameter({
  address: parameterAddress('effect_skill_reduce_opponent_spe_1_stage_15_percent', 'condition/1', 'percent'),
  schema: numberParameterSchema(15),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: [],
})
const p39 = defineParameter({
  address: parameterAddress('effect_skill_reduce_opponent_spe_1_stage_20_percent', 'condition/1', 'percent'),
  schema: numberParameterSchema(20),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: [],
})
const p40 = defineParameter({
  address: parameterAddress('effect_skill_reduce_opponent_spe_1_stage_35_percent', 'condition/1', 'percent'),
  schema: numberParameterSchema(35),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: [],
})
const p41 = defineParameter({
  address: parameterAddress('effect_skill_reduce_opponent_spe_1_stage_5_percent', 'condition/1', 'percent'),
  schema: numberParameterSchema(5),
  effectiveSchema: numberParameterSchema(),
  operations: [ConfigModifierType.delta, ConfigModifierType.override],
  tags: ['skill_effect_probability'],
  aliases: [],
})
const probabilityDefinitions = [
  p0,
  p1,
  p2,
  p3,
  p4,
  p5,
  p6,
  p7,
  p8,
  p9,
  p10,
  p11,
  p12,
  p13,
  p14,
  p15,
  p16,
  p17,
  p18,
  p19,
  p20,
  p21,
  p22,
  p23,
  p24,
  p25,
  p26,
  p27,
  p28,
  p29,
  p30,
  p31,
  p32,
  p33,
  p34,
  p35,
  p36,
  p37,
  p38,
  p39,
  p40,
  p41,
]
const parameters = new ParameterCatalog(probabilityDefinitions)
const chances = probabilityDefinitions.map(definition =>
  numberParam({
    default: definition.value,
    tags: definition.tags,
    legacyAliases: definition.aliases,
    legacyAddress: definition.address,
  }),
)
export const generatedStatStageCandidates = Object.freeze({
  parameters,
  effects: defineEffects({
    effect_ability_enhance_atk_when_spa_enhanced: {
      triggers: [EffectTrigger.OnBeforeAddMark],
      priority: 0,
      when: conditions.all(conditions.ownerAddsMark, conditions.statStageChange('spa', 'up')),
      apply: targets.ownerPet.apply(
        ops.changeStatStage('atk', contexts.addMark.select(event => stageDelta(event.stack)).first()),
      ),
    },
    effect_ability_raise_spe_1_stage_when_dodge: {
      triggers: [EffectTrigger.OnMiss],
      priority: 0,
      when: conditions.ownerIsSkillTarget,
      apply: targets.ownerPet.apply(ops.changeStatStage('spe', 1)),
    },
    effect_emblem_add_1_spd_stage_to_baonuan_20_percent: extraSpecialDefenseStage('skill_baonuan'),
    effect_emblem_add_1_spd_stage_to_rouruan_20_percent: extraSpecialDefenseStage('skill_rouruan'),
    effect_mark_reduce_opponent_atk_1_stage_when_fainted: {
      triggers: [EffectTrigger.OnDefeat],
      priority: 0,
      when: conditions.ownerIsSkillTarget,
      apply: targets.opponentActive.apply(ops.changeStatStage('atk', -1)),
    },
    effect_mark_reduce_opponent_spe_1_stage_when_fainted: {
      triggers: [EffectTrigger.OnDefeat],
      priority: 0,
      when: conditions.ownerIsSkillTarget,
      apply: targets.opponentActive.apply(ops.changeStatStage('spe', -1)),
    },
    effect_skill_raise_atk_1_stage: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      when: selfUsesSkill,
      apply: targets.ownerPet.apply(ops.changeStatStage('atk', 1)),
    },
    effect_skill_raise_atk_1_stage_10_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[0] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[0])),
      apply: targets.ownerPet.apply(ops.changeStatStage('atk', 1)),
    },
    effect_skill_raise_atk_1_stage_15_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[1] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[1])),
      apply: targets.ownerPet.apply(ops.changeStatStage('atk', 1)),
    },
    effect_skill_raise_atk_1_stage_20_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[2] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[2])),
      apply: targets.ownerPet.apply(ops.changeStatStage('atk', 1)),
    },
    effect_skill_raise_atk_1_stage_5_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[3] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[3])),
      apply: targets.ownerPet.apply(ops.changeStatStage('atk', 1)),
    },
    effect_skill_raise_atk_1_stage_after_2_uses: {
      triggers: [EffectTrigger.BeforeHit],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, conditions.everyNthUse(2)),
      apply: targets.ownerPet.apply(ops.changeStatStage('atk', 1)),
    },
    effect_skill_raise_atk_1_stage_if_anyinglingyu: {
      triggers: [EffectTrigger.BeforeHit],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, ownerHasMark('mark_anyinglingyu')),
      apply: targets.ownerPet.apply(ops.changeStatStage('atk', 1)),
    },
    effect_skill_raise_atk_1_stage_if_has_shunliu: {
      triggers: [EffectTrigger.BeforeHit],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, ownerHasMark('mark_shunliu')),
      apply: targets.ownerPet.apply(ops.changeStatStage('atk', 1)),
    },
    effect_skill_raise_atk_1_stage_if_opponent_male: {
      triggers: [EffectTrigger.BeforeHit],
      priority: 0,
      when: conditions.all(
        conditions.selfUsesSkill,
        targets.opponentActive.condition((_ctx, pets) => pets.some(pet => pet.gender === 'Male')),
      ),
      apply: targets.ownerPet.apply(ops.changeStatStage('atk', 1)),
    },
    effect_skill_raise_atk_1_stage_on_crit: {
      triggers: [EffectTrigger.OnCritPreDamage],
      priority: 0,
      when: conditions.selfUsesSkill,
      apply: targets.ownerPet.apply(ops.changeStatStage('atk', 1)),
    },
    effect_skill_raise_atk_2_stage_if_male: {
      triggers: [EffectTrigger.BeforeHit],
      priority: 0,
      when: conditions.all(
        conditions.selfUsesSkill,
        targets.ownerPet.condition((_ctx, pets) => pets.some(pet => pet.gender === 'Male')),
      ),
      apply: targets.ownerPet.apply(ops.changeStatStage('atk', 2)),
    },
    effect_skill_raise_atk_20_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[4] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[4])),
      apply: targets.ownerPet.apply(ops.changeStatStage('atk', 1)),
    },
    effect_skill_raise_def_1_stage: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      when: selfUsesSkill,
      apply: targets.ownerPet.apply(ops.changeStatStage('def', 1)),
    },
    effect_skill_raise_def_1_stage_20_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[5] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[5])),
      apply: targets.ownerPet.apply(ops.changeStatStage('def', 1)),
    },
    effect_skill_raise_def_1_stage_after_2_uses: {
      triggers: [EffectTrigger.BeforeHit],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, conditions.everyNthUse(2)),
      apply: targets.ownerPet.apply(ops.changeStatStage('def', 1)),
    },
    effect_skill_raise_def_1_stage_if_aideminyi: {
      triggers: [EffectTrigger.BeforeHit],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, ownerHasMark('mark_aideminyi')),
      apply: targets.ownerPet.apply(ops.changeStatStage('def', 1)),
    },
    effect_skill_raise_def_1_stage_if_has_shunliu: {
      triggers: [EffectTrigger.BeforeHit],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, ownerHasMark('mark_shunliu')),
      apply: targets.ownerPet.apply(ops.changeStatStage('def', 1)),
    },
    effect_skill_raise_def_1_stage_if_opponent_has_kaowen: {
      triggers: [EffectTrigger.BeforeHit],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, opponentHasMark('mark_kaowen')),
      apply: targets.ownerPet.apply(ops.changeStatStage('def', 1)),
    },
    effect_skill_raise_self_spa_1_stage_if_3_hits: {
      triggers: [EffectTrigger.BeforeHit],
      priority: 0,
      when: conditions.all(
        conditions.selfUsesSkill,
        contexts.skillUse.condition((_, uses) =>
          uses.some(use => use.multihitResult === 3 && use.currentHitCount === 1),
        ),
      ),
      apply: targets.ownerPet.apply(ops.changeStatStage('spa', 1)),
    },
    effect_skill_raise_self_spa_2_stage_if_has_shijianfaze: {
      triggers: [EffectTrigger.BeforeHit],
      priority: -1,
      when: conditions.all(conditions.selfUsesSkill, ownerHasMark('mark_shijianfaze')),
      apply: targets.ownerPet.apply(ops.changeStatStage('spa', 2)),
    },
    effect_skill_raise_spa_1_stage: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      when: selfUsesSkill,
      apply: targets.ownerPet.apply(ops.changeStatStage('spa', 1)),
    },
    effect_skill_raise_spa_1_stage_10_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[6] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[6])),
      apply: targets.ownerPet.apply(ops.changeStatStage('spa', 1)),
    },
    effect_skill_raise_spa_1_stage_15_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[7] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[7])),
      apply: targets.ownerPet.apply(ops.changeStatStage('spa', 1)),
    },
    effect_skill_raise_spa_1_stage_20_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[8] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[8])),
      apply: targets.ownerPet.apply(ops.changeStatStage('spa', 1)),
    },
    effect_skill_raise_spa_1_stage_after_2_uses: {
      triggers: [EffectTrigger.BeforeHit],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, conditions.everyNthUse(2)),
      apply: targets.ownerPet.apply(ops.changeStatStage('spa', 1)),
    },
    effect_skill_raise_spa_1_stage_if_has_niliu: {
      triggers: [EffectTrigger.BeforeHit],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, ownerHasMark('mark_niliu')),
      apply: targets.ownerPet.apply(ops.changeStatStage('spa', 1)),
    },
    effect_skill_raise_spa_1_stage_or_2_below_half_hp: {
      triggers: [EffectTrigger.BeforeHit],
      when: selfUsesSkill,
      apply: targets.ownerPet.apply(
        ops.changeStatStage(
          'spa',
          targets.ownerPet.select(pet => (pet.currentHp * 2 < pet.stat.maxHp ? 2 : 1)).first(),
        ),
      ),
    },
    effect_skill_raise_spa_1_stage_or_2_with_shuiliangbaohe: {
      triggers: [EffectTrigger.BeforeHit],
      when: selfUsesSkill,
      apply: targets.ownerPet.apply(
        ops.changeStatStage(
          'spa',
          targets.ownerPet
            .select(pet => (pet.marks.some(mark => mark.isActive && mark.baseId === 'mark_shuiliangbaohe') ? 2 : 1))
            .first(),
        ),
      ),
    },
    effect_skill_raise_spa_2_stage_if_female: {
      triggers: [EffectTrigger.BeforeHit],
      priority: 0,
      when: conditions.all(
        conditions.selfUsesSkill,
        targets.ownerPet.condition((_ctx, pets) => pets.some(pet => pet.gender === 'Female')),
      ),
      apply: targets.ownerPet.apply(ops.changeStatStage('spa', 2)),
    },
    effect_skill_raise_spd_1_stage: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      when: selfUsesSkill,
      apply: targets.ownerPet.apply(ops.changeStatStage('spd', 1)),
    },
    effect_skill_raise_spd_1_stage_20_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[9] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[9])),
      apply: targets.ownerPet.apply(ops.changeStatStage('spd', 1)),
    },
    effect_skill_raise_spd_1_stage_after_2_uses: {
      triggers: [EffectTrigger.BeforeHit],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, conditions.everyNthUse(2)),
      apply: targets.ownerPet.apply(ops.changeStatStage('spd', 1)),
    },
    effect_skill_raise_spd_1_stage_if_has_niliu: {
      triggers: [EffectTrigger.BeforeHit],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, ownerHasMark('mark_niliu')),
      apply: targets.ownerPet.apply(ops.changeStatStage('spd', 1)),
    },
    effect_skill_raise_spd_1_stage_if_opponent_has_tongjiling: {
      triggers: [EffectTrigger.BeforeHit],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, opponentHasMark('mark_tongjiling')),
      apply: targets.ownerPet.apply(ops.changeStatStage('spd', 1)),
    },
    effect_skill_raise_spe_1_stage: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      when: selfUsesSkill,
      apply: targets.ownerPet.apply(ops.changeStatStage('spe', 1)),
    },
    effect_skill_raise_spe_1_stage_10_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[10] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[10])),
      apply: targets.ownerPet.apply(ops.changeStatStage('spe', 1)),
    },
    effect_skill_raise_spe_1_stage_20_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[11] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[11])),
      apply: targets.ownerPet.apply(ops.changeStatStage('spe', 1)),
    },
    effect_skill_raise_spe_1_stage_5_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[12] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[12])),
      apply: targets.ownerPet.apply(ops.changeStatStage('spe', 1)),
    },
    effect_skill_raise_spe_1_stage_50_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[13] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[13])),
      apply: targets.ownerPet.apply(ops.changeStatStage('spe', 1)),
    },
    effect_skill_raise_spe_1_stage_after_2_uses: {
      triggers: [EffectTrigger.BeforeHit],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, conditions.everyNthUse(2)),
      apply: targets.ownerPet.apply(ops.changeStatStage('spe', 1)),
    },
    effect_skill_raise_spe_1_stage_if_hp_below_75_percent: {
      triggers: [EffectTrigger.BeforeHit],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, (ctx: EffectFrame) => {
        const left = ctx.read(targets.ownerPet.select(pet => pet.currentHp).first())
        const right = ctx.read(
          targets.ownerPet
            .select(pet => pet.stat.maxHp)
            .first()
            .map(n => Math.floor(n * 0.75)),
        )
        return left !== undefined && right !== undefined && left < right
      }),
      apply: targets.ownerPet.apply(ops.changeStatStage('spe', 1)),
    },
    effect_skill_raise_spe_1_stage_if_opponent_female: {
      triggers: [EffectTrigger.BeforeHit],
      priority: 0,
      when: conditions.all(
        conditions.selfUsesSkill,
        targets.opponentActive.condition((_ctx, pets) => pets.some(pet => pet.gender === 'Female')),
      ),
      apply: targets.ownerPet.apply(ops.changeStatStage('spe', 1)),
    },
    effect_skill_raise_spe_1_stage_if_opponent_has_tongjiling_on_defeated: {
      triggers: [EffectTrigger.OnDefeat],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, opponentHasMark('mark_tongjiling')),
      apply: targets.ownerPet.apply(ops.changeStatStage('spe', 1)),
    },
    effect_skill_raise_spe_1_stage_if_zhandoulingyu: {
      triggers: [EffectTrigger.BeforeHit],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, ownerHasMark('mark_zhandoulingyu')),
      apply: targets.ownerPet.apply(ops.changeStatStage('spe', 1)),
    },
    effect_skill_raise_spe_20_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[14] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[14])),
      apply: targets.ownerPet.apply(ops.changeStatStage('spe', 1)),
    },
    effect_skill_raise_spe_70_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[15] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[15])),
      apply: targets.ownerPet.apply(ops.changeStatStage('spe', 1)),
    },
    effect_skill_reduce_opponent_atk_1_stage: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      when: selfUsesSkill,
      apply: targets.opponentActive.apply(ops.changeStatStage('atk', -1)),
    },
    effect_skill_reduce_opponent_atk_1_stage_10_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[16] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[16])),
      apply: targets.opponentActive.apply(ops.changeStatStage('atk', -1)),
    },
    effect_skill_reduce_opponent_atk_1_stage_15_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[17] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[17])),
      apply: targets.opponentActive.apply(ops.changeStatStage('atk', -1)),
    },
    effect_skill_reduce_opponent_atk_1_stage_20_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[18] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[18])),
      apply: targets.opponentActive.apply(ops.changeStatStage('atk', -1)),
    },
    effect_skill_reduce_opponent_atk_1_stage_30_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[19] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[19])),
      apply: targets.opponentActive.apply(ops.changeStatStage('atk', -1)),
    },
    effect_skill_reduce_opponent_atk_1_stage_5_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[20] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[20])),
      apply: targets.opponentActive.apply(ops.changeStatStage('atk', -1)),
    },
    effect_skill_reduce_opponent_atk_1_stage_if_opponent_male: {
      triggers: [EffectTrigger.BeforeHit],
      priority: 0,
      when: conditions.all(
        conditions.selfUsesSkill,
        targets.opponentActive.condition((_ctx, pets) => pets.some(pet => pet.gender === 'Male')),
      ),
      apply: targets.opponentActive.apply(ops.changeStatStage('atk', -1)),
    },
    effect_skill_reduce_opponent_def_1_stage: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      when: selfUsesSkill,
      apply: targets.opponentActive.apply(ops.changeStatStage('def', -1)),
    },
    effect_skill_reduce_opponent_def_1_stage_10_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[21] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[21])),
      apply: targets.opponentActive.apply(ops.changeStatStage('def', -1)),
    },
    effect_skill_reduce_opponent_def_1_stage_15_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[22] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[22])),
      apply: targets.opponentActive.apply(ops.changeStatStage('def', -1)),
    },
    effect_skill_reduce_opponent_def_1_stage_20_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[23] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[23])),
      apply: targets.opponentActive.apply(ops.changeStatStage('def', -1)),
    },
    effect_skill_reduce_opponent_def_1_stage_35_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[24] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[24])),
      apply: targets.opponentActive.apply(ops.changeStatStage('def', -1)),
    },
    effect_skill_reduce_opponent_def_1_stage_5_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[25] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[25])),
      apply: targets.opponentActive.apply(ops.changeStatStage('def', -1)),
    },
    effect_skill_reduce_opponent_def_1_stage_50_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[26] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[26])),
      apply: targets.opponentActive.apply(ops.changeStatStage('def', -1)),
    },
    effect_skill_reduce_opponent_def_1_stage_if_has_shunliu: {
      triggers: [EffectTrigger.BeforeHit],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, ownerHasMark('mark_shunliu')),
      apply: targets.opponentActive.apply(ops.changeStatStage('def', -1)),
    },
    effect_skill_reduce_opponent_def_1_stage_if_rage_lt_30: {
      triggers: [EffectTrigger.BeforeHit],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, (ctx: EffectFrame) => {
        const left = ctx.read(targets.selfPlayer.select(player => player.currentRage).first())
        const right = 30
        return left !== undefined && right !== undefined && left < right
      }),
      apply: targets.opponentActive.apply(ops.changeStatStage('def', -1)),
    },
    effect_skill_reduce_opponent_def_1_stage_if_wuzhezhixin: {
      triggers: [EffectTrigger.BeforeHit],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, ownerHasMark('mark_wuzhezhixin')),
      apply: targets.opponentActive.apply(ops.changeStatStage('def', -1)),
    },
    effect_skill_reduce_opponent_spa_1_stage: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      when: selfUsesSkill,
      apply: targets.opponentActive.apply(ops.changeStatStage('spa', -1)),
    },
    effect_skill_reduce_opponent_spa_1_stage_10_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[27] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[27])),
      apply: targets.opponentActive.apply(ops.changeStatStage('spa', -1)),
    },
    effect_skill_reduce_opponent_spa_1_stage_15_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[28] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[28])),
      apply: targets.opponentActive.apply(ops.changeStatStage('spa', -1)),
    },
    effect_skill_reduce_opponent_spa_1_stage_20_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[29] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[29])),
      apply: targets.opponentActive.apply(ops.changeStatStage('spa', -1)),
    },
    effect_skill_reduce_opponent_spa_1_stage_5_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[30] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[30])),
      apply: targets.opponentActive.apply(ops.changeStatStage('spa', -1)),
    },
    effect_skill_reduce_opponent_spa_1_stage_if_bingdong: {
      triggers: [EffectTrigger.BeforeHit],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, opponentHasMark('mark_bingdong')),
      apply: targets.opponentActive.apply(ops.changeStatStage('spa', -1)),
    },
    effect_skill_reduce_opponent_spa_1_stage_if_has_niliu: {
      triggers: [EffectTrigger.BeforeHit],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, ownerHasMark('mark_niliu')),
      apply: targets.opponentActive.apply(ops.changeStatStage('spa', -1)),
    },
    effect_skill_reduce_opponent_spa_1_stage_if_opponent_female: {
      triggers: [EffectTrigger.BeforeHit],
      priority: 0,
      when: conditions.all(
        conditions.selfUsesSkill,
        targets.opponentActive.condition((_ctx, pets) => pets.some(pet => pet.gender === 'Female')),
      ),
      apply: targets.opponentActive.apply(ops.changeStatStage('spa', -1)),
    },
    effect_skill_reduce_opponent_spa_1_stage_if_opponent_has_kaowen_and_last: {
      triggers: [EffectTrigger.BeforeHit],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, opponentHasMark('mark_kaowen'), afterOpponentSkill),
      apply: targets.opponentActive.apply(ops.changeStatStage('spa', -1)),
    },
    effect_skill_reduce_opponent_spd_1_stage: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      when: selfUsesSkill,
      apply: targets.opponentActive.apply(ops.changeStatStage('spd', -1)),
    },
    effect_skill_reduce_opponent_spd_1_stage_10_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[31] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[31])),
      apply: targets.opponentActive.apply(ops.changeStatStage('spd', -1)),
    },
    effect_skill_reduce_opponent_spd_1_stage_15_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[32] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[32])),
      apply: targets.opponentActive.apply(ops.changeStatStage('spd', -1)),
    },
    effect_skill_reduce_opponent_spd_1_stage_20_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[33] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[33])),
      apply: targets.opponentActive.apply(ops.changeStatStage('spd', -1)),
    },
    effect_skill_reduce_opponent_spd_1_stage_25_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[34] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[34])),
      apply: targets.opponentActive.apply(ops.changeStatStage('spd', -1)),
    },
    effect_skill_reduce_opponent_spd_1_stage_30_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[35] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[35])),
      apply: targets.opponentActive.apply(ops.changeStatStage('spd', -1)),
    },
    effect_skill_reduce_opponent_spd_1_stage_5_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[36] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[36])),
      apply: targets.opponentActive.apply(ops.changeStatStage('spd', -1)),
    },
    effect_skill_reduce_opponent_spd_1_stage_50_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[37] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[37])),
      apply: targets.opponentActive.apply(ops.changeStatStage('spd', -1)),
    },
    effect_skill_reduce_opponent_spd_1_stage_consecutive_2_times: {
      triggers: [EffectTrigger.BeforeHit],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, conditions.everyNthUse(2)),
      apply: targets.opponentActive.apply(ops.changeStatStage('spd', -1)),
    },
    effect_skill_reduce_opponent_spd_1_stage_if_renzhezhixin: {
      triggers: [EffectTrigger.BeforeHit],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, opponentHasMark('mark_renzhezhixin')),
      apply: targets.opponentActive.apply(ops.changeStatStage('spd', -1)),
    },
    effect_skill_reduce_opponent_spe_1_stage: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      when: selfUsesSkill,
      apply: targets.opponentActive.apply(ops.changeStatStage('spe', -1)),
    },
    effect_skill_reduce_opponent_spe_1_stage_15_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[38] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[38])),
      apply: targets.opponentActive.apply(ops.changeStatStage('spe', -1)),
    },
    effect_skill_reduce_opponent_spe_1_stage_20_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[39] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[39])),
      apply: targets.opponentActive.apply(ops.changeStatStage('spe', -1)),
    },
    effect_skill_reduce_opponent_spe_1_stage_35_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[40] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[40])),
      apply: targets.opponentActive.apply(ops.changeStatStage('spe', -1)),
    },
    effect_skill_reduce_opponent_spe_1_stage_5_percent: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      parameters: { chance: chances[41] },
      when: conditions.all(selfUsesSkill, conditions.chance(chances[41])),
      apply: targets.opponentActive.apply(ops.changeStatStage('spe', -1)),
    },
    effect_skill_reduce_opponent_spe_2_stage_if_shijianfaze: {
      triggers: [EffectTrigger.BeforeHit],
      priority: -1,
      when: conditions.all(conditions.selfUsesSkill, ownerHasMark('mark_shijianfaze')),
      apply: targets.opponentActive.apply(ops.changeStatStage('spe', -2)),
    },
    effect_skill_set_self_spa_to_atk: {
      triggers: [EffectTrigger.BeforeHit],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, ownerHasMark('stat_stage_atk_up')),
      apply: targets.ownerPet.apply(
        ops.changeStatStage(
          'spa',
          targets.ownerMarks
            .where(mark => mark.baseId === 'stat_stage_atk_up')
            .select(mark => mark.stack)
            .all()
            .map(amounts => stageDelta(amounts[0] ?? 0)),
        ),
      ),
    },
  }),
})

@effectGroup({ id: 'stat-stages.generated' })
export class StatStagesGeneratedEffects {
  static build() {
    return { ...generatedStatStageCandidates, parameterMode: 'fallback' as const }
  }
}
