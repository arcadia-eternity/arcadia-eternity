import { conditions, defineEffects, ops, targets, values, type BaseMark } from '@arcadia-eternity/battle/authoring'
import { ownerPetValues } from '../../attributes/pet-values'
import { onSkillHit } from '../../skills/skill-events'
import { chanceToMarkOnHit, markFactor, markOnHit } from '../apply-mark'
import { ownerHasMark, ownerMarksById } from '../mark-queries'

export function buildSkillsPToS(resolved: ReadonlyMap<string, BaseMark>) {
  const stackMultiplier = markFactor(75, 'mark_shanghaizengjia')
  return defineEffects({
    effect_skill_add_mark_penti: markOnHit(targets.ownerPet, resolved.get('mark_penti')!),
    effect_skill_add_mark_qianggong_1_stack: markOnHit(targets.ownerPet, resolved.get('mark_qianggong')!, { stack: 1 }),
    effect_skill_add_mark_qianglipenti: markOnHit(targets.ownerPet, resolved.get('mark_qianglipenti')!),
    effect_skill_add_mark_qiliuyongdong: markOnHit(targets.ownerPet, resolved.get('mark_qiliuyongdong')!, { stack: 2 }),
    effect_skill_add_mark_renzhezhixin_1: markOnHit(targets.ownerPet, resolved.get('mark_renzhezhixin')!, { stack: 1 }),
    effect_skill_add_mark_rouhua_50: markOnHit(targets.ownerPet, resolved.get('mark_rouhua')!, { stack: 50 }),
    effect_skill_add_mark_rouhua_50_if_female: onSkillHit(
      targets.ownerPet.apply(ops.addMark(resolved.get('mark_rouhua')!, { stack: 50 })),
      ownerPetValues.hasGender('Female'),
    ),
    effect_skill_add_mark_self_hanshuangpingzhang: markOnHit(
      targets.ownerPet,
      resolved.get('mark_hanshuangpingzhang')!,
    ),
    effect_skill_add_mark_self_yihuopingzhang: markOnHit(targets.ownerPet, resolved.get('mark_yihuopingzhang')!),
    effect_skill_add_mark_shabaozhen: markOnHit(targets.ownerPet, resolved.get('mark_shabaozhen')!),
    effect_skill_add_mark_shabaozhili_1: markOnHit(targets.ownerPet, resolved.get('mark_shabaozhili')!, { stack: 1 }),
    effect_skill_add_mark_shaduzhixue: markOnHit(targets.ownerPet, resolved.get('mark_shaduzhixue')!),
    effect_skill_add_mark_shahezhili: markOnHit(targets.ownerPet, resolved.get('mark_shahezhili')!),
    effect_skill_add_mark_shanbi: markOnHit(targets.ownerPet, resolved.get('mark_shanbi')!, { stack: 1 }),
    effect_skill_add_mark_shanbi_if_first_below_eighth_hp: onSkillHit(
      targets.ownerPet.apply(ops.addMark(resolved.get('mark_shanbi')!, { stack: 1 })),
      conditions.firstSkillThisTurn,
      targets.ownerPet.condition((_, pets) => pets.some(pet => pet.currentHp * 8 < pet.stat.maxHp)),
    ),
    effect_skill_add_mark_shanbi_if_first: onSkillHit(
      targets.ownerPet.apply(ops.addMark(resolved.get('mark_shanbi')!, { stack: 1 })),
      conditions.firstSkillThisTurn,
    ),
    effect_skill_add_mark_shanbiwugong_if_shabaolingyu: onSkillHit(
      targets.ownerPet.apply(ops.addMark(resolved.get('mark_shanbiwugong')!, { stack: 1 })),
      ownerHasMark('mark_shabaolingyu'),
    ),
    effect_skill_add_mark_shandianshoushu: markOnHit(targets.ownerPet, resolved.get('mark_shandianshoushu')!, {
      stack: 150,
    }),
    effect_skill_add_mark_shandianwaiyi: markOnHit(targets.ownerPet, resolved.get('mark_shandianwaiyi')!),
    effect_skill_add_mark_shanghaizengjia_100: markOnHit(targets.ownerPet, resolved.get('mark_shanghaizengjia')!, {
      stack: 100,
    }),
    effect_skill_add_mark_shanghaizengjia_150: markOnHit(targets.ownerPet, resolved.get('mark_shanghaizengjia')!, {
      stack: 150,
    }),
    effect_skill_add_mark_shanghaizengjia_75: markOnHit(targets.ownerPet, resolved.get('mark_shanghaizengjia')!, {
      stack: 75,
    }),
    effect_skill_add_mark_shanghaizengjia_stack_with_zengzhong_stack_x75: {
      parameters: { stackMultiplier },
      markRelations: [{ operation: 'add', markId: 'mark_shanghaizengjia', parameters: { stackMultiplier } }],
      ...onSkillHit(
        targets.ownerPet.apply(
          ops.addMark(resolved.get('mark_shanghaizengjia')!, {
            stack: values.combine(
              ownerMarksById('mark_zengzhong')
                .select(mark => mark.stack)
                .first(),
              stackMultiplier,
              (layers, factor) => Math.floor(layers * factor),
            ),
          }),
        ),
      ),
    },
    effect_skill_add_mark_shazhidanke: markOnHit(targets.ownerPet, resolved.get('mark_shazhidanke')!),
    effect_skill_add_mark_shazhiwang: markOnHit(targets.ownerPet, resolved.get('mark_shazhiwang')!, { stack: 30 }),
    effect_skill_add_mark_shijianfaze: markOnHit(targets.ownerPet, resolved.get('mark_shijianfaze')!),
    effect_skill_add_mark_shijianhudun: markOnHit(targets.ownerPet, resolved.get('mark_shijianhudun')!),
    effect_skill_add_mark_shiming_10_percent: chanceToMarkOnHit(targets.ownerPet, resolved.get('mark_shiming')!, 10),
    effect_skill_add_mark_shiyanzhiyue: markOnHit(targets.ownerPet, resolved.get('mark_shiyanzhiyue')!),
  })
}
