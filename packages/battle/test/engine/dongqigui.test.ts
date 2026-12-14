import { expect, it, vi } from 'vitest'
import { petBattle } from './original-pet-battle'

function hasMark(player: ReturnType<typeof petBattle>['owner'], id: string) {
  return player.activePet.marks.some(mark => mark.baseId === id && mark.isActive)
}

it.each(['skill_dongqishenjie', 'skill_wuxianbingjie'])('%s freezes at 10%% without frost aura', skill => {
  for (const roll of [0.099, 0.1]) {
    const { battle, opponent, use } = petBattle('pet_hanbinggui', ['skill_ningjudongqi', skill])
    use('skill_ningjudongqi')
    vi.spyOn(battle, 'random').mockReturnValue(roll)
    use(skill)
    expect(hasMark(opponent, 'mark_bingdong')).toBe(roll < 0.1)
    expect(hasMark(opponent, 'mark_dongshang')).toBe(false)
  }
})

it.each([0.699, 0.7])('consumes only the user’s frost aura on hit for a 70%% freeze at %s', roll => {
  const { battle, owner, opponent, use } = petBattle(
    'pet_hanbinggui',
    ['skill_dongqifuti', 'skill_dongqishenjie'],
    undefined,
    undefined,
    [],
    [{ species: 'pet_hanbinggui', skills: ['skill_dongqifuti'] }],
  )
  use('skill_dongqifuti')
  use('skill_dongqifuti', opponent)
  use('skill_dongqishenjie', owner, false)
  expect(hasMark(owner, 'mark_dongqifuti')).toBe(true)
  vi.spyOn(battle, 'random').mockReturnValue(roll)
  use('skill_dongqishenjie')
  expect(hasMark(owner, 'mark_dongqifuti')).toBe(false)
  expect(hasMark(opponent, 'mark_dongqifuti')).toBe(true)
  expect(hasMark(opponent, 'mark_bingdong')).toBe(roll < 0.7)
})

it('keeps the snowball climax as frostbite', () => {
  const { battle, opponent, use } = petBattle('pet_duopuli', ['skill_bingshuangdaxueqiu'])
  vi.spyOn(battle, 'random').mockReturnValue(0.099)
  use('skill_bingshuangdaxueqiu')
  expect(hasMark(opponent, 'mark_dongshang')).toBe(true)
  expect(hasMark(opponent, 'mark_bingdong')).toBe(false)
})
