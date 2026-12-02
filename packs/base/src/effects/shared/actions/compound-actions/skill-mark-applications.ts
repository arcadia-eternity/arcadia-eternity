import {
  actions,
  conditions,
  defineEffects,
  EffectTrigger,
  ops,
  targets,
  type BaseMark,
  values,
} from '@arcadia-eternity/battle/authoring'
import { damageHpLoss } from '../../damage/damage-result'
import { ownerHasMark, targetMarksById } from '../../marks/mark-queries'
import { opponentCanBeFrostbitten } from '../../marks/status-targets'
import { onSkillHit } from '../../skills/skill-events'

export function buildSkillMarkApplications(resolved: ReadonlyMap<string, BaseMark>) {
  return defineEffects({
    effect_skill_add_mark_anzhilingyu_or_anyinglingyu: onSkillHit(
      actions.sequence(
        targets.ownerPet.apply(
          ops.addMark(
            values.choose(
              ownerHasMark('mark_yitelingyu'),
              resolved.get('mark_anyinglingyu')!,
              resolved.get('mark_anzhilingyu')!,
            ),
          ),
        ),
      ),
    ),
    effect_skill_add_mark_bingzhilingyu_or_bingshuanglingyu: onSkillHit(
      actions.sequence(
        targets.ownerPet.apply(
          ops.addMark(
            values.choose(
              ownerHasMark('mark_yitelingyu'),
              resolved.get('mark_bingshuanglingyu')!,
              resolved.get('mark_bingzhilingyu')!,
            ),
          ),
        ),
      ),
    ),
    effect_skill_add_mark_both_shanghaizengjia_50: onSkillHit(
      actions.sequence(
        targets.opponentActive.apply(ops.addMark(resolved.get('mark_shanghaizengjia')!, { stack: 50 })),
        targets.ownerPet.apply(ops.addMark(resolved.get('mark_shanghaizengjia')!, { stack: 50 })),
      ),
    ),
    effect_skill_add_mark_chongzhilingyu_or_chongqunLingyu: onSkillHit(
      actions.sequence(
        targets.ownerPet.apply(
          ops.addMark(
            values.choose(
              ownerHasMark('mark_yitelingyu'),
              resolved.get('mark_chongqunlingyu')!,
              resolved.get('mark_chongzhilingyu')!,
            ),
          ),
        ),
      ),
    ),
    effect_skill_add_mark_dianzhilingyu_or_diancilingyu: onSkillHit(
      actions.sequence(
        targets.ownerPet.apply(
          ops.addMark(
            values.choose(
              ownerHasMark('mark_yitelingyu'),
              resolved.get('mark_diancilingyu')!,
              resolved.get('mark_dianzhilingyu')!,
            ),
          ),
        ),
      ),
    ),
    effect_skill_add_mark_feizhilingyu_or_feikonglingyu: onSkillHit(
      actions.sequence(
        targets.ownerPet.apply(
          ops.addMark(
            values.choose(
              ownerHasMark('mark_yitelingyu'),
              resolved.get('mark_feikonglingyu')!,
              resolved.get('mark_feizhilingyu')!,
            ),
          ),
        ),
      ),
    ),
    effect_skill_add_mark_fengzhilingyu_or_fengbaolingyu: onSkillHit(
      actions.sequence(
        targets.ownerPet.apply(
          ops.addMark(
            values.choose(
              ownerHasMark('mark_yitelingyu'),
              resolved.get('mark_fengbaolingyu')!,
              resolved.get('mark_fengzhilingyu')!,
            ),
          ),
        ),
      ),
    ),
    effect_skill_add_mark_guangzhilingyu_or_guanghuilingyu: onSkillHit(
      actions.sequence(
        targets.ownerPet.apply(
          ops.addMark(
            values.choose(
              ownerHasMark('mark_yitelingyu'),
              resolved.get('mark_guanghuilingyu')!,
              resolved.get('mark_guangzhilingyu')!,
            ),
          ),
        ),
      ),
    ),
    effect_skill_add_mark_opponent_baiya_equal_damage_max_800: {
      triggers: [EffectTrigger.OnDamage],
      priority: 0,
      when: conditions.selfUsesSkill,
      apply: actions.sequence(
        targets.opponentActive.apply(
          ops.addMark(resolved.get('mark_baiya')!, {
            stack: damageHpLoss.map(n => Math.min(n, 800)),
          }),
        ),
      ),
    },
    effect_skill_add_mark_opponent_dongshang_10_percent_if_consume_dongqifuti_70_percent: onSkillHit(
      actions.sequence(
        targets.opponentActive.apply(ops.addMark(resolved.get('mark_dongshang')!)),
        targetMarksById('mark_dongqifuti').apply(ops.removeMark()),
      ),
      opponentCanBeFrostbitten,
      ownerHasMark('mark_dongqifuti'),
      conditions.chance(values.choose(ownerHasMark('mark_dongqifuti'), 70, 10)),
    ),
    effect_skill_add_mark_opponent_heiya_equal_damage_max_800: {
      triggers: [EffectTrigger.OnDamage],
      priority: 0,
      when: conditions.selfUsesSkill,
      apply: actions.sequence(
        targets.opponentActive.apply(
          ops.addMark(resolved.get('mark_heiya')!, {
            stack: damageHpLoss.map(n => Math.min(n, 800)),
          }),
        ),
      ),
    },
    effect_skill_add_mark_opponent_meihuo: onSkillHit(
      actions.sequence(targets.opponentActive.apply(ops.addMark(resolved.get('mark_meihuo')!))),
    ),
    effect_skill_add_mark_shazhilingyu_or_shabaoLingyu: onSkillHit(
      actions.sequence(
        targets.ownerPet.apply(
          ops.addMark(
            values.choose(
              ownerHasMark('mark_yitelingyu'),
              resolved.get('mark_shabaolingyu')!,
              resolved.get('mark_shazhilingyu')!,
            ),
          ),
        ),
      ),
    ),
    effect_skill_add_mark_zhanzhilingyu_or_zhandoulingyu: onSkillHit(
      actions.sequence(
        targets.ownerPet.apply(
          ops.addMark(
            values.choose(
              ownerHasMark('mark_yitelingyu'),
              resolved.get('mark_zhandoulingyu')!,
              resolved.get('mark_zhanzhilingyu')!,
            ),
          ),
        ),
      ),
    ),
  })
}
