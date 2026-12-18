import {
  EffectTrigger,
  MarkInstanceImpl,
  Pet,
  RemoveMarkContext,
  battlePolicies,
  defineNativeEffect,
  removeMark,
  type BattlePolicy,
} from '@arcadia-eternity/battle/engine'
import type { effectId } from '@arcadia-eternity/const'

export const guardian = 'expedition/guardian'
export const guardianEffectId = 'expedition/guardian-plan' as effectId
const north = 'northern-spirit-beasts-community:'
const south = 'southern-soul-beasts-community:'
interface Perception {
  late: boolean
  previous: string
  self: Pet
  target: Pet
  rage: number
}
type Note = string | ((sample: number) => string)
interface Tactic {
  warning: string
  moves: Record<string, Note>
  sample?: (self: Pet, target: Pet) => number
  observation?: (sample: number) => string
  // Ordered preferences. Each is filtered through the engine's legal selections.
  choose: (input: Perception) => string[]
  landAfter?: string
}
const count = (pet: Pet, key: string) =>
  pet.marks.find(m => m.baseId === key && m.isActive && !m.isSuppressed)?.stack ?? 0
const altitude = north + 'mark_shengkong'
const flight = north + 'mark_tengfei'
const parasites = south + 'mark_shifuchong'
const field = south + 'mark_fuhelichang'
const stored = north + 'mark_chucunnuqi'
const fieldSample = (self: Pet, target: Pet) =>
  count(self, field) * 3 + 1 + Math.sign(self.actualStat.spe - target.actualStat.spe)
