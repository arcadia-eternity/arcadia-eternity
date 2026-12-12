import { expect, it, vi } from 'vitest'
import { AddMarkContext, EffectContext, EffectTrigger, TurnContext, addMark } from '@arcadia-eternity/battle/engine'
import {
  createPetBattle,
  officialMark,
  petBattle,
  restorePetBattle,
  snapshotPetBattle,
  strike,
  waitTurn,
} from './original-pet-battle'

it('lets Luni use the speed boost learned by Taini', () => {
  const { owner, use } = petBattle('pet_luni', ['skill_jiasu'])
  const speed = owner.activePet.stat.spe
  use('skill_jiasu')
  expect(owner.activePet.stat.spe).toBeGreaterThan(speed)
})

it.each([
  [['skill_xingchensuiquan', 'skill_xingchensuiquan'], true],
  [['skill_xingchensuiquan', 'skill_xingzhihui'], false],
] as const)('replaces the trigger bonus after %j without exhausting the battle budget', (sequence, expected) => {
  const { battle, opponent, use } = petBattle(
    'pet_luni',
    ['skill_xingchensuiquan', 'skill_xingzhihui', 'skill_luoxuanguangpao'],
    'mark_emblem_huizhi',
    undefined,
    [],
    [{ species: 'pet_luni', skills: ['skill_jiasu'] }],
  )
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
  for (const skill of sequence) {
    use(skill)
    waitTurn(battle)
    opponent.activePet.currentHp = opponent.activePet.stat.maxHp
  }
  use('skill_luoxuanguangpao')
  expect(opponent.activePet.marks.some(mark => mark.baseId === 'mark_haipa')).toBe(expected)
})

it('uses the wind dragon’s own HP digit for power and speed even when its opponent has the opposite parity', () => {
  const { owner, opponent, battle, use } = petBattle('pet_falali', ['skill_baofenglongzhua'])
  const pet = owner.activePet
  const speed = pet.stat.spe
  pet.currentHp = 208
  opponent.activePet.currentHp = 301
  expect(use('skill_baofenglongzhua').power).toBe(140)
  waitTurn(battle)
  expect(pet.stat.spe).toBe(speed + 8)
  pet.currentHp = 205
  opponent.activePet.currentHp = 300
  expect(use('skill_baofenglongzhua').power).toBe(70)
})

it('spends blue and red orbs independently and never grants power on an empty stack', () => {
  const { owner, opponent, use } = petBattle(
    'pet_ailisi',
    ['skill_secainingju', 'skill_lanselanghua', 'skill_hongsechuanji'],
    'mark_emblem_lanqiu',
  )
  const pet = owner.activePet
  const stack = (id: string) => pet.marks.find(mark => mark.baseId === id)?.stack
  use('skill_secainingju')
  expect(stack('mark_lanseshuiqiu')).toBe(2)
  expect(stack('mark_hongseshuiqiu')).toBe(1)
  expect(use('skill_lanselanghua').power).toBe(pet.skills[1]!.power + 40)
  expect(stack('mark_lanseshuiqiu')).toBe(1)
  expect(use('skill_hongsechuanji').power).toBe(pet.skills[2]!.power * 2)
  opponent.activePet.currentHp = opponent.activePet.stat.maxHp
  expect(use('skill_hongsechuanji').power).toBe(pet.skills[2]!.power)
  expect(stack('mark_lanseshuiqiu')).toBe(1)
})

it('applies the heavier fighter’s minimum damage to a weak strike', () => {
  const { battle, owner, opponent } = petBattle('pet_kangte', ['skill_shaluroubo'])
  expect(strike(battle, owner.activePet, opponent.activePet, 1).hpLoss).toBe(95)
})

it('pays both blue orbs for damage and grants the corresponding emblem rage', () => {
  const { battle, owner, opponent, use } = petBattle(
    'pet_ailisi',
    ['skill_tianlanshuimai', 'skill_secainingju'],
    'mark_emblem_lanqiu',
  )
  use('skill_secainingju')
  owner.currentRage = 0
  expect(strike(battle, owner.activePet, opponent.activePet, 100).hpLoss).toBe(140)
  expect(owner.activePet.marks.some(mark => mark.baseId === 'mark_lanseshuiqiu')).toBe(false)
  expect(owner.currentRage).toBe(20)
  opponent.activePet.currentHp = opponent.activePet.stat.maxHp
  expect(strike(battle, owner.activePet, opponent.activePet, 100).hpLoss).toBe(120)
})

