import { BattleMessageType } from '@arcadia-eternity/battle/engine'
import { expect, it, vi } from 'vitest'
import { petBattle, strike, waitTurn } from './original-pet-battle'

it.each([
  [undefined, 0.349, 1],
  [undefined, 0.35, 0],
  ['mark_emblem_mangci', 0.99, 1],
] as const)('芒刺袭命中后在伤害前降特防 纹章=%s 随机值=%s', (emblem, roll, stages) => {
  const { battle, opponent, use } = petBattle('pet_caoyite', ['skill_mangcixi'], emblem)
  vi.spyOn(battle, 'random').mockReturnValue(roll)
  const target = opponent.activePet
  target.attributeSystem.updateBaseValue('maxHp', 5000)
  target.currentHp = target.stat.maxHp
  const drops = () => target.marks.find(mark => mark.isActive && mark.baseId === 'stat_stage_spd_down')?.stack ?? 0
  const duringDamage: number[] = []
  battle.registerListener(message => {
    if (message.type === BattleMessageType.Damage) duringDamage.push(drops())
  })
  use('skill_mangcixi', undefined, false)
  expect(drops()).toBe(0)
  use('skill_mangcixi')
  use('skill_mangcixi')
  expect(duringDamage).toEqual([stages, stages * 2])
})

it('茂盛之环减伤和受击回复独立于每三回合的回复', () => {
  const { owner, opponent, battle, use } = petBattle('pet_caoyite', ['skill_shengmaozhihuan'])
  const pet = owner.activePet
  use('skill_shengmaozhihuan')
  pet.currentHp = 220
  expect(strike(battle, opponent.activePet, pet, 100).hpLoss).toBe(70)
  expect(pet.currentHp).toBe(200)
  waitTurn(battle)
  waitTurn(battle)
  expect(pet.currentHp).toBe(200)
  waitTurn(battle)
  expect(pet.currentHp).toBe(250)
})

it('根木截击仅在体力严格较低时威力翻倍 寸草春晖按当前体力附伤', () => {
  const { battle, owner, opponent, use } = petBattle('pet_caoyite', ['skill_cuncaochunhui', 'skill_genmujieji'])
  const pet = owner.activePet
  const foe = opponent.activePet
  foe.attributeSystem.updateBaseValue('maxHp', 1000)
  pet.currentHp = foe.currentHp = 201
  expect(strike(battle, pet, foe, 100).hpLoss).toBe(132)
  pet.currentHp = foe.currentHp = 400
  vi.spyOn(battle, 'random').mockReturnValue(0.9)
  const equal = use('skill_genmujieji')
  expect(equal).toMatchObject({ category: 'Special', power: 60 })
  expect(pet.currentHp).toBe(400 + Math.floor(equal.damageSummary!.totalHpLoss / 4))
  pet.currentHp = 79
  foe.currentHp = 80
  const behind = use('skill_genmujieji')
  expect(behind.power).toBe(120)
  expect(behind.damageSummary!.totalHpLoss).toBe(80)
  expect(pet.currentHp).toBe(99)
})

it('茂盛之环每次连击只回复一次，下一次出招可再次触发', () => {
  const { battle, owner, opponent, use } = petBattle(
    'pet_caoyite',
    ['skill_shengmaozhihuan'],
    undefined,
    undefined,
    [],
    [{ species: 'pet_shuiyite', skills: ['skill_yuansusanmangzhen'] }],
  )
  vi.spyOn(battle, 'random').mockReturnValue(0.9)
  const pet = owner.activePet
  pet.attributeSystem.updateBaseValue('maxHp', 3000)
  pet.currentHp = 2000
  use('skill_shengmaozhihuan')
  for (let cast = 0; cast < 2; cast++) {
    const before = pet.currentHp
    const combo = use('skill_yuansusanmangzhen', opponent)
    expect(combo.landedHitCount).toBe(3)
    expect(pet.currentHp).toBe(before - combo.damageSummary!.totalHpLoss + 50)
  }
})
