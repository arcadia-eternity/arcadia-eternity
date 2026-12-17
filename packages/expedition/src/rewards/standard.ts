import { expeditionRelics } from './relics'
import { StatType, trainingLimits } from '@arcadia-eternity/const'
import { capsuleSupply, addCapsules } from '../run/capture'
import { capsule, type Journey, type Member } from '../run/state'
import { registerRewards, type Rarity, type Reward, type Economy } from './catalog'

function modify(c: Journey, key: string, change: (m: Member) => Member): Journey {
  return { ...c, run: { ...c.run, team: c.run.team.map(m => (m.id === key ? change(m) : m)) } }
}
function medicine(id: string, rarity: Rarity, supplyPrice: number, amount: number, revive = false): Reward {
  return {
    id,
    category: 'medicine',
    rarity,
    supplyPrice,
    targets: r => r.team.filter(m => (revive ? m.hp === 0 : m.hp > 0 && m.hp < 1)).map(m => m.id),
    apply: (c, target) => modify(c, target, m => ({ ...m, hp: Math.min(1, m.hp + amount) })),
  }
}
function effort(amount: number, rarity: Rarity): Reward {
  return {
    id: 'training.' + amount,
    category: 'training',
    rarity,
    targets: r =>
      r.team.flatMap(m =>
        Object.values(m.evs).reduce((s, x) => s + x, 0) >= trainingLimits.effortTotal
          ? []
          : Object.values(StatType)
              .filter(stat => m.evs[stat] < trainingLimits.effort)
              .map(stat => m.id + '/' + stat),
      ),
    apply: (c, target, b) => {
      const [key, field] = target.split('/')
      const stat = field as StatType
      return modify(c, key, m => {
        const space = trainingLimits.effortTotal - Object.values(m.evs).reduce((s, x) => s + x, 0)
        return {
          ...m,
          evs: {
            ...m.evs,
            [stat]: Math.min(trainingLimits.effort, m.evs[stat] + Math.min(amount + b.effortBonus, space)),
          },
        }
      })
    },
  }
}
const tiers = ['common', 'rare', 'epic', 'legendary', 'mythic'] as const
export const standardEconomy: Economy = {
  revision: 'standard-1',
  initial: 300,
  preservePick: facts => facts.some(row => row.direct.includes('skill_shengcai')),
  base: wins => 100 + 10 * (wins - 1),
  weights: {
    training: 15,
    relic: 12,
    medicine: 12,
    money: 8,
    gem: 35,
    ...Object.fromEntries(capsule.options.map(k => ['capsule.' + k, capsuleSupply[k].weight])),
  },
  tiers: {
    common: { weight: 120, price: 2 },
    rare: { weight: 54, price: 4 },
    epic: { weight: 20, price: 7 },
    legendary: { weight: 5, price: 12 },
    mythic: { weight: 1, price: 20 },
  },
  items: [
    medicine('potion', 'common', 2, 0.3),
    medicine('potion.large', 'rare', 4, 0.75),
    medicine('potion.full', 'epic', 5, 1),
    {
      id: 'potion.rage',
      category: 'medicine',
      rarity: 'rare',
      supplyPrice: 2,
      targets: r => (r.nextRage ? [] : ['party']),
      apply: c => ({ ...c, run: { ...c.run, nextRage: 30 } }),
    },
    medicine('revive', 'rare', 5, 0.5, true),
    medicine('revive.full', 'epic', 8, 1, true),
    effort(10, 'common'),
    effort(15, 'rare'),
    effort(40, 'epic'),
    {
      id: 'training.level',
      category: 'training',
      rarity: 'common',
      targets: r => r.team.filter(m => m.level < trainingLimits.level).map(m => m.id),
      apply: (c, target, b) =>
        modify(c, target, m => ({ ...m, level: Math.min(trainingLimits.level, m.level + 1 + b.levelBonus) })),
    },
    ...capsule.options.map((key, i): Reward => ({
      id: 'capsule.' + key,
      category: 'capsule.' + key,
      rarity: tiers[i],
      freeOnly: true,
      targets: r => (r.capsules[key] < 99 ? ['party'] : []),
      apply: c => addCapsules(c, key),
    })),
    ...([3, 8] as const).map((n): Reward => ({
      id: 'purse.' + n,
      category: 'money',
      rarity: n === 3 ? 'rare' : 'epic',
      freeOnly: true,
      targets: r => (r.wins < 59 ? ['party'] : []),
      apply: (c, _t, b) => ({
        ...c,
        run: {
          ...c.run,
          coins: c.run.coins + Math.floor((standardEconomy.base(c.run.wins) * n * (100 + b.incomePercent)) / 100),
        },
      }),
    })),
  ],
  relics: [
    ...expeditionRelics,
    {
      id: 'treasure-bowl',
      rarity: 'rare',
      limit: 5,
      milestones: [20],
      overflowIncome: 3,
      contribute: (b, n) => {
        b.incomePercent += 20 * n
      },
    },
    {
      id: 'hourglass',
      rarity: 'legendary',
      limit: 1,
      fixedOnly: true,
      milestones: [40],
      overflowIncome: 3,
      contribute: b => {
        b.lockQuality = true
      },
    },
    {
      id: 'gold-capsule',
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
      rarity: 'epic',
      limit: 3,
      contribute: (b, n) => {
        b.discountPercent += 15 * n
      },
    },
    {
      id: 'lucky-coin',
      rarity: 'rare',
      limit: 3,
      contribute: (b, n) => {
        b.refundPercent += 20 * n
      },
    },
    {
      id: 'incubator',
      rarity: 'epic',
      limit: 2,
      contribute: (b, n) => {
        b.incubation += n
      },
    },
    {
      id: 'advanced-catcher',
      rarity: 'rare',
      limit: 3,
      contribute: (b, n) => {
        b.capturePoints += 10 * n
      },
    },
  ],
}
export const standardRewards = registerRewards(standardEconomy)
