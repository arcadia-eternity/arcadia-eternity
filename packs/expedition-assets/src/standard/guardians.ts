import {
  EffectTrigger,
  MarkInstanceImpl,
  Pet,
  RageContext,
  changeRage,
  RemoveMarkContext,
  battlePolicies,
  defineNativeEffect,
  removeMark,
  type BattlePolicy,
} from '@arcadia-eternity/battle/engine'
import { Category, ELEMENT_CHART, elementMultiplier, type effectId } from '@arcadia-eternity/const'
import { nextFinisher, scoreMove } from './scoring'

export const guardian = 'expedition/guardian'
export const guardianEffectId = 'expedition/guardian-plan' as effectId
const north = 'northern-spirit-beasts-community:'
const south = 'southern-soul-beasts-community:'
// Encounter-only traits are granted by the trial opening, never by species data.
export const guardianTraitInfo = {
  resolve: {
    id: 'expedition/guardian-resolve', name: '坚守', half: true,
    effect: '每回合末额外恢复 15 点怒气',
  },
  pursuit: {
    id: 'expedition/guardian-pursuit', name: '追势', half: false,
    effect: '主动攻击命中后额外恢复 10 点怒气，每招一次',
  },
  rush: {
    id: 'expedition/guardian-rush', name: '疾袭', half: true,
    effect: '主动使用的攻击技能先制 +1',
  },
  scheme: {
    id: 'expedition/guardian-scheme', name: '蓄谋', half: false,
    effect: '主动使用属性技能后恢复 20 点怒气',
  },
} as const
const traits = guardianTraitInfo
function traitText(trait: (typeof traits)[keyof typeof traits], activated: boolean) {
  const condition = !trait.half ? '' : activated ? '已生效' : '体力首次降至 50% 或以下后'
  return [trait.name, condition, trait.effect].filter(Boolean).join(' · ')
}
export const guardianTraits = Object.values(traits).map(trait => trait.id)

