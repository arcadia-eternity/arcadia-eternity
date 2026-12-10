import { SwitchPetContext, SwitchPetPhase, TurnContext, type Pet } from '@arcadia-eternity/battle/engine'
import { expect, it, vi } from 'vitest'
import { petBattle, strike, waitTurn } from './original-pet-battle'

const waterElement = 'pet_shuiyuansu'
const moisture = 'skill_jiqushuifen'
const mark = (pet: Pet, id: string) => pet.marks.find(candidate => candidate.isActive && candidate.baseId === id)
const trainingTarget = [{ species: 'pet_kaise', skills: ['skill_paida'] }]

it('汲取水分在命中后生效，每回合末只回复实际吸到的体力', () => {
  const { battle, owner, opponent, use } = petBattle(waterElement, [moisture])
  const pet = owner.activePet
  const foe = opponent.activePet
  use(moisture, owner, false)
  expect(mark(pet, 'mark_jiqushuifen')).toBeUndefined()
  use(moisture)
  pet.currentHp = 100
  foe.currentHp = 7
  waitTurn(battle)
  expect([pet.currentHp, foe.currentHp]).toEqual([105, 2])
  waitTurn(battle)
  expect([pet.currentHp, foe.currentHp]).toEqual([107, 0])
})

it('元素水箭与元素冲击分别按汲取水分增加本击的固伤和威力', () => {
  const { battle, owner, opponent, use } = petBattle(waterElement, [
    moisture,
    'skill_yuansushuijian',
    'skill_yuansuchongji',
  ])
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
  opponent.activePet.attributeSystem.updateBaseValue('maxHp', 3000)
  opponent.activePet.currentHp = 3000
  const dry = use('skill_yuansushuijian').damageSummary!.totalHpLoss
  expect(use('skill_yuansuchongji', owner, false).power).toBe(75)
  use(moisture)
  expect(use('skill_yuansushuijian').damageSummary!.totalHpLoss).toBe(dry + 50)
  expect(use('skill_yuansuchongji', owner, false).power).toBe(115)
})

it('水泡连击每损失55体力增加一击至多五击，水源福音只在汲取水分时追加物攻', () => {
  const multi = 'skill_shuipaolianji'
  const gospel = 'skill_shuiyuanfuyin'
  const { owner, opponent, use } = petBattle(waterElement, [moisture, multi, gospel])
  const pet = owner.activePet
  const atk = pet.actualStat.atk
  pet.currentHp = pet.stat.maxHp - 220
  expect(use(multi, owner, false).multihitResult).toBe(1)
  use(gospel)
  expect(pet.actualStat.atk).toBe(atk)
  use(moisture)
  use(gospel, owner, false)
  expect(pet.actualStat.atk).toBe(atk)
  use(gospel)
  expect(pet.actualStat.atk).toBeGreaterThan(atk)
  opponent.activePet.attributeSystem.updateBaseValue('maxHp', 3000)
  opponent.activePet.currentHp = 3000
  for (const [missing, hits] of [
    [54, 1],
    [55, 2],
    [219, 4],
    [220, 5],
    [275, 5],
  ] as const) {
    pet.currentHp = pet.stat.maxHp - missing
    expect(use(multi).damageSummary!.hits).toHaveLength(hits)
  }
})

it('队友唤雨后补给只回复场上的水元素', () => {
  const { battle, owner, use } = petBattle('pet_aka', ['skill_huanyu'], undefined, undefined, [
    { species: waterElement, skills: [moisture] },
  ])
  const pet = owner.team[1]!
  pet.currentHp = 100
  use('skill_huanyu')
  waitTurn(battle)
  expect(pet.currentHp).toBe(100)
  battle.phaseManager.run(new SwitchPetPhase(new SwitchPetContext(new TurnContext(battle), owner, pet)))
  waitTurn(battle)
  expect(pet.currentHp).toBe(130)
})

it.each([
  [false, 0.29, true],
  [false, 0.31, false],
  [true, 0.74, true],
  [true, 0.76, false],
] as const)('巨浪概率随雨天变化（雨天 %s 随机值 %s）', (rain, roll, expected) => {
  const { battle, opponent, use } = petBattle(
    waterElement,
    ['skill_julang', 'skill_huanyu'],
    undefined,
    undefined,
    [],
    trainingTarget,
  )
  opponent.activePet.attributeSystem.updateBaseValue('maxHp', 3000)
  opponent.activePet.currentHp = 3000
  vi.spyOn(battle, 'random').mockReturnValue(roll)
  if (rain) use('skill_huanyu')
  use('skill_julang')
  expect(Boolean(mark(opponent.activePet, 'mark_nishui'))).toBe(expected)
})

it('水源盾实际抵挡200点伤害，渗透水枪穿过护盾', () => {
  const shield = 'skill_shuiyuandun'
  const { battle, owner, opponent, use } = petBattle(
    waterElement,
    [shield],
    undefined,
    undefined,
    [],
    [{ species: waterElement, skills: ['skill_paida', 'skill_shentoushuiqiang'] }],
  )
  use(shield)
  expect(strike(battle, opponent.activePet, owner.activePet, 80).hpLoss).toBe(0)
  expect(use('skill_shentoushuiqiang', opponent).damageSummary!.totalHpLoss).toBeGreaterThan(0)
  expect(mark(owner.activePet, 'mark_shuiyuanhudun')?.stack).toBe(120)
  expect(strike(battle, opponent.activePet, owner.activePet, 150).hpLoss).toBe(30)
  expect(mark(owner.activePet, 'mark_shuiyuanhudun')).toBeUndefined()
})

it.each([
  ['pet_kaise', true, true],
  ['pet_kaise', false, false],
  ['pet_dilan', true, false],
] as const)('溺水纹章在水元素战败后按对手属性生效（%s 装备 %s）', (species, equipped, expected) => {
  const { battle, owner, opponent } = petBattle(
    waterElement,
    [moisture],
    equipped ? 'mark_emblem_nishui' : undefined,
    undefined,
    [{ species: 'pet_aka', skills: ['skill_huanyu'] }],
    [{ species, skills: ['skill_paida'] }],
  )
  owner.activePet.currentHp = 1
  strike(battle, opponent.activePet, owner.activePet, 2)
  expect(Boolean(mark(opponent.activePet, 'mark_nishui'))).toBe(expected)
})
