import {
  guardianBreak,
  heatOf,
  needsFirstMove,
  reactions,
  recentlyFrozen,
  tideTurn,
  freezeTurn,
  frostTurn,
} from './guardianBreaks'
import {
  EffectTrigger,
  MarkInstanceImpl,
  Pet,
  RageContext,
  changeRage,
  RemoveMarkContext,
  baseRageAfterSwitch,
  battlePolicies,
  defineNativeEffect,
  removeMark,
  type BattlePolicy,
} from '@arcadia-eternity/battle/engine'
import { Category, ELEMENT_CHART, IgnoreStageStrategy, elementMultiplier, type effectId } from '@arcadia-eternity/const'
import { counterUrgency, nextFinisher, scoreMove } from './scoring'
import { planningSkills, unknownTarget } from './planning'

export const guardian = 'expedition/guardian'
export const guardianEffectId = 'expedition/guardian-plan' as effectId
const north = 'northern-spirit-beasts-community:'
const south = 'southern-soul-beasts-community:'
// Encounter-only traits are granted by the trial opening, never by species data.
export const guardianTraitInfo = {
  resolve: {
    id: 'expedition/guardian-resolve',
    name: '坚守',
    half: true,
    effect: '每回合末额外恢复 15 点怒气',
  },
  pursuit: {
    id: 'expedition/guardian-pursuit',
    name: '追势',
    half: false,
    effect: '主动攻击命中后额外恢复 10 点怒气，每招一次',
  },
  scheme: {
    id: 'expedition/guardian-scheme',
    name: '蓄谋',
    half: false,
    effect: '主动使用属性技能后恢复 20 点怒气',
  },
} as const
const traits = guardianTraitInfo
function traitText(trait: (typeof traits)[keyof typeof traits], activated: boolean) {
  const condition = !trait.half ? '' : activated ? '已生效' : '体力首次降至 50% 或以下后'
  return [trait.name, condition, trait.effect].filter(Boolean).join(' · ')
}
export const guardianTraits = Object.values(traits).map(trait => trait.id)

type Target = Pick<Pet, 'level' | 'element' | 'currentHp' | 'marks'> & {
  stat: { maxHp: number; weight: number }
  actualStat: { spe: number }
}
interface Perception {
  turn: number
  late: boolean
  previous: string
  self: Pet
  target: Target
  reserve: boolean
  fallen: number
  rage: number
  counter: (name: string | readonly string[], levels: number, followingUp?: boolean) => number
}
interface Tactic {
  emblem?: string
  trait?: keyof typeof traits
  warning: string
  battleTitle?: string
  moves: string[]
  weights?: (input: Perception) => Record<string, number>
  landAfter?: string
}
const count = (pet: Target, key: string) =>
  pet.marks.find(m => m.baseId === key && m.isActive && !m.isSuppressed)?.stack ?? 0
const altitude = north + 'mark_shengkong'
const flight = north + 'mark_tengfei'
const hooks = (pet: Pet) => count(pet, 'expedition-phantom:mark_yinggou')
const pursuit = 'expedition-phantom:mark_anyingzhuizong'
const parasites = south + 'mark_shifuchong'
const field = south + 'mark_fuhelichang'
const stored = north + 'mark_chucunnuqi'
const paralysisResists = new Set<string>([
  'Bug',
  'Electric',
  'Ground',
  'Psychic',
  'Light',
  'Trait',
  'ElfKing',
  'Ancient',
])
// The engine distinguishes disabling conditions from damage-over-time statuses.
const immune = (pet: Target, tag: 'status' | 'exceptional') =>
  pet.marks.some(
    mark =>
      mark.isActive && !mark.isSuppressed && mark.effects.some(effect => effect.id === 'effect_mark_immune_' + tag),
  )

const reverseWind = south + 'mark_niliufeng'
const frostbite = 'mark_dongshang'
const bleeding = 'mark_qiangliliuxie'
const healingBlocked = (p: Target) => count(p, north + 'mark_xuemaidongjie') > 0
const stageCount = (p: Target, direction: 'up' | 'down') =>
  p.marks.reduce(
    (sum, m) =>
      m.isActive && !m.isSuppressed && m.baseId.startsWith('stat_stage_') && m.baseId.endsWith('_' + direction)
        ? sum + m.stack
        : sum,
    0,
  )
const highestBoost = (p: Target) =>
  p.marks.reduce(
    (peak, m) =>
      m.isActive && !m.isSuppressed && m.baseId.startsWith('stat_stage_') && m.baseId.endsWith('_up')
        ? Math.max(peak, m.stack)
        : peak,
    0,
  )
