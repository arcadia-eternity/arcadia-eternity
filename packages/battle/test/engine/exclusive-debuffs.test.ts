import { expect, it } from 'vitest'
import { petBattle, waitTurn } from './original-pet-battle'

const increasedDamage = 'mark_fengbaochongji'
const reducedRage = 'mark_xuanfengchongji'

it('replaces an exclusive debuff, refreshes its full duration, and consumes only on a hit', () => {
  const { battle, opponent, use } = petBattle('pet_aoluojier', [
    'skill_fengbaochongji',
    'skill_xuanfengchongji',
    'skill_fengyanleijia',
    'skill_fengbaobaofa',
  ])
  opponent.activePet.attributeSystem.updateBaseValue('maxHp', 10000)
  opponent.activePet.currentHp = opponent.activePet.stat.maxHp
  const find = (id: string) => opponent.activePet.marks.find(mark => mark.baseId === id && mark.isActive)

  use('skill_fengbaochongji')
  expect(find(increasedDamage)?.duration).toBe(5)
  use('skill_xuanfengchongji')
  expect(find(increasedDamage)).toBeUndefined()
  expect(find(reducedRage)?.duration).toBe(5)
  waitTurn(battle)
  expect(find(reducedRage)?.duration).toBe(4)
  use('skill_fengyanleijia')
  expect(find(reducedRage)?.duration).toBe(5)
  use('skill_fengbaobaofa', undefined, false)
  expect(find(reducedRage)).toBeDefined()
  const cast = use('skill_fengbaobaofa')
  expect(cast.crit).toBe(true)
  expect(find(reducedRage)).toBeUndefined()
})

it('grants attack stages at the third, sixth, and ninth turn ends', () => {
  const { battle, owner, use } = petBattle('pet_aoluojier', ['skill_wugongleijia'])
  const markId = 'mark_wugongleijia'
  const attack = () => {
    const stage = owner.activePet.marks.find(mark => mark.baseId === 'stat_stage_atk_up') as
      { level?: number } | undefined
    return stage?.level ?? 0
  }
  use('skill_wugongleijia')
  const initial = attack()
  for (let round = 1; round <= 10; round++) {
    waitTurn(battle)
    expect(attack()).toBe(initial + Math.min(3, Math.floor(round / 3)))
  }
  expect(owner.activePet.marks.some(mark => mark.baseId === markId && mark.isActive)).toBe(false)
})
