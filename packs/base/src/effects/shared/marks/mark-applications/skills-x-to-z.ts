import {
  conditions,
  defineEffects,
  EffectTrigger,
  ops,
  targets,
  values,
  type BaseMark,
} from '@arcadia-eternity/battle/authoring'
import { ownerPetValues } from '../../attributes/pet-values'
import { consecutiveUses, repeatedUse } from '../../skills/consecutive-uses'
import { onSkillHit } from '../../skills/skill-events'
import { markCount, markFactor, markOnHit, stackAmount } from '../apply-mark'
import { opponentHasMark, targetMarksById } from '../mark-queries'

export function buildSkillsXToZ(resolved: ReadonlyMap<string, BaseMark>) {
  const seedEnergy = stackAmount(4, 'mark_zhongzinengliang')
  const stackMultiplier = markFactor(2, 'mark_liuxie')
  const perRepeat = stackAmount(10, 'mark_yuansuzhufu')
  const maxRepeats = markCount(2, 'mark_yuansuzhufu')
  return defineEffects({
    effect_skill_add_mark_xingzhihui_20: markOnHit(targets.ownerPet, resolved.get('mark_xingzhihui')!, { stack: 20 }),
    effect_skill_add_mark_xingzhihui_50: markOnHit(targets.ownerPet, resolved.get('mark_xingzhihui')!, { stack: 50 }),
    effect_skill_add_mark_xingzhili: markOnHit(targets.ownerPet, resolved.get('mark_xingzhili')!),
    effect_skill_add_mark_xishoucao: markOnHit(targets.ownerPet, resolved.get('mark_xishoucao')!),
    effect_skill_add_mark_xudian: markOnHit(targets.ownerPet, resolved.get('mark_xudian')!),
    effect_skill_add_mark_xuli_1: markOnHit(targets.ownerPet, resolved.get('mark_xuli')!, { stack: 1 }),
    effect_skill_add_mark_xuli_5: markOnHit(targets.ownerPet, resolved.get('mark_xuli')!, { stack: 5 }),
    effect_skill_add_mark_xulichongji: markOnHit(targets.ownerPet, resolved.get('mark_xulichongji')!),
    effect_skill_add_mark_xunjie_1: markOnHit(targets.ownerPet, resolved.get('mark_xunjie')!, { stack: 1 }),
    effect_skill_add_mark_yanggong: markOnHit(targets.ownerPet, resolved.get('mark_yanggong')!),
    effect_skill_add_mark_yanhuo: markOnHit(targets.ownerPet, resolved.get('mark_yanhuo')!),
    effect_skill_add_mark_yingfeng: markOnHit(targets.ownerPet, resolved.get('mark_yingfeng')!),
    effect_skill_add_mark_yinghua_25: markOnHit(targets.ownerPet, resolved.get('mark_yinghua')!, { stack: 25 }),
    effect_skill_add_mark_yinghua_50: markOnHit(targets.ownerPet, resolved.get('mark_yinghua')!, { stack: 50 }),
    effect_skill_add_mark_yinghua_50_if_male: onSkillHit(
      targets.ownerPet.apply(ops.addMark(resolved.get('mark_yinghua')!, { stack: 50 })),
      ownerPetValues.hasGender('Male'),
    ),
    effect_skill_add_mark_yinghua_65_hit_or_miss: {
      triggers: [EffectTrigger.OnHit, EffectTrigger.OnMiss],
      priority: 0,
      when: conditions.selfUsesSkill,
      apply: targets.ownerPet.apply(ops.addMark(resolved.get('mark_yinghua')!, { stack: 65 })),
    },
    effect_skill_add_mark_yingyongyizhi: markOnHit(targets.ownerPet, resolved.get('mark_yingyongyizhi')!),
    effect_skill_add_mark_yitelingyu: markOnHit(targets.ownerPet, resolved.get('mark_yitelingyu')!),
    effect_skill_add_mark_yuecuoyueyong: markOnHit(targets.ownerPet, resolved.get('mark_yuecuoyueyong')!),
    effect_skill_add_mark_yurenfantan: markOnHit(targets.ownerPet, resolved.get('mark_yurenfantan')!),
    effect_skill_add_mark_zengzhong_1: markOnHit(targets.ownerPet, resolved.get('mark_zengzhong')!, { stack: 1 }),
    effect_skill_add_mark_zengzhong_2: markOnHit(targets.ownerPet, resolved.get('mark_zengzhong')!, { stack: 2 }),
    effect_skill_add_mark_zhenkongzhixin: markOnHit(targets.ownerPet, resolved.get('mark_zhenkongzhixin')!),
    effect_skill_add_mark_zhenshihuanxiang: markOnHit(targets.ownerPet, resolved.get('mark_zhenshihuanxiang')!),
    effect_skill_add_mark_zhifanghudun_stack_with_weight: markOnHit(
      targets.ownerPet,
      resolved.get('mark_zhifanghudun')!,
      {
        stack: ownerPetValues.weight.map(weight => Math.floor(weight)),
      },
    ),
    effect_skill_add_mark_zhongzinengliang: {
      parameters: { stack: seedEnergy },
      triggers: [EffectTrigger.OnHit, EffectTrigger.OnMiss],
      when: conditions.selfUsesSkill,
      apply: targets.ownerPet.apply(ops.addMark(resolved.get('mark_zhongzinengliang')!, { stack: seedEnergy })),
    },
    effect_skill_add_mark_zhunbeidongzuo: markOnHit(targets.ownerPet, resolved.get('mark_zhunbeidongzuo')!),
    effect_skill_add_self_yuansuzhufu_increase_on_consecutive_hits_10_max_20: {
      parameters: { perRepeat, maxRepeats },
      triggers: [EffectTrigger.OnHit],
      priority: 0,
      tags: ['xingzhili'],
      when: conditions.all(conditions.selfUsesSkill, repeatedUse),
      apply: targets.ownerPet.apply(
        ops.addMark(resolved.get('mark_yuansuzhufu')!, {
          stack: values.combine(
            values.combine(values.effectState(consecutiveUses), maxRepeats, (count, limit) =>
              Math.min(limit, Math.max(0, count - 1)),
            ),
            perRepeat,
            (count, amount) => count * amount,
          ),
        }),
      ),
    },
    effect_skill_double_mark_liuxie_stack: {
      parameters: { stackMultiplier },
      markRelations: [{ operation: 'add', markId: 'mark_liuxie', parameters: { stackMultiplier } }],
      ...onSkillHit(
        targets.opponentActive.apply(
          ops.addMark(resolved.get('mark_liuxie')!, {
            stack: values.combine(
              targetMarksById('mark_liuxie')
                .select(mark => mark.stack)
                .first(),
              stackMultiplier,
              (count, factor) => Math.floor(count * factor),
            ),
          }),
        ),
        opponentHasMark('mark_liuxie'),
      ),
    },
  })
}
