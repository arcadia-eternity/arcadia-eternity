import { SwitchPetContext, SwitchPetPhase, TurnContext, type Pet } from '@arcadia-eternity/battle/engine'
import { expect, it, vi } from 'vitest'
import { petBattle, waitTurn } from './original-pet-battle'

const hasMark = (pet: Pet, id: string) => pet.marks.some(mark => mark.baseId === id && mark.isActive)

it('过热和焰爆在连击命中时烧伤攻击者并解除自身弱化', () => {
  const { battle, owner, opponent, use } = petBattle(
    'pet_huoyite',
    ['skill_relanglaixi', 'skill_huoyandao'],
    'mark_emblem_yanbao',
    undefined,
    [],
    [{ species: 'pet_caoyite', skills: ['skill_mangcixi', 'skill_yuansusanmangzhen'] }],
  )
  vi.spyOn(battle, 'random').mockReturnValue(0.25)
  for (const pet of [owner.activePet, opponent.activePet]) {
    pet.attributeSystem.updateBaseValue('maxHp', 5000)
    pet.currentHp = pet.stat.maxHp
  }
  use('skill_mangcixi', opponent)
  expect(hasMark(owner.activePet, 'stat_stage_spd_down')).toBe(true)
  expect(hasMark(opponent.activePet, 'mark_shaoshang')).toBe(false)
  expect(use('skill_relanglaixi').rage).toBe(20)
  expect(use('skill_huoyandao').multihitResult).toBe(2)
  use('skill_yuansusanmangzhen', opponent)
  expect(hasMark(owner.activePet, 'stat_stage_spd_down')).toBe(false)
  expect(hasMark(opponent.activePet, 'mark_shaoshang')).toBe(true)
  owner.currentRage = 0
  expect(owner.getAvailableSkills().map(action => action.skill)).toEqual([owner.activePet.skills[0]!.id])
  expect(use('skill_relanglaixi').rage).toBe(0)
  expect(use('skill_huoyandao').multihitResult).toBe(3)
  expect(hasMark(opponent.activePet, 'mark_shaoshang')).toBe(false)
  use('skill_yuansusanmangzhen', opponent)
  expect(hasMark(opponent.activePet, 'mark_shaoshang')).toBe(true)
  for (let turn = 0; turn < 3; turn++) waitTurn(battle)
  expect(hasMark(opponent.activePet, 'mark_shaoshang')).toBe(false)
  expect(owner.activePet.skills[0]!.rage).toBe(20)
})

it.each([
  ['pet_caoyite', true, true],
  ['pet_shuiyite', true, false],
  ['pet_diyite', true, false],
  ['pet_shayite', true, false],
  ['pet_teyite', true, false],
  ['pet_caoyite', false, false],
] as const)('不灭之火换入%s 主动换场=%s 烧伤=%s', (species, voluntary, expected) => {
  const { battle, opponent, use } = petBattle(
    'pet_huoyite',
    ['skill_bumiezhihuo'],
    undefined,
    undefined,
    [],
    [
      { species: 'pet_dilan', skills: ['skill_paida'] },
      { species, skills: ['skill_zhuangji'] },
    ],
  )
  const outgoing = opponent.activePet
  use('skill_bumiezhihuo')
  expect(hasMark(outgoing, 'mark_bumiezhihuo')).toBe(true)
  const change = new SwitchPetContext(voluntary ? new TurnContext(battle) : battle, opponent, opponent.team[1]!)
  expect(battle.phaseManager.run(new SwitchPetPhase(change)).success).toBe(true)
  expect(hasMark(outgoing, 'mark_bumiezhihuo')).toBe(false)
  expect(hasMark(opponent.activePet, 'mark_shaoshang')).toBe(expected)
})

it('火源斩对火系改为命中时降低物防', () => {
  const { opponent, use } = petBattle(
    'pet_huoyite',
    ['skill_huoyuanzhan'],
    undefined,
    undefined,
    [],
    [{ species: 'pet_huoyite', skills: ['skill_zhuangji'] }],
  )
  use('skill_huoyuanzhan', undefined, false)
  expect(hasMark(opponent.activePet, 'stat_stage_def_down')).toBe(false)
  use('skill_huoyuanzhan')
  expect(hasMark(opponent.activePet, 'stat_stage_def_down')).toBe(true)
  expect(hasMark(opponent.activePet, 'mark_shaoshang')).toBe(false)
})

it.each([true, false])('不灭之火直接烧伤留场对手，火焰刀按烧伤追加一段 合并连击=%s', combineMultihitPower => {
  const { battle, opponent, use } = petBattle(
    'pet_huoyite',
    ['skill_bumiezhihuo', 'skill_relanglaixi', 'skill_huoyandao'],
    undefined,
    undefined,
    [],
    [{ species: 'pet_yite', skills: ['skill_zhuangji'] }],
    { combineMultihitPower },
  )
  vi.spyOn(battle, 'random').mockReturnValue(0.9)
  const target = opponent.activePet
  target.attributeSystem.updateBaseValue('maxHp', 5000)
  target.currentHp = target.stat.maxHp
  use('skill_bumiezhihuo', undefined, false)
  expect(hasMark(target, 'mark_shaoshang')).toBe(false)
  expect(hasMark(target, 'mark_bumiezhihuo')).toBe(false)
  use('skill_bumiezhihuo')
  expect(hasMark(target, 'mark_shaoshang')).toBe(true)
  expect(use('skill_relanglaixi')).toMatchObject({ category: 'Physical', rage: 0 })
  expect(use('skill_huoyandao', undefined, false).landedHitCount).toBe(0)
  expect(hasMark(target, 'mark_shaoshang')).toBe(true)
  expect(use('skill_huoyandao')).toMatchObject({
    power: combineMultihitPower ? 150 : 50,
    multihitResult: 3,
    landedHitCount: combineMultihitPower ? 1 : 3,
  })
  expect(hasMark(target, 'mark_shaoshang')).toBe(false)
  expect(use('skill_relanglaixi').rage).toBe(20)
  expect(hasMark(target, 'mark_bumiezhihuo')).toBe(true)
  expect(use('skill_huoyandao').multihitResult).toBe(2)
})
