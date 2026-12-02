import { defineEffects, targets, type BaseMark } from '@arcadia-eternity/battle/authoring'
import { markOnHit } from '../apply-mark'

export function buildSkillsSToW(resolved: ReadonlyMap<string, BaseMark>) {
  return defineEffects({
    effect_skill_add_mark_shoudaoshanghaijianshao_50: markOnHit(
      targets.ownerPet,
      resolved.get('mark_shoudaoshanghaijianshao')!,
      { stack: 50 },
    ),
    effect_skill_add_mark_shoudaoshanghaijianshao_75: markOnHit(
      targets.ownerPet,
      resolved.get('mark_shoudaoshanghaijianshao')!,
      { stack: 75 },
    ),
    effect_skill_add_mark_shoudaoshanghaizengjia_50: markOnHit(
      targets.ownerPet,
      resolved.get('mark_shoudaoshanghaizengjia')!,
      { stack: 50 },
    ),
    effect_skill_add_mark_shuiliangbaohe: markOnHit(targets.ownerPet, resolved.get('mark_shuiliangbaohe')!),
    effect_skill_add_mark_shuiliangchongzu: markOnHit(targets.ownerPet, resolved.get('mark_shuiliangchongzu')!),
    effect_skill_add_mark_shuimian: markOnHit(targets.ownerPet, resolved.get('mark_shuimian')!),
    effect_skill_add_mark_shuiwenzhenji: markOnHit(targets.ownerPet, resolved.get('mark_shuiwenzhenji')!),
    effect_skill_add_mark_suijixianzhi: markOnHit(targets.ownerPet, resolved.get('mark_suijixianzhi')!),
    effect_skill_add_mark_taitanzhihu: markOnHit(targets.ownerPet, resolved.get('mark_taitanzhihu')!),
    effect_skill_add_mark_tanxingzhifang: markOnHit(targets.ownerPet, resolved.get('mark_tanxingzhifang')!),
    effect_skill_add_mark_taobi: markOnHit(targets.ownerPet, resolved.get('mark_taobi')!),
    effect_skill_add_mark_teshushanghaizengjia_100: markOnHit(
      targets.ownerPet,
      resolved.get('mark_teshushanghaizengjia')!,
      { stack: 100 },
    ),
    effect_skill_add_mark_teshushanghaizengjia_35: markOnHit(
      targets.ownerPet,
      resolved.get('mark_teshushanghaizengjia')!,
      { stack: 35 },
    ),
    effect_skill_add_mark_teshushanghaizengjia_50: markOnHit(
      targets.ownerPet,
      resolved.get('mark_teshushanghaizengjia')!,
      { stack: 50 },
    ),
    effect_skill_add_mark_wanan: markOnHit(targets.ownerPet, resolved.get('mark_wanan')!),
    effect_skill_add_mark_weilibianhua_50: markOnHit(targets.ownerPet, resolved.get('mark_weilibianhua')!, {
      stack: 50,
    }),
    effect_skill_add_mark_weilifanbei: markOnHit(targets.ownerPet, resolved.get('mark_weilifanbei')!),
    effect_skill_add_mark_wulishanghaizengjia_100: markOnHit(
      targets.ownerPet,
      resolved.get('mark_wulishanghaizengjia')!,
      { stack: 100 },
    ),
    effect_skill_add_mark_wulishanghaizengjia_35: markOnHit(
      targets.ownerPet,
      resolved.get('mark_wulishanghaizengjia')!,
      { stack: 35 },
    ),
    effect_skill_add_mark_wulishanghaizengjia_50: markOnHit(
      targets.ownerPet,
      resolved.get('mark_wulishanghaizengjia')!,
      { stack: 50 },
    ),
  })
}
