import { expect, it, vi } from 'vitest'
import {
  EffectContext,
  EffectTrigger,
  heal,
  HealContext,
  SkillPhase,
  TurnContext,
  UseSkillContext,
} from '@arcadia-eternity/battle/engine'
import { StatTypeWithoutHp } from '@arcadia-eternity/const'
import { addStatStage } from '../../src/engine/phase/AddMarkPhase'
import { petBattle, strike, waitTurn } from './original-pet-battle'

it('uses the absolute sum of both pets’ stages for 九维超度 and caps the hit count at nine', () => {
  const { battle, owner, opponent, use } = petBattle('pet_dimusen', ['skill_jiuweichaodu', 'skill_erweikongzhi'])
  const self = owner.activePet
  const target = opponent.activePet
  target.attributeSystem.updateBaseValue('maxHp', 10000)
  target.currentHp = target.stat.maxHp
  const setup = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, self.skills[0]!)
  expect(use('skill_jiuweichaodu').multihitResult).toBe(1)
  addStatStage(setup, self, StatTypeWithoutHp.atk, -2)
  addStatStage(setup, target, StatTypeWithoutHp.def, 2)
  expect(use('skill_jiuweichaodu').multihitResult).toBe(4)
  addStatStage(setup, target, StatTypeWithoutHp.spa, 3)
  addStatStage(setup, target, StatTypeWithoutHp.spd, 3)
  expect(use('skill_jiuweichaodu').multihitResult).toBe(9)
  const positive = () => target.marks.filter(mark => mark.isActive && /^stat_stage_.*_up$/.test(mark.baseId))
  use('skill_erweikongzhi', undefined, false)
  expect(positive()).toHaveLength(3)
  use('skill_erweikongzhi')
  expect(positive()).toHaveLength(1)
  expect(self.marks.find(mark => mark.baseId === 'stat_stage_atk_down')?.stack).toBe(2)
})

it('rewards the dimensional cast just once, including when it misses, and excludes ordinary moves', () => {
  const { owner, use } = petBattle('pet_dimusen', ['skill_erweikongzhi', 'skill_ningjubo'], 'mark_emblem_xuewei')
  const pet = owner.activePet
  pet.currentHp = 100
  use('skill_erweikongzhi', undefined, false)
  expect(pet.currentHp).toBe(108)
  expect(owner.currentRage).toBe(owner.maxRage - 20 + 4)
  use('skill_ningjubo')
  expect(pet.currentHp).toBe(108)
  expect(owner.currentRage).toBe(owner.maxRage - 20)
})

it('removes the zero-dimensional guard after two actual preventions and restores its charges on recast', () => {
  const { battle, owner, opponent, use } = petBattle('pet_dimusen', ['skill_lingweidasan'])
  const self = owner.activePet
  const charges = () => self.marks.find(mark => mark.baseId === 'mark_lingweidasan' && mark.isActive)?.stack
  const hit = () => strike(battle, opponent.activePet, self, 10).hpLoss
  const random = vi.spyOn(battle, 'random').mockReturnValue(0.3)
  use('skill_lingweidasan')
  expect(hit()).toBe(10)
  expect(charges()).toBe(2)
  random.mockReturnValue(0.29)
  expect(hit()).toBe(0)
  expect(charges()).toBe(1)
  use('skill_lingweidasan')
  expect(charges()).toBe(2)
  expect(hit()).toBe(0)
  expect(hit()).toBe(0)
  expect(charges()).toBeUndefined()
  expect(hit()).toBe(10)
})

it('blocks healing for four rounds and inflicts fifty points of strong bleeding on each of three rounds', () => {
  const { battle, owner, opponent, use } = petBattle('pet_dimusen', ['skill_siweichuanji', 'skill_sanweiqielie'])
  const target = opponent.activePet
  target.attributeSystem.updateBaseValue('maxHp', 10000)
  target.currentHp = target.stat.maxHp
  const skill = owner.activePet.skills[0]!
  const setup = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, skill)
  const restore = () => heal(new HealContext(setup, skill, target, 20))
  use('skill_siweichuanji')
  use('skill_sanweiqielie')
  const initialHp = target.currentHp
  for (let round = 1; round <= 4; round++) {
    restore()
    expect(target.currentHp).toBe(initialHp - 50 * Math.min(3, round - 1))
    waitTurn(battle)
  }
  restore()
  expect(target.currentHp).toBe(initialHp - 150 + 20)
})

it('doubles repeat confusion chance on the second attempt and resets it when another skill is used', () => {
  const { battle, opponent, use } = petBattle('pet_dimusen', ['skill_liuweicaokong', 'skill_ningjubo'])
  const confused = () => opponent.activePet.marks.some(mark => mark.isActive && mark.baseId === 'mark_hunluan')
  vi.spyOn(battle, 'random').mockReturnValue(0.45)
  use('skill_liuweicaokong')
  expect(confused()).toBe(false)
  use('skill_ningjubo')
  use('skill_liuweicaokong')
  expect(confused()).toBe(false)
  use('skill_liuweicaokong')
  expect(confused()).toBe(true)
})

it.each([
  [54, 1, 39],
  [55, 2, 0],
])('spends the additional forty rage when starting at %i rage', (rage, levels, remaining) => {
  const { battle, owner } = petBattle('pet_dimusen', ['skill_yinzibaozha'])
  const pet = owner.activePet
  const skill = pet.skills[0]!
  owner.currentRage = rage
  const cast = new UseSkillContext(new TurnContext(battle), owner, pet, skill.target, skill)
  cast.setSureHit()
  expect(battle.phaseManager.run(new SkillPhase(cast)).success).toBe(true)
  expect(owner.currentRage).toBe(remaining)
  expect(
    pet.marks.filter(mark => mark.isActive && /^stat_stage_.*_up$/.test(mark.baseId)).map(mark => mark.stack),
  ).toEqual([levels])
})

it('uses the post-cost rage for 自旋之光 and applies the 35% speed chance independently', () => {
  const { battle, owner, opponent, use } = petBattle('pet_dimusen', ['skill_jiasuzixuan', 'skill_zixuanzhiguang'])
  const self = owner.activePet
  const target = opponent.activePet
  target.attributeSystem.updateBaseValue('maxHp', 10000)
  target.currentHp = target.stat.maxHp
  const stage = (stat: string) =>
    self.marks.find(mark => mark.isActive && mark.baseId === `stat_stage_${stat}_up`)?.stack ?? 0
  const random = vi.spyOn(battle, 'random').mockReturnValue(0.35)
  use('skill_jiasuzixuan')
  expect(stage('spe')).toBe(0)
  random.mockReturnValue(0.349)
  use('skill_jiasuzixuan')
  expect(stage('spe')).toBe(1)
  const chance = (10 + Math.floor((owner.maxRage - 20) / 2)) / 100
  random.mockReturnValue(chance)
  use('skill_zixuanzhiguang')
  expect(stage('spa')).toBe(0)
  random.mockReturnValue(chance - 0.001)
  use('skill_zixuanzhiguang')
  expect(stage('spa')).toBe(1)
})
