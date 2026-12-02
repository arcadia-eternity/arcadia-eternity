import { DamageType } from '@arcadia-eternity/const'
import { expect, it } from 'vitest'
import { petBattle, strike, waitTurn } from './original-pet-battle'

const fireOpponent = [{ species: 'pet_xiuxiu', skills: ['skill_zhuangji'] }]

it('盛放每层加35物防，最多三层，同时决定萌芽连击、绽放附伤和复苏恢复量', () => {
  const { owner, opponent, use } = petBattle(
    'pet_lilumu',
    ['skill_shengfang', 'skill_mengya', 'skill_zhanfang', 'skill_fusu'],
    undefined,
    undefined,
    [],
    fireOpponent,
  )
  const defense = owner.activePet.actualStat.def
  expect(use('skill_mengya', owner, false).multihitResult).toBe(1)

  for (let i = 0; i < 4; i++) {
    opponent.activePet.currentHp = opponent.activePet.stat.maxHp
    use('skill_shengfang')
    expect(owner.activePet.actualStat.def).toBe(defense + 35 * Math.min(i + 1, 3))
  }
  expect(owner.activePet.marks.find(mark => mark.baseId === 'mark_shengfang')?.stack).toBe(3)
  expect(use('skill_mengya', owner, false).multihitResult).toBe(4)

  opponent.activePet.currentHp = opponent.activePet.stat.maxHp
  const cast = use('skill_zhanfang')
  expect(opponent.activePet.stat.maxHp - opponent.activePet.currentHp).toBe(cast.damageSummary!.totalHpLoss + 105)

  owner.activePet.currentHp = 100
  use('skill_fusu')
  expect(owner.activePet.currentHp).toBe(205)
})

it('绚烂加倍下一次特攻反伤，一般物攻维持绚烂', () => {
  const { battle, owner, opponent, use } = petBattle(
    'pet_lilumu',
    ['skill_xuanlan'],
    undefined,
    undefined,
    [],
    fireOpponent,
  )
  use('skill_xuanlan')
  const hasBrilliance = () => owner.activePet.marks.some(mark => mark.baseId === 'mark_xuanlan' && mark.isActive)
  const incoming = (type: DamageType) => {
    const before = opponent.activePet.currentHp
    strike(battle, opponent.activePet, owner.activePet, 80, type)
    return before - opponent.activePet.currentHp
  }

  expect(incoming(DamageType.Physical)).toBe(0)
  expect(hasBrilliance()).toBe(true)
  expect(incoming(DamageType.Special)).toBe(40)
  expect(hasBrilliance()).toBe(false)
  expect(incoming(DamageType.Special)).toBe(20)
})

it.each([
  [undefined, 25],
  ['mark_emblem_shengming', 35],
] as const)('生命的礼赞按实际伤害结算吸血 %s', (emblem, percent) => {
  const { owner, use } = petBattle('pet_lilumu', ['skill_shengmingdelizan'], emblem)
  owner.activePet.currentHp = 100
  const cast = use('skill_shengmingdelizan')
  expect(owner.activePet.currentHp).toBe(100 + Math.floor((cast.damageSummary!.totalHpLoss * percent) / 100))
})

it('扎根持续五次回合结束，甘霖使有效恢复量提高50%', () => {
  const { battle, owner, use } = petBattle('pet_lilumu', ['skill_zhagen', 'skill_ganlin'])
  const maxHp = owner.activePet.stat.maxHp
  const baseHeal = Math.floor(maxHp * 0.13)
  owner.activePet.currentHp = 50
  use('skill_zhagen')
  use('skill_ganlin')
  waitTurn(battle)
  expect(owner.activePet.currentHp).toBe(50 + Math.floor(baseHeal * 1.5))
  for (let i = 0; i < 4; i++) waitTurn(battle)
  expect(owner.activePet.marks.some(mark => mark.baseId === 'mark_zhagen' && mark.isActive)).toBe(false)
  expect(owner.activePet.marks.some(mark => mark.baseId === 'mark_ganlin' && mark.isActive)).toBe(false)
})

it('凋零每回合扣35体力，当持有者跌破半血后立即解除', () => {
  const { battle, opponent, use } = petBattle('pet_lilumu', ['skill_diaoling'])
  const halfHp = Math.ceil(opponent.activePet.stat.maxHp / 2)
  opponent.activePet.currentHp = halfHp + 35

  use('skill_diaoling')
  waitTurn(battle)
  expect(opponent.activePet.currentHp).toBe(halfHp)
  expect(opponent.activePet.marks.some(mark => mark.baseId === 'mark_diaoling' && mark.isActive)).toBe(true)
  waitTurn(battle)
  expect(opponent.activePet.currentHp).toBe(halfHp - 35)
  expect(opponent.activePet.marks.some(mark => mark.baseId === 'mark_diaoling' && mark.isActive)).toBe(false)
})
