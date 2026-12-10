import { addMark, AddMarkContext, EffectContext, EffectTrigger, TurnContext } from '@arcadia-eternity/battle/engine'
import { DamageType } from '@arcadia-eternity/const'
import { expect, it } from 'vitest'
import { officialMark, petBattle, strike, waitTurn } from './original-pet-battle'

it('毒牙需要命中，保留五回合且只增加物攻伤害', () => {
  const { battle, owner, opponent, use } = petBattle('pet_kasiqi', ['skill_binglengduya'])
  const self = owner.activePet
  const target = opponent.activePet
  const fang = () => target.marks.find(mark => mark.isActive && mark.baseId === 'mark_duya')
  use('skill_binglengduya', owner, false)
  expect(fang()).toBeUndefined()
  use('skill_binglengduya')
  expect(fang()?.duration).toBe(5)
  expect(strike(battle, self, target, 40).hpLoss).toBe(50)
  expect(strike(battle, self, target, 40, DamageType.Special).hpLoss).toBe(40)
  for (let round = 0; round < 5; round++) waitTurn(battle)
  expect(fang()).toBeUndefined()
  expect(strike(battle, self, target, 40).hpLoss).toBe(40)
})

it('毒牙、特性与中毒分别决定毒液强袭和夺命突袭的威力', () => {
  const fang = 'skill_binglengduya'
  const poison = 'skill_qianghuaduye'
  const rush = 'skill_duyeqiangxi'
  const ambush = 'skill_duomingtuxi'
  const { owner, opponent, use } = petBattle('pet_kasiqi', [fang, poison, rush, ambush])
  const target = opponent.activePet
  const poisoned = () => target.marks.some(mark => mark.isActive && mark.baseId === 'mark_zhongdu')
  use(poison)
  expect(poisoned()).toBe(false)
  expect(use(rush, owner, false).power).toBe(80)
  expect(use(ambush, owner, false).power).toBe(100)
  target.currentHp = target.stat.maxHp
  use(fang)
  expect(use(rush, owner, false).power).toBe(125)
  expect(use(ambush, owner, false).power).toBe(105)
  target.currentHp = target.stat.maxHp
  use(poison)
  expect(poisoned()).toBe(true)
  expect(use(ambush, owner, false).power).toBe(165)
})

it('百年冰晶的额外特防检查对手毒牙，百年蜕变只清自身不良', () => {
  const { owner, opponent, use } = petBattle(
    'pet_kasiqi',
    ['skill_bainianbingjing', 'skill_binglengduya', 'skill_bainiantuibian'],
    undefined,
    undefined,
    [],
    [{ species: 'pet_kasiqi', skills: ['skill_binglengduya', 'skill_qianghuaduye'] }],
  )
  const has = (pet: typeof owner.activePet, id: string) => pet.marks.some(mark => mark.isActive && mark.baseId === id)
  use('skill_bainianbingjing')
  expect(has(owner.activePet, 'stat_stage_atk_up')).toBe(true)
  expect(has(owner.activePet, 'stat_stage_spd_up')).toBe(false)
  use('skill_binglengduya')
  use('skill_bainianbingjing')
  expect(has(owner.activePet, 'stat_stage_spd_up')).toBe(true)
  use('skill_binglengduya', opponent)
  use('skill_qianghuaduye', opponent)
  expect(has(owner.activePet, 'mark_zhongdu')).toBe(true)
  use('skill_bainiantuibian')
  expect(has(owner.activePet, 'mark_zhongdu')).toBe(false)
  expect(has(owner.activePet, 'stat_stage_spd_up')).toBe(true)
})

it('夺命蛇舞检查当前体力的严格边界，蛇形纹章检查速度强化', () => {
  const { owner, use } = petBattle('pet_kasiqi', ['skill_duomingshewu', 'skill_jisusheying'], 'mark_emblem_shexing')
  owner.activePet.currentHp = 100
  const baseline = use('skill_duomingshewu', owner, false)
  expect(baseline.critRate).toBe(owner.activePet.stat.critRate)
  owner.activePet.currentHp = 99
  expect(use('skill_duomingshewu', owner, false).critRate).toBe(baseline.critRate + 35)
  use('skill_jisusheying')
  expect(use('skill_duomingshewu', owner, false).accuracy).toBe(Math.min(100, baseline.accuracy + 10))
})

it('毒液攻击命中中毒目标增加四成伤害，极寒牙袭只在该状态下弱化特防', () => {
  const { battle, owner, opponent, use } = petBattle('pet_kasiqi', ['skill_duyegongji', 'skill_jihanyaxi'])
  const self = owner.activePet
  const target = opponent.activePet
  const reduced = () => target.marks.some(mark => mark.baseId === 'stat_stage_spd_down' && mark.isActive)
  expect(strike(battle, self, target, 50).hpLoss).toBe(50)
  use('skill_jihanyaxi')
  expect(reduced()).toBe(false)
  const setup = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, owner.activePet.skills[0]!)
  addMark(new AddMarkContext(setup, target, officialMark('mark_zhongdu')))
  target.currentHp = target.stat.maxHp
  expect(strike(battle, self, target, 50).hpLoss).toBe(70)
  use('skill_jihanyaxi', owner, false)
  expect(reduced()).toBe(false)
  use('skill_jihanyaxi')
  expect(reduced()).toBe(true)
})