it('spends each half of separation on a separate attack', () => {
  const { battle, owner, opponent } = petBattle('pet_bomutu', ['skill_yidaoliangduan'])
  const pet = owner.activePet
  const foe = opponent.activePet
  const event = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, pet.skills[0])
  addMark(new AddMarkContext(event, pet, officialMark('mark_xinlingfenli')))
  expect(strike(battle, pet, foe, 60).hpLoss).toBe(90)
  expect(strike(battle, pet, foe, 60).hpLoss).toBe(60)
  expect(strike(battle, foe, pet, 60).hpLoss).toBe(30)
  expect(pet.marks.some(mark => mark.baseId === 'mark_xinlingfenli')).toBe(false)
})

it('uses entry hatred for damage reduction and the extra special defense boost', () => {
  const { battle, owner, opponent, use } = petBattle('pet_bomutu', ['skill_fennu_qiangwugong'], 'mark_emblem_hende')
  const pet = owner.activePet
  const defense = pet.stat.spd
  expect(strike(battle, opponent.activePet, pet, 100).hpLoss).toBe(90)
  use('skill_fennu_qiangwugong')
  expect(pet.stat.spd).toBeGreaterThan(defense)
})

it('alternates fillings and applies the emblem to a newly gained sweet filling', () => {
  const { owner, use } = petBattle('pet_baoxinzong', ['skill_meiweizongzi', 'skill_zongyebaoguo'], 'mark_emblem_meiwei')
  const pet = owner.activePet
  const shield = () => pet.marks.find(mark => mark.baseId === 'mark_zongyebaoguo')?.stack
  use('skill_meiweizongzi')
  use('skill_zongyebaoguo')
  expect(shield()).toBe(100)
  use('skill_meiweizongzi')
  use('skill_zongyebaoguo')
  expect(shield()).toBe(150)
  pet.currentHp = 100
  use('skill_meiweizongzi')
  expect(pet.currentHp).toBe(100 + Math.floor(Math.floor(pet.stat.maxHp / 4) * 1.2))
})

it('tracks individual eye skills separately and heals on status skills against a relaxed opponent', () => {
  const { owner, use } = petBattle('pet_dayanzai', ['skill_fangsongjingti', 'skill_tanliqianghua', 'skill_xuguangyan'])
  const pet = owner.activePet
  const defense = pet.stat.def
  use('skill_fangsongjingti')
  pet.currentHp = 100
  use('skill_tanliqianghua')
  expect(pet.currentHp).toBe(130)
  use('skill_xuguangyan')
  expect(pet.stat.def).toBe(defense)
  use('skill_tanliqianghua')
  expect(pet.stat.def).toBeGreaterThan(defense)
})

it('resumes the wind dragon’s speed modifier with the original stack count', async () => {
  const { battle, owner } = createPetBattle('pet_falali', ['skill_baofenglongzhua'])
  const finish = (run: Promise<void>) =>
    run.catch(error => {
      if (!(error instanceof Error) || error.message !== 'Battle cancelled') throw error
    })
  const running = finish(battle.startBattle())
  let checkpoint: unknown
  const speed = owner.activePet.stat.spe
  try {
    await battle.waitForInputReady()
    const gale = owner.activePet.marks.find(mark => mark.baseId === 'mark_jifeng')!
    gale.stack = 7
    expect(owner.activePet.stat.spe).toBe(speed + 7)
    checkpoint = JSON.parse(JSON.stringify(snapshotPetBattle(battle)))
  } finally {
    await battle.cleanup()
    await running
  }
  const restored = restorePetBattle(checkpoint)
  const resumed = finish(restored.resumeBattle())
  try {
    await restored.waitForInputReady()
    const pet = restored.playerA.activePet
    expect(pet.stat.spe).toBe(speed + 7)
    pet.marks.find(mark => mark.baseId === 'mark_jifeng')!.stack = 9
    expect(pet.stat.spe).toBe(speed + 9)
  } finally {
    await restored.cleanup()
    await resumed
  }
})
