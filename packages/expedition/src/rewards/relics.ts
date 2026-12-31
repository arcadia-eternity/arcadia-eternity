import { hourglass } from '../modifiers/definitions'
import type { Member } from '../run/state'
import { standardRoster } from '../standard/roster'
import { breaks } from '../world/registry'
import type { Relic } from './catalog'

type NamedRelic = Relic & { label: string }

const yiteFamily = new Set(standardRoster.yite)
function yiteCount(team: readonly Member[]) {
  return team.filter(member => yiteFamily.has(member.species)).length
}

const growth: NamedRelic[] = [
  {
    id: 'medical-amp',
    label: '医疗增幅器 · 招式自疗和体力药剂的回复量 +20%',
    rarity: 'rare',
    limit: 3,
    contribute: (b, n) => {
      b.healPercent += n * 20
    },
  },
  {
    id: 'flywheel',
    label: '飞旋阵芯片 · 主动换宠时怒气损失减少 50%',
    rarity: 'epic',
    limit: 2,
    contribute: (b, n) => {
      b.switchRefund += n * 50
    },
  },
  {
    id: 'barrier',
    label: '能量屏障 · 获得的护盾值 +25%',
    rarity: 'common',
    limit: 3,
    contribute: (b, n) => {
      b.shieldPercent += n * 25
    },
  },
  {
    id: 'bare-ring',
    label: '素环 · 全队体力上限 +8 点',
    rarity: 'common',
    limit: 2,
    contribute: (b, n) => {
      b.flatHp += n * 8
    },
  },
  {
    id: 'emblem-hammer',
    label: '铸纹锤 · 已装备纹章的队员体力上限 +15%',
    rarity: 'common',
    limit: 2,
    contribute: (b, n) => {
      b.emblemHp += n * 15
    },
  },
  {
    id: 'stardust',
    label: '星星碎片 · 全队招式自带的强化、弱化和部分异常效果触发率 +5 个百分点',
    rarity: 'epic',
    limit: 4,
    contribute: (b, n) => {
      b.starChance += n * 5
    },
  },
  {
    id: 'memory-spores',
    label: '记忆孢子 · 战后奖励或商店的回忆蘑菇可让同一只精灵多回忆一招',
    rarity: 'rare',
    limit: 2,
    contribute: (b, n) => {
      b.extraRecall += n * 1
    },
  },
  {
    id: 'duplicator',
    label: '魔能精炼器 · 奖励和商店抽到宝石时，改抽高一档同类宝石的概率每层 +30 个百分点',
    rarity: 'legendary',
    limit: 3,
    contribute: (b, n) => {
      b.gemRefinePercent += 30 * n
    },
  },
  {
    id: 'effort-amplifier',
    label: '学习力增幅器 · 使用学习力果实获得的学习力 +50%',
    rarity: 'common',
    limit: 5,
    contribute: (b, n) => {
      b.effortPercent += 50 * n
    },
  },
  {
    id: 'experience-share',
    variantWeight: run => (run.wins <= breaks[2] && !run.modifiers.relics['experience-share'] ? 2 : 1),
    label: '学习装置 · 全队共享的战斗经验占比 +10 个百分点，参战队员平分的份额相应减少',
    rarity: 'rare',
    limit: 2,
    contribute: (b, n) => {
      b.sharePoints += 10 * n
    },
  },
  {
    id: 'experience-charm',
    label: '经验护符 · 全队战斗经验 +10%',
    rarity: 'rare',
    limit: 3,
    contribute: (b, n) => {
      b.experiencePercent += 10 * n
    },
  },
  {
    id: 'experience-amplifier',
    label: '经验放大器 · 升级果额外提升 1 级',
    rarity: 'rare',
    limit: 3,
    contribute: (b, n) => {
      b.levelBonus += n
    },
  },
  {
    id: 'emblem-sensor',
    label: '纹章感应器 · 奖励和商店中纹章的抽取权重 +50%',
    rarity: 'common',
    limit: 2,
    contribute: (b, n) => {
      b.emblemWeight += 0.5 * n
    },
  },
]
const travel: NamedRelic[] = [
  {
    id: 'radar',
    label: '遗迹雷达 · 稀有事件权重 +25%',
    rarity: 'rare',
    limit: 3,
    available: r => r.wins < 53,
    contribute: (b, n) => {
      b.discovery += 25 * n
    },
  },
  {
    id: 'atlas',
    label: '星图 · 开放所有可达的相邻航线',
    rarity: 'rare',
    limit: 1,
    available: r => r.wins <= 30,
    contribute: b => {
      b.mapRoutes = true
    },
  },
  {
    id: 'scanner',
    label: '资质扫描仪 · 显示敌方阵容和野生精灵资质，标出超过收藏最高值的属性',
    rarity: 'rare',
    limit: 1,
    available: r => r.wins < 55,
    contribute: b => {
      b.scan = true
    },
  },
  {
    id: 'potential',
    label: '潜能探测器 · 野生精灵携带普通隐技的概率每层增加基础值的 50%',
    rarity: 'epic',
    limit: 4,
    available: r => r.wins < 55,
    contribute: (b, n) => {
      b.hiddenChance += 0.5 * n
    },
  },
  {
    id: 'homebell',
    label: '归巢铃 · 每区过半时，按队伍顺序每层复活一名倒下的队员，恢复 30% 最大体力',
    rarity: 'epic',
    limit: 2,
    available: r => r.wins < 52,
    contribute: (b, n) => {
      b.revivals += n
    },
  },
]
const teamwork: NamedRelic[] = [
  {
    id: 'yite-king-badge',
    label: '伊特王徽章 · 队内至少有 3 只伊特家族成员时，每场战斗开始时首发精灵获得伊特领域',
    rarity: 'epic',
    limit: 1,
    available: run => yiteCount(run.team) >= 2,
    variantWeight: run => yiteCount(run.team),
    contribute: (b, _, team) => {
      if (yiteCount(team) >= 3) b.leadMarks.push({ baseId: 'mark_yitelingyu' })
    },
  },
  {
    id: 'dew',
    label: '晨露 · 战后，未参战的存活队员恢复 5% 最大体力',
    rarity: 'rare',
    limit: 3,
    contribute: (b, n) => {
      b.restPercent += 5 * n
    },
  },
  {
    id: 'baton',
    label: '接力棒 · 首发与上一战不同时，开场怒气 +25',
    rarity: 'common',
    limit: 2,
    contribute: (b, n) => {
      b.relayRage += 25 * n
    },
  },
  {
    id: 'battery',
    label: '怒气电池 · 开场怒气 +15',
    rarity: 'rare',
    limit: 3,
    contribute: (b, n) => {
      b.openingRage += 15 * n
    },
  },
]
const trade: NamedRelic[] = [
  {
    id: 'extension',
    label: '扩展货架 · 从下次战后补给起，随机商品 +1',
    rarity: 'epic',
    limit: 2,
    available: r => r.wins < 59,
    contribute: (b, n) => {
      b.shelfSlots += n
    },
  },
  {
    id: 'coin-bell',
    earnings: (_, bounty) => bounty > 0,
    label: '招财铃 · 本战击败过敌方精灵，获胜时额外获得 25% 基础收入',
    rarity: 'common',
    limit: 3,
    available: r => r.wins < 59,
    contribute: (b, n) => {
      b.defeatIncome += 0.25 * n
    },
  },
]
export const hourglassOverflow = 3

