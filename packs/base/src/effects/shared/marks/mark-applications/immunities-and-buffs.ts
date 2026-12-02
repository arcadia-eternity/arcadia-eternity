import {
  conditions,
  defineEffects,
  EffectTrigger,
  ops,
  targets,
  type BaseMark,
} from '@arcadia-eternity/battle/authoring'
import { markOnHit } from '../apply-mark'

export function buildImmunitiesAndBuffs(resolved: ReadonlyMap<string, BaseMark>) {
  return defineEffects({
    effect_skill_add_mark_leishenjuexing: markOnHit(targets.ownerPet, resolved.get('mark_leishenjuexing')!),
    effect_skill_add_mark_lianji: markOnHit(targets.ownerPet, resolved.get('mark_lianji')!),
    effect_skill_add_mark_lingqiao: markOnHit(targets.ownerPet, resolved.get('mark_lingqiao')!),
    effect_skill_add_mark_lingtongchuanda: markOnHit(targets.ownerPet, resolved.get('mark_lingtongchuanda')!),
    effect_skill_add_mark_liuxingdun: markOnHit(targets.ownerPet, resolved.get('mark_liuxingdun')!),
    effect_skill_add_mark_longlinjia: markOnHit(targets.ownerPet, resolved.get('mark_longlinjia')!),
    effect_skill_add_mark_mianyibuliang: markOnHit(targets.ownerPet, resolved.get('mark_mianyibuliang')!),
    effect_skill_add_mark_mianyiruohua: markOnHit(targets.ownerPet, resolved.get('mark_mianyiruohua')!),
    effect_skill_add_mark_mianyiyichang: markOnHit(targets.ownerPet, resolved.get('mark_mianyiyichang')!),
    effect_skill_add_mark_mianyiyichang_hit_or_miss: {
      triggers: [EffectTrigger.OnHit, EffectTrigger.OnMiss],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill),
      apply: targets.ownerPet.apply(ops.addMark(resolved.get('mark_mianyiyichang')!)),
    },
    effect_skill_add_mark_mingzhongtisheng_10: markOnHit(targets.ownerPet, resolved.get('mark_mingzhongtisheng')!, {
      stack: 10,
    }),
    effect_skill_add_mark_mingzhongtisheng_15: markOnHit(targets.ownerPet, resolved.get('mark_mingzhongtisheng')!, {
      stack: 15,
    }),
    effect_skill_add_mark_niandongfanshe: markOnHit(targets.ownerPet, resolved.get('mark_niandongfanshe')!),
  })
}
