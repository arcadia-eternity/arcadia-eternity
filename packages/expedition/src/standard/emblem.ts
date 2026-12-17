import type { ContentIndex } from '@arcadia-eternity/battle/engine'
import type { Reward } from '../rewards/catalog'
import type { Run } from '../run/state'

export function emblemReward(index: ContentIndex): Reward {
  function accepts(run: Run, target: string) {
    return run.team.some(m => index.getSpecies(m.species).emblem.some(key => target === m.id + '/' + key))
  }
  return {
    id: 'emblem',
    category: 'emblem',
    title: '纹章',
    rarity: 'rare',
    detail: '仅本局生效',
    bind: { mode: 'single', group: t => 'emblem/' + t.split('/')[0], accepts },
    targets: run =>
      run.team.flatMap(m =>
        index
          .getSpecies(m.species)
          .emblem.filter(k => k !== m.emblem)
          .map(k => m.id + '/' + k),
      ),
    apply(c, target) {
      if (!accepts(c.run, target)) throw Error('Incompatible emblem')
      const [key, ...parts] = target.split('/')
      const team = c.run.team.map(m => (m.id === key ? { ...m, emblem: parts.join('/') } : m))
      return { ...c, run: { ...c.run, team } }
    },
  }
}