// Mirror deterministic bonuses only. Proc chances are tactical preferences, never guaranteed KOs.
function estimate(name: string, self: Pet, target: Target, rage: number) {
  switch (name) {
    case 'kuangfengchao':
      return { flat: Math.min(150, Math.floor(self.getEffectiveStat(false, IgnoreStageStrategy.all).spe / 4)) }
    case 'juedituxi':
      return { floor: 100 }
    case 'hanbingzhui':
      return { flat: count(target, frostbite) ? 100 : 0 }
    case 'shunshiqiangxi':
      return { flat: count(target, reverseWind) ? 70 : 0 }
    case 'shengmingtongdao':
      return { flat: Math.min(100, Math.floor(target.currentHp * 0.13)) }
    case 'xuemaijiliu':
      return { power: self.currentHp > 35 ? 50 : 0 }
    case 'huankonghuo':
      return { power: rage > 50 ? 50 : 0 }
    case 'fenhuotianqu':
      return { flat: count(self, stored) }
    case 'dizhen':
      return { multiplier: stageCount(target, 'down') || count(target, north + 'mark_nuyi') ? 1.5 : 1 }
    case 'fuchongcaita':
      return { power: 20 * count(self, altitude) }
    case 'shenanqixing': {
      // Hooks are spent before the first strike. Only leftovers boost each hit.
      const n = hooks(self)
      return { hits: Math.max(1, Math.min(7, n)), flat: 10 * Math.max(0, n - 7) }
    }
    case 'yunluo':
      return { flat: 10 * hooks(self) + (hooks(self) < 7 ? Math.floor(target.stat.weight) : 0) }
    case 'anyingbianta':
    case 'anyingzhuizong':
    case 'gouhunlueduo':
    case 'anyingcichang':
    case 'heianhunpo':
      return { flat: 10 * hooks(self) }
    case 'anyingzhimao':
      return { flat: Math.floor((self.stat.maxHp - self.currentHp) / 2) + 10 * hooks(self) }
    case 'shenying':
      return { floor: 200, flat: 10 * hooks(self) }
    case 'shenmu':
    case 'shenmai':
    case 'shenhuan':
    case 'shenzhao':
    case 'shenyue':
    case 'shenqin':
    case 'shenyi':
    case 'tongshen':
    case 'shishen':
    case 'yuanshen':
      return { floor: 200 }
    default:
      return {}
  }
}
// Zero elemental damage does not cancel OnHit, independent damage or a skill floor.
function usefulAgainstImmunity(name: string, self: Pet, target: Target, weights: Record<string, number>) {
  switch (name) {
    case 'shenying':
    case 'tongshen':
    case 'juedituxi':
    case 'kuangfengchao':
      return true
    case 'shunshiqiangxi':
      return !!count(target, reverseWind)
    case 'niliufeng':
      return !count(target, reverseWind)
    case 'jufenglongjuan':
      return !count(target, south + 'mark_ganlie') && !count(target, 'mark_ganlie')
    case 'shanbengdilie':
      return !count(self, north + 'mark_yuelinghujia')
    case 'nuyi':
    case 'dixian':
    case 'shiyanlian':
    case 'jingfengjuan':
      return weights[name] > 0
    default:
      return false
  }
}

