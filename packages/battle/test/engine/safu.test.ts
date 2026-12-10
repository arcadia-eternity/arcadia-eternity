import { expect, it, vi } from 'vitest'
import { petBattle, strike, waitTurn } from './original-pet-battle'

const summon = 'skill_huoyanpucong'
const impact = 'skill_rongyanchongji'
const child = 'skill_lieyanzhizi'

it('火焰仆从持续五回合并提高火系伤害和熔岩冲击的连击数', () => {
  const { battle, owner, opponent, use } = petBattle('pet_safu', [impact, summon])
  const self = owner.activePet
  const target = opponent.activePet
  vi.spyOn(battle, 'random').mockReturnValue(0.95)
  const count = () => use(impact, owner, false).multihitResult
  expect(count()).toBe(1)
  expect(strike(battle, self, target, 20).hpLoss).toBe(20)
  use(summon)
  expect(count()).toBe(2)
  expect(strike(battle, self, target, 20).hpLoss).toBe(30)
  for (let i = 0; i < 5; i++) waitTurn(battle)
  expect(count()).toBe(1)
})

it('把仆从转化为烈焰之子时保留本击伤害，下一击仅附加一次伤害', () => {
  const { owner, opponent, battle, use } = petBattle('pet_safula', ['skill_chongfeng', summon, child])
  const self = owner.activePet
  const has = (id: string) => self.marks.some(mark => mark.baseId === id && mark.isActive)
  use(child, owner, false)
  expect(has('mark_lieyanzhizi')).toBe(false)
  use(summon)
  use(child)
  expect(has('mark_huoyanpucong')).toBe(false)
  expect(has('mark_lieyanzhizi')).toBe(true)
  const target = opponent.activePet
  target.currentHp = target.stat.maxHp
  expect(strike(battle, self, target, 20).hpLoss).toBe(120)
  expect(has('mark_lieyanzhizi')).toBe(false)
  expect(strike(battle, self, target, 20).hpLoss).toBe(20)
})

it('极热在属性技能出手时烧伤对手，熔石和熔火之种读取对手的烧伤', () => {
  const seed = 'skill_ronghuozhizhong'
  const wave = 'skill_rongyanhuolang'
  const { opponent, battle, use } = petBattle('pet_safula', [seed, wave, 'skill_jiare'], 'mark_emblem_rongshi')
  const has = (id: string) => opponent.activePet.marks.some(mark => mark.baseId === id && mark.isActive)
  const roll = vi.spyOn(battle, 'random').mockReturnValue(0.5)
  use(seed)
  expect(has('stat_stage_spd_down')).toBe(true)
  expect(has('stat_stage_spa_down')).toBe(false)
  const baseline = use(wave)
  expect(baseline.power).toBe(75)
  roll.mockReturnValue(0.499)
  use('skill_jiare')
  expect(has('mark_shaoshang')).toBe(true)
  use(seed)
  expect(has('stat_stage_spa_down')).toBe(true)
  opponent.activePet.currentHp = opponent.activePet.stat.maxHp
  const boosted = use(wave)
  expect(boosted.power).toBe(125)
  expect(boosted.critRate).toBe(baseline.critRate + 5)
})

it('熔岩元素有仆从时恢复13%体力 噬体烈焰在受到攻击后反弹35点', () => {
  const elemental = 'skill_rongyanyuansu'
  const { owner, opponent, battle, use } = petBattle('pet_safula', [elemental, summon, 'skill_shitilieyan'])
  const self = owner.activePet
  self.currentHp = 100
  use(elemental)
  expect(self.currentHp).toBe(100)
  use(summon)
  use(elemental)
  expect(self.currentHp).toBe(100 + Math.floor(self.stat.maxHp * 0.13))
  use('skill_shitilieyan')
  const before = opponent.activePet.currentHp
  strike(battle, opponent.activePet, self, 20)
  expect(opponent.activePet.currentHp).toBe(before - 35)
})

it('烈焰群袭即使未命中也按抽出的连击数结算烈焰之子', () => {
  const attack = 'skill_lieyanqunxi'
  const { owner, battle, use } = petBattle('pet_safula', [attack])
  const hasChild = () => owner.activePet.marks.some(mark => mark.baseId === 'mark_lieyanzhizi' && mark.isActive)
  const nativeRandomInt = battle.randomInt.bind(battle)
  let rolled = 2
  vi.spyOn(battle, 'randomInt').mockImplementation((min, max) =>
    min === 2 && max === 3 ? nativeRandomInt(rolled, rolled) : nativeRandomInt(min, max),
  )
  expect(use(attack, owner, false).multihitResult).toBe(2)
  expect(hasChild()).toBe(false)
  rolled = 3
  expect(use(attack, owner, false).multihitResult).toBe(3)
  expect(hasChild()).toBe(true)
})

it('灼热新星暴击率增加25%且只有暴击时召回仆从', () => {
  const nova = 'skill_zhuorexinxing'
  const { owner, opponent, battle, use } = petBattle('pet_safula', [nova])
  const hasServant = () => owner.activePet.marks.some(mark => mark.baseId === 'mark_huoyanpucong' && mark.isActive)
  const roll = vi.spyOn(battle, 'random').mockReturnValue(0.99)
  const failedCrit = use(nova)
  expect(failedCrit.critRate).toBe(owner.activePet.stat.critRate + 25)
  expect(failedCrit.crit).toBe(false)
  expect(hasServant()).toBe(false)
  opponent.activePet.currentHp = opponent.activePet.stat.maxHp
  roll.mockReturnValue(0)
  expect(use(nova).crit).toBe(true)
  expect(hasServant()).toBe(true)
})