interface Perception {
  late: boolean
  previous: string
  self: Pet
  target: Pet
  rage: number
}
type Note = string | ((sample: number) => string)
interface Tactic {
  trait: keyof typeof traits
  warning: string
  moves: Record<string, Note>
  sample?: (self: Pet, target: Pet) => number
  observation?: (sample: number) => string
  weights?: (input: Perception) => Record<string, number>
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
const boosted = (p: Pet, threshold = 1) => p.marks.some(m =>
  m.isActive && !m.isSuppressed && m.baseId.startsWith('stat_stage_') && m.baseId.endsWith('_up') && m.stack >= threshold,
)
const tactics: Record<string, Tactic> = {
  [north + 'pet_mulingshou']: {
    trait: 'resolve',
    warning: '精华回复 ¼ 体力 · 低于 13% 触发目灵',
    sample: self => Math.floor(self.stat.maxHp / 4),
    moves: {
      shengmingtongdao: '生命通道 · 吸取当前体力 13%',
      jinghua: amount => '精华 · 常速回复约 ' + amount + ' · 低于 13% 另触发目灵',
      tida: '踢打 · 可能降低物防',
      tiancaojianglin: '天草降临',
      shenmu: '神目 · 伤害下限 200',
    },
    weights: ({ late, self, previous }) => ({
      jinghua: late && self.currentHp * 2 <= self.stat.maxHp && previous !== 'jinghua' ? 108 : -100,
      shengmingtongdao: 30,
    }),
  },
  [north + 'pet_mailingshou']: {
    trait: 'resolve',
    warning: '血衣先制护身 · 破盾剩 1 体力时满怒',
    moves: {
      xuemaijiliu: '血脉激流 · 支付 35 体力增威',
      xueyi: '血衣 · 先制 +1 · 破盾后仅剩 1 体力并回满怒气',
      haitianyise: '海天一色 · 必中',
      paiji: '拍击 · 可能降低特攻',
      shenmai: '神脉 · 伤害下限 200',
    },
    weights: ({ late, self, previous }) => ({
      xueyi: late && self.currentHp > 1 && previous !== 'xueyi' && !count(self, north + 'mark_xueyi') ? 108 : -100,
      xuemaijiliu: self.currentHp > 35 ? 30 : -40,
    }),
  },
  [north + 'pet_huanlingshou']: {
    trait: 'pursuit',
    warning: '焚火天躯 · 储存的怒气转为附伤',
    sample: self => count(self, stored),
    moves: {
      nuyanzhao: n => '怒焰爪 · 回怒 · 已储 ' + n,
      huankonghuo: '幻空火 · 怒气超过 50 时威力 +50',
      fenhuotianqu: n => '焚火天躯 · 储怒附伤 ' + n,
      tupo: '突破 · 可能降低物防',
      shenhuan: '神幻 · 伤害下限 200',
    },
    weights: ({ rage, late }) => ({
      nuyanzhao: rage <= 50 || late ? 32 : 0,
      huankonghuo: rage > 50 ? 34 : 0,
    }),
  },
  [north + 'pet_zhaolingshou']: {
    trait: 'pursuit',
    warning: '暴戾沙拳 · 目标每级强化增加 20% 暴击率',
    moves: {
      shabaoquan: '沙暴拳 · 攻击弱化目标回怒',
      zhaolingzhaohuan: '爪灵召唤 · 双攻 +1',
      baolishaquan: '暴戾沙拳 · 目标每级强化使暴击率 +20%',
      zhongquan: '重拳 · 可能降低速度',
      shapubaimuzang: '沙瀑百墓葬',
      shenzhao: '神爪 · 伤害下限 200',
    },
    weights: ({ late, previous, self, target }) => ({
      zhaolingzhaohuan: late && !boosted(self, 2) && previous !== 'zhaolingzhaohuan' ? 108 : -100,
      baolishaquan: late || boosted(target) ? 36 : 0,
      shabaoquan: late ? 0 : 22,
    }),
  },
  [north + 'pet_yuelingshou']: {
    trait: 'resolve',
    warning: '地月护甲后地陷 · 下回合封锁攻击',
    moves: {
      nuyi: '奴役 · 下回合降低双攻',
      dizhen: '地震 · 对弱化目标伤害 +50%',
      diyuehujia: '地月护甲 · 每回合吸收伤害',
      dixian: '地陷 · 下回合封锁攻击',
      yingjiao: '硬角 · 可能降低特攻',
      shanbengdilie: '山崩地裂',
      shenyue: '神月 · 伤害下限 200',
    },
    weights: ({ late, previous, self, target }) => ({
      diyuehujia: late && !count(self, north + 'mark_diyuehujia') && previous !== 'diyuehujia' ? 110 : -80,
      dixian: late && previous !== 'dixian' ? 36 : 0,
      dizhen: target.marks.some(m => m.isActive && m.baseId.endsWith('_down')) ? 28 : 0,
      nuyi: previous === 'nuyi' ? -12 : 17,
    }),
  },
  [north + 'pet_qinlingshou']: {
    trait: 'pursuit',
    warning: '沁灵冻结 · 任一强化超过 2 级则必定判冻',
    moves: {
      xuemaidongjie: '血脉冻结 · 阻止治疗',
      qinlingdongjie: '沁灵冻结 · 先制 +1 · 强化超过 2 级必定判冻',
      hanbingjienan: '寒冰劫难 · 冰冻目标必定被暴击',
      pusha: '扑杀 · 可能降低物防',
      tianhandidong: '天寒地冻',
      shenqin: '神沁 · 伤害下限 200',
    },
    weights: ({ late, target, previous }) => ({
      hanbingjienan: count(target, 'mark_bingdong') ? 65 : -15,
      qinlingdongjie: boosted(target, 3) || (late && previous !== 'qinlingdongjie') ? 38 : 0,
      xuemaidongjie: late ? 0 : 20,
    }),
  },
  [north + 'pet_yilingshou']: {
    trait: 'rush',
    warning: '俯冲踩踏 · 每层升空威力 +20 · 俯冲后落地',
    sample: self => count(self, altitude),
    moves: {
      kongzhizhuzai: '空之主宰 · 腾飞后受击升空',
      fuchongcaita: n => '俯冲踩踏 · 升空 ' + n + ' 层 · 威力 +' + 20 * n + ' · 出招后落地',
      jianjiao: '尖角 · 可能降低特防',
      qicaishenghongbo: '七彩圣虹波',
      shenyi: '神翼 · 伤害下限 200',
    },
    weights: ({ late, self }) => ({
      kongzhizhuzai: count(self, flight) ? -18 : 30,
      fuchongcaita: count(self, altitude) ? (late ? 55 : 30) : count(self, flight) ? 12 : -15,
    }),
    landAfter: 'fuchongcaita',
  },
  [south + 'pet_tonghunshou']: {
    trait: 'rush',
    warning: '强劲袭 · 先手暴击率 +75% · 后手飓风啸吸血',
    moves: {
      tafeng: '踏风 · 速度 +1',
      qiangjingxi: '强劲袭 · 先手暴击率 +75%',
      jufengxiao: '飓风啸 · 后手吸取伤害的 25%',
      yizhao: '翼爪 · 可能降低物防',
      jufenglongjuan: '飓风龙卷',
      tongshen: '瞳神 · 伤害下限 200',
    },
    weights: ({ self, target, previous, late }) => {
      const faster = self.actualStat.spe > target.actualStat.spe
      return {
        tafeng: !faster && !late && previous !== 'tafeng' && !boosted(self, 2) ? 108 : -60,
        qiangjingxi: faster ? 42 : 0,
        jufengxiao: faster ? 0 : late ? 40 : 28,
      }
    },
  },
  [south + 'pet_shihunshou']: {
    trait: 'scheme',
    warning: '蚀虫分裂后引爆 · 蚀附虫每层 30 点',
    sample: (_, target) => count(target, parasites),
    moves: {
      shifuchong: '蚀附虫 · 埋入 1～3 层',
      shichongfenlie: n => '蚀虫分裂 · ' + n + ' 层翻倍 · 命中另加 1 层',
      chonghuanshajie: n => '虫唤杀劫 · 当前目标 ' + n + ' 层 × 30 = ' + n * 30,
      zheji: '蛰击 · 魂蚀追加 1 层',
      shihunchongqun: '蚀魂虫群',
      shishen: '蚀神 · 伤害下限 200',
    },
    weights: ({ target, previous, late }) => {
      const n = count(target, parasites)
      return {
        shifuchong: !n && previous !== 'shifuchong' ? 108 : -80,
        shichongfenlie: n && n < 5 && previous !== 'shichongfenlie' ? (late ? 60 : 26) : -45,
        chonghuanshajie: !n ? -100 : n * 30 >= target.currentHp ? 460 : n >= 5 || previous === 'shichongfenlie' ? 120 : 0,
      }
    },
  },
  [south + 'pet_yuanhunshou']: {
    trait: 'scheme',
    warning: '扭曲力场反转强弱化 · 克制攻击解除',
    sample: fieldSample,
    observation: sample => '力场 ' + Math.floor(sample / 3) + ' 层 · ' + ['速度落后', '同速', '速度领先'][sample % 3],
    moves: {
      fuhelichang: '复合力场 · 每回合 1～4 层加速',
      niuqulichang: '扭曲力场 · 强弱化反转 · 克制攻击解除',
      xiangweiwenluan: '相位紊乱 · 转移扭曲力场',
      yinianquan: '意念拳 · 吸收物防强化',
      qusuhundun: '曲速混沌',
      yuanshen: '原神 · 伤害下限 200',
    },
    weights: ({ self, target, previous, late }) => {
      const twisted = count(self, south + 'mark_niuqulichang') || count(target, south + 'mark_niuqulichang')
      return {
        fuhelichang: !late && !count(self, field) && previous !== 'fuhelichang' ? 108 : -70,
        niuqulichang: late && !twisted && previous !== 'niuqulichang' ? 108 : -70,
        xiangweiwenluan: twisted ? 55 : -45,
      }
    },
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
  lastFinisher: number
}
const start: Plan = { late: false, previous: 0, selected: 0, cost: 0, sample: 0, lastFinisher: 0 }

// Old saves used radix six. New plans derive the radix from the encounter, not player slots.
const version = 2 ** 36
function planCodec(size: number) {
  const radix = size + 1
  return {
    encode(p: Plan) {
      const moves = p.previous + radix * (p.selected + radix * (p.cost + 101 * p.sample))
      const value = version + Number(p.late) + 2 * (p.lastFinisher + radix * moves)
      if (!Number.isSafeInteger(value)) throw Error('Guardian plan overflow')
      return value
    },
    decode(n: number): Plan {
      const legacy = n < version
      const fields = legacy ? n - 1 : n - version
      const base = legacy ? 6 : radix
      const moves = Math.floor(fields / (legacy ? 2 : 2 * radix))
      const rest = Math.floor(moves / (base * base))
      return {
        late: fields % 2 === 1,
        lastFinisher: legacy ? 0 : Math.floor(fields / 2) % radix,
        previous: moves % base,
        selected: Math.floor(moves / base) % base,
        cost: rest % 101,
        sample: Math.floor(rest / 101),
      }
    },
  }
}

const trials = new Map(
  Object.entries(tactics).map(([species, tactic]) => {
    const namespace = species.slice(0, species.lastIndexOf(':') + 1)
    const names = Object.keys(tactic.moves)
    const skills = names.map(name => name.includes(':') ? name : namespace + 'skill_' + name)
    if (!names.length || new Set(skills).size !== names.length) throw Error('Invalid guardian moves: ' + species)
    const { encode, decode } = planCodec(names.length)
    const trait = traits[tactic.trait]
    const boss = {
      species,
      opening: () => [{ baseId: guardian, stack: encode(start) }, { baseId: trait.id, stack: 1 }],
      fighter: () => ({ skills: [...skills] }),
      policy: () => guardian,
      plannedSkill(stack: number) {
        return skills[decode(stack).selected - 1]
      },
      status(stack: number) {
        const { late, selected, sample, cost } = decode(stack)
        const note = tactic.moves[names[selected - 1]]
        const text = typeof note === 'function' ? note(sample) : note
        const relative = tactic.observation ? ' · ' + tactic.observation(sample) : ''
        return {
          phase: late ? 2 : 1,
          total: 2,
          title: traitText(trait, late),
          trait: { id: trait.id, active: !trait.half || late },
          intent: text ? text + relative + ' · ' + cost + ' 怒' : '等待行动',
        }
      },
    }
    return [species, { tactic, boss, names, skills, encode, decode }] as const
  }),
)
export function guardianBoss(species: string) {
  return trials.get(species)?.boss
}
export function guardianWarning(species: string) {
  const tactic = trials.get(species)?.tactic
  return tactic && tactic.warning + ' · ' + traitText(traits[tactic.trait], false)
}

export const guardianPolicy: BattlePolicy = {
  decide(ctx) {
    const pet = ctx.self.active
    const trial = trials.get(pet.speciesID)
    const mark = pet.marks.find(m => m.baseId === guardian)
    if (ctx.window === 'turn' && trial && mark) {
      const choice = trial.boss.plannedSkill(mark.stack)
      const action = ctx.actions.find(a => a.type === 'use-skill' && ctx.skill(a)?.baseId === choice)
      if (action) return action
    }
    return battlePolicies.offensive.decide(ctx)
  },
}

export const guardianEffect = defineNativeEffect({
  id: guardianEffectId,
  triggers: [
    EffectTrigger.BeforeSort,
    EffectTrigger.TurnEnd,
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
    const { skills, tactic, names, encode, decode } = trial
    if (source.baseId !== guardian) {
      const planner = self.marks.find(m => m.baseId === guardian && m.isActive && !m.isSuppressed)
      if (!planner || source.baseId !== traits[tactic.trait].id || !self.isActive()) return
      const late = decode(planner.stack).late
      if (ctx.trigger === EffectTrigger.TurnEnd && late && tactic.trait === 'resolve')
        changeRage(new RageContext(ctx, self.owner, 'effect', 'add', 15))
      if (ctx.trigger !== EffectTrigger.BeforeSort && ctx.trigger !== EffectTrigger.SkillUseEnd) return
      const cast = ctx.parent
      if (cast.pet !== self || cast.triggered) return
      const status = cast.category === Category.Status
      if (ctx.trigger === EffectTrigger.BeforeSort) {
        if (tactic.trait === 'rush' && late && !status) cast.priority += 1
      } else if (tactic.trait === 'scheme' && status) {
        changeRage(new RageContext(ctx, self.owner, 'effect', 'add', 20))
      } else if (tactic.trait === 'pursuit' && !status && cast.landedHitCount > 0) {
        changeRage(new RageContext(ctx, self.owner, 'effect', 'add', 10))
      }
      return
    }
    if (ctx.trigger === EffectTrigger.BeforeSort || ctx.trigger === EffectTrigger.TurnEnd) return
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
        source.stack = encode({ ...plan, late: true, previous: 0 })
      return
    }
    if (ctx.trigger === EffectTrigger.OnDetermineSelections) {
      const options = ctx.parent
      if (options.player !== self.owner || !self.isActive()) return
      if (!plan.late && self.currentHp * 2 <= self.stat.maxHp) plan = { ...plan, late: true, previous: 0 }
      const target = ctx.battle.getOpponent(self.owner).activePet
      const rage = self.owner.currentRage
      const available = options.options
        .filter(o => !options.disabledOptions.includes(o))
        .flatMap(o => (o.type === 'use-skill' ? [ctx.battle.getSkillByID(o.skill)] : []))
        .filter(skill => skill.rage <= rage)
      const weights: Record<string, number> = tactic.weights?.({
        late: plan.late,
        previous: names[plan.previous - 1] ?? '',
        self,
        target,
        rage,
      }) ?? {}
      const user = { level: self.level, element: self.element, stats: self.actualStat }
      const chart = ctx.battle.elementMultipliers ?? ELEMENT_CHART
      // The encounter's move order defines the rotation. Skip unavailable finishers.
      const preferred = nextFinisher(skills, plan.lastFinisher, available)
      let skill: (typeof available)[number] | undefined
      let best = -Infinity
      for (const candidate of available) {
        const name = names[skills.indexOf(candidate.baseId)]
        if (!name) continue
        const effectiveness = elementMultiplier(chart, candidate.element, target.element)
        const base = scoreMove(user, target, candidate, effectiveness)
        const finisher = candidate.category === Category.Climax
        // Alternate only on a committed cast. If the preferred move is sealed, the other stays legal.
        const bonus = finisher ? (candidate.baseId === preferred ? 1100 : 550) : (weights[name] ?? 0)
        const score = base.score + bonus - (effectiveness === 0 && base.attack ? 2000 : 0)
        if (score > best) {
          best = score
          skill = candidate
        }
      }
      if (!skill) {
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
      if (slot >= 0) {
        source.stack = encode({
          ...plan,
          previous: slot + 1,
          lastFinisher: parent.skill.category === Category.Climax ? slot + 1 : plan.lastFinisher,
        })
      }
    } else if (tactic.landAfter && names[slot] === tactic.landAfter) {
      for (const mark of [...self.marks])
        if (mark.baseId === altitude || mark.baseId === flight) removeMark(new RemoveMarkContext(ctx, mark))
    }
  },
})