const commerce: NamedRelic[] = [
  {
    id: 'treasure-bowl',
    earnings: (pay, bounty) => pay + bounty > 0,
    label: '聚宝盆 · 战斗结算和赛尔豆袋的收入 +20%',
    rarity: 'rare',
    limit: 5,
    milestones: [20],
    overflowIncome: 3,
    contribute: (b, n) => {
      b.incomePercent += 20 * n
    },
  },
  {
    id: 'pollen-mark',
    label: '花粉记号 · 每场战斗首次主动换宠时，换入的精灵恢复 15% 最大体力',
    rarity: 'legendary',
    limit: 1,
    fixedOnly: true,
    contribute: b => {
      b.firstSwitchHeal = 15
    },
  },
  {
    id: hourglass.id,
    label: '时沙之瓶 · 可付费按原品质重抽免费奖励和未购的随机商品。在沙爪提前获得时，每区首次普通重抽免费',
    rarity: 'legendary',
    limit: 1,
    fixedOnly: true,
    milestones: [40],
    overflowIncome: hourglassOverflow,
    contribute: b => {
      b.lockQuality = true
    },
  },
  {
    id: 'gold-capsule',
    label: '黄金胶囊 · 战后免费奖励的候选数量 +1',
    rarity: 'rare',
    limit: 2,
    fixedOnly: true,
    milestones: [10, 30],
    contribute: (b, n) => {
      b.freeSlots += n
    },
  },
  {
    id: 'guild-card',
    label: '会员卡 · 商店商品价格降低 15%',
    rarity: 'epic',
    limit: 3,
    contribute: (b, n) => {
      b.discountPercent += 15 * n
    },
  },
  {
    id: 'lucky-coin',
    label: '幸运币 · 付费重抽时，全额退款概率每层 +20 个百分点，重抽次数照计',
    rarity: 'rare',
    limit: 3,
    contribute: (b, n) => {
      b.refundPercent += 20 * n
    },
  },
  {
    id: 'incubator',
    label: '孵化器 · 每胜一场，孵化进度额外 +1',
    rarity: 'epic',
    limit: 2,
    contribute: (b, n) => {
      b.incubation += n
    },
  },
  {
    id: 'advanced-catcher',
    label: '捕捉器 · 基础捕捉率 +10 个百分点，最高 100%',
    rarity: 'rare',
    limit: 3,
    contribute: (b, n) => {
      b.capturePoints += 10 * n
    },
  },
]
const treasures: NamedRelic[] = [
  {
    id: 'resonance-crystal',
    label: '共鸣水晶 · 每战首次主动换宠时，换入的精灵继承换出精灵的能力强化',
    rarity: 'legendary',
    limit: 1,
    contribute: b => {
      b.relayStages = true
    },
  },
  {
    id: 'star-circuit',
    label: '星能回路 · 每只精灵每战首次使用属性技能时返还全部怒耗',
    rarity: 'legendary',
    limit: 1,
    contribute: b => {
      b.statusRefund = true
    },
  },
  {
    id: 'greedy-chest',
    label: '贪婪宝箱 · 领取战后奖励时有 25% 概率从剩余奖励中再选一件',
    rarity: 'legendary',
    limit: 1,
    contribute: b => {
      b.extraPickChance = 25
    },
  },
  {
    id: 'undying-flame',
    label: '不灭薪火 · 每战己方首次有精灵倒下时，其余存活队员恢复 30% 最大体力',
    rarity: 'legendary',
    limit: 1,
    contribute: b => {
      b.lastFlame = true
    },
  },
  {
    id: 'dawn-feather',
    label: '破晓之羽 · 每只精灵每战首次主动使用攻击招式时，先制 +1',
    rarity: 'legendary',
    limit: 1,
    contribute: b => {
      b.firstPriority = true
    },
  },
  {
    id: 'war-furnace',
    label: '战意熔炉 · 击败对方精灵后恢复 25 点怒气和自身 15% 最大体力',
    rarity: 'legendary',
    limit: 1,
    contribute: b => {
      b.knockout = true
    },
  },
  {
    id: 'eternal-heart',
    label: '忏悔魔芯 · 每战己方首只倒下的精灵立即以 50% 最大体力复活',
    rarity: 'mythic',
    limit: 1,
    contribute: b => {
      b.revive = true
    },
  },
  {
    id: 'infinite-ring',
    label: '无限星环 · 所有招式怒耗降至原来的 75%，向上取整',
    rarity: 'mythic',
    limit: 1,
    contribute: b => {
      b.rageDiscount = true
    },
  },
  {
    id: 'prism',
    label: '万象棱镜 · 镶嵌招式宝石时，有 35% 概率复制给另一名队员，随机镶嵌到适用招式上',
    rarity: 'mythic',
    limit: 1,
    contribute: b => {
      b.prismChance = 35
    },
  },
  {
    id: 'genesis-seed',
    label: '创世之种 · 每只精灵每战首次登场时随机两项不同能力各提升 1 级',
    rarity: 'mythic',
    limit: 1,
    contribute: b => {
      b.genesis = true
    },
  },
]
export const expeditionRelics: readonly NamedRelic[] = [
  ...treasures,
  ...growth,
  ...travel,
  ...teamwork,
  ...trade,
  ...commerce,
]