const tactics: Record<string, Tactic> = {
  [north + 'pet_mulingshou']: {
    warning: '精华回复 ¼ 体力 · 低于 13% 触发目灵',
    sample: self => Math.floor(self.stat.maxHp / 4),
    moves: {
      shengmingtongdao: '生命通道 · 吸取当前体力 13%',
      jinghua: amount => '精华 · 常速回复约 ' + amount + ' · 低于 13% 另触发目灵',
      tida: '踢打 · 可能降低物防',
    },
    choose: ({ late, previous }) => (late && !previous ? ['jinghua', 'tida'] : ['shengmingtongdao', 'tida']),
  },
  [north + 'pet_mailingshou']: {
    warning: '血衣先制护身 · 破盾剩 1 体力时满怒',
    moves: {
      xuemaijiliu: '血脉激流 · 支付 35 体力增威',
      xueyi: '血衣 · 先制 +1 · 破盾后仅剩 1 体力并回满怒气',
      haitianyise: '海天一色 · 必中',
      paiji: '拍击 · 可能降低特攻',
    },
    choose({ late, previous, self }) {
      if (late && !previous && self.currentHp > 1) return ['xueyi', 'paiji']
      return [...(late ? ['haitianyise'] : []), ...(self.currentHp > 35 ? ['xuemaijiliu'] : []), 'paiji']
    },
  },
  [north + 'pet_huanlingshou']: {
    warning: '焚火天躯 · 储存的怒气转为附伤',
    sample: self => count(self, stored),
    moves: {
      nuyanzhao: n => '怒焰爪 · 回怒 · 已储 ' + n,
      huankonghuo: '幻空火 · 怒气超过 50 时威力 +50',
      fenhuotianqu: n => '焚火天躯 · 储怒附伤 ' + n,
      tupo: '突破 · 可能降低物防',
    },
    choose: ({ late, rage }) => [late ? 'fenhuotianqu' : rage > 50 ? 'huankonghuo' : 'nuyanzhao', 'nuyanzhao', 'tupo'],
  },
  [north + 'pet_zhaolingshou']: {
    warning: '暴戾沙拳 · 目标每级强化增加 20% 暴击率',
    moves: {
      shabaoquan: '沙暴拳 · 攻击弱化目标回怒',
      zhaolingzhaohuan: '爪灵召唤 · 双攻 +1',
      baolishaquan: '暴戾沙拳 · 目标每级强化使暴击率 +20%',
      zhongquan: '重拳 · 可能降低速度',
    },
    choose: ({ late, previous }) =>
      late
        ? [previous === 'zhaolingzhaohuan' ? 'baolishaquan' : 'zhaolingzhaohuan', 'zhongquan']
        : ['shabaoquan', 'zhongquan'],
  },
  [north + 'pet_yuelingshou']: {
    warning: '地月护甲后地陷 · 下回合封锁攻击',
    moves: {
      nuyi: '奴役 · 下回合降低双攻',
      dizhen: '地震 · 对弱化目标伤害 +50%',
      diyuehujia: '地月护甲 · 每回合吸收伤害',
      dixian: '地陷 · 下回合封锁攻击',
      yingjiao: '硬角 · 可能降低特攻',
    },
    choose: ({ late, previous, self }) => [
      late && !previous
        ? 'diyuehujia'
        : late && previous === 'diyuehujia'
          ? 'dixian'
          : previous === 'nuyi'
            ? 'dizhen'
            : late && !count(self, north + 'mark_diyuehujia') && previous === 'dizhen'
              ? 'diyuehujia'
              : 'nuyi',
      'yingjiao',
    ],
  },
  [north + 'pet_qinlingshou']: {
    warning: '沁灵冻结 · 任一强化超过 2 级则必定判冻',
    moves: {
      xuemaidongjie: '血脉冻结 · 阻止治疗',
      qinlingdongjie: '沁灵冻结 · 先制 +1 · 强化超过 2 级必定判冻',
      hanbingjienan: '寒冰劫难 · 冰冻目标必定被暴击',
      pusha: '扑杀 · 可能降低物防',
    },
    choose: ({ late, previous }) => [
      !late ? 'xuemaidongjie' : previous === 'qinlingdongjie' ? 'hanbingjienan' : 'qinlingdongjie',
      'pusha',
    ],
  },
  [north + 'pet_yilingshou']: {
    warning: '俯冲踩踏 · 每层升空威力 +20 · 俯冲后落地',
    sample: self => count(self, altitude),
    moves: {
      kongzhizhuzai: '空之主宰 · 腾飞后受击升空',
      fuchongcaita: n => '俯冲踩踏 · 升空 ' + n + ' 层 · 威力 +' + 20 * n + ' · 出招后落地',
      jianjiao: '尖角 · 可能降低特防',
    },
    choose: ({ late, self }) => [
      late && (count(self, altitude) || count(self, flight)) ? 'fuchongcaita' : 'kongzhizhuzai',
      'jianjiao',
    ],
    landAfter: 'fuchongcaita',
  },
  [south + 'pet_tonghunshou']: {
    warning: '强劲袭 · 先手暴击率 +75% · 后手飓风啸吸血',
    moves: {
      tafeng: '踏风 · 速度 +1',
      qiangjingxi: '强劲袭 · 先手暴击率 +75%',
      jufengxiao: '飓风啸 · 后手吸取伤害的 25%',
      yizhao: '翼爪 · 可能降低物防',
    },
    choose: ({ late, previous }) => [
      late
        ? previous === 'qiangjingxi'
          ? 'jufengxiao'
          : 'qiangjingxi'
        : previous === 'tafeng'
          ? 'jufengxiao'
          : 'tafeng',
      'yizhao',
    ],
  },
  [south + 'pet_shihunshou']: {
    warning: '蚀虫分裂后引爆 · 蚀附虫每层 30 点',
    sample: (_, target) => count(target, parasites),
    moves: {
      shifuchong: '蚀附虫 · 埋入 1～3 层',
      shichongfenlie: n => '蚀虫分裂 · ' + n + ' 层翻倍 · 命中另加 1 层',
      chonghuanshajie: n => '虫唤杀劫 · 当前目标 ' + n + ' 层 × 30 = ' + n * 30,
      zheji: '蛰击 · 魂蚀追加 1 层',
    },
    choose: ({ late, previous, target }) => [
      !count(target, parasites)
        ? 'shifuchong'
        : late && previous !== 'shichongfenlie'
          ? 'shichongfenlie'
          : 'chonghuanshajie',
      'zheji',
    ],
  },
  [south + 'pet_yuanhunshou']: {
    warning: '扭曲力场反转强弱化 · 克制攻击解除',
    sample: fieldSample,
    observation: sample => '力场 ' + Math.floor(sample / 3) + ' 层 · ' + ['速度落后', '同速', '速度领先'][sample % 3],
    moves: {
      fuhelichang: '复合力场 · 每回合 1～4 层加速',
      niuqulichang: '扭曲力场 · 强弱化反转 · 克制攻击解除',
      xiangweiwenluan: '相位紊乱 · 转移扭曲力场',
      yinianquan: '意念拳 · 吸收物防强化',
    },
    choose: ({ late, self, target, previous }) => [
      !late
        ? count(self, field)
          ? 'yinianquan'
          : 'fuhelichang'
        : // The native mark passes to the opponent on a non-damaging action.
          // Both positions permit the follow-up; a type-advantaged hit removes it.
          previous === 'niuqulichang' &&
            (count(self, south + 'mark_niuqulichang') || count(target, south + 'mark_niuqulichang'))
          ? 'xiangweiwenluan'
          : 'niuqulichang',
      'yinianquan',
    ],
  },
}

// The only persistent decision data is the private trial mark. Slots index this
// encounter's authored moves, never the display order of a PetMessage. Saving
// the observation along with the selection avoids re-targeting a forecast when
// the human switches. Damage still resolves against the actual field position.
interface Plan {
  late: boolean
  previous: number
  selected: number
  cost: number
  sample: number
}
const start: Plan = { late: false, previous: 0, selected: 0, cost: 0, sample: 0 }
function encode(p: Plan) {
  return 1 + Number(p.late) + 2 * (p.previous + 6 * (p.selected + 6 * (p.cost + 101 * p.sample)))
}
function decode(n: number): Plan {
  const fields = n - 1
  return {
    late: fields % 2 === 1,
    previous: Math.floor(fields / 2) % 6,
    selected: Math.floor(fields / 12) % 6,
    cost: Math.floor(fields / 72) % 101,
    sample: Math.floor(fields / 7272),
  }
}

