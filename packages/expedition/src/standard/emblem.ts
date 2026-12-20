import type { ContentIndex } from '@arcadia-eternity/battle/engine'
import type { Reward } from '../rewards/catalog'
import type { Run } from '../run/state'

const partners = new Map([
  ['mark_emblem_pengyou', 'pet_maoguai'],
  ['mark_emblem_huoban', 'pet_dayanzai'],
])
export function canRecommend(emblem: string, run?: Run) {
  const partner = partners.get(emblem)
  return !partner || !!run?.team.some(m => m.species === partner && m.hp > 0)
}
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
          .emblem.filter(k => k !== m.emblem && canRecommend(k, run))
          .map(k => m.id + '/' + k),
      ),
    apply(c, target) {
      if (!accepts(c.run, target) || !canRecommend(target.substring(target.indexOf('/') + 1), c.run))
        throw Error('Incompatible emblem')
      const [key, ...parts] = target.split('/')
      const team = c.run.team.map(m => {
        if (m.id !== key) return m
        const equipped = { ...m, emblem: parts.join('/') }
        delete equipped.blessing
        return equipped
      })
      return { ...c, run: { ...c.run, team } }
    },
  }
}
