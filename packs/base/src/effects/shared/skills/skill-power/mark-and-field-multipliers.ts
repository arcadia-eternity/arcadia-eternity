import {
  checks,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  ops,
  values,
} from '@arcadia-eternity/battle/authoring'
import { atMost, equalTo } from '../../attributes/number-conditions'
import { ownerPetValues } from '../../attributes/pet-values'
import { ownerHasMark, skillTargetMarks } from '../../marks/mark-queries'
import { addSkillPower, multiplySkillPower } from '../power'

export function buildMarkAndFieldMultipliers() {
  return defineEffects({
    effect_skill_consume_xinzhiyinji_power_2x: addSkillPower(
      contexts.skillUse
        .select(event => event.power)
        .all()
        .map(items => items.map((n, index) => Math.floor(n * (index === 0 ? 1 : 0)))),
      skillTargetMarks.where(mark => mark.tags.includes('xinzhiyinji_tag')).condition(checks.exists()),
    ),
    effect_skill_power_100_if_bingzhilingyu_200_if_bingshuanglingyu: addSkillPower(
      values.choose(
        ownerHasMark('mark_bingshuanglingyu'),
        [150],
        values.choose(ownerHasMark('mark_bingzhilingyu'), [50], []),
      ),
    ),
    effect_skill_power_100_if_dianzhilingyu_200_if_diancilingyu: addSkillPower(
      values.choose(
        ownerHasMark('mark_diancilingyu'),
        [150],
        values.choose(ownerHasMark('mark_dianzhilingyu'), [50], []),
      ),
    ),
    effect_skill_power_100_if_fengzhilingyu_200_if_fengbaolingyu: addSkillPower(
      values.choose(
        ownerHasMark('mark_fengbaolingyu'),
        [150],
        values.choose(ownerHasMark('mark_fengzhilingyu'), [50], []),
      ),
    ),
    effect_skill_power_2x_below_quarter_hp: multiplySkillPower(
      2,
      atMost(ownerPetValues.hp, ownerPetValues.maxHpDividedBy(4)),
    ),
    effect_skill_power_2x_if_anzhilingyu_or_anyinglingyu: multiplySkillPower(
      2,
      conditions.any(ownerHasMark('mark_anzhilingyu'), ownerHasMark('mark_anyinglingyu')),
    ),
    effect_skill_power_2x_if_first: {
      triggers: [EffectTrigger.AfterUseSkillCheck],
      priority: 1,
      when: conditions.all(conditions.selfUsesSkill, conditions.firstSkillThisTurn),
      apply: contexts.skillUse.apply(ops.amplifyPower(2)),
    },
    effect_skill_power_2x_if_first_round: {
      triggers: [EffectTrigger.AfterUseSkillCheck],
      priority: 1,
      when: conditions.all(
        conditions.selfUsesSkill,
        equalTo(contexts.battle.select(battle => battle.currentTurn).first(), 1),
      ),
      apply: contexts.skillUse.apply(ops.amplifyPower(2)),
    },
    effect_skill_power_2x_if_first_switch_in_zuijiazhuogong: {
      triggers: [EffectTrigger.AfterUseSkillCheck],
      priority: 1,
      when: conditions.all(conditions.selfUsesSkill, ownerHasMark('mark_first_turn_after_switch')),
      apply: contexts.skillUse.apply(ops.amplifyPower(2)),
    },
    effect_skill_power_2x_if_guangzhilingyu_or_guanghuilingyu: multiplySkillPower(
      2,
      conditions.any(ownerHasMark('mark_guangzhilingyu'), ownerHasMark('mark_guanghuilingyu')),
    ),
    effect_skill_power_2x_if_has_mark_chongzhilingyu_or_chongqunLingyu: multiplySkillPower(
      2,
      conditions.any(ownerHasMark('mark_chongzhilingyu'), ownerHasMark('mark_chongqunlingyu')),
    ),
    effect_skill_power_2x_if_has_mark_feizhilingyu_or_feikonglingyu: multiplySkillPower(
      2,
      conditions.any(ownerHasMark('mark_feizhilingyu'), ownerHasMark('mark_feikonglingyu')),
    ),
    effect_skill_power_2x_if_has_mark_penti: multiplySkillPower(2, ownerHasMark('mark_penti')),
    effect_skill_power_2x_if_has_mark_qianglipenti: multiplySkillPower(2, ownerHasMark('mark_qianglipenti')),
    effect_skill_power_2x_if_has_mark_shazhilingyu_or_shabaoLingyu: multiplySkillPower(
      2,
      conditions.any(ownerHasMark('mark_shazhilingyu'), ownerHasMark('mark_shabaoLingyu')),
    ),
    effect_skill_power_2x_if_has_mark_zhanzhilingyu_or_zhandouLingyu: multiplySkillPower(
      2,
      conditions.any(ownerHasMark('mark_zhanzhilingyu'), ownerHasMark('mark_zhandoulingyu')),
    ),
    effect_skill_power_2x_if_has_shuiliangbaohe: multiplySkillPower(2, ownerHasMark('mark_shuiliangbaohe')),
    effect_skill_power_2x_if_has_shuiliangchongzu: multiplySkillPower(2, ownerHasMark('mark_shuiliangchongzu')),
    effect_skill_power_2x_if_has_xukongganying: multiplySkillPower(2, ownerHasMark('mark_xukongganying')),
    effect_skill_power_2x_if_has_zhaocai: multiplySkillPower(2, ownerHasMark('mark_zhaocai')),
  })
}
