import {
  addMark,
  AddMarkContext,
  EffectContext,
  EffectTrigger,
  TurnContext,
  UseSkillContext,
  type Pet,
} from '@arcadia-eternity/battle/engine'
import { expect, it } from 'vitest'
import { officialMark, petBattle, strike, waitTurn } from './original-pet-battle'

const positive = 'mark_zhengdianji'
const negative = 'mark_fudianji'
const allPoles = [positive, negative]

function setup(skills: string[], equipEmblem = false) {
  const fixture = petBattle(
    'pet_shandianqilin',
    skills,
    equipEmblem ? 'mark_emblem_zhengfu' : undefined,
    undefined,
    [],
    [{ species: 'pet_tabiqiu', skills: ['skill_youchuo'] }],
  )
  const { battle, owner, opponent } = fixture
  const self = owner.activePet
  const target = opponent.activePet
  function setPolarity(pet: Pet, id: string) {
    const setup = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, self.skills[0]!)
    addMark(new AddMarkContext(setup, pet, officialMark(id), 1))
  }
  function cast(id: string) {
    target.currentHp = target.stat.maxHp
    return fixture.use(id)
  }
  return { ...fixture, self, target, setPolarity, cast }
}

const active = (pet: Pet, id: string) => pet.marks.some(mark => mark.isActive && mark.baseId === id)

it('rolls one exclusive polarity per participant on hit, including repeat casts', () => {
  const { self, target, cast, use } = setup(['skill_dianji'])
  use('skill_dianji', undefined, false)
  expect(allPoles.some(id => active(self, id) || active(target, id))).toBe(false)
  const outcomes = new Set<string>()
  for (let i = 0; i < 16; i++) {
    cast('skill_dianji')
    const pair = [self, target].map(pet => allPoles.filter(id => active(pet, id)))
    expect(pair.map(ids => ids.length)).toEqual([1, 1])
    outcomes.add(pair.map(ids => ids[0]).join('/'))
  }
  expect(outcomes.size).toBeGreaterThan(2)
})

it('equipment checks both actual polarities for direct attack damage and round rage', () => {
  const { self, target, owner, opponent, setPolarity, battle } = setup(['skill_dianguangzhao'], true)
  expect(strike(battle, self, target, 100).hpLoss).toBe(100)
  setPolarity(self, positive)
  expect(strike(battle, self, target, 100).hpLoss).toBe(115)
  setPolarity(target, positive)
  target.currentHp = target.stat.maxHp
  expect(strike(battle, self, target, 100).hpLoss).toBe(125)
  setPolarity(self, negative)
  expect(strike(battle, target, self, 100).hpLoss).toBe(85)
  owner.currentRage = opponent.currentRage = 0
  waitTurn(battle)
  expect(owner.currentRage).toBe(self.stat.ragePerTurn + 5)
  expect(opponent.currentRage).toBe(target.stat.ragePerTurn)
})

it('distinguishes matching, opposite and missing poles for the two electric status skills', () => {
  const { self, target, setPolarity, cast } = setup([
    'skill_diancijixu',
    'skill_dianguangshandong',
    'skill_diancihexin',
  ])
  cast('skill_diancijixu')
  expect(active(self, 'stat_stage_spa_up')).toBe(false)
  cast('skill_dianguangshandong')
  expect(active(target, 'stat_stage_spd_down')).toBe(true)
  cast('skill_diancihexin')
  expect(active(self, 'stat_stage_atk_up')).toBe(false)
  setPolarity(self, positive)
  setPolarity(target, negative)
  cast('skill_diancijixu')
  expect(active(self, 'stat_stage_spa_up')).toBe(false)
  setPolarity(target, positive)
  cast('skill_diancijixu')
  expect(active(self, 'stat_stage_spa_up')).toBe(true)
  cast('skill_dianguangshandong')
  expect(active(target, 'stat_stage_spe_down')).toBe(true)
  cast('skill_diancihexin')
  expect(active(self, 'stat_stage_atk_up')).toBe(true)
})

it('distinguishes the dual-positive pulse from the matching-polarity explosion', () => {
  const { self, target, cast, setPolarity } = setup(['skill_diancimaichong', 'skill_dianguangbaopo'])
  expect(cast('skill_diancimaichong').power).toBe(75)
  setPolarity(self, positive)
  setPolarity(target, positive)
  expect(cast('skill_diancimaichong').power).toBe(150)
  setPolarity(self, negative)
  expect(cast('skill_dianguangbaopo').power).toBe(80)
  setPolarity(target, negative)
  expect(cast('skill_diancimaichong').power).toBe(75)
  expect(cast('skill_dianguangbaopo').power).toBe(160)
})

it('uses negative polarity for priority and tests direction for recovery and paralysis', () => {
  const { self, target, owner, battle, setPolarity, cast } = setup([
    'skill_diancixiyin',
    'skill_diancishansha',
    'skill_diancifengbao',
  ])
  const attraction = self.skills[0]!
  function priority() {
    const ctx = new UseSkillContext(new TurnContext(battle), owner, self, attraction.target, attraction)
    battle.applyEffects(ctx, EffectTrigger.BeforeSort, attraction)
    return ctx.priority
  }
  const normal = priority()
  setPolarity(self, negative)
  setPolarity(target, positive)
  expect(priority()).toBe(normal + 1)
  self.currentHp = 1
  cast('skill_diancishansha')
  expect(self.currentHp).toBe(1 + Math.floor(self.stat.maxHp * 0.13))
  cast('skill_diancifengbao')
  expect(active(target, 'mark_mabi')).toBe(false)
  setPolarity(self, positive)
  setPolarity(target, negative)
  cast('skill_diancifengbao')
  expect(active(target, 'mark_mabi')).toBe(true)
})

it('caps direct attacks for three rounds when wearing the electric coat', () => {
  const { self, target, battle, cast } = setup(['skill_dianguangwaiyi'])
  cast('skill_dianguangwaiyi')
  for (let turn = 0; turn < 3; turn++) {
    self.currentHp = self.stat.maxHp
    expect(strike(battle, target, self, 180).hpLoss).toBe(100)
    waitTurn(battle)
  }
  self.currentHp = self.stat.maxHp
  expect(strike(battle, target, self, 180).hpLoss).toBe(180)
})

it('floors piercing damage only for two negative poles and drains rage only for opposite poles', () => {
  const { self, target, owner, opponent, battle, setPolarity } = setup(['skill_dianguangchuanji', 'skill_diancinuhou'])
  const roar = self.skills[1]!
  function roarOnHit() {
    const cast = new UseSkillContext(new TurnContext(battle), owner, self, roar.target, roar)
    cast.updateActualTarget()
    battle.applyEffects(cast, EffectTrigger.OnHit, roar)
  }
  expect(strike(battle, self, target, 40).hpLoss).toBe(40)
  setPolarity(self, negative)
  setPolarity(target, negative)
  expect(strike(battle, self, target, 40).hpLoss).toBe(100)
  opponent.currentRage = 50
  roarOnHit()
  expect(opponent.currentRage).toBe(50)
  setPolarity(target, positive)
  roarOnHit()
  expect(opponent.currentRage).toBe(40)
})
