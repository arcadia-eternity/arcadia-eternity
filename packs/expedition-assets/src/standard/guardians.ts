import {
  guardianBreak,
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
  battlePolicies,
  defineNativeEffect,
  removeMark,
  type BattlePolicy,
} from '@arcadia-eternity/battle/engine'
import { Category, ELEMENT_CHART, IgnoreStageStrategy, elementMultiplier, type effectId } from '@arcadia-eternity/const'
import { nextFinisher, scoreMove } from './scoring'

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
// Retain the inert mark definition for snapshots that already reference it.
export const guardianTraits = [...Object.values(traits).map(trait => trait.id), 'expedition/guardian-rush']

interface Perception {
  turn: number
  late: boolean
  previous: string
  self: Pet
  target: Pet
  rage: number
}
type Note = string | ((sample: number) => string)
interface Tactic {
  emblem?: string
  trait?: keyof typeof traits
  warning: string
  battleTitle?: string
  // Preserve the original slot order for plans in existing saves.
  moves: Record<string, Note>
  additions: Record<string, Note>
  sample?: (self: Pet, target: Pet) => number
  observation?: (sample: number) => string
  weights?: (input: Perception) => Record<string, number>
  landAfter?: string
}
const count = (pet: Pet, key: string) =>
  pet.marks.find(m => m.baseId === key && m.isActive && !m.isSuppressed)?.stack ?? 0
const altitude = north + 'mark_shengkong'
const flight = north + 'mark_tengfei'
const hooks = (pet: Pet) => count(pet, 'expedition-phantom:mark_yinggou')
const pursuit = 'expedition-phantom:mark_anyingzhuizong'
// Keep the old 0..16 hook samples readable. Both stack counts are capped at 16.
const hookRadix = 17
const hookSample = (self: Pet, target: Pet) =>
  hooks(self) + hookRadix * (count(target, pursuit) + hookRadix * Math.floor((self.stat.maxHp - self.currentHp) / 2))
const sampledHooks = (sample: number) => sample % hookRadix
function releaseNote(sample: number, cap: number) {
  const layers = Math.min(cap, sampledHooks(sample), Math.floor(sample / hookRadix) % hookRadix)
  return layers ? ' · 预计解除 ' + layers + ' 层追踪' : ''
}
const parasites = south + 'mark_shifuchong'
const field = south + 'mark_fuhelichang'
const stored = north + 'mark_chucunnuqi'
const fieldSample = (self: Pet, target: Pet) =>
  count(self, field) * 3 + 1 + Math.sign(self.actualStat.spe - target.actualStat.spe)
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
const immune = (pet: Pet, tag: 'status' | 'exceptional') =>
  pet.marks.some(
    mark =>
      mark.isActive && !mark.isSuppressed && mark.effects.some(effect => effect.id === 'effect_mark_immune_' + tag),
  )

const reverseWind = south + 'mark_niliufeng'
const frostbite = 'mark_dongshang'
const bleeding = 'mark_qiangliliuxie'
const healingBlocked = (p: Pet) => count(p, north + 'mark_xuemaidongjie') > 0
const stageCount = (p: Pet, direction: 'up' | 'down') =>
  p.marks.reduce(
    (sum, m) =>
      m.isActive && !m.isSuppressed && m.baseId.startsWith('stat_stage_') && m.baseId.endsWith('_' + direction)
        ? sum + m.stack
        : sum,
    0,
  )
const boosted = (p: Pet, threshold = 1) =>
  p.marks.some(
    m =>
      m.isActive &&
      !m.isSuppressed &&
      m.baseId.startsWith('stat_stage_') &&
      m.baseId.endsWith('_up') &&
      m.stack >= threshold,
  )
// Mirror deterministic bonuses only. Proc chances are tactical preferences, never guaranteed KOs.
function estimate(name: string, self: Pet, target: Pet, rage: number) {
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
function usefulAgainstImmunity(name: string, self: Pet, target: Pet, weights: Record<string, number>) {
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
      return weights[name] > 0
    default:
      return false
  }
}

