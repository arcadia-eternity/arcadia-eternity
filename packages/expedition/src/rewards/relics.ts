import { breaks } from '../world/registry'
import type { Relic } from './catalog'

type NamedRelic = Relic & { label: string }

const growth: NamedRelic[] = [
  {
    id: 'medical-amp',
    label: '医疗增幅器 · 招式与药剂治疗 +20%',
    rarity: 'rare',
    limit: 3,
    contribute: (b, n) => {
      b.healPercent += n * 20
    },
  },
  {
    id: 'flywheel',
    label: '飞旋阵芯片 · 常规换场怒气损失 -50%',
    rarity: 'epic',
    limit: 2,
    contribute: (b, n) => {
      b.switchRefund += n * 50
    },
  },
  {
    id: 'barrier',
    label: '能量屏障 · 获得的护盾 +25%',
    rarity: 'common',
    limit: 3,
    contribute: (b, n) => {
      b.shieldPercent += n * 25
    },
  },
  {
    id: 'bare-ring',
    label: '素环 · 未戴纹章体力上限 +15%',
    rarity: 'common',
    limit: 2,
    contribute: (b, n) => {
      b.bareHp += n * 15
    },
  },
  {
    id: 'emblem-hammer',
    label: '铸纹锤 · 戴纹章体力上限 +15%',
    rarity: 'common',
    limit: 2,
    contribute: (b, n) => {
      b.emblemHp += n * 15
    },
  },
  {
    id: 'stardust',
    label: '星星碎片 · 原生有利效果触发率 +5%',
    rarity: 'epic',
    limit: 4,
    contribute: (b, n) => {
      b.starChance += n * 5
    },
  },
  {
    id: 'memory-spores',
    label: '记忆孢子 · 每个回忆蘑菇可多回忆一招',
    rarity: 'rare',
    limit: 2,
    contribute: (b, n) => {
      b.extraRecall += n * 1
    },
  },
  {
    id: 'duplicator',
    label: '魔能精炼器 · 奖励和商店刷新时，宝石升一档的概率每层 +30%，最高升至神话',
    rarity: 'legendary',
    limit: 3,
    contribute: (b, n) => {
      b.gemRefinePercent += 30 * n
    },
  },
  {
    id: 'effort-amplifier',
    label: '学习力增幅器 · 学习力果实 +50%',
    rarity: 'common',
    limit: 5,
    contribute: (b, n) => {
      b.effortPercent += 50 * n
    },
  },
  {
    id: 'experience-share',
    favored: run => run.wins <= breaks[2] && !run.relics['experience-share'],
    label: '学习装置 · 每层将 10% 战斗经验从参战平分转为全队共享',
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
    label: '纹章感应器 · 纹章石权重 +50%',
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
    label: '星图 · 展开相邻航线',
    rarity: 'rare',
    limit: 1,
    available: r => r.wins <= 30,
    contribute: b => {
      b.mapRoutes = true
    },
  },
  {
    id: 'scanner',
    label: '资质扫描仪 · 显示敌方阵容和野生资质',
    rarity: 'rare',
    limit: 1,
    available: r => r.wins < 55,
    contribute: b => {
      b.scan = true
    },
  },
  {
    id: 'potential',
    label: '潜能探测器 · 野生隐技概率 +50%',
    rarity: 'epic',
    limit: 4,
    available: r => r.wins < 55,
    contribute: (b, n) => {
      b.hiddenChance += 0.5 * n
    },
  },
  {
    id: 'homebell',
    label: '归巢铃 · 每区过半时复活一位倒下的队员，恢复 30% 体力',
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
    id: 'dew',
    label: '晨露 · 未参战队员战后恢复 5%',
    rarity: 'rare',
    limit: 3,
    contribute: (b, n) => {
      b.restPercent += 5 * n
    },
  },
  {
    id: 'baton',
    label: '接力棒 · 更换首发开场怒气 +25',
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
    label: '扩展货架 · 下次进店起随机商品 +1',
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
    label: '招财铃 · 击败对手后胜利额外获得 ¼ 基础收入',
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
    label: '聚宝盆 · 收入 +20%',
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
    id: 'hourglass',
    label: '时沙之瓶 · 付费重抽免费奖励与未购货架商品并保留原品质。若在沙爪提前获得，每区首次普通重抽免费',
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
    label: '黄金胶囊 · 奖励候选 +1',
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
    label: '会员卡 · 折扣 15%',
    rarity: 'epic',
    limit: 3,
    contribute: (b, n) => {
      b.discountPercent += 15 * n
    },
  },
  {
    id: 'lucky-coin',
    label: '幸运币 · 重抽返还率 +20%',
    rarity: 'rare',
    limit: 3,
    contribute: (b, n) => {
      b.refundPercent += 20 * n
    },
  },
  {
    id: 'incubator',
    label: '孵化器 · 孵化进度 +1',
    rarity: 'epic',
    limit: 2,
    contribute: (b, n) => {
      b.incubation += n
    },
  },
  {
    id: 'advanced-catcher',
    label: '捕捉器 · 捕捉率 +10%',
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
      b.extraPick = true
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
    label: '破晓之羽 · 每只精灵每战首次攻击招式先制 +1',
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
    label: '无限星环 · 所有招式怒耗降低 25%，向上取整',
    rarity: 'mythic',
    limit: 1,
    contribute: b => {
      b.rageDiscount = true
    },
  },
  {
    id: 'prism',
    label: '万象棱镜 · 获得招式宝石时有 35% 概率为另一只适配精灵的随机适配招式镶嵌同款宝石',
    rarity: 'mythic',
    limit: 1,
    contribute: b => {
      b.prism = true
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
