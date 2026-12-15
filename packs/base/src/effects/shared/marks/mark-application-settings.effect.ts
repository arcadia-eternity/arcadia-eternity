import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { conditions, contexts, defineEffects, EffectTrigger, ops, stageLevel } from '@arcadia-eternity/battle/authoring'
import { extendDuration, onMarkApplied, onMarkReceived } from './mark-application'

@effectGroup({ id: 'mark-application-settings.generated' })
export class MarkApplicationSettingsGeneratedEffects {
  static build() {
    return defineEffects({
      effect_emblem_add_manxingduyao_maxstack_4: onMarkApplied('mark_manxingduyao', ops.setMarkMaxStack(14)),
      effect_emblem_add_mark_yanhuo_duration_1: {
        ...onMarkReceived('mark_yanhuo', extendDuration(1)),
        priority: 1,
      },
      effect_emblem_add_shaoshang_duration: onMarkApplied('mark_shaoshang', ops.setMarkDuration(4)),
      effect_emblem_add_xingzhili_duration: onMarkApplied('mark_xingzhili', ops.setMarkDuration(10)),
      effect_emblem_add_xuanyun_duration: onMarkApplied('mark_xuanyun', ops.setMarkDuration(6)),
      effect_emblem_extend_mianyiyichang_duration_1: {
        ...onMarkReceived('mark_mianyiyichang', extendDuration(1)),
        priority: 1,
      },
      effect_emblem_dadiqiang_duration_boost_1: onMarkReceived('mark_yinghua', extendDuration(1)),
      effect_emblem_decrease_liuxie_duration_1: onMarkReceived('mark_liuxie', ops.setMarkDuration(2)),
      effect_emblem_decrease_shiming_duration_1: onMarkReceived('mark_shiming', ops.setMarkDuration(2)),
      effect_emblem_extend_bizhong_duration_5: onMarkReceived('mark_bizhong', ops.setMarkDuration(10)),
      effect_emblem_increase_huohuanzhixin_maxstacks_4: onMarkApplied('mark_huohuanzhixin', ops.setMarkMaxStack(10)),
      effect_emblem_increase_leishenjuexing_duration_1: onMarkApplied('mark_leishenjuexing', ops.setMarkDuration(4)),
      effect_emblem_set_zhongdu_duration_2: onMarkReceived('mark_zhongdu', ops.setMarkDuration(2)),
      effect_emblem_shazhidanke_max_stack_4: onMarkApplied('mark_shazhidanke', ops.setMarkMaxStack(4)),
      effect_emblem_xuruo_10percent_extra_debuff_stack: {
        triggers: [EffectTrigger.OnBeforeAddMark],
        when: conditions.all(
          conditions.ownerAddsMark,
          conditions.statStageChange(undefined, 'down'),
          conditions.chance(10),
        ),
        apply: contexts.addMark.apply(
          ops.setStatLevelMarkLevel(contexts.addMark.select(event => stageLevel(-Math.abs(event.stack) - 1)).first()),
        ),
      },
      effect_emblem_yaoling_extend_zhaocai_jinbao_duration: onMarkReceived(
        ['mark_zhaocai', 'mark_jinbao'],
        ops.setMarkDuration(6),
      ),
      effect_mark_double_mark_yanhuo_duration: {
        ...onMarkReceived(
          'mark_yanhuo',
          ops.setMarkDuration(contexts.addMark.select(event => event.duration * 2).first()),
        ),
        consumesStacks: 1,
      },
    })
  }
}

export const generatedMarkApplicationSettings = MarkApplicationSettingsGeneratedEffects.build()