const trials = new Map(
  Object.entries(tactics).map(([species, tactic]) => {
    const namespace = species.split(':')[0]
    const names = Object.keys(tactic.moves)
    const skills = names.map(name => namespace + ':skill_' + name)
    if (!names.length || names.length > 5) throw Error('Invalid guardian moves: ' + species)
    const boss = {
      species,
      opening: () => [{ baseId: guardian, stack: encode(start) }],
      fighter: () => ({ skills: [...skills] }),
      policy: () => guardian,
      status(stack: number) {
        const { late, selected, sample, cost } = decode(stack)
        const note = tactic.moves[names[selected - 1]]
        const text = typeof note === 'function' ? note(sample) : note
        const relative = tactic.observation ? ' · ' + tactic.observation(sample) : ''
        return {
          phase: late ? 2 : 1,
          total: 2,
          title: late ? '试炼 · 决胜' : '试炼',
          intent: text ? text + relative + ' · ' + cost + ' 怒' : '等待行动',
        }
      },
    }
    return [species, { tactic, boss, names, skills }] as const
  }),
)
export function guardianBoss(species: string) {
  return trials.get(species)?.boss
}
export function guardianWarning(species: string) {
  return trials.get(species)?.tactic.warning
}

export const guardianPolicy: BattlePolicy = {
  decide(ctx) {
    const pet = ctx.self.active
    const trial = trials.get(pet.speciesID)
    const mark = pet.marks.find(m => m.baseId === guardian)
    if (ctx.window === 'turn' && trial && mark) {
      const choice = trial.skills[decode(mark.stack).selected - 1]
      const action = ctx.actions.find(a => a.type === 'use-skill' && ctx.skill(a)?.baseId === choice)
      if (action) return action
      const wait = ctx.actions.find(a => a.type === 'do-nothing')
      if (wait) return wait
    }
    return battlePolicies.offensive.decide(ctx)
  },
}

export const guardianEffect = defineNativeEffect({
  id: guardianEffectId,
  triggers: [
    EffectTrigger.OnDetermineSelections,
    EffectTrigger.OnDamage,
    EffectTrigger.AfterUseSkillCheck,
    EffectTrigger.SkillUseEnd,
  ],
  priority: -1000,
  apply(ctx) {
    const { source } = ctx
    if (!(source instanceof MarkInstanceImpl) || !(source.owner instanceof Pet)) throw Error('Missing guardian')
    const self = source.owner
    if (!self.owner || self.currentHp <= 0) return
    const trial = trials.get(self.species.id)
    if (!trial) return
    const { skills, tactic, names } = trial
    let plan = decode(source.stack)
    if (ctx.trigger === EffectTrigger.OnDamage) {
      const event = ctx.parent
      // Use the committed damage result even if an earlier reaction has healed the beast.
      if (
        event.target === self &&
        !plan.late &&
        event.result &&
        event.result.hpAfter > 0 &&
        event.result.hpAfter * 2 <= self.stat.maxHp
      )
        source.stack = encode({ ...start, late: true })
      return
    }
    if (ctx.trigger === EffectTrigger.OnDetermineSelections) {
      const options = ctx.parent
      if (options.player !== self.owner || !self.isActive()) return
      if (!plan.late && self.currentHp * 2 <= self.stat.maxHp) plan = { ...start, late: true }
      const target = ctx.battle.getOpponent(self.owner).activePet
      const available = options.options
        .filter(o => !options.disabledOptions.includes(o))
        .flatMap(o => (o.type === 'use-skill' ? [ctx.battle.getSkillByID(o.skill)] : []))
      const preferred = tactic.choose({
        late: plan.late,
        previous: names[plan.previous - 1] ?? '',
        self,
        target,
        rage: self.owner.currentRage,
      })
      const skill = preferred.map(key => available.find(s => s.baseId === skills[names.indexOf(key)])).find(Boolean)
      if (!skill) {
        // A sealed move never authorizes an unannounced finisher.
        options.disable(o => o.type === 'use-skill')
        source.stack = encode({ ...plan, selected: 0, cost: 0, sample: 0 })
        return
      }
      source.stack = encode({
        ...plan,
        selected: skills.indexOf(skill.baseId) + 1,
        cost: skill.rage,
        sample: tactic.sample?.(self, target) ?? 0,
      })
      return
    }
    const parent = ctx.parent
    if (parent.pet !== self || parent.triggered) return
    const slot = skills.indexOf(parent.skill.baseId)
    if (ctx.trigger === EffectTrigger.AfterUseSkillCheck) {
      // The last slot is a low-cost filler. Interrupted or unaffordable moves
      // never consume the one-off action reserved for the next phase.
      if (slot >= 0 && slot + 1 === plan.selected && slot < skills.length - 1)
        source.stack = encode({ ...plan, previous: slot + 1 })
    } else if (tactic.landAfter && names[slot] === tactic.landAfter) {
      for (const mark of [...self.marks])
        if (mark.baseId === altitude || mark.baseId === flight) removeMark(new RemoveMarkContext(ctx, mark))
    }
  },
})
