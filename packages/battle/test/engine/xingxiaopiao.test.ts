import { SwitchPetContext, SwitchPetPhase, TurnContext, type Pet } from '@arcadia-eternity/battle/engine'
import { expect, it } from 'vitest'
import { petBattle, waitTurn } from './original-pet-battle'

function stacks(pet: Pet) {
  return pet.marks.find(mark => mark.baseId === 'mark_xingban' && mark.isActive)?.stack ?? 0
}

it('星斑按回合和本人进出场增加 七颗触发一次星念', () => {
  const { battle, use, owner } = petBattle(
    'pet_xingxiaopiao',
    ['skill_xingban', 'skill_xingyaosiche'],
    undefined,
    undefined,
    [{ species: 'pet_dilan', skills: ['skill_paida'] }],
  )
  const pet = owner.activePet
  expect(use('skill_xingyaosiche').power).toBe(65)
  use('skill_xingban')
  expect(stacks(pet)).toBe(1)
  expect(use('skill_xingyaosiche').power).toBe(105)
  waitTurn(battle)
  expect(stacks(pet)).toBe(2)
  pet.currentHp = 1
  const switchTo = (index: number) =>
    battle.phaseManager.run(
      new SwitchPetPhase(new SwitchPetContext(new TurnContext(battle), owner, owner.team[index]!)),
    )
  expect(switchTo(1).success).toBe(true)
  expect(stacks(pet)).toBe(3)
  waitTurn(battle)
  expect(stacks(pet)).toBe(3)
  expect(switchTo(0).success).toBe(true)
  expect(stacks(pet)).toBe(4)
  for (let turn = 0; turn < 2; turn++) waitTurn(battle)
  expect(stacks(pet)).toBe(6)
  expect(pet.currentHp).toBe(1)
  waitTurn(battle)
  expect(stacks(pet)).toBe(7)
  expect(pet.currentHp).toBe(1 + Math.floor(pet.stat.maxHp / 4))
  waitTurn(battle)
  expect(pet.currentHp).toBe(1 + Math.floor(pet.stat.maxHp / 4))
})

it('星耀毒颚两颗才附毒 星耀突刺四颗才吸血', () => {
  const { use, owner, opponent } = petBattle('pet_qixingpiao', [
    'skill_xingban',
    'skill_xingyaodue',
    'skill_xingyaotuci',
  ])
  const pet = owner.activePet
  const target = opponent.activePet
  use('skill_xingban')
  use('skill_xingyaodue')
  expect(target.marks.some(mark => mark.baseId === 'mark_zhongdu')).toBe(false)
  target.currentHp = target.stat.maxHp
  use('skill_xingban')
  use('skill_xingyaodue')
  expect(target.marks.some(mark => mark.baseId === 'mark_zhongdu')).toBe(true)
  pet.currentHp = 1
  use('skill_xingban')
  target.currentHp = target.stat.maxHp
  use('skill_xingyaotuci')
  expect(pet.currentHp).toBe(1)
  use('skill_xingban')
  target.currentHp = target.stat.maxHp
  const hit = use('skill_xingyaotuci')
  expect(pet.currentHp).toBe(1 + Math.floor(hit.damageSummary!.totalHpLoss / 4))
})

it('星斑纹章令星耀来袭的105点特防跨回合换场保留 再生复苏只治疗一次', () => {
  const { battle, use, owner } = petBattle(
    'pet_qixingpiao',
    ['skill_xingban', 'skill_xingyaolaixi', 'skill_zaishengfusu'],
    'mark_emblem_xingban',
    undefined,
    [{ species: 'pet_dilan', skills: ['skill_paida'] }],
  )
  const pet = owner.activePet
  const def = pet.stat.spd
  for (let i = 0; i < 4; i++) use('skill_xingban')
  use('skill_xingyaolaixi')
  expect(pet.stat.spd).toBe(def)
  use('skill_xingban')
  use('skill_xingyaolaixi')
  expect(pet.stat.spd).toBe(def + 105)
  for (let i = 0; i < 4; i++) waitTurn(battle)
  expect(pet.stat.spd).toBe(def + 105)
  const switchTo = (index: number) =>
    battle.phaseManager.run(
      new SwitchPetPhase(new SwitchPetContext(new TurnContext(battle), owner, owner.team[index]!)),
    )
  use('skill_zaishengfusu')
  expect(switchTo(1).success).toBe(true)
  pet.currentHp = 1
  expect(switchTo(0).success).toBe(true)
  expect(pet.stat.spd).toBe(def + 105)
  expect(pet.currentHp).toBe(1 + Math.floor(pet.stat.maxHp / 4))
  expect(switchTo(1).success).toBe(true)
  expect(switchTo(0).success).toBe(true)
  expect(pet.currentHp).toBe(1 + Math.floor(pet.stat.maxHp / 4))
})