const tactics: Record<string, Tactic> = {
  [north + 'pet_mulingshou']: {
    trait: 'resolve',
    warning: '生命洪流会持续扣血',
    moves: [
      'shengmingtongdao',
      'jinghua',
      'tida',
      'tiancaojianglin',
      'shenmu',
      'shengminghongliu',
      'boduo',
      'chunjingzhiye',
    ],
    weights: ({ late, self, target, previous, rage, counter }) => {
      const missing = self.stat.maxHp - self.currentHp
      const drain = Math.min(100, Math.floor(target.currentHp * 0.13))
      const blocked =
        healingBlocked(self) ||
        self.marks.some(m => m.isActive && !m.isSuppressed && m.baseId.endsWith('mark_anyingjisheng'))
      const scale = blocked ? 0 : count(self, 'mark_shadu') ? 0.5 : 1
      const flood = count(target, north + 'mark_hongliu')
      const exhausted = count(target, north + 'mark_wuli')
      const recover = !blocked && late && missing * 2 >= self.stat.maxHp && previous !== 'jinghua'
      const cleanse = counter('chunjingzhiye', stageCount(self, 'down'), previous === 'shengminghongliu')
      return {
        shengminghongliu: rage === 100 || flood ? -55 : missing === 0 ? 70 : 32,
        boduo: rage === 100 || exhausted ? -40 : previous === 'shengminghongliu' ? 80 : 20,
        jinghua: recover ? 140 * scale : -150,
        // Let the flood tick while the target is too weak to punish a turn spent cleansing.
        chunjingzhiye: cleanse && !recover && rage < 100 ? 34 * cleanse + (flood && exhausted ? 56 : -15) : -Infinity,
        shengmingtongdao: 12 + Math.min(missing, drain * scale) / 2,
        tiancaojianglin: !blocked && missing > 0 ? Math.min(70, Math.min(missing, (self.currentHp * scale) / 2)) : -32,
      }
    },
  },
  [north + 'pet_mailingshou']: {
    trait: 'resolve',
    warning: '血衣能抵挡伤害',
    moves: [
      'xuemaijiliu',
      'xueyi',
      'haitianyise',
      'paiji',
      'shenmai',
      'xueyong',
      'penyong',
      'xuemaikuangtao',
      'feixue',
      'xuemaikuosan',
      'xuemaixijing',
    ],
    weights: ({ self, target, previous, rage, turn, counter }) => {
      const drowning = count(target, 'mark_nishui')
      const canDrown = target.element !== 'Water' && !immune(target, 'status')
      const shield = count(self, north + 'mark_xueyi')
      const protect = self.currentHp > 1 && !shield && previous !== 'xueyi'
      const safe = shield > self.stat.maxHp * 0.42
      const tide = tideTurn(turn)
      const wash = counter('xuemaixijing', highestBoost(target), !!drowning)
      // At 1 HP the ability refills rage every turn. Keep the first floor hit,
      // then weigh the other climax while its three-turn immunity is missing.
      const lastStand = self.currentHp === 1
      return {
        xueyi: protect ? 5000 : -5000,
        xueyong:
          canDrown && !drowning && !tide && safe && target.currentHp > 150 && previous !== 'xueyong' && rage < 100
            ? 110
            : -500,
        penyong: drowning ? 125 : -15,
        xuemaijiliu: self.currentHp > 35 ? 28 : 0,
        xuemaikuosan: self.currentHp > 45 ? 36 : -50,
        xuemaikuangtao: self.currentHp > 55 ? 73 : -35,
        feixue: self.currentHp > 65 ? 45 : -45,
        xuemaixijing: wash && safe && rage < 100 && !(drowning && previous === 'xueyong') ? 55 + 42 * wash : -Infinity,
        shenmai: lastStand && previous !== 'shenmai' ? 5000 : target.currentHp <= 200 ? 160 : 20,
        haitianyise: lastStand && !count(self, 'mark_mianyiyichang') ? 105 : 25,
      }
    },
  },
  [north + 'pet_huanlingshou']: {
    trait: 'pursuit',
    warning: '储存的怒气会转为额外伤害',
    moves: ['nuyanzhao', 'huankonghuo', 'fenhuotianqu', 'tupo', 'shenhuan', 'huoyingwuzong', 'shiyanlian'],
    weights: ({ self, target, previous, rage, late, counter }) => {
      // Overflow is captured before payment, then spent to refill lost rage.
      const reserve = count(self, stored)
      const burst = heatOf(count(self, guardianBreak)) >= 100
      const spent = previous === 'fenhuotianqu' || previous === 'shenhuan'
      const chain = counter('shiyanlian', stageCount(self, 'down'), rage <= 50)
      return {
        // Overflow can refill the entire bar. Keep the first climax and the
        // guaranteed crit, then let a serious drop interrupt the next one.
        shiyanlian:
          chain && !burst && (rage < 100 || spent)
            ? 32 * chain + (count(self, 'stat_stage_atk_down') ? 18 : 0) + (rage === 100 ? 44 : 0)
            : -Infinity,
        huoyingwuzong: late && self.actualStat.spe <= target.actualStat.spe && target.currentHp < 100 ? 48 : -10,
        nuyanzhao: rage <= 50 || (late && rage < 80) ? 52 : 4,
        huankonghuo: rage > 50 ? 32 : -10,
        fenhuotianqu: !reserve ? -45 : previous === 'fenhuotianqu' ? 0 : Math.min(90, reserve + 25),
      }
    },
  },
  [north + 'pet_zhaolingshou']: {
    trait: 'pursuit',
    warning: '灵爪法咒会降低双防',
    moves: [
      'shabaoquan',
      'zhaolingzhaohuan',
      'baolishaquan',
      'zhongquan',
      'shapubaimuzang',
      'shenzhao',
      'lingzhaofazhou',
      'shabaotunshi',
    ],
    weights: ({ late, previous, self, target, rage, counter }) => {
      const stages = stageCount(target, 'up')
      const charged = count(self, north + 'mark_shabaotunshi')
      const burst = count(self, north + 'mark_songzang') || charged
      const cursed = count(target, north + 'mark_fazhou')
      const swallow = counter('shabaotunshi', stageCount(self, 'down'), !!cursed)
      const train = !burst && !stages && !stageCount(target, 'down') && previous !== 'zhaolingzhaohuan'
      return {
        // Convert real penalties into the next punch. Spend a charged hit or
        // a ready climax first, especially during the burial damage window.
        shabaotunshi:
          swallow && !burst && rage < 100 ? 48 * swallow + (count(self, 'stat_stage_atk_down') ? 58 : 0) : -Infinity,
        lingzhaofazhou:
          !burst && !stageCount(target, 'down') && !cursed && rage < 85 && previous !== 'lingzhaofazhou' ? 92 : -45,
        zhaolingzhaohuan: train && rage < 100 && count(self, 'stat_stage_atk_up') < (late ? 2 : 1) ? 85 : -140,
        baolishaquan: 12 + Math.min(5, stages) * 12 + (burst ? 60 : rage === 100 ? -40 : 0),
        // The curse resolves at TurnStart, after this selection has already been made.
        shabaoquan: (stageCount(target, 'down') || cursed) && rage < 85 && !burst ? 95 : 0,
        shapubaimuzang: charged ? 55 : burst ? -55 : 12,
      }
    },
  },
  [north + 'pet_yuelingshou']: {
    trait: 'resolve',
    warning: '地陷可封锁下回合攻击',
    moves: [
      'nuyi',
      'dizhen',
      'diyuehujia',
      'dixian',
      'yingjiao',
      'shanbengdilie',
      'shenyue',
      'juedituxi',
      'lingyuejinghua',
    ],
    weights: ({ late, previous, self, target, rage, counter }) => {
      const weak = stageCount(target, 'down') > 0 || !!count(target, north + 'mark_nuyi')
      const armored = count(self, north + 'mark_diyuehujia')
      const locked = count(target, north + 'mark_dixian')
      const cleanse = counter('lingyuejinghua', stageCount(self, 'down'), weak && previous !== 'dizhen')
      return {
        lingyuejinghua:
          cleanse && rage < 100 && !(weak && previous === 'nuyi')
            ? 34 * cleanse + (armored || locked || previous === 'dizhen' ? 45 : -12)
            : -Infinity,
        juedituxi: count(target, bleeding) ? -35 : target.element === 'Flying' && rage < 100 ? 82 : weak ? 0 : 30,
        diyuehujia: rage < 100 && !armored && previous !== 'diyuehujia' && !weak && late ? 115 : -130,
        dixian: previous === 'dixian' || locked ? -65 : late && !weak ? 66 : 12,
        dizhen: weak && rage < 100 && previous !== 'dizhen' ? 85 : 0,
        nuyi: weak || count(target, north + 'mark_nuyi') ? -30 : locked || previous === 'dixian' ? 75 : 39,
        shanbengdilie: locked || count(self, north + 'mark_yuelinghujia') ? -40 : late ? 38 : 8,
      }
    },
  },
  [north + 'pet_qinlingshou']: {
    trait: 'pursuit',
    warning: '寒冰锥对冻伤目标伤害更高',
    moves: [
      'xuemaidongjie',
      'qinlingdongjie',
      'hanbingjienan',
      'tianhandidong',
      'shenqin',
      'hanbingzhui',
      'qinlingjuexing',
      'qinlingzhixi',
      'hanbingxueci',
      'qinlingzhiying',
    ],
  },
  [north + 'pet_yilingshou']: {
    warning: '升空层数越高，俯冲踩踏越强',
    battleTitle: '俯冲踩踏 · 每层升空威力 +20 · 俯冲后落地',
    moves: [
      'kongzhizhuzai',
      'fuchongcaita',
      'jianjiao',
      'qicaishenghongbo',
      'shenyi',
      'wucailingbo',
      'dujiaochuanci',
      'caihongxili',
    ],
    weights: ({ late, self, target, rage, counter }) => {
      const layers = count(self, altitude)
      const flying = count(self, flight)
      const dive = layers >= 2 && (late || target.currentHp * 2 <= target.stat.maxHp || layers >= 3)
      // Piercing already answers defense. A wash earns its turn when it
      // removes pressure on both sides, without abandoning a prepared dive.
      const offense = stageCount(target, 'up') - count(target, 'stat_stage_def_up') - count(target, 'stat_stage_spd_up')
      const drops = stageCount(self, 'down')
      const wash = counter('caihongxili', Math.max(offense, drops), !!layers)
      const relief = Math.min(2, drops) * 18 + (offense && drops ? 30 : 0)
      // A dive removes both marks. Retain evasion until the dive pays off.
      return {
        kongzhizhuzai: flying ? -55 : rage === 100 ? 0 : 60,
        wucailingbo: layers && rage < 85 ? 50 : 0,
        dujiaochuanci: count(target, 'stat_stage_def_up') ? 52 : flying && !layers ? 22 : 0,
        fuchongcaita: dive ? 110 : -55,
        caihongxili: wash && !dive && rage < 100 ? 36 * wash + relief - 20 : -Infinity,
        qicaishenghongbo: count(target, 'mark_chenmo') ? -45 : 8,
      }
    },
    landAfter: 'fuchongcaita',
  },
  [south + 'pet_tonghunshou']: {
    warning: '瞳神至少造成 200 点伤害',
    battleTitle: '逆流风衔接顺势强袭 · 瞳神伤害下限 200',
    moves: [
      'tafeng',
      'qiangjingxi',
      'jufengxiao',
      'yizhao',
      'jufenglongjuan',
      'tongshen',
      'niliufeng',
      'shunshiqiangxi',
      'kuangfengchao',
      'tongli',
      'jingfengjuan',
    ],
    weights: ({ self, target, previous, late, rage, counter }) => {
      const ice = target.element === 'Ice'
      const marked = count(target, reverseWind)
      const first = self.actualStat.spe > target.actualStat.spe
      const canHeal = self.currentHp < self.stat.maxHp && !healingBlocked(self)
      // Outside the ice matchup, start a two-hit sequence only with room
      // to finish it before a climax or a last exchange.
      const setUp =
        ice || (!late && rage < 75 && previous === 'qiangjingxi' && target.currentHp * 2 > target.stat.maxHp)
      const gust = counter('jingfengjuan', stageCount(target, 'up'), previous === 'tafeng' || previous === 'tongli')
      return {
        jingfengjuan: gust && rage < 100 && !(marked && previous === 'niliufeng') ? 38 * gust : -Infinity,
        tongshen: ice && Math.floor(target.stat.maxHp * 0.13) < 200 ? 24 : 0,
        niliufeng: setUp && rage < 100 && !marked && previous !== 'niliufeng' ? 55 : -40,
        shunshiqiangxi: marked && previous === 'niliufeng' ? 84 : marked ? 16 : -50,
        kuangfengchao: ice && previous !== 'kuangfengchao' ? 42 : -15,
        tongli: !ice && !late && previous === 'tafeng' && !stageCount(target, 'down') ? 110 : -95,
        tafeng: !ice && !first && !canHeal && previous !== 'tafeng' && count(self, 'stat_stage_spe_up') < 2 ? 95 : -120,
        qiangjingxi: !first ? 0 : previous === 'qiangjingxi' ? 30 : 65,
        jufengxiao: first ? -20 : canHeal ? 60 : 24,
        jufenglongjuan: count(target, south + 'mark_ganlie') || count(target, 'mark_ganlie') ? -48 : 16,
      }
    },
  },
  [south + 'pet_shihunshou']: {
    trait: 'scheme',
    warning: '蚀虫分裂会使寄生层数翻倍',
    moves: [
      'shifuchong',
      'shichongfenlie',
      'chonghuanshajie',
      'zheji',
      'shihunchongqun',
      'shishen',
      'xuejichong',
      'tunshifuchong',
    ],
    weights: ({ self, target, late, rage, counter }) => {
      const n = count(target, parasites)
      const lethal = n * 30 >= target.currentHp
      // BeforeHit doubles existing stacks, then the attack ability adds one (cap 20).
      const split = n > 0 && n < (late ? 5 : 8) && (rage >= 20 || n < 4)
      // Recover between infestations. Do not consume the turn needed to split or detonate.
      const defenses = count(self, 'stat_stage_def_down') + count(self, 'stat_stage_spd_down')
      const fortify = counter('tunshifuchong', defenses)
      const wounded = self.stat.maxHp - self.currentHp >= Math.min(85, Math.floor(self.stat.maxHp * 0.12))
      return {
        tunshifuchong: fortify && !n && wounded && !healingBlocked(self) && rage < 100 ? 66 + 33 * fortify : -Infinity,
        xuejichong: !late && !n && rage < 100 && self.currentHp - 80 > self.stat.maxHp / 2 ? 110 : -180,
        shifuchong: n || rage === 100 ? -160 : 90,
        shichongfenlie: split ? (rage === 100 ? 34 : 92) : -20,
        chonghuanshajie: !n ? -200 : lethal ? 650 : split ? -55 : 155,
        shihunchongqun: count(target, 'mark_zhongdu') ? -45 : 6,
      }
    },
  },
  'expedition-phantom:pet_yinglingdehuanshi': {
    emblem: 'expedition-phantom:mark_emblem_miying',
    trait: 'resolve',
    warning: '受击生成影钩，每枚增伤和减伤 10 点。换入时会受到追踪伤害',
    moves: [
      'anyingbianta',
      'gouhunlueduo',
      'jingxianghongmo',
      'anyingzhuizong',
      'shenanqixing',
      'anyingzhimao',
      'shenying',
      'yunluo',
      'heianhunpo',
      'anyingcichang',
    ],
    weights: ({ self, target, rage, previous, late, counter, reserve, fallen }) => {
      const n = hooks(self)
      const trapped = count(self, pursuit)
      const spear = self.currentHp * 2 <= self.stat.maxHp && n > 0
      // A switch can clear the trap immediately. Finish the combo instead of trapping every replacement.
      const follow = previous === 'anyingzhuizong'
      // Mirror costs four hooks. Keep a full seven-hit volley if spending
      // those hooks would cut it short, and always follow through on pursuit.
      const mirror =
        n >= 4 && (n < 7 || n >= 11) && !follow && rage < 100
          ? counter('jingxianghongmo', stageCount(target, 'up'), !!trapped)
          : 0
      const trace = n >= 4 && n <= 6 && reserve && !trapped && !follow
      const burst = n >= 7 || (n >= 5 && !!trapped) || (n >= 4 && (follow || !reserve))
      const harvest = late && fallen >= 2 && n < 4
      const heavy = n < 4 && target.stat.weight >= 80
      return {
        anyingzhimao: spear ? 600 : 0,
        shenying: spear ? 0 : 600,
        jingxianghongmo: mirror ? 108 + 41 * mirror : -Infinity,
        anyingzhuizong: trace ? 160 : -Infinity,
        shenanqixing: burst ? 140 : -Infinity,
        anyingcichang: late && n >= 7 && rage < 100 && self.actualStat.spe < target.actualStat.spe ? 190 : -Infinity,
        heianhunpo: harvest ? 165 : -Infinity,
        yunluo: previous && heavy ? 110 : -Infinity,
        gouhunlueduo: !previous && !n && rage < 100 ? 500 : n < 4 || (n === 4 && !trace) ? 75 : -25,
      }
    },
  },
  [south + 'pet_yuanhunshou']: {
    trait: 'scheme',
    warning: '相位紊乱会使麻痹目标混乱',
    moves: [
      'niuqulichang',
      'xiangweiwenluan',
      'yinianquan',
      'qusuhundun',
      'yuanshen',
      'dianchangli',
      'cichangli',
      'gaoyachang',
      'yiniandan',
    ],
    weights: ({ self, target, previous, rage, counter }) => {
      const ownWarp = count(self, south + 'mark_niuqulichang')
      const theirWarp = count(target, south + 'mark_niuqulichang')
      const strength = count(self, field)
      const numb = count(target, 'mark_mabi')
      const canInflict = !immune(target, 'exceptional') && !count(self, south + 'mark_hunluanlichang')
      const paralyze = canInflict && !paralysisResists.has(target.element) && !numb && strength > 0
      const combo =
        canInflict && numb && !count(target, 'mark_hunluan') && (previous === 'dianchangli' || previous === 'cichangli')
      const def = count(target, 'stat_stage_def_up')
      const spd = count(target, 'stat_stage_spd_up')
      const absorb = counter(['yinianquan', 'yiniandan'], Math.max(def, spd), paralyze)
      const steal = absorb && !ownWarp && !combo && rage < 100
      const recover = previous === 'gaoyachang' && rage < 100 ? 105 : 0
      const warp = counter('niuqulichang', Math.max(stageCount(self, 'down'), highestBoost(target)), paralyze)
      return {
        gaoyachang: rage < 100 && (numb || theirWarp) && previous !== 'gaoyachang' ? 65 : -28,
        niuqulichang: !ownWarp && !theirWarp && !combo && rage < 100 && warp ? 38 * warp : -Infinity,
        dianchangli: paralyze && strength >= 2 ? 78 : 0,
        cichangli: paralyze && strength === 1 ? 78 : 0,
        xiangweiwenluan: combo && rage < 100 ? 120 : ownWarp && highestBoost(target) >= 2 ? 65 : -65,
        // Both five-rage builders steal a different defense. Hit the unboosted
        // side when recovering rage unless the boost merits an actual response.
        yinianquan: !def ? recover : steal && def >= spd ? 55 + 35 * absorb : -150,
        yiniandan: steal && spd > def ? 55 + 35 * absorb : def && !spd ? recover : -150,
        qusuhundun: count(target, south + 'mark_hunluanlichang') ? -45 : 6,
      }
    },
  },
}

