import { GameRng } from '@arcadia-eternity/battle/engine'
import { identity } from '../run/party'
import { expeditionRelics } from './relics'
import { StatType, trainingLimits, trainingStat } from '@arcadia-eternity/const'
import { capsuleSupply, addCapsules } from '../run/capture'
import { capsule, type Journey, type Member } from '../run/state'
import { registerRewards, type Rarity, type Reward, type Economy } from './catalog'

function modify(c: Journey, key: string, change: (m: Member) => Member): Journey {
  return { ...c, run: { ...c.run, team: c.run.team.map(m => (m.id === key ? change(m) : m)) } }
}
function medicine(
  id: string,
  title: string,
  rarity: Rarity,
  supplyPrice: number,
  amount: number,
  revive = false,
): Reward {
  return {
    id,
    title,
    detail: revive ? '复活并恢复 ' + amount * 100 + '% 体力' : '恢复 ' + amount + ' 点体力',
    category: 'medicine',
    drawPool: revive ? 'revive' : undefined,
    rarity,
    supplyPrice,
    targets: r => r.team.filter(m => (revive ? m.hp === 0 : m.hp > 0 && m.hp < 1)).map(m => m.id),
    apply: (c, target, b, content) =>
      modify(c, target, m => {
        if (revive) return { ...m, hp: amount }
        if (!content) throw new Error('Missing expedition content for a fixed-HP medicine')
        const species = content.index.getSpecies(m.species)
        const nature = content.index.getNature(m.nature)
        const maxHp = trainingStat('hp', species.baseStats.hp, m.level, m.ivs.hp, m.evs.hp, nature.multipliers.hp)
        const heal = Math.round(amount * (1 + b.healPercent / 100))
        return { ...m, hp: Math.min(1, m.hp + heal / maxHp) }
      }),
  }
}
// Keep the original reward IDs stable for saved offers.
function effort(id: string, amount: number, title: string, rarity: Rarity): Reward {
  return {
    id,
    title,
    detail: amount === trainingLimits.effort ? '补满单项学习力（受总上限限制）' : '学习力 +' + amount,
    category: 'effort',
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
        const gain = Math.floor((amount * (100 + b.effortPercent)) / 100)
        const space = trainingLimits.effortTotal - Object.values(m.evs).reduce((s, x) => s + x, 0)
        return {
          ...m,
          evs: {
            ...m.evs,
            [stat]: Math.min(trainingLimits.effort, m.evs[stat] + Math.min(gain, space)),
          },
        }
      })
    },
  }
}
function aptitude(key: string, title: string, rarity: Rarity, floor?: number): Reward {
  const fruitId = 'training.iv.' + key
  return {
    id: fruitId,
    ivFloor: floor,
    title: title + '资质果实',
    detail: floor ? '单项资质随机提升至 ' + floor + '～31，永久保留较高值' : '单项资质永久 +1',
    category: 'training',
    rarity,
    targets: r =>
      r.team.flatMap(m =>
        Object.values(StatType)
          .filter(stat => m.ivs[stat] < 31)
          .map(stat => m.id + '/' + stat),
      ),
    apply: (c, target, _, content) => {
      if (!content) throw new Error('Missing expedition content for aptitude fruit')
      const [id, field, extra] = target.split('/')
      const member = c.run.team.find(m => m.id === id)
      const stat = Object.values(StatType).find(value => value === field)
      if (!member || !stat || extra !== undefined || member.ivs[stat] >= 31)
        throw new Error('Invalid aptitude fruit target')
      const current = member.ivs[stat]
      const { seed, wins, phase } = c.run
      const sequence = phase.kind === 'reward' ? phase.sequence : 0
      const value = floor
        ? new GameRng(identity(seed, wins, sequence, fruitId, target, current)).nextInt(
            Math.max(floor, current + 1),
            31,
          )
        : current + 1
      const next = modify(c, id, m => ({ ...m, ivs: { ...m.ivs, [stat]: value } }))
      const family = content.forSpecies(member.species)
      const { collection } = c.profile
      if (!family || !collection[family.id]) return next
      const record = collection[family.id]
      const previous = record.best[stat]
      const best = { ...record.best, [stat]: floor ? Math.max(previous, value) : Math.min(31, previous + 1) }
      return {
        ...next,
        profile: {
          ...c.profile,
          collection: { ...collection, [family.id]: { ...record, best } },
        },
      }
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
    effort: 3,
    relic: 12,
    medicine: 12,
    money: 8,
    gem: 4,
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
    medicine('potion', '初级体力药剂', 'common', 2, 20),
    medicine('potion.large', '高级体力药剂', 'rare', 4, 100),
    medicine('potion.full', '超级体力药剂', 'epic', 5, 300),
    {
      id: 'potion.rage',
      title: '高级怒气药剂',
      detail: '下一战开场怒气 +30',
      category: 'medicine',
      rarity: 'rare',
      supplyPrice: 2,
      targets: r => (r.nextRage ? [] : ['party']),
      apply: c => ({ ...c, run: { ...c.run, nextRage: 30 } }),
    },
    medicine('revive', '初级复活药水', 'rare', 5, 0.5, true),
    medicine('revive.full', '高级复活药水', 'epic', 8, 1, true),
    aptitude('basic', '初级', 'common', 20),
    aptitude('medium', '中级', 'rare', 25),
    aptitude('high', '高级', 'epic', 30),
    aptitude('supreme', '至尊', 'legendary'),
    effort('training.10', 60, '初级学习力果实', 'common'),
    effort('training.15', 100, '中级学习力果实', 'rare'),
    effort('training.40', 160, '高级学习力果实', 'epic'),
    effort('training.255', trainingLimits.effort, '至尊学习力果实', 'legendary'),
    {
      id: 'training.level',
      title: '升级果',
      detail: '等级 +1',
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
  relics: expeditionRelics,
}
export const standardRewards = registerRewards(standardEconomy)
