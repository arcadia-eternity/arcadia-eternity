import {
  checks,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  targets,
  values,
} from '@arcadia-eternity/battle/authoring'
import { above } from '../../attributes/number-conditions'
import { opponentActiveValues, ownerPetValues } from '../../attributes/pet-values'
import { opponentHasMark, ownerHasMark, ownerMarksById, targetMarksById } from '../../marks/mark-queries'
import { evenUse, repeatBonus } from '../consecutive-uses'
import { addSkillPower } from '../power'
import { beforeSkillHit } from '../skill-events'
import { afterOpponentSkill } from '../skill-queries'

export function buildAddedPower() {
  return defineEffects({
    effect_skill_add_power_10_per_opponent_manxingduyao: {
      triggers: [EffectTrigger.AfterUseSkillCheck],
      priority: 0,
      when: () => true,
      apply: contexts.skillUse.apply(
        ops.addPower(
          targetMarksById('mark_manxingduyao')
            .select(mark => mark.stack)
            .all()
            .map(items => items.map((n, index) => Math.floor(n * (index === 0 ? 10 : 0)))),
        ),
      ),
    },
    effect_skill_add_power_15_each_huohuanzhixin: addSkillPower(
      ownerMarksById('mark_huohuanzhixin')
        .select(mark => mark.stack)
        .all()
        .map(items => items.map((n, index) => Math.floor(n * (index === 0 ? 15 : 0)))),
    ),
    effect_skill_add_power_15_per_spd_level: beforeSkillHit(
      contexts.skillUse.apply(
        ops.addPower(
          ownerMarksById('stat_stage_spd_up')
            .select(mark => mark.stack)
            .all()
            .map(items => items.map((n, index) => Math.floor(n * (index === 0 ? 15 : 0)))),
        ),
      ),
      ownerHasMark('stat_stage_spd_up'),
    ),
    effect_skill_add_power_20_per_pofang_turn: (() => {
      const parameters = { amount_step2: numberParam({ default: 20, tags: [], legacyAliases: [] }) }
      return {
        triggers: [EffectTrigger.AfterUseSkillCheck] as const,
        priority: 0,
        parameters,
        when: conditions.selfUsesSkill,
        apply: contexts.skillUse.apply(
          ops.addPower(
            values.combine(
              targetMarksById('mark_pofang')
                .select(mark => mark.duration)
                .all(),
              parameters.amount_step2,
              (items, factor) => items.map((n, index) => Math.floor(n * (index === 0 ? factor : 0))),
            ),
          ),
        ),
      }
    })(),
    effect_skill_add_power_25_if_has_field: addSkillPower(
      25,
      targets.ownerMarks.where(mark => mark.tags.includes('area')).condition(checks.exists()),
    ),
    effect_skill_add_power_25_zhongzinengliang: addSkillPower(
      ownerMarksById('mark_zhongzinengliang')
        .select(mark => mark.stack)
        .all()
        .map(items => items.map((n, index) => Math.floor(n * (index === 0 ? 25 : 0)))),
    ),
    effect_skill_add_power_30_has_mark_yinghua: addSkillPower(30, ownerHasMark('mark_yinghua')),
    effect_skill_add_power_30_if_female: addSkillPower(30, ownerPetValues.hasGender('Female')),
    effect_skill_add_power_30_if_male: addSkillPower(30, ownerPetValues.hasGender('Male')),
    effect_skill_add_power_30_per_shunliu: addSkillPower(
      ownerMarksById('mark_shunliu')
        .select(mark => mark.stack)
        .all()
        .map(items => items.map((n, index) => Math.floor(n * (index === 0 ? 30 : 0)))),
      ownerHasMark('mark_shunliu'),
    ),
    effect_skill_add_power_30_per_stack_if_has_shunliu: beforeSkillHit(
      contexts.skillUse.apply(
        ops.addPower(
          ownerMarksById('mark_shunliu')
            .select(mark => mark.stack)
            .all()
            .map(items => items.map((n, index) => Math.floor(n * (index === 0 ? 30 : 0)))),
        ),
      ),
      ownerHasMark('mark_shunliu'),
    ),
    effect_skill_add_power_30_per_usetime: addSkillPower(repeatBonus(30, 3)),
    effect_skill_add_power_35_if_opponent_spa_gt_atk: addSkillPower(
      35,
      above(opponentActiveValues.stat('spa'), opponentActiveValues.stat('atk')),
    ),
    effect_skill_add_power_40_if_first: beforeSkillHit(
      contexts.skillUse.apply(ops.addPower(40)),
      conditions.firstSkillThisTurn,
    ),
    effect_skill_add_power_40_if_last: beforeSkillHit(contexts.skillUse.apply(ops.addPower(40)), afterOpponentSkill),
    effect_skill_add_power_40_if_opponent_has_mark_jingshencuoluan: addSkillPower(
      40,
      opponentHasMark('mark_jingshencuoluan'),
    ),
    effect_skill_add_power_40_opponent_per_atk_level: beforeSkillHit(
      contexts.skillUse.apply(
        ops.addPower(
          targetMarksById('stat_stage_atk_up')
            .select(mark => mark.stack)
            .all()
            .map(items => items.map((n, index) => Math.floor(n * (index === 0 ? 40 : 0)))),
        ),
      ),
      opponentHasMark('stat_stage_atk_up'),
    ),
    effect_skill_add_power_40_opponent_per_def_level: beforeSkillHit(
      contexts.skillUse.apply(
        ops.addPower(
          targetMarksById('stat_stage_def_up')
            .select(mark => mark.stack)
            .all()
            .map(items => items.map((n, index) => Math.floor(n * (index === 0 ? 40 : 0)))),
        ),
      ),
      opponentHasMark('stat_stage_def_up'),
    ),
    effect_skill_add_power_40_opponent_per_spa_level: beforeSkillHit(
      contexts.skillUse.apply(
        ops.addPower(
          targetMarksById('stat_stage_spa_up')
            .select(mark => mark.stack)
            .all()
            .map(items => items.map((n, index) => Math.floor(n * (index === 0 ? 40 : 0)))),
        ),
      ),
      opponentHasMark('stat_stage_spa_up'),
    ),
    effect_skill_add_power_40_opponent_per_spd_level: beforeSkillHit(
      contexts.skillUse.apply(
        ops.addPower(
          targetMarksById('stat_stage_spd_up')
            .select(mark => mark.stack)
            .all()
            .map(items => items.map((n, index) => Math.floor(n * (index === 0 ? 40 : 0)))),
        ),
      ),
      opponentHasMark('stat_stage_spd_up'),
    ),
    effect_skill_add_power_40_opponent_per_spe_level: beforeSkillHit(
      contexts.skillUse.apply(
        ops.addPower(
          targetMarksById('stat_stage_spe_up')
            .select(mark => mark.stack)
            .all()
            .map(items => items.map((n, index) => Math.floor(n * (index === 0 ? 40 : 0)))),
        ),
      ),
      opponentHasMark('stat_stage_spe_up'),
    ),
    effect_skill_add_power_50_consecutive_2_times: addSkillPower(50, evenUse),
    effect_skill_add_power_50_if_aideminyi: addSkillPower(50, ownerHasMark('mark_aideminyi')),
    effect_skill_add_power_50_if_has_xukongganying: addSkillPower(50, ownerHasMark('mark_xukongganying')),
    effect_skill_add_power_50_if_opponent_renzhezhixin: addSkillPower(50, opponentHasMark('mark_renzhezhixin')),
    effect_skill_add_power_50_if_opponent_wuzhezhixin: addSkillPower(50, opponentHasMark('mark_wuzhezhixin')),
    effect_skill_add_power_50_ruodian: addSkillPower(
      targetMarksById('mark_ruodianjihao')
        .select(mark => mark.stack)
        .all()
        .map(items => items.map((n, index) => Math.floor(n * (index === 0 ? 50 : 0)))),
    ),
  })
}