// The only persistent decision data is the private trial mark. Slots index this
// encounter's authored moves, never the display order of a PetMessage.
interface Plan {
  late: boolean
  prior: number
  previous: number
  selected: number
  lastFinisher: number
}
const start: Plan = { late: false, prior: 0, previous: 0, selected: 0, lastFinisher: 0 }

// Reserve one empty slot plus the complete 17-move learnset.
const radix = 18
function encode(p: Plan) {
  const moves = p.previous + radix * (p.selected + radix * p.prior)
  const stack = 1 + Number(p.late) + 2 * (p.lastFinisher + radix * moves)
  if (!Number.isSafeInteger(stack)) throw Error('Guardian plan overflow')
  return stack
}
function decode(stack: number): Plan {
  const fields = stack - 1
  const moves = Math.floor(fields / (2 * radix))
  return {
    late: fields % 2 === 1,
    lastFinisher: Math.floor(fields / 2) % radix,
    previous: moves % radix,
    selected: Math.floor(moves / radix) % radix,
    prior: Math.floor(moves / radix / radix) % radix,
  }
}

const trials = new Map(
  Object.entries(tactics).map(([species, tactic]) => {
    const namespace = species.slice(0, species.lastIndexOf(':') + 1)
    const names = tactic.moves
    const skills = names.map(name => (name.includes(':') ? name : namespace + 'skill_' + name))
    if (!skills.length || skills.length >= radix || new Set(skills).size !== skills.length)
      throw Error('Invalid guardian moves: ' + species)
    const trait = tactic.trait && traits[tactic.trait]
    const boss = {
      species,
      divisions: reactions[species].divisions,
      opening: () => [
        { baseId: guardian, stack: encode(start) },
        ...(trait ? [{ baseId: trait.id, stack: 1 }] : []),
        { baseId: guardianBreak, stack: 1 },
      ],
      fighter: (baseHp: number, level: number, chapter: number) => ({
        skills: [...skills],
        ...(tactic.emblem && { emblem: tactic.emblem }),
        level: Math.min(level, 100),
        ...reactions[species].training(baseHp, level, chapter),
      }),
      plannedSkill(stack: number) {
        return skills[decode(stack).selected - 1]
      },
      status(stack: number) {
        const { late } = decode(stack)
        return {
          phase: late ? 2 : 1,
          total: 2,
          title: trait ? traitText(trait, late) : (tactic.battleTitle ?? tactic.warning),
          trait: trait && { id: trait.id, active: !trait.half || late },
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
    if (trial && mark) {
      const choice = trial.boss.plannedSkill(mark.stack)
      const action = ctx.actions.find(a => choice && ctx.skill(a)?.baseId === choice)
      if (action) return action
    }
    return battlePolicies.offensive.decide(ctx)
  },
}

export const guardianEffect = defineNativeEffect({
  id: guardianEffectId,
  triggers: [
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
    const { skills, tactic, names } = trial
    if (source.baseId !== guardian) {
      const planner = self.marks.find(m => m.baseId === guardian && m.isActive && !m.isSuppressed)
      if (!planner || !tactic.trait || source.baseId !== traits[tactic.trait].id || !self.isActive()) return
      const late = decode(planner.stack).late
      if (ctx.trigger === EffectTrigger.TurnEnd && late && tactic.trait === 'resolve')
        changeRage(new RageContext(ctx, self.owner, 'effect', 'add', 15))
      if (ctx.trigger !== EffectTrigger.SkillUseEnd) return
      const cast = ctx.parent
      if (cast.pet !== self || cast.triggered) return
      const status = cast.category === Category.Status
      if (tactic.trait === 'scheme' && status) {
        changeRage(new RageContext(ctx, self.owner, 'effect', 'add', 20))
      } else if (tactic.trait === 'pursuit' && !status && cast.landedHitCount > 0) {
        changeRage(new RageContext(ctx, self.owner, 'effect', 'add', 10))
      }
      return
    }
    if (ctx.trigger === EffectTrigger.TurnEnd) return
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
        source.stack = encode({ ...plan, late: true })
      return
    }
    if (ctx.trigger === EffectTrigger.OnDetermineSelections) {
      const options = ctx.parent
      if (options.player !== self.owner || !self.isActive()) return
      const candidates = planningSkills(options)
      if (!candidates) return
      if (!plan.late && self.currentHp * 2 <= self.stat.maxHp) plan = { ...plan, late: true }
      const opponent = ctx.battle.getOpponent(self.owner)
      const active = opponent.activePet
      const alive = opponent.team.filter(p => p.isAlive).length
      const target: Target = active.isAlive
        ? active
        : {
            ...unknownTarget(active.level, active.stat.maxHp),
            stat: { maxHp: active.stat.maxHp, weight: 0 },
            actualStat: { spe: self.actualStat.spe },
          }
      const foeRage = active.isAlive ? opponent.currentRage : baseRageAfterSwitch(opponent.currentRage)
      const rage = self.owner.currentRage
      const available = candidates.filter(skill => skill.rage <= rage)
      // Leave a new challenger an action before starting the paralysis combo.
      const control = (id: string) => id === south + 'skill_dianchangli' || id === south + 'skill_cichangli'
      const spare = (!active.isAlive || needsFirstMove(self, active)) && available.some(s => !control(s.baseId))
      const counter: Perception['counter'] = (name, levels, followingUp) => {
        const moves = typeof name === 'string' ? [name] : name
        if (moves.includes(names[plan.previous - 1]) || moves.includes(names[plan.prior - 1])) return 0
        return counterUrgency(levels, target.currentHp / target.stat.maxHp, foeRage, followingUp)
      }
      const weights: Record<string, number> =
        tactic.weights?.({
          turn: ctx.battle.currentTurn + 1,
          late: plan.late,
          previous: names[plan.previous - 1] ?? '',
          self,
          target,
          reserve: alive > 1,
          fallen: self.owner.team.filter(p => !p.isAlive).length + opponent.team.length - alive,
          rage,
          counter,
        }) ?? {}
      const user = { level: self.level, element: self.element, stats: self.actualStat }
      const chart = ctx.battle.elementMultipliers ?? ELEMENT_CHART
      // The encounter's move order defines the rotation. Skip unavailable finishers.
      const preferred = nextFinisher(skills, plan.lastFinisher, available)
      let skill: (typeof available)[number] | undefined
      let best = -Infinity
      for (const candidate of available) {
        if (spare && control(candidate.baseId)) continue
        const name = names[skills.indexOf(candidate.baseId)]
        if (!name) continue
        const effectiveness = elementMultiplier(chart, candidate.element, target.element)
        const finisher = candidate.category === Category.Climax
        const base = scoreMove(user, target, candidate, effectiveness, estimate(name, self, target, rage))
        // Rotation breaks close calls. A prepared combo or lethal hit can outrank it.
        const rotation = finisher && plan.lastFinisher > 0 && candidate.baseId === preferred ? 22 : 0
        const bonus = (weights[name] ?? 0) + (finisher ? 55 : 0) + rotation
        const ineffective = effectiveness === 0 && base.attack && !usefulAgainstImmunity(name, self, target, weights)
        let score = base.score + bonus - (ineffective ? 2000 : 0)
        if (name === 'anyingcichang' && !base.lethal) continue
        if (reactions[self.species.id].kind === 'ice') {
          const turn = ctx.battle.currentTurn + 1
          const shock = freezeTurn(turn)
          const edge = shock || frostTurn(turn)
          const frozen =
            target.marks.find(m => m.baseId === 'mark_bingdong' && m.isActive && !m.isSuppressed)?.duration || 0
          if (name === 'qinlingdongjie' && (frozen || recentlyFrozen(count(self, guardianBreak), turn - 1))) continue
          const frost = count(target, frostbite),
            fast = self.actualStat.spe > target.actualStat.spe
          const ratio = self.currentHp / self.stat.maxHp
          const danger = ratio < 0.38
          const free = frozen > 1 || (!!frozen && fast)
          const weak = stageCount(self, 'down')
          const atk = count(self, 'stat_stage_atk_up')
          const blood = count(target, bleeding)
          const hurt = self.stat.maxHp - self.currentHp
          const vsIce = target.element === 'Ice'
          const ready = free && frozen === 1
          const isCrit = free && name === 'hanbingjienan'
          const hit = isCrit ? scoreMove(user, target, candidate, effectiveness, { multiplier: 2 }) : base
          score = hit.score
          if (finisher) score += 80
          if (name === 'hanbingxueci') score += blood && hurt >= 40 ? 111 : !blood ? 45 : 12
          if (name === 'hanbingzhui') score += frost ? 46 : -38
          if (name === 'qinlingzhixi') {
            const breath = counter(name, weak)
            if (!breath || free || rage === 100) continue
            const heal = healingBlocked(self) ? 0 : Math.min(hurt / self.stat.maxHp, weak * 0.07)
            score += 28 * breath + Math.round(heal * 350)
          }
          if (name === 'qinlingzhiying')
            score +=
              !fast && !vsIce && ratio > 0.3
                ? frost
                  ? 92
                  : 55
                : !vsIce && !frost && !edge && target.currentHp > 170
                  ? 32
                  : -55
          if (name === 'xuemaidongjie') score += !healingBlocked(target) && target.currentHp > 200 ? 10 : 0
          if (name === 'qinlingdongjie')
            score +=
              immune(target, 'exceptional') || shock
                ? -60
                : highestBoost(target) >= 3
                  ? 130
                  : !fast
                    ? 62
                    : danger
                      ? 40
                      : 0
          if (name === 'hanbingjienan') score += isCrit ? (hit.lethal ? 165 : ready ? 85 : -45) : -30
          if (name === 'qinlingjuexing') {
            const risk = ratio > 0.62 && target.currentHp > 145
            const opening = turn === 1
            const room = free || (risk && (opening || shock || (fast && rage < 65)))
            score =
              rage === 100 || atk >= 2 || !room || danger
                ? -800
                : (free && frozen === 2) || (risk && atk === 0 && (opening || shock))
                  ? 150
                  : 0
          }
          if (hit.lethal && fast && candidate.rage < 100) score += 65
          if (name === 'qinlingdongjie' && !fast && hit.lethal) score += 150
          if (ineffective) score = -3000
        }
        if (score > best) {
          best = score
          skill = candidate
        }
      }
      source.stack = encode({ ...plan, selected: skill ? skills.indexOf(skill.baseId) + 1 : 0 })
      return
    }
    const parent = ctx.parent
    if (parent.pet !== self || parent.triggered) return
    const slot = skills.indexOf(parent.skill.baseId)
    if (ctx.trigger === EffectTrigger.AfterUseSkillCheck) {
      if (slot >= 0) {
        source.stack = encode({
          ...plan,
          prior: plan.previous,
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
