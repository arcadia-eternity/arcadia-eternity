import {
  conditions,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  targets,
  type BaseMark,
} from '@arcadia-eternity/battle/authoring'
import { chanceAcrossHits, onSkillHit } from '../../skills/skill-events'
import { markOnHit } from '../apply-mark'
import { opponentHasMark, ownerHasMark } from '../mark-queries'

export function buildRecoveryAndStatus(resolved: ReadonlyMap<string, BaseMark>) {
  return defineEffects({
    effect_skill_add_mark_hanbingjia: markOnHit(targets.ownerPet, resolved.get('mark_hanbingjia')!),
    effect_skill_add_mark_houkongfan: markOnHit(targets.ownerPet, resolved.get('mark_houkongfan')!),
    effect_skill_add_mark_huafenmiman_1: markOnHit(targets.ownerPet, resolved.get('mark_huafenmiman')!, { stack: 1 }),
    effect_skill_add_mark_huanxiang: markOnHit(targets.ownerPet, resolved.get('mark_huanxiang')!),
    effect_skill_add_mark_huifu: markOnHit(targets.ownerPet, resolved.get('mark_huifu')!),
    effect_skill_add_mark_huifu_1_16: markOnHit(targets.ownerPet, resolved.get('mark_huifu_1_16')!),
    effect_skill_add_mark_huifu_1_16_if_aideminyi: onSkillHit(
      targets.ownerPet.apply(ops.addMark(resolved.get('mark_huifu_1_16')!)),
      ownerHasMark('mark_aideminyi'),
    ),
    effect_skill_add_mark_huijiachifan: markOnHit(targets.ownerPet, resolved.get('mark_huijiachifan')!),
    effect_skill_add_mark_hunmi_50_percent_if_opponent_has_mark_mabi: (() => {
      const parameters = {
        condition_2_percent: numberParam({
          markId: 'mark_hunmi',
          default: 50,
          tags: ['skill_effect_probability'],
          legacyAliases: ['effect_skill_add_mark_hunmi_50_percent_if_opponent_has_mark_mabi.probability'],
        }),
      }
      return {
        triggers: [EffectTrigger.OnHit] as const,
        priority: 0,
        parameters,
        when: conditions.all(
          conditions.selfUsesSkill,
          opponentHasMark('mark_mabi'),
          chanceAcrossHits(parameters.condition_2_percent),
        ),
        apply: targets.opponentActive.apply(ops.addMark(resolved.get('mark_hunmi')!)),
      }
    })(),
    effect_skill_add_mark_hunzhuoshuiyu: markOnHit(targets.ownerPet, resolved.get('mark_hunzhuoshuiyu')!),
  })
}
