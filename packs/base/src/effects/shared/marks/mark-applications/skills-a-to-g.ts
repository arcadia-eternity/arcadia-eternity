import {
  conditions,
  defineEffects,
  EffectTrigger,
  ops,
  targets,
  type BaseMark,
} from '@arcadia-eternity/battle/authoring'
import { chanceToMarkOnHit, markOnHit } from '../apply-mark'

export function buildSkillsAToG(resolved: ReadonlyMap<string, BaseMark>) {
  return defineEffects({
    effect_skill_add_first_turn_mark_on_switch_in: {
      triggers: [EffectTrigger.OnSwitchIn],
      priority: 0,
      when: conditions.ownerSwitchesIn,
      apply: targets.ownerPet.apply(ops.addMark(resolved.get('mark_first_turn_after_switch')!)),
    },
    effect_skill_add_liuxie_50_opponent: markOnHit(targets.opponentActive, resolved.get('mark_liuxie')!, { stack: 50 }),
    effect_skill_add_mark_aideminyi: markOnHit(targets.ownerPet, resolved.get('mark_aideminyi')!),
    effect_skill_add_mark_anyingzhiguang: markOnHit(targets.ownerPet, resolved.get('mark_anyingzhiguang')!),
    effect_skill_add_mark_bileiyanshen: markOnHit(targets.ownerPet, resolved.get('mark_bileiyanshen')!),
    effect_skill_add_mark_bizhong: markOnHit(targets.ownerPet, resolved.get('mark_bizhong')!),
    effect_skill_add_mark_busi: markOnHit(targets.ownerPet, resolved.get('mark_busi')!),
    effect_skill_add_mark_chaojipenti: markOnHit(targets.ownerPet, resolved.get('mark_chaojipenti')!),
    effect_skill_add_mark_chihuan_1: markOnHit(targets.ownerPet, resolved.get('mark_chihuan')!, { stack: 1 }),
    effect_skill_add_mark_chongqunzhen: markOnHit(targets.ownerPet, resolved.get('mark_chongqunzhen')!),
    effect_skill_add_mark_chuansuoweilai: markOnHit(targets.ownerPet, resolved.get('mark_chuansuoweilai')!),
    effect_skill_add_mark_dadizhiyou_1: markOnHit(targets.ownerPet, resolved.get('mark_dadizhiyou')!, { stack: 1 }),
    effect_skill_add_mark_dianhe_1: markOnHit(targets.ownerPet, resolved.get('mark_dianhe')!, { stack: 1 }),
    effect_skill_add_mark_dianxizengqiang: markOnHit(targets.ownerPet, resolved.get('mark_dianxizengqiang')!),
    effect_skill_add_mark_dongqifuti: markOnHit(targets.ownerPet, resolved.get('mark_dongqifuti')!),
    effect_skill_add_mark_exin_opponent_50: chanceToMarkOnHit(
      targets.opponentActive,
      resolved.get('mark_exin')!,
      50,
      { stack: 50 },
      ['effect_skill_add_mark_exin_opponent_50.probability'],
    ),
    effect_skill_add_mark_fanshe: markOnHit(targets.ownerPet, resolved.get('mark_fanshe')!),
    effect_skill_add_mark_fantan: markOnHit(targets.ownerPet, resolved.get('mark_fantan')!),
    effect_skill_add_mark_fasibilei: markOnHit(targets.ownerPet, resolved.get('mark_fasibilei')!),
    effect_skill_add_mark_feixuanzhen: markOnHit(targets.ownerPet, resolved.get('mark_feixuanzhen')!),
    effect_skill_add_mark_fenshen: markOnHit(targets.ownerPet, resolved.get('mark_fenshen')!),
    effect_skill_add_mark_gongshoujianbei: markOnHit(targets.ownerPet, resolved.get('mark_gongshoujianbei')!),
    effect_skill_add_mark_guanghua: markOnHit(targets.ownerPet, resolved.get('mark_guanghua')!),
    effect_skill_add_mark_guangwulingtong: markOnHit(targets.ownerPet, resolved.get('mark_guangwulingtong')!, {
      stack: 1,
    }),
    effect_skill_add_mark_guangwushentong: markOnHit(targets.ownerPet, resolved.get('mark_guangwushentong')!, {
      stack: 1,
    }),
  })
}
