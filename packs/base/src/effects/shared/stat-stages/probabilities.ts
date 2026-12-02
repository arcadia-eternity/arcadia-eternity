import {
  conditions,
  ConfigModifierType,
  defineParameter,
  numberParam,
  numberParameterSchema,
  parameterAddress,
  ParameterCatalog,
  UseSkillContext,
} from '@arcadia-eternity/battle/authoring'

// These legacy stage effects require a direct skill event, even for nested triggers.
export const directSkillUse = conditions.all(ctx => ctx.parent instanceof UseSkillContext, conditions.selfUsesSkill)

function stageProbability(id: string, node: string, percent: number, aliases: string[] = []) {
  const definition = defineParameter({
    address: parameterAddress(id, node, 'percent'),
    schema: numberParameterSchema(percent),
    effectiveSchema: numberParameterSchema(),
    operations: [ConfigModifierType.delta, ConfigModifierType.override],
    tags: ['skill_effect_probability'],
    aliases,
  })
  return {
    definition,
    chance: numberParam({
      default: definition.value,
      tags: definition.tags,
      legacyAliases: definition.aliases,
      legacyAddress: definition.address,
    }),
  }
}
export const stageProbabilities = {
  raiseAtkStage10Percent: stageProbability('effect_skill_raise_atk_1_stage_10_percent', 'condition/1/1', 10),
  raiseAtkStage15Percent: stageProbability('effect_skill_raise_atk_1_stage_15_percent', 'condition/1', 15),
  raiseAtkStage20Percent: stageProbability('effect_skill_raise_atk_1_stage_20_percent', 'condition/1', 20),
  raiseAtkStage5Percent: stageProbability('effect_skill_raise_atk_1_stage_5_percent', 'condition/1', 5),
  raiseAtk20Percent: stageProbability('effect_skill_raise_atk_20_percent', 'condition/1', 20),
  raiseDefStage20Percent: stageProbability('effect_skill_raise_def_1_stage_20_percent', 'condition/1', 20),
  raiseSpaStage10Percent: stageProbability('effect_skill_raise_spa_1_stage_10_percent', 'condition/1/1', 10),
  raiseSpaStage15Percent: stageProbability('effect_skill_raise_spa_1_stage_15_percent', 'condition/1', 15),
  raiseSpaStage20Percent: stageProbability('effect_skill_raise_spa_1_stage_20_percent', 'condition/1', 20),
  raiseSpdStage20Percent: stageProbability('effect_skill_raise_spd_1_stage_20_percent', 'condition/1', 20),
  raiseSpeStage10Percent: stageProbability('effect_skill_raise_spe_1_stage_10_percent', 'condition/1/1', 10),
  raiseSpeStage20Percent: stageProbability('effect_skill_raise_spe_1_stage_20_percent', 'condition/1', 20),
  raiseSpeStage5Percent: stageProbability('effect_skill_raise_spe_1_stage_5_percent', 'condition/1/1', 5),
  raiseSpeStage50Percent: stageProbability('effect_skill_raise_spe_1_stage_50_percent', 'condition/1', 50, [
    'effect_skill_raise_spe_1_stage_50_percent.probability',
  ]),
  raiseSpe20Percent: stageProbability('effect_skill_raise_spe_20_percent', 'condition/1', 20),
  raiseSpe70Percent: stageProbability('effect_skill_raise_spe_70_percent', 'condition/1', 70),
  reduceOpponentAtkStage10Percent: stageProbability(
    'effect_skill_reduce_opponent_atk_1_stage_10_percent',
    'condition/1/1',
    10,
  ),
  reduceOpponentAtkStage15Percent: stageProbability(
    'effect_skill_reduce_opponent_atk_1_stage_15_percent',
    'condition/1',
    15,
  ),
  reduceOpponentAtkStage20Percent: stageProbability(
    'effect_skill_reduce_opponent_atk_1_stage_20_percent',
    'condition/1',
    20,
  ),
  reduceOpponentAtkStage30Percent: stageProbability(
    'effect_skill_reduce_opponent_atk_1_stage_30_percent',
    'condition/1',
    30,
  ),
  reduceOpponentAtkStage5Percent: stageProbability(
    'effect_skill_reduce_opponent_atk_1_stage_5_percent',
    'condition/1',
    5,
  ),
  reduceOpponentDefStage10Percent: stageProbability(
    'effect_skill_reduce_opponent_def_1_stage_10_percent',
    'condition/1',
    10,
  ),
  reduceOpponentDefStage15Percent: stageProbability(
    'effect_skill_reduce_opponent_def_1_stage_15_percent',
    'condition/1',
    15,
  ),
  reduceOpponentDefStage20Percent: stageProbability(
    'effect_skill_reduce_opponent_def_1_stage_20_percent',
    'condition/1',
    20,
  ),
  reduceOpponentDefStage35Percent: stageProbability(
    'effect_skill_reduce_opponent_def_1_stage_35_percent',
    'condition/1',
    35,
  ),
  reduceOpponentDefStage5Percent: stageProbability(
    'effect_skill_reduce_opponent_def_1_stage_5_percent',
    'condition/1',
    5,
  ),
  reduceOpponentDefStage50Percent: stageProbability(
    'effect_skill_reduce_opponent_def_1_stage_50_percent',
    'condition/1',
    50,
    ['effect_skill_reduce_opponent_def_1_stage_50_percent.probability'],
  ),
  reduceOpponentSpaStage10Percent: stageProbability(
    'effect_skill_reduce_opponent_spa_1_stage_10_percent',
    'condition/1',
    10,
  ),
  reduceOpponentSpaStage15Percent: stageProbability(
    'effect_skill_reduce_opponent_spa_1_stage_15_percent',
    'condition/1',
    15,
  ),
  reduceOpponentSpaStage20Percent: stageProbability(
    'effect_skill_reduce_opponent_spa_1_stage_20_percent',
    'condition/1',
    20,
  ),
  reduceOpponentSpaStage5Percent: stageProbability(
    'effect_skill_reduce_opponent_spa_1_stage_5_percent',
    'condition/1',
    5,
  ),
  reduceOpponentSpdStage10Percent: stageProbability(
    'effect_skill_reduce_opponent_spd_1_stage_10_percent',
    'condition/1',
    10,
  ),
  reduceOpponentSpdStage15Percent: stageProbability(
    'effect_skill_reduce_opponent_spd_1_stage_15_percent',
    'condition/1',
    15,
  ),
  reduceOpponentSpdStage20Percent: stageProbability(
    'effect_skill_reduce_opponent_spd_1_stage_20_percent',
    'condition/1',
    20,
  ),
  reduceOpponentSpdStage25Percent: stageProbability(
    'effect_skill_reduce_opponent_spd_1_stage_25_percent',
    'condition/1',
    25,
  ),
  reduceOpponentSpdStage30Percent: stageProbability(
    'effect_skill_reduce_opponent_spd_1_stage_30_percent',
    'condition/1',
    30,
  ),
  reduceOpponentSpdStage5Percent: stageProbability(
    'effect_skill_reduce_opponent_spd_1_stage_5_percent',
    'condition/1',
    5,
  ),
  reduceOpponentSpdStage50Percent: stageProbability(
    'effect_skill_reduce_opponent_spd_1_stage_50_percent',
    'condition/1',
    50,
    ['effect_skill_reduce_opponent_spd_1_stage_50_percent.probability'],
  ),
  reduceOpponentSpeStage15Percent: stageProbability(
    'effect_skill_reduce_opponent_spe_1_stage_15_percent',
    'condition/1',
    15,
  ),
  reduceOpponentSpeStage20Percent: stageProbability(
    'effect_skill_reduce_opponent_spe_1_stage_20_percent',
    'condition/1',
    20,
  ),
  reduceOpponentSpeStage35Percent: stageProbability(
    'effect_skill_reduce_opponent_spe_1_stage_35_percent',
    'condition/1',
    35,
  ),
  reduceOpponentSpeStage5Percent: stageProbability(
    'effect_skill_reduce_opponent_spe_1_stage_5_percent',
    'condition/1',
    5,
  ),
}
export const parameters = new ParameterCatalog(Object.values(stageProbabilities).map(item => item.definition))
