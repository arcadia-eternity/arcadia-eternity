import {
  conditions,
  defineEffects,
  EffectTrigger,
  ops,
  targets,
  type BaseMark,
} from '@arcadia-eternity/battle/authoring'
import { markOnHit } from '../apply-mark'

export function buildSkillMarks(resolved: ReadonlyMap<string, BaseMark>) {
  return defineEffects({
    effect_skill_add_mark_huoxing: markOnHit(targets.ownerPet, resolved.get('mark_huoxing')!),
    effect_skill_add_mark_jieli_hit_or_miss: {
      triggers: [EffectTrigger.OnHit, EffectTrigger.OnMiss],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill),
      apply: targets.ownerPet.apply(ops.addMark(resolved.get('mark_jieli')!)),
    },
    effect_skill_add_mark_jingshenshikong: markOnHit(targets.ownerPet, resolved.get('mark_jingshenshikong')!),
    effect_skill_add_mark_jingyangshengxi: markOnHit(targets.ownerPet, resolved.get('mark_jingyangshengxi')!),
    effect_skill_add_mark_jinzhenwayi: markOnHit(targets.ownerPet, resolved.get('mark_jinzhenwayi')!),
    effect_skill_add_mark_jizhong: markOnHit(targets.ownerPet, resolved.get('mark_bizhong')!),
    effect_skill_add_mark_judushenti: markOnHit(targets.ownerPet, resolved.get('mark_judushenti')!),
  })
}
