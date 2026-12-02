import { expect, it, vi } from 'vitest'
import { petBattle, strike } from './original-pet-battle'

it.each([false, true])('熊横扫只在命中时消耗元气，丹田在暴击时保留元气（装备 %s）', equipped => {
  const roar = 'skill_yuanqipaoxiao'
  const sweep = 'skill_xionghengsao'
  const { battle, owner, use } = petBattle(
    'pet_xiongwulang',
    [roar, sweep],
    equipped ? 'mark_emblem_dantian' : undefined,
  )
  const stacks = () => owner.activePet.marks.find(mark => mark.baseId === 'mark_yuanqi' && mark.isActive)?.stack ?? 0
  const rng = vi.spyOn(battle, 'random').mockReturnValue(0.99)

  use(roar, owner, false)
  expect(stacks()).toBe(1)
  rng.mockReturnValue(0)
  expect(use(roar).crit).toBe(true)
  expect(stacks()).toBe(3)
  use(sweep, owner, false)
  expect(stacks()).toBe(3)
  expect(use(sweep).multihitResult).toBe(5)
  expect(stacks()).toBe(equipped ? 3 : 0)
})

it('元气护体根据有无元气生成100或150点护盾，且不消耗元气', () => {
  const shield = 'skill_yuanqihuti'
  const roar = 'skill_yuanqipaoxiao'
  const { battle, owner, opponent, use } = petBattle('pet_xiongwulang', [shield, roar])
  vi.spyOn(battle, 'random').mockReturnValue(0.99)
  const hit = (amount: number) => strike(battle, opponent.activePet, owner.activePet, amount)

  use(shield)
  expect(hit(120).hpLoss).toBe(20)
  use(roar, owner, false)
  use(shield)
  expect(owner.activePet.marks.find(mark => mark.baseId === 'mark_yuanqi' && mark.isActive)?.stack).toBe(1)
  expect(hit(120).hpLoss).toBe(0)
  expect(hit(120).hpLoss).toBe(90)
})

it('移花接木只转移下一击的一半，最多300点', () => {
  const move = 'skill_yihuajiemu'
  const { battle, owner, opponent, use } = petBattle('pet_xiongwulang', [move])
  for (const pet of [owner.activePet, opponent.activePet]) {
    pet.attributeSystem.updateBaseValue('maxHp', 1000)
    pet.currentHp = pet.stat.maxHp
  }
  use(move)
  const hp = opponent.activePet.currentHp
  const hit = (amount: number) => strike(battle, opponent.activePet, owner.activePet, amount)

  expect(hit(650).hpLoss).toBe(350)
  expect(opponent.activePet.currentHp).toBe(hp - 300)
  expect(hit(40).hpLoss).toBe(40)
  expect(opponent.activePet.currentHp).toBe(hp - 300)
})
