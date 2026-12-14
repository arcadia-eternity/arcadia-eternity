import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import type { BaseMark } from '@arcadia-eternity/battle/authoring'
import { requireMark } from '../marks/mark-queries'
import { buildMarkReactions } from './compound-actions/mark-reactions'
import { buildSkillMarkApplications } from './compound-actions/skill-mark-applications'
import { buildSkillConsumption } from './compound-actions/skill-consumption'

export const generatedCompoundActionDependencies = Object.freeze([
  'mark_anyinglingyu',
  'mark_anzhilingyu',
  'mark_baiya',
  'mark_bingdong',
  'mark_bingshuanglingyu',
  'mark_bingzhilingyu',
  'mark_chongqunlingyu',
  'mark_chongzhilingyu',
  'mark_diancilingyu',
  'mark_dianzhilingyu',
  'mark_dongshang',
  'mark_feikonglingyu',
  'mark_feizhilingyu',
  'mark_fengbaolingyu',
  'mark_fengzhilingyu',
  'mark_guanghudun',
  'mark_guanghuilingyu',
  'mark_guangzhilingyu',
  'mark_heiya',
  'mark_huifu_50_per_turn',
  'mark_huixin',
  'mark_hunluan',
  'mark_jinzhenfenmo',
  'mark_kongju',
  'mark_liuxie',
  'mark_mabi',
  'mark_maidijinzhen',
  'mark_meihuo',
  'mark_shabaolingyu',
  'mark_shanghaizengjia',
  'mark_shazhilingyu',
  'mark_xukongganying',
  'mark_yinbopingzhang',
  'mark_zaoyin',
  'mark_zhandoulingyu',
  'mark_zhanzhilingyu',
  'mark_zhongdu',
])
@effectGroup({ id: 'compound-actions.generated' })
export class CompoundActionsGeneratedEffects {
  static build(context: Pick<EffectLoadingContext, 'marks'>) {
    const marks = context.marks

    const resolved = new Map<string, BaseMark>()
    for (const id of generatedCompoundActionDependencies) {
      resolved.set(id, requireMark(marks, id))
    }
    return Object.freeze({
      ...buildMarkReactions(resolved),
      ...buildSkillMarkApplications(resolved),
      ...buildSkillConsumption(resolved),
    })
  }
}
