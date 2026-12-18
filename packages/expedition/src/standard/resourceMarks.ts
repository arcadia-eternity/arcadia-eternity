import {
  DamageContext,
  EffectContext,
  EffectTrigger as At,
  Pet,
  UseSkillContext,
  effectAuthoring as sdk,
} from '@arcadia-eternity/battle/engine'
import type { GemOfferContext } from '../gems'

// Only transferable, skill-spent resources. Statuses, gauges, paired keys, fields
// and counters with bespoke spending rules deliberately have no exchange rate.
export interface Resource {
  id: string
  key: string
  name: string
  self: boolean
  removal?: string
  stackable?: boolean
}

function resource(
  id: string,
  name: string,
  suffix: string,
  self: boolean,
  stackable = false,
  removal = false,
): Resource {
  const key = 'mark_' + suffix
  return { id, key, name, self, stackable, removal: removal ? 'effect_skill_consume_' + key : undefined }
}
export const resources: readonly Resource[] = [
  resource('weakness', '弱点记号', 'ruodianjihao', false, true),
  resource('honeycomb', '蜂纹', 'fengwen', false, true),
  resource('dark', '黑暗物质', 'heianwuzhi', false, true),
  resource('heart', '心之印记', 'xinzhiyinji', false),
  resource('ripple', '水纹震击', 'shuiwenzhenji', true),
  resource('water', '水量充足', 'shuiliangchongzu', true, false, true),
  resource('saturated', '水量饱和', 'shuiliangbaohe', true, false, true),
  resource('ring', '火环之心', 'huohuanzhixin', true, true, true),
  resource('seed', '种子能量', 'zhongzinengliang', true, true),
  resource('weight', '增重', 'zengzhong', true, true),
  resource('fantasy', '幻想', 'huanxiang', true, true),
  resource('straw', '稻草', 'daocao', true, true),
]
const byMark = new Map(resources.map(r => [r.key, r]))

export function relates(ctx: GemOfferContext, move: string, res: Resource, type: 'adds' | 'spends' | 'checks') {
  return ctx
    .relations(move)
    .some(
      r =>
        r.markId === res.key &&
        (res.self
          ? r.target === 'self'
          : r.target === 'skillTarget' || r.target === 'opponent' || r.target === 'hitTarget') &&
        (type === 'spends'
          ? r.relationType === 'consumes' ||
            (r.relationType === 'removes' && !!res.removal && !!ctx.skill(move).effect?.some(id => id === res.removal))
          : r.relationType === type),
    )
}

type Spent = { cast: UseSkillContext; amount: number; key: string; target: Pet; applier?: string }
type Debit = sdk.EffectFrame<At.OnConsumeStack | At.OnRemoveMark>
// Queried by both trials and sockets. A debit followed by mark destruction
// broadcasts two events. Only a direct skill removal on the reviewed list can
// pay on the second channel, and never with zero remaining stacks.
export function spentResource(ctx: Debit): Spent | undefined {
  const mark = ctx.parent.mark
  const res = byMark.get(mark.baseId)
  if (!res || !(mark.owner instanceof Pet)) return
  const target = mark.owner
  const cast = sdk.contexts.nearestSkillUse(ctx)
  if (
    !(cast instanceof UseSkillContext) ||
    (res.self ? target !== cast.pet : !target.owner || target.owner === cast.pet.owner)
  )
    return
  const from = ctx.parent.parent
  if (from instanceof EffectContext) {
    if (from.source !== cast.skill) return
  } else if (!(from instanceof DamageContext) || from.source !== cast.skill) return
  if (
    ctx.trigger === At.OnRemoveMark &&
    (ctx.parent.reason !== 'remove' ||
      !res.removal ||
      !(from instanceof EffectContext) ||
      from.effect?.id !== res.removal)
  )
    return
  const amount = ctx.trigger === At.OnConsumeStack ? ctx.parent.actualAmount : mark.stack
  if (amount <= 0) return
  return { cast, amount, key: res.key, target, applier: mark.appliedBy?.petId }
}

// Only reviewed duration-bearing buffs and periodic damage; an application
// can still be cancelled, in which case the modified request is discarded.
export const timed: readonly [string, string, boolean][] = [
  ['shaoshang', '烧伤', false],
  ['nishui', '溺水', false],
  ['dongshang', '冻伤', false],
  ['zhongdu', '中毒', false],
  ['liuxie', '流血', false],
  ['manxingduyao', '慢性毒药', false],
  ['qiangliliuxie', '强力流血', false],
  ['fantan', '反弹', true],
  ['bizhong', '必中', true],
  ['huifu', '恢复', true],
  ['rouhua', '柔化', true],
  ['mianyiruohua', '免疫弱化', true],
  ['mianyibuliang', '免疫不良', true],
  ['mianyiyichang', '免疫异常', true],
  ['yinghua', '硬化', true],
  ['huixin_crit_rate', '会心', true],
  ['huifu_1_16', '微量恢复', true],
  ['huifu_50_per_turn', '金针恢复', true],
  ['xingzhihui', '星之辉', true],
  ['jinbao', '进宝', true],
  ['zhaocai', '招财', true],
  ['xunjie', '迅捷', true],
  ['shahezhili', '沙鹤之力', true],
  ['leishenjuexing', '雷神觉醒', true],
  ['lingqiao', '灵巧', true],
  ['jingyangshengxi', '静养生息', true],
  ['suijixianzhi', '随机先制', true],
  ['yihuopingzhang', '抑火屏障', true],
  ['zhiyuzhiquan', '治愈之泉', true],
  ['ganlin', '甘霖', true],
  ['linggan', '灵感', true],
  ['zhandoukuangnu', '战斗狂怒', true],
]

const beneficial = new Set([
  ...timed.filter(([, , self]) => self).map(([suffix]) => 'mark_' + suffix),
  ...resources.filter(r => r.self).map(r => r.key),
  ...[
    'mingzhongtisheng',
    'weilifanbei',
    'shanbi',
    'shanghaizengjia',
    'shoudaoshanghaijianshao',
    'teshushanghaizengjia',
    'wulishanghaizengjia',
    'shabaozhili',
    'qianggong',
    'busi',
    'yuansuzhufu',
    'gongshoujianbei',
    'taitanzhihu',
    'chongci',
    'dianguangwaiyi',
    'hanbingjia',
    'zhagen',
    'xudian',
    'zhenkongzhixin',
    'dadizhiyou',
    'yuecuoyueyong',
  ].map(s => 'mark_' + s),
])
export const isBeneficialMark = (id: string) => beneficial.has(id)
