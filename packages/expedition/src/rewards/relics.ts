import type { Relic } from './catalog'

const growth: Relic[] = [
  {
    id: 'effort-amplifier',
    label: '学习力增幅器 · 精片与精元 +10',
    rarity: 'common',
    limit: 5,
    contribute: (b, n) => {
      b.effortBonus += 10 * n
    },
  },
  {
    id: 'experience-amplifier',
    label: '经验放大器 · 经验芯片 +1 级',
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
const travel: Relic[] = [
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
    label: '资质扫描仪 · 显示野生资质',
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
    label: '归巢铃 · 跨区复活一位队员至 30%',
    rarity: 'epic',
    limit: 2,
    available: r => r.wins < 56,
    contribute: (b, n) => {
      b.revivals += n
    },
  },
]
const teamwork: Relic[] = [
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
const trade: Relic[] = [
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
    label: '招财铃 · 击败对手后胜利额外获得 ¼ 基础收入',
    rarity: 'common',
    limit: 3,
    available: r => r.wins < 59,
    contribute: (b, n) => {
      b.defeatIncome += 0.25 * n
    },
  },
]
export const expeditionRelics: readonly Relic[] = [...growth, ...travel, ...teamwork, ...trade]
