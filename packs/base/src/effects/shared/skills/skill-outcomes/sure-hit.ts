import { conditions, contexts, defineEffects, ops } from '@arcadia-eternity/battle/authoring'
import { above, atMost } from '../../attributes/number-conditions'
import { opponentActiveValues, ownerPetValues } from '../../attributes/pet-values'
import { opponentHasMark, ownerHasMark, targetHasMark } from '../../marks/mark-queries'
import { afterSkillCheck } from '../skill-events'

export function buildSureHit() {
  return defineEffects({
    effect_skill_sure_hit_below_1_4_hp: afterSkillCheck(
      contexts.skillUse.apply(ops.setSureHit(2)),
      atMost(ownerPetValues.hp, ownerPetValues.maxHpDividedBy(4)),
    ),
    effect_skill_sure_hit_if_atk_over_500: afterSkillCheck(
      contexts.skillUse.apply(ops.setSureHit(2)),
      above(ownerPetValues.stat('atk'), 500),
    ),
    effect_skill_sure_hit_if_first: afterSkillCheck(
      contexts.skillUse.apply(ops.setSureHit(2)),
      conditions.firstSkillThisTurn,
    ),
    effect_skill_sure_hit_if_has_mark_yinghua: afterSkillCheck(
      contexts.skillUse.apply(ops.setSureHit(2)),
      ownerHasMark('mark_yinghua'),
    ),
    effect_skill_sure_hit_if_has_xukongganying: afterSkillCheck(
      contexts.skillUse.apply(ops.setSureHit(2)),
      ownerHasMark('mark_xukongganying'),
    ),
    effect_skill_sure_hit_if_has_zhaocai: afterSkillCheck(
      contexts.skillUse.apply(ops.setSureHit(2)),
      ownerHasMark('mark_zhaocai'),
    ),
    effect_skill_sure_hit_if_has_zhenkongzhixin: afterSkillCheck(
      contexts.skillUse.apply(ops.setSureHit(2)),
      ownerHasMark('mark_zhenkongzhixin'),
    ),
    effect_skill_sure_hit_if_height_above_100: afterSkillCheck(
      contexts.skillUse.apply(ops.setSureHit(2)),
      above(ownerPetValues.height, 100),
    ),
    effect_skill_sure_hit_if_opponent_has_maimaijinzhen: afterSkillCheck(
      contexts.skillUse.apply(ops.setSureHit(2)),
      opponentHasMark('mark_maimaijinzhen'),
    ),
    effect_skill_sure_hit_if_opponent_has_mark_mabi: afterSkillCheck(
      contexts.skillUse.apply(ops.setSureHit(2)),
      opponentHasMark('mark_mabi'),
    ),
    effect_skill_sure_hit_if_opponent_has_tongjiling: afterSkillCheck(
      contexts.skillUse.apply(ops.setSureHit(2)),
      opponentHasMark('mark_tongjiling'),
    ),
    effect_skill_sure_hit_if_opponent_spa_gt_atk: afterSkillCheck(
      contexts.skillUse.apply(ops.setSureHit(2)),
      above(opponentActiveValues.stat('spa'), opponentActiveValues.stat('atk')),
    ),
    effect_skill_sure_hit_opponent_below_quarter_hp: afterSkillCheck(
      contexts.skillUse.apply(ops.setSureHit(2)),
      atMost(opponentActiveValues.hp, opponentActiveValues.maxHpDividedBy(4)),
    ),
    effect_skill_sure_hit_opponent_jingshencuoluan: afterSkillCheck(
      contexts.skillUse.apply(ops.setSureHit(2)),
      opponentHasMark('mark_jingshencuoluan'),
    ),
    effect_skill_sure_hit_opponent_shaoshang: afterSkillCheck(
      contexts.skillUse.apply(ops.setSureHit(2)),
      targetHasMark('mark_shaoshang'),
    ),
    effect_skill_sure_hit_opponent_xuanyun: afterSkillCheck(
      contexts.skillUse.apply(ops.setSureHit(2)),
      targetHasMark('mark_xuanyun'),
    ),
  })
}
