import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { conditions, contexts, defineEffects, EffectTrigger, ops, stageLevel } from '@arcadia-eternity/battle/authoring'
import { modifyAppliedMark, modifyReceivedMark, onMarkReceived } from './mark-application'

@effectGroup({ id: 'mark-application-settings.generated' })
export class MarkApplicationSettingsGeneratedEffects {
  static build() {
    return defineEffects({
      effect_emblem_add_manxingduyao_maxstack_4: modifyAppliedMark('mark_manxingduyao', 'maxStacks', 'override', 14),
      effect_emblem_add_mark_yanhuo_duration_1: modifyReceivedMark('mark_yanhuo', 'duration', 'delta', 1, 1),
      effect_emblem_add_shaoshang_duration: modifyAppliedMark('mark_shaoshang', 'duration', 'delta', 1),
      effect_emblem_add_xingzhili_duration: modifyAppliedMark('mark_xingzhili', 'duration', 'override', 10),
      effect_emblem_add_xuanyun_duration: modifyAppliedMark('mark_xuanyun', 'duration', 'override', 6),
      effect_emblem_extend_mianyiyichang_duration_1: modifyReceivedMark(
        'mark_mianyiyichang',
        'duration',
        'delta',
        1,
        1,
      ),
      effect_emblem_dadiqiang_duration_boost_1: modifyReceivedMark('mark_yinghua', 'duration', 'delta', 1),
      effect_emblem_decrease_liuxie_duration_1: modifyReceivedMark('mark_liuxie', 'duration', 'override', 2),
      effect_emblem_decrease_shiming_duration_1: modifyReceivedMark('mark_shiming', 'duration', 'override', 2),
      effect_emblem_extend_bizhong_duration_5: modifyReceivedMark('mark_bizhong', 'duration', 'override', 10),
      effect_emblem_increase_huohuanzhixin_maxstacks_4: modifyAppliedMark(
        'mark_huohuanzhixin',
        'maxStacks',
        'override',
        10,
      ),
      effect_emblem_increase_leishenjuexing_duration_1: modifyAppliedMark(
        'mark_leishenjuexing',
        'duration',
        'override',
        4,
      ),
      effect_emblem_set_zhongdu_duration_2: modifyReceivedMark('mark_zhongdu', 'duration', 'override', 2),
      effect_emblem_shazhidanke_max_stack_4: modifyAppliedMark('mark_shazhidanke', 'maxStacks', 'override', 4),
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
      effect_emblem_yaoling_extend_zhaocai_jinbao_duration: modifyReceivedMark(
        ['mark_zhaocai', 'mark_jinbao'],
        'duration',
        'override',
        6,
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
