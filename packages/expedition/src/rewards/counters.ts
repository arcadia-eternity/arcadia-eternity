import { GameRng } from '@arcadia-eternity/battle/engine'
import type { Run } from '../run/state'
import { identity } from '../run/party'
import type { Reward } from './catalog'
import { breaks } from '../world/registry'
import { chapterFor } from '../world/schedule'

export const counters = {
  gem: { title: '宝石柜', size: 5, accepts: (d: Reward) => d.category === 'gem' },
  emblem: { title: '纹章柜', size: 6, accepts: (d: Reward) => d.category === 'emblem' },
  relic: { title: '古物柜', size: 3, accepts: (d: Reward) => d.category === 'relic' && d.rarity !== 'common' },
  training: {
    title: '培养柜',
    size: 4,
    accepts: (d: Reward) =>
      d.category === 'effort' ||
      d.category === 'chip' ||
      d.category === 'nature' ||
      d.category === 'training' ||
      (d.category === 'experience' && d.id !== 'training.level'),
  },
}
export type Counter = keyof typeof counters
export function visitingMerchant(r: Run) {
  if (!r.path || r.wins > 56 || !r.wins) return false
  const chapter = chapterFor(r.wins - 1)
  const slot = new GameRng(identity(r.seed, 'merchant', chapter, r.path[chapter]))
  if (r.wins !== slot.nextInt(breaks[chapter] + 1, breaks[chapter + 1] - 1)) return false
  const rng = new GameRng(identity(r.seed, 'merchant-chapters'))
  const chapters = Array.from({ length: breaks.length - 1 }, (_, i) => i)
  return rng.shuffle(chapters).slice(0, 3).includes(chapter)
}

const statNames: Record<string, string> = {
  hp: '体力',
  atk: '物攻',
  def: '物防',
  spa: '特攻',
  spd: '特防',
  spe: '速度',
}

function natureDetail(multipliers: Readonly<Record<string, number>>) {
  const changes = Object.entries(statNames)
    .map(([stat, name]) => ({ name, percent: Math.round(((multipliers[stat] ?? 1) - 1) * 10000) / 100 }))
    .filter(({ percent }) => percent !== 0)
    .sort((a, b) => b.percent - a.percent)
    .map(({ name, percent }) => name + (percent > 0 ? ' +' : ' ') + percent + '%')
  return changes.join('、') || '性格无属性加减'
}

export function specialtyItems(
  natures: readonly { id: string; multipliers: Readonly<Record<string, number>> }[],
  emblem: Reward,
): Reward[] {
  // All six members may purchase an emblem, still limited to one offer per member.
  const duplicates = Array.from({ length: 5 }, (_, i) => ({ ...emblem, id: 'emblem.' + (i + 2), counterOnly: true }))
  const medicines = natures.map(({ id: nature, multipliers }): Reward => ({
    id: 'nature.' + nature,
    nature,
    category: 'nature',
    title: '性格药剂',
    detail: natureDetail(multipliers),
    rarity: Object.values(multipliers).filter(value => value > 1).length >= 2 ? 'legendary' : 'rare',
    counterOnly: Object.values(multipliers).every(value => value === 1),
    targets: r => r.team.filter(m => m.nature !== nature).map(m => m.id),
    apply: (c, key, _benefits, content) => {
      const member = c.run.team.find(m => m.id === key)
      const family = member && content?.forSpecies(member.species)?.id
      if (!family || !c.profile.collection[family]) throw Error('Missing nature medicine family')
      const entry = c.profile.collection[family]
      const profile = entry.natures.includes(nature)
        ? c.profile
        : {
            ...c.profile,
            collection: { ...c.profile.collection, [family]: { ...entry, natures: [...entry.natures, nature] } },
          }
      return { ...c, profile, run: { ...c.run, team: c.run.team.map(m => (m.id === key ? { ...m, nature } : m)) } }
    },
  }))
  return [...duplicates, ...medicines]
}
