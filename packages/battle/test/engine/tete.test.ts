import { expect, it, vi } from 'vitest'
import { petBattle, strike } from './original-pet-battle'

it('羽化的特攻点数同时影响虫甲和蛾刺', () => {
  const { owner, opponent, battle, use } = petBattle('pet_temiti', ['skill_wuyixuan', 'skill_yuhua'], 'mark_emblem_eci')
  const self = owner.activePet,
    foe = opponent.activePet
  const spa = self.actualStat.spa
  use('skill_yuhua')
  expect(self.actualStat.spa).toBe(spa + 50)
  expect(strike(battle, foe, self, 100).hpLoss).toBe(100 - Math.floor((spa + 50) / 10))
  expect(strike(battle, self, foe, 100).hpLoss).toBe(100 + Math.floor((spa + 50) / 12))
})

it('蛾凄鸣允许零怒选招 跳过必杀并只免除下一招费用', () => {
  const { battle, owner, opponent, use } = petBattle('pet_temiti', ['skill_eqiming', 'skill_yuhua', 'skill_xifuzhili'])
  const foe = opponent.activePet
  foe.attributeSystem.updateBaseValue('maxHp', 10000)
  foe.currentHp = foe.stat.maxHp
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
  expect(use('skill_eqiming').damageSummary!.totalHpLoss).toBeGreaterThan(100)
  owner.currentRage = 0
  expect(owner.getAvailableSkills().map(s => s.skill)).toContain(owner.activePet.skills[1]!.id)
  expect(use('skill_xifuzhili').rage).toBe(100)
  expect(use('skill_yuhua').rage).toBe(0)
  expect(use('skill_yuhua').rage).toBe(15)
  const self = owner.activePet
  self.currentHp = 50
  for (let i = 0; i < 4; i++) {
    const before = self.currentHp
    const loss = use('skill_eqiming').damageSummary!.totalHpLoss
    expect(self.currentHp).toBe(Math.min(self.stat.maxHp, before + (i < 3 ? Math.floor(loss / 4) : 0)))
  }
})

it('月翼袭对火系必中且威力翻倍 爆发之鸣只作用一次', () => {
  const { battle, use } = petBattle(
    'pet_temiti',
    ['skill_baofazhiming', 'skill_yueyixi'],
    undefined,
    undefined,
    [],
    [{ species: 'pet_xiuluosi', skills: ['skill_lizhua'] }],
  )
  vi.spyOn(battle, 'random').mockReturnValue(0.99)
  use('skill_baofazhiming')
  expect(use('skill_yueyixi', undefined, null)).toMatchObject({ power: 220, hitResult: true, crit: true })
  expect(use('skill_yueyixi', undefined, null).crit).toBe(false)
})

it('蛾凄鸣溢出击倒仍获得下一招免怒效果', () => {
  const { battle, owner, opponent, use } = petBattle('pet_temiti', ['skill_eqiming', 'skill_yuhua'])
  opponent.activePet.currentHp = 30
  expect(strike(battle, owner.activePet, opponent.activePet, 101)).toMatchObject({ dealtDamage: 101, hpLoss: 30 })
  expect(use('skill_yuhua').rage).toBe(0)
})
