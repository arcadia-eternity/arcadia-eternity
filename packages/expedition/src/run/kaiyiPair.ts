import type { Member, Run } from './state'

export const kaiyiTrial = 'thunder-fire'
export const kaiyiOpponents = [
  'pet_bulutuo',
  'pet_akanasi',
  'pet_huokenuer',
  'pet_shahuangniao',
  'pet_kaniya',
  'pet_feiyasi',
]

export function kaiyiPair(team: readonly Member[], ids?: readonly string[]): [Member, Member] | undefined {
  const pair = ids ? team.filter(m => ids.includes(m.id)) : team.filter(m => m.hp > 0)
  const thunder = pair.find(m => m.species === 'pet_leiyi')
  const fire = pair.find(m => m.species === 'pet_kaisa')
  if (!thunder || !fire) return
  return pair.indexOf(thunder) < pair.indexOf(fire) ? [thunder, fire] : [fire, thunder]
}

export function activePair(run: Pick<Run, 'team' | 'kaiyi'>) {
  if (!run.kaiyi?.active) return
  const pair = kaiyiPair(run.team, run.kaiyi.members)
  return pair?.every(m => m.hp > 0) ? pair : undefined
}
