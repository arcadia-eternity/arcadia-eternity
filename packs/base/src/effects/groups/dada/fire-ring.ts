import { defineEffects, targets, type BaseMark } from '@arcadia-eternity/battle/authoring'
import { stackedMarkOnHit } from '../../shared/marks/apply-mark'

export function buildFireRing(resolved: ReadonlyMap<string, BaseMark>) {
  return defineEffects({
    effect_skill_add_mark_huohuanzhixin_1: stackedMarkOnHit(
      targets.ownerPet,
      resolved.get('mark_huohuanzhixin')!,
      1,
      'skill_effect_huohuanzhixin_stack',
    ),
    effect_skill_add_mark_huohuanzhixin_2: stackedMarkOnHit(
      targets.ownerPet,
      resolved.get('mark_huohuanzhixin')!,
      2,
      'skill_effect_huohuanzhixin_stack',
    ),
    effect_skill_add_mark_huohuanzhixin_3: stackedMarkOnHit(
      targets.ownerPet,
      resolved.get('mark_huohuanzhixin')!,
      3,
      'skill_effect_huohuanzhixin_stack',
    ),
  })
}
