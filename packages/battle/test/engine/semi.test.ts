import {
  AddMarkContext,
  addMark,
  EffectContext,
  EffectTrigger,
  TurnContext,
  type Pet,
} from '@arcadia-eternity/battle/engine'
import { expect, it, vi } from 'vitest'
import { duringNextTurn, officialMark, petBattle, strike, waitTurn } from './original-pet-battle'

function mark(pet: Pet, id: string) {
  return pet.marks.find(candidate => candidate.isActive && candidate.baseId === id)
}

function sturdy(pet: Pet) {
  pet.attributeSystem.updateBaseValue('maxHp', 10000)
  pet.currentHp = pet.stat.maxHp
}

it('resolves healing and 思念 from damage after shield absorption and excludes exactly 100', () => {
  const { battle, owner, opponent } = petBattle('pet_semi', ['skill_zhiyuzhiyuan'])
  const pet = owner.activePet
  const target = opponent.activePet
  vi.spyOn(battle, 'random').mockReturnValue(0)
  pet.currentHp = 1
  expect(mark(pet, 'mark_ability_sinian')).toBeDefined()
  strike(battle, pet, target, 100)
  expect(pet.currentHp).toBe(1)
  expect(mark(pet, 'stat_stage_def_up')).toBeUndefined()
  const event = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, pet.skills[0])
  addMark(new AddMarkContext(event, target, officialMark('mark_zhifanghudun'), 21))
  expect(strike(battle, pet, target, 120).hpLoss).toBe(99)
  expect(pet.currentHp).toBe(1 + Math.floor(pet.stat.maxHp / 4))
  expect(mark(pet, 'stat_stage_def_up')?.stack).toBe(1)
})

it('溢出伤害不会误触发治愈之愿和思念的低伤奖励', () => {
  const { battle, owner, opponent } = petBattle('pet_semi', ['skill_zhiyuzhiyuan'])
  vi.spyOn(battle, 'random').mockReturnValue(0)
  owner.activePet.currentHp = 1
  opponent.activePet.currentHp = 50
  expect(strike(battle, owner.activePet, opponent.activePet, 120)).toMatchObject({ dealtDamage: 120, hpLoss: 50 })
  expect(owner.activePet.currentHp).toBe(1)
  expect(mark(owner.activePet, 'stat_stage_def_up')).toBeUndefined()
})

it.each([
  ['skill_zhimingtouchui', 202],
  ['skill_siniantouchui', 251],
])('%s applies its threshold bonus to the same strike', (skill, expected) => {
  const { battle, owner, opponent } = petBattle('pet_semiya', [skill])
  sturdy(opponent.activePet)
  expect(strike(battle, owner.activePet, opponent.activePet, 100).hpLoss).toBe(100)
  expect(strike(battle, owner.activePet, opponent.activePet, 101).hpLoss).toBe(expected)
})

it('cancels exactly the first status skill after the round that applied 扭曲', () => {
  const { battle, owner, opponent, use } = petBattle(
    'pet_semiya',
    ['skill_niuqu'],
    undefined,
    undefined,
    [],
    [{ species: 'pet_semi', skills: ['skill_juneng'] }],
  )
  const target = opponent.activePet
  strike(battle, owner.activePet, target, 101)
  use('skill_juneng', opponent)
  expect(mark(target, 'stat_stage_atk_up')?.stack).toBe(1)
  waitTurn(battle)
  use('skill_juneng', opponent)
  expect(mark(target, 'stat_stage_atk_up')?.stack).toBe(1)
  expect(mark(target, 'mark_niuqu')).toBeUndefined()
  use('skill_juneng', opponent)
  expect(mark(target, 'stat_stage_atk_up')?.stack).toBe(2)
})

it('applies the 25-point 魔幻 emblem bonus only during the following round', () => {
  const { battle, owner, opponent } = petBattle('pet_semiya', ['skill_shenxi'], 'mark_emblem_mohuan')
  const target = opponent.activePet
  sturdy(target)
  const hit = (damage: number) => strike(battle, owner.activePet, target, damage).hpLoss
  hit(100)
  expect(mark(owner.activePet, 'mark_mohuan')).toBeUndefined()
  hit(101)
  expect(mark(owner.activePet, 'mark_mohuan')?.stack).toBe(25)
  expect(hit(40)).toBe(40)
  expect(duringNextTurn(battle, () => [hit(101), hit(40)])).toEqual([126, 50])
  expect(duringNextTurn(battle, () => hit(40))).toBe(50)
  expect(hit(40)).toBe(40)
})

it('restores full rage only after removing a shield and spends 繁星缭乱 on one incoming strike', () => {
  const { battle, owner, opponent, use } = petBattle('pet_semiya', ['skill_qipiankongjian', 'skill_fanxingliaoluan'])
  const pet = owner.activePet
  const target = opponent.activePet
  sturdy(target)
  use('skill_qipiankongjian')
  expect(owner.currentRage).toBeLessThan(owner.maxRage)
  const event = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, pet.skills[0])
  addMark(new AddMarkContext(event, target, officialMark('mark_zhifanghudun'), 30))
  use('skill_qipiankongjian')
  expect(mark(target, 'mark_zhifanghudun')).toBeUndefined()
  expect(owner.currentRage).toBe(owner.maxRage)
  use('skill_fanxingliaoluan')
  expect(strike(battle, target, pet, 100).hpLoss).toBe(65)
  expect(strike(battle, target, pet, 100).hpLoss).toBe(100)
})

it('doubles ordinary attack power within 魔幻空间 and preserves climax power', () => {
  const { use, opponent } = petBattle('pet_semiya', ['skill_mohuankongjian', 'skill_shenxi', 'skill_fanxingliaoluan'])
  sturdy(opponent.activePet)
  use('skill_mohuankongjian')
  expect(use('skill_shenxi').power).toBe(140)
  expect(use('skill_fanxingliaoluan').power).toBe(165)
})

it('selects two distinct stats after a qualifying 深度窥视 hit', () => {
  const { battle, owner, opponent } = petBattle('pet_semiya', ['skill_shendukuishi'])
  const target = opponent.activePet
  const drops = () =>
    target.marks.filter(candidate => candidate.isActive && /^stat_stage_.*_down$/.test(candidate.baseId))
  strike(battle, owner.activePet, target, 100)
  expect(drops()).toHaveLength(0)
  strike(battle, owner.activePet, target, 101)
  expect(drops()).toHaveLength(2)
  expect(drops().map(candidate => candidate.stack)).toEqual([1, 1])
})
