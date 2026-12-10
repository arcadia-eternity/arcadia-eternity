import {
  DamageType,
  EffectContext,
  EffectTrigger,
  SwitchPetContext,
  SwitchPetPhase,
  TurnContext,
} from '@arcadia-eternity/battle/engine'
import { StatTypeWithoutHp } from '@arcadia-eternity/const'
import { expect, it } from 'vitest'
import { addStatStage } from '../../src/engine/phase/AddMarkPhase'
import { petBattle, strike, waitTurn } from './original-pet-battle'

const seal = 'skill_yueseyinji'

it.each([false, true])('约瑟印记依能力等级抵挡弱化 印痕只延长攻击能力保护 (%s)', emblem => {
  const { battle, owner, use } = petBattle(
    'pet_yuemiya',
    [seal, 'skill_shiguangchendian'],
    emblem ? 'mark_emblem_yinhen' : undefined,
  )
  const self = owner.activePet
  const setup = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, self.skills[0]!)
  const boost = (stat: string) =>
    self.marks.find(mark => mark.isActive && mark.baseId === `stat_stage_${stat}_up`)?.stack ?? 0
  use('skill_shiguangchendian')
  expect(boost('def')).toBe(1)
  expect(boost('spd')).toBe(0)
  use(seal)
  use('skill_shiguangchendian')
  expect(boost('def')).toBe(2)
  expect(boost('spd')).toBe(1)
  addStatStage(setup, self, StatTypeWithoutHp.def, -1)
  expect(boost('def')).toBe(1)
  addStatStage(setup, self, StatTypeWithoutHp.def, -1)
  expect(boost('def')).toBe(1)
  addStatStage(setup, self, StatTypeWithoutHp.spa, 2)
  addStatStage(setup, self, StatTypeWithoutHp.spa, -1)
  expect(boost('spa')).toBe(emblem ? 2 : 1)
})

it('纪念只交给被击败后接替上场的精灵 并以180点为抵挡边界', () => {
  const { battle, owner, opponent } = petBattle('pet_yuemi', [seal], undefined, undefined, [
    { species: 'pet_dilan', skills: ['skill_paida'] },
  ])
  const first = owner.activePet
  const reserve = owner.team[1]!
  const swap = (index: number) => {
    const event = new SwitchPetContext(new TurnContext(battle), owner, owner.team[index]!)
    expect(battle.phaseManager.run(new SwitchPetPhase(event)).success).toBe(true)
  }
  const protectedAlly = () => reserve.marks.some(mark => mark.isActive && mark.baseId === 'mark_jinian')
  swap(1)
  expect(protectedAlly()).toBe(false)
  swap(0)
  strike(battle, opponent.activePet, first, first.currentHp, DamageType.Effect)
  expect(first.isAlive).toBe(false)
  swap(1)
  expect(protectedAlly()).toBe(true)
  expect(strike(battle, opponent.activePet, reserve, 179, DamageType.Special).hpLoss).toBe(0)
  expect(strike(battle, opponent.activePet, reserve, 180, DamageType.Physical).hpLoss).toBe(180)
  waitTurn(battle)
  expect(protectedAlly()).toBe(false)
})

it('印记提高光之足迹威力 永恒纪念按实际损失的体力回复', () => {
  const { owner, opponent, use } = petBattle('pet_yuemiya', [seal, 'skill_guangzhizuji', 'skill_yonghengjinian'])
  const target = opponent.activePet
  target.attributeSystem.updateBaseValue('maxHp', 10000)
  target.currentHp = target.stat.maxHp
  const plain = use('skill_guangzhizuji').power
  use(seal)
  expect(use('skill_guangzhizuji').power).toBe(plain + 45)
  owner.activePet.currentHp = 15
  target.currentHp = 12
  use('skill_yonghengjinian')
  expect(owner.activePet.currentHp).toBe(27)
})
