import { afterEach, expect, it, vi } from 'vitest'
import { duringNextTurn, petBattle, strike, waitTurn } from './original-pet-battle'

afterEach(() => vi.restoreAllMocks())

it('investigates the attacker, converts at 100 damage, then reduces its damage and doubles tail strikes', () => {
  const { battle, owner, opponent, use } = petBattle('pet_zhanmusi', [
    'skill_nishihuaidan',
    'skill_mangmushuaiwei',
    'skill_pinming',
  ])
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
  const attacker = opponent.activePet
  const defender = owner.activePet
  attacker.attributeSystem.updateBaseValue('maxHp', 10000)
  attacker.attributeSystem.updateBaseValue('def', 10000)
  attacker.currentHp = 10000
  const has = (id: string) => attacker.marks.some(mark => mark.isActive && mark.baseId === id)
  const hit = (amount: number) => strike(battle, attacker, defender, amount).hpLoss

  expect(use('skill_mangmushuaiwei').damageSummary?.hits).toHaveLength(2)
  use('skill_nishihuaidan', owner, false)
  expect(has('mark_huaidanfou')).toBe(false)
  use('skill_nishihuaidan')
  expect(has('mark_huaidanfou')).toBe(true)
  expect(hit(99)).toBe(99)
  expect(has('mark_huaidan')).toBe(false)
  expect(hit(100)).toBe(100)
  expect(has('mark_huaidanfou')).toBe(false)
  expect(has('mark_huaidan')).toBe(true)
  expect(hit(100)).toBe(85)
  expect(use('skill_mangmushuaiwei').damageSummary?.hits).toHaveLength(4)
  expect(use('skill_pinming').damageSummary?.totalHpLoss).toBe(100)
})

it('adds emblem power and disables attacks during exactly the next round', () => {
  const { battle, owner, opponent, use } = petBattle(
    'pet_zhanmusi',
    ['skill_shizudexiwang'],
    'mark_emblem_xiwang',
    undefined,
    [],
    [{ species: 'pet_dilan', skills: ['skill_paida', 'skill_jianying'] }],
  )
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
  opponent.activePet.attributeSystem.updateBaseValue('maxHp', 10000)
  opponent.activePet.currentHp = 10000

  expect(use('skill_shizudexiwang').power).toBe(165)
  const attempt = () => use('skill_paida', opponent).available
  expect(attempt()).toBe(true)
  expect(duringNextTurn(battle, () => [attempt(), use('skill_jianying', opponent).available])).toEqual([false, true])
  expect(attempt()).toBe(true)
  expect(owner.activePet.isAlive).toBe(true)
})

it('heals the current rage at each of three turn ends', () => {
  const { battle, owner, use } = petBattle('pet_zhanmusi', ['skill_tiantianshangkou'])
  const pet = owner.activePet
  pet.attributeSystem.updateBaseValue('maxHp', 1000)
  pet.currentHp = 200
  use('skill_tiantianshangkou')

  for (const [rage, expected] of [
    [14, 14],
    [32, 32],
    [45, 45],
    [71, 0],
  ]) {
    owner.currentRage = rage
    const before = pet.currentHp
    waitTurn(battle)
    expect(pet.currentHp - before).toBe(expected)
  }
})