const tactics: Record<string, Tactic> = {
  [north + 'pet_mulingshou']: {
    trait: 'resolve',
    warning: '生命洪流会持续扣血',
    sample: self => Math.floor(self.stat.maxHp / 4),
    moves: {
      shengmingtongdao: '生命通道 · 吸取目标当前体力 13%，上限 100',
      jinghua: amount => '精华 · 回复约 ' + amount,
      tida: '踢打 · 可能降低物防',
      tiancaojianglin: '天草降临',
      shenmu: '神目 · 伤害下限 200',
    },
    additions: { shengminghongliu: '生命洪流 · 每回合流失 55 体力', boduo: '剥夺 · 无力降低攻击伤害' },
    weights: ({ late, self, target, previous, rage }) => {
      const missing = self.stat.maxHp - self.currentHp
      const drain = Math.min(100, Math.floor(target.currentHp * 0.13))
      const blocked =
        healingBlocked(self) ||
        self.marks.some(m => m.isActive && !m.isSuppressed && m.baseId.endsWith('mark_anyingjisheng'))
      const scale = blocked ? 0 : count(self, 'mark_shadu') ? 0.5 : 1
      return {
        shengminghongliu: rage === 100 || count(target, north + 'mark_hongliu') ? -55 : missing === 0 ? 70 : 32,
        boduo: rage === 100 || count(target, north + 'mark_wuli') ? -40 : previous === 'shengminghongliu' ? 80 : 20,
        jinghua: !blocked && late && missing * 2 >= self.stat.maxHp && previous !== 'jinghua' ? 140 * scale : -150,
        shengmingtongdao: 12 + Math.min(missing, drain * scale) / 2,
        tiancaojianglin: !blocked && missing > 0 ? Math.min(70, Math.min(missing, (self.currentHp * scale) / 2)) : -32,
      }
    },
  },
  [north + 'pet_mailingshou']: {
    trait: 'resolve',
    warning: '血衣能抵挡伤害',
    moves: {
      xuemaijiliu: '血脉激流 · 支付 35 体力增威',
      xueyi: '血衣 · 先制 +1 · 破盾后仅剩 1 体力并回满怒气',
      haitianyise: '海天一色 · 必中，免疫异常 3 回合',
      paiji: '拍击 · 可能降低特攻',
      shenmai: '神脉 · 伤害下限 200',
    },
    additions: {
      xueyong: '血涌 · 施加溺水',
      penyong: '喷涌 · 溺水时连击两次',
      xuemaikuangtao: '血脉狂涛',
      feixue: '沸血',
      xuemaikuosan: '血脉扩散',
      xuemaixijing: '血脉洗净',
    },
    weights: ({ self, target, previous, rage, turn }) => {
      const drowning = count(target, 'mark_nishui')
      const canDrown = target.element !== 'Water' && !immune(target, 'status')
      const shield = count(self, north + 'mark_xueyi')
      const protect = self.currentHp > 1 && !shield && previous !== 'xueyi'
      const safe = shield > self.stat.maxHp * 0.42
      const tide = tideTurn(turn)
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
        xuemaixijing: boosted(target, 2) && safe && previous !== 'xuemaixijing' ? 200 : -500,
        shenmai: self.currentHp === 1 ? 5000 : target.currentHp <= 200 ? 160 : 20,
        haitianyise: 25,
      }
    },
  },
  [north + 'pet_huanlingshou']: {
    trait: 'pursuit',
    warning: '储存的怒气会转为额外伤害',
    sample: self => count(self, stored),
    moves: {
      nuyanzhao: n => '怒焰爪 · 回怒 · 已储 ' + n,
      huankonghuo: '幻空火 · 怒气超过 50 时威力 +50',
      fenhuotianqu: n => '焚火天躯 · 储怒附伤 ' + n,
      tupo: '突破 · 可能降低物防',
      shenhuan: '神幻 · 伤害下限 200',
    },
    additions: { huoyingwuzong: '火影无踪 · 先制 +1' },
    weights: ({ self, target, rage, late }) => {
      // Overflow is captured before payment, then spent to refill lost rage.
      const reserve = count(self, stored)
      return {
        huoyingwuzong: late && self.actualStat.spe <= target.actualStat.spe && target.currentHp < 100 ? 48 : -10,
        nuyanzhao: rage <= 50 || (late && rage < 80) ? 52 : 4,
        huankonghuo: rage > 50 ? 32 : -10,
        fenhuotianqu: reserve ? Math.min(90, reserve + 25) : -45,
      }
    },
  },
  [north + 'pet_zhaolingshou']: {
    trait: 'pursuit',
    warning: '灵爪法咒会降低双防',
    moves: {
      shabaoquan: '沙暴拳 · 攻击弱化目标回怒',
      zhaolingzhaohuan: '爪灵召唤 · 双攻 +1',
      baolishaquan: '暴戾沙拳 · 目标每级强化使暴击率 +20%',
      zhongquan: '重拳 · 可能降低速度',
      shapubaimuzang: '沙瀑百墓葬',
      shenzhao: '神爪 · 伤害下限 200',
    },
    additions: { lingzhaofazhou: '灵爪法咒 · 下回合降低双防' },
    weights: ({ late, previous, self, target, rage }) => {
      const stages = stageCount(target, 'up')
      const burst = count(self, north + 'mark_songzang')
      const train = !burst && !stages && !stageCount(target, 'down') && previous !== 'zhaolingzhaohuan'
      return {
        lingzhaofazhou:
          !burst &&
          !stageCount(target, 'down') &&
          !count(target, north + 'mark_fazhou') &&
          rage < 85 &&
          previous !== 'lingzhaofazhou'
            ? 92
            : -45,
        zhaolingzhaohuan: train && rage < 100 && count(self, 'stat_stage_atk_up') < (late ? 2 : 1) ? 85 : -140,
        baolishaquan: 12 + Math.min(5, stages) * 12 + (burst ? 60 : rage === 100 ? -40 : 0),
        // The curse resolves at TurnStart, after this selection has already been made.
        shabaoquan:
          (stageCount(target, 'down') || count(target, north + 'mark_fazhou')) && rage < 85 && !burst ? 95 : 0,
        shapubaimuzang: burst ? -55 : 12,
      }
    },
  },
  [north + 'pet_yuelingshou']: {
    trait: 'resolve',
    warning: '地陷可封锁下回合攻击',
    moves: {
      nuyi: '奴役 · 下回合降低双攻',
      dizhen: '地震 · 对弱化目标伤害 +50%',
      diyuehujia: '地月护甲 · 每回合吸收伤害',
      dixian: '地陷 · 下回合封锁攻击',
      yingjiao: '硬角 · 可能降低特攻',
      shanbengdilie: '山崩地裂',
      shenyue: '神月 · 伤害下限 200',
    },
    additions: { juedituxi: '掘地突袭 · 伤害下限 100 并施加强力流血' },
    weights: ({ late, previous, self, target, rage }) => {
      const weak = stageCount(target, 'down') > 0 || !!count(target, north + 'mark_nuyi')
      const armored = count(self, north + 'mark_diyuehujia')
      const locked = count(target, north + 'mark_dixian')
      return {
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
    moves: {
      xuemaidongjie: '血脉冻结 · 阻止治疗',
      qinlingdongjie: '沁灵冻结 · 先制 +1 · 强化超过 2 级必定判冻',
      hanbingjienan: '寒冰劫难 · 冰冻目标必定被暴击',
      pusha: '扑杀 · 可能降低物防',
      tianhandidong: '天寒地冻',
      shenqin: '神沁 · 伤害下限 200',
    },
    additions: {
      hanfengcigu: '寒风刺骨 · 施加冻伤',
      hanbingzhui: '寒冰锥 · 冻伤时附伤 100',
      qinlingjuexing: '沁灵觉醒',
      qinlingzhixi: '沁灵之息',
      hanbingxueci: '寒冰血刺',
      qinlingzhiying: '沁灵之影',
    },
  },
  [north + 'pet_yilingshou']: {
    warning: '升空层数越高，俯冲踩踏越强',
    battleTitle: '俯冲踩踏 · 每层升空威力 +20 · 俯冲后落地',
    sample: self => count(self, altitude),
    moves: {
      kongzhizhuzai: '空之主宰 · 腾飞后受击升空',
      fuchongcaita: n => '俯冲踩踏 · 升空 ' + n + ' 层 · 威力 +' + 20 * n + ' · 出招后落地',
      jianjiao: '尖角 · 可能降低特防',
      qicaishenghongbo: '七彩圣虹波',
      shenyi: '神翼 · 伤害下限 200',
    },
    additions: { wucailingbo: '五彩凌波 · 每层升空回怒 5', dujiaochuanci: '独角穿刺 · 无视防御强化' },
    weights: ({ late, self, target, rage }) => {
      const layers = count(self, altitude)
      const flying = count(self, flight)
      // A dive removes both marks. Retain evasion until the dive pays off.
      return {
        kongzhizhuzai: flying ? -55 : rage === 100 ? 0 : 60,
        wucailingbo: layers && rage < 85 ? 50 : 0,
        dujiaochuanci: count(target, 'stat_stage_def_up') ? 52 : flying && !layers ? 22 : 0,
        fuchongcaita: layers >= 2 && (late || target.currentHp * 2 <= target.stat.maxHp || layers >= 3) ? 110 : -55,
        qicaishenghongbo: count(target, 'mark_chenmo') ? -45 : 8,
      }
    },
    landAfter: 'fuchongcaita',
  },
  [south + 'pet_tonghunshou']: {
    warning: '瞳神至少造成 200 点伤害',
    battleTitle: '逆流风衔接顺势强袭 · 瞳神伤害下限 200',
    moves: {
      tafeng: '踏风 · 速度 +1',
      qiangjingxi: '强劲袭 · 先手暴击率 +75%',
      jufengxiao: '飓风啸 · 后手吸取伤害的 25%',
      yizhao: '翼爪 · 可能降低物防',
      jufenglongjuan: '飓风龙卷',
      tongshen: '瞳神 · 伤害下限 200',
    },
    additions: {
      niliufeng: '逆流风 · 标记对手',
      shunshiqiangxi: '顺势强袭 · 逆流风附伤 70',
      kuangfengchao: '狂风潮 · 速度附伤',
      tongli: '瞳力 · 降低双防',
    },
    weights: ({ self, target, previous, late, rage }) => {
      const ice = target.element === 'Ice'
      const marked = count(target, reverseWind)
      const first = self.actualStat.spe > target.actualStat.spe
      const canHeal = self.currentHp < self.stat.maxHp && !healingBlocked(self)
      return {
        tongshen: ice && Math.floor(target.stat.maxHp * 0.13) < 200 ? 24 : 0,
        niliufeng: ice && rage < 100 && !marked && previous !== 'niliufeng' ? 55 : -40,
        shunshiqiangxi: marked && previous === 'niliufeng' ? 84 : marked ? 16 : -50,
        kuangfengchao: ice && previous !== 'kuangfengchao' ? 42 : -15,
        tongli: !ice && !late && previous === 'tafeng' && !stageCount(target, 'down') ? 110 : -95,
        tafeng: !ice && !first && !canHeal && previous !== 'tafeng' && count(self, 'stat_stage_spe_up') < 2 ? 95 : -120,
        qiangjingxi: first ? 65 : 0,
        jufengxiao: first ? -20 : canHeal ? 60 : 24,
        jufenglongjuan: count(target, south + 'mark_ganlie') || count(target, 'mark_ganlie') ? -48 : 16,
      }
    },
  },
  [south + 'pet_shihunshou']: {
    trait: 'scheme',
    warning: '蚀虫分裂会使寄生层数翻倍',
    sample: (_, target) => count(target, parasites),
    moves: {
      shifuchong: '蚀附虫 · 埋入 1～3 层',
      shichongfenlie: n => '蚀虫分裂 · ' + n + ' 层翻倍 · 命中另加 1 层',
      chonghuanshajie: n => '虫唤杀劫 · 当前目标 ' + n + ' 层 × 30 = ' + n * 30,
      zheji: '蛰击 · 魂蚀追加 1 层',
      shihunchongqun: '蚀魂虫群',
      shishen: '蚀神 · 伤害下限 200',
    },
    additions: { xuejichong: '血祭虫 · 支付 80 体力埋入五层' },
    weights: ({ self, target, late, rage }) => {
      const n = count(target, parasites)
      const lethal = n * 30 >= target.currentHp
      // BeforeHit doubles existing stacks, then the attack ability adds one (cap 20).
      const split = n > 0 && n < (late ? 5 : 8) && (rage >= 20 || n < 4)
      return {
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
    sample: hookSample,
    observation: sample => '影钩 ' + sampledHooks(sample) + '/16',
    moves: {
      anyingbianta: '暗影鞭挞 · 可能降低物防',
      gouhunlueduo: '勾魂掠夺 · 生成 3～5 枚影钩',
      jingxianghongmo: s => '镜像虹膜 · 消耗 4 枚影钩夺取对称强化' + releaseNote(s, 4),
      anyingzhuizong: s => '暗影追踪 · 下次换入预计受到 ' + sampledHooks(s) * 50 + ' 点固定伤害',
      shenanqixing: s => '深谙七星 · 预计连击 ' + Math.min(7, sampledHooks(s)) + ' 次' + releaseNote(s, 7),
      anyingzhimao: s =>
        '暗影之矛 · 当前附伤 ' + Math.floor(s / hookRadix ** 2) + '，吸血 ' + sampledHooks(s) * 5 + '%',
      shenying: '神影 · 伤害下限 200',
    },
    additions: {
      yunluo: '陨落 · 不足 7 钩时附加体重伤害，每造成 100 点伤害生成 1 钩',
      heianhunpo: '黑暗魂魄 · 生成 2 枚影钩，每阵亡一只额外生成 1 枚，最多 8 枚',
      anyingcichang: s =>
        '暗影磁场 · 先制 +1，预计 ' + Math.min(10, sampledHooks(s)) * 10 + '% 力竭' + releaseNote(s, 10),
    },
    weights: ({ self, target, rage, previous, late }) => {
      const n = hooks(self)
      const reserve = target.owner!.team.some(p => p !== target && p.isAlive)
      const trapped = count(target, pursuit)
      const fallen = [...self.owner!.team, ...target.owner!.team].filter(p => !p.isAlive).length
      const spear = self.currentHp * 2 <= self.stat.maxHp && n > 0
      const mirror = n >= 4 && boosted(target) && previous !== 'jingxianghongmo'
      // A switch can clear the trap immediately. Finish the combo instead of trapping every replacement.
      const follow = previous === 'anyingzhuizong'
      const trace = n >= 4 && n <= 6 && reserve && !trapped && !follow
      const burst = n >= 7 || (n >= 5 && !!trapped) || (n >= 4 && (follow || !reserve))
      const harvest = late && fallen >= 2 && n < 4
      const heavy = n < 4 && target.stat.weight >= 80
      return {
        anyingzhimao: spear ? 600 : 0,
        shenying: spear ? 0 : 600,
        jingxianghongmo: mirror && rage < 100 ? 580 : -Infinity,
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
    sample: fieldSample,
    observation: sample => '力场 ' + Math.floor(sample / 3) + ' 层 · ' + ['速度落后', '同速', '速度领先'][sample % 3],
    moves: {
      fuhelichang: '复合力场 · 每回合 1～4 层加速',
      niuqulichang: '扭曲力场 · 强弱化反转 · 克制攻击解除',
      xiangweiwenluan: '相位紊乱 · 转移自身扭曲力场，麻痹目标追加混乱',
      yinianquan: '意念拳 · 吸收物防强化',
      qusuhundun: '曲速混沌',
      yuanshen: '原神 · 伤害下限 200',
      dianchangli: '电场力 · 麻痹回合数为力场层数的两倍',
      cichangli: '磁场力 · 麻痹回合数为 8 减去力场层数的两倍',
    },
    additions: { gaoyachang: '高压场 · 麻痹增物攻，扭曲增物防' },
    weights: ({ self, target, previous, late, rage }) => {
      const ownWarp = count(self, south + 'mark_niuqulichang')
      const theirWarp = count(target, south + 'mark_niuqulichang')
      const strength = count(self, field)
      const numb = count(target, 'mark_mabi')
      const canInflict = !immune(target, 'exceptional') && !count(self, south + 'mark_hunluanlichang')
      const paralyze = canInflict && !paralysisResists.has(target.element) && !numb && strength > 0
      const combo =
        canInflict && numb && !count(target, 'mark_hunluan') && (previous === 'dianchangli' || previous === 'cichangli')
      return {
        gaoyachang: rage < 100 && (numb || theirWarp) && previous !== 'gaoyachang' ? 65 : -28,
        fuhelichang: rage < 100 && !strength && previous !== 'fuhelichang' && !ownWarp ? 95 : -140,
        niuqulichang:
          !ownWarp &&
          !theirWarp &&
          previous !== 'niuqulichang' &&
          (stageCount(self, 'down') || (late && !paralyze && !combo))
            ? 90
            : -140,
        dianchangli: paralyze && strength >= 2 ? 78 : 0,
        cichangli: paralyze && strength === 1 ? 78 : 0,
        xiangweiwenluan: combo && rage < 100 ? 120 : ownWarp && stageCount(target, 'up') ? 65 : -65,
        // Recover rage with a cheap attack instead of looping control moves.
        yinianquan:
          previous === 'gaoyachang' && rage < 100 ? 105 : count(target, 'stat_stage_def_up') && !ownWarp ? 58 : 0,
        qusuhundun: count(target, south + 'mark_hunluanlichang') ? -45 : 6,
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

// Read both pre-rotation saves (base six) and per-encounter rotation saves.
const previousVersion = 2 ** 36
const version = 2 ** 42
// Reserve one empty slot plus the complete 17-move learnset.
const radix = 18
function planCodec(originalSize: number) {
  return {
    encode(p: Plan) {
      const moves = p.previous + radix * (p.selected + radix * (p.cost + 101 * p.sample))
      const value = version + Number(p.late) + 2 * (p.lastFinisher + radix * moves)
      if (!Number.isSafeInteger(value)) throw Error('Guardian plan overflow')
      return value
    },
    decode(n: number): Plan {
      const legacy = n < previousVersion
      const fields = n - (legacy ? 1 : n < version ? previousVersion : version)
      const base = legacy ? 6 : n < version ? originalSize + 1 : radix
      const moves = Math.floor(fields / (legacy ? 2 : 2 * base))
      const rest = Math.floor(moves / (base * base))
      return {
        late: fields % 2 === 1,
        lastFinisher: legacy ? 0 : Math.floor(fields / 2) % base,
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
    const originalSize = Object.keys(tactic.moves).length
    const notes = { ...tactic.moves, ...tactic.additions }
    const names = Object.keys(notes)
    const skills = names.map(name => (name.includes(':') ? name : namespace + 'skill_' + name))
    const expected = originalSize + Object.keys(tactic.additions).length
    if (!expected || expected >= radix || new Set(skills).size !== expected)
      throw Error('Invalid guardian moves: ' + species)
    const { encode, decode } = planCodec(originalSize)
    const trait = tactic.trait && traits[tactic.trait]
    // Preserve old plan indices, but retire these moves from newly created encounters.
    const equipped = skills.filter((_, i) => !['pusha', 'hanfengcigu', 'fuhelichang'].includes(names[i]))
    const boss = {
      species,
      divisions: reactions[species].divisions,
      opening: () => [
        { baseId: guardian, stack: encode(start) },
        ...(trait ? [{ baseId: trait.id, stack: 1 }] : []),
        { baseId: guardianBreak, stack: 1 },
      ],
      fighter: (baseHp: number, level: number, chapter: number) => ({
        skills: [...equipped],
        ...(tactic.emblem && { emblem: tactic.emblem }),
        level: Math.min(level, 100),
        ...reactions[species].training(baseHp, level, chapter),
      }),
      plannedSkill(stack: number) {
        return skills[decode(stack).selected - 1]
      },
      status(stack: number) {
        const { late, selected, sample, cost } = decode(stack)
        const note = notes[names[selected - 1]]
        const text = typeof note === 'function' ? note(sample) : note
        const relative = tactic.observation ? ' · ' + tactic.observation(sample) : ''
        return {
          phase: late ? 2 : 1,
          total: 2,
          title: trait ? traitText(trait, late) : (tactic.battleTitle ?? tactic.warning),
          trait: trait && { id: trait.id, active: !trait.half || late },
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
  return trials.get(species)?.tactic.warning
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
      if (!plan.late && self.currentHp * 2 <= self.stat.maxHp) plan = { ...plan, late: true }
      const target = ctx.battle.getOpponent(self.owner).activePet
      const rage = self.owner.currentRage
      const available = options.options
        .filter(o => !options.disabledOptions.includes(o))
        .flatMap(o => (o.type === 'use-skill' ? [ctx.battle.getSkillByID(o.skill)] : []))
        .filter(skill => skill.rage <= rage)
      // Leave a new challenger an action before starting the paralysis combo.
      // Filter only the planner's candidates so the forecast and policy agree.
      const control = (id: string) => id === south + 'skill_dianchangli' || id === south + 'skill_cichangli'
      const spare = needsFirstMove(self, target) && available.some(s => !control(s.baseId))
      const weights: Record<string, number> =
        tactic.weights?.({
          turn: ctx.battle.currentTurn + 1,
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
        if (spare && control(candidate.baseId)) continue
        const name = names[skills.indexOf(candidate.baseId)]
        if (!name || (name === 'fuhelichang' && self.marks.some(m => m.baseId === field && m.isActive))) continue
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
          if (name === 'qinlingzhixi') score += weak && hurt >= self.stat.maxHp * 0.06 ? 92 : -85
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
              immune(target, 'exceptional') || shock ? -60 : boosted(target, 3) ? 130 : !fast ? 62 : danger ? 40 : 0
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
