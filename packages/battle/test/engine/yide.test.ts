import { afterEach, expect, it, vi } from 'vitest'
import { advanceDeferredTurn } from './deferred-scenario'
import { duringNextTurn, petBattle, strike, waitTurn } from './original-pet-battle'

const evolved = 'pet_foluoyide'
afterEach(() => vi.restoreAllMocks())

it('日月按双方当回合造成的伤害切换 平手与再次进场保留当前状态', () => {
  const { battle, owner, opponent, use } = petBattle(
    evolved,
    ['skill_chongzhuang', 'skill_yuehuoshu', 'skill_xingrunshu'],
    'mark_emblem_xingrun',
    undefined,
    [{ species: 'pet_dilan', skills: ['skill_paida'] }],
  )
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
  opponent.activePet.attributeSystem.updateBaseValue('maxHp', 2000)
  opponent.activePet.currentHp = 2000
  const pet = owner.activePet
  const eclipses = () =>
    pet.marks
      .filter(mark => mark.isActive && ['mark_rishi', 'mark_yueshi'].includes(mark.baseId))
      .map(mark => mark.baseId)
  expect(eclipses()).toEqual(['mark_rishi'])
  expect(use('skill_yuehuoshu', owner, false).power).toBe(75)

  advanceDeferredTurn(battle, 'wait', 'cast')
  expect(eclipses()).toEqual(['mark_yueshi'])
  expect(use('skill_yuehuoshu', owner, false).power).toBe(125)
  const star = use('skill_xingrunshu')
  expect(star.rage).toBe(30)
  expect(star.crit).toBe(true)

  waitTurn(battle)
  expect(eclipses()).toEqual(['mark_yueshi'])
  advanceDeferredTurn(battle, 'switch', 'wait')
  advanceDeferredTurn(battle, 'switch', 'wait')
  expect(owner.activePet).toBe(pet)
  expect(eclipses()).toEqual(['mark_yueshi'])

  advanceDeferredTurn(battle, 'cast', 'wait')
  expect(eclipses()).toEqual(['mark_rishi'])
})

it('日沐在日蚀命中时回复17% 星涌只降低下一回合的伤害', () => {
  const { battle, owner, opponent, use } = petBattle(evolved, ['skill_rimu', 'skill_xingyong'])
  opponent.activePet.attributeSystem.updateBaseValue('maxHp', 2000)
  opponent.activePet.currentHp = 2000
  const pet = owner.activePet
  pet.currentHp = Math.floor(pet.stat.maxHp / 2)
  const starting = pet.currentHp
  use('skill_rimu', owner, false)
  expect(pet.currentHp).toBe(starting)
  use('skill_rimu')
  expect(pet.currentHp).toBe(starting + Math.floor((pet.stat.maxHp * 17) / 100))

  use('skill_xingyong')
  const hit = () => strike(battle, opponent.activePet, pet, 20).hpLoss
  expect(hit()).toBe(20)
  expect(
    duringNextTurn(battle, () => {
      use('skill_xingyong')
      return hit()
    }),
  ).toBe(13)
  expect(duringNextTurn(battle, hit)).toBe(13)
  expect(hit()).toBe(20)
})

it('树人缠绕只在体力不高于半数的回合末扣除35点 自然免疫能挡住缠绕', () => {
  const { battle, owner, opponent, use } = petBattle(
    evolved,
    ['skill_shurenchanrao'],
    undefined,
    undefined,
    [],
    [{ species: evolved, skills: ['skill_ziranmianyi'] }],
  )
  const target = opponent.activePet
  target.attributeSystem.updateBaseValue('maxHp', 1000)
  target.currentHp = 501
  use('skill_shurenchanrao')
  waitTurn(battle)
  expect(target.currentHp).toBe(501)
  target.currentHp = 500
  waitTurn(battle)
  expect(target.currentHp).toBe(465)
  expect(owner.activePet.currentHp).toBe(owner.activePet.stat.maxHp)

  const second = petBattle(
    evolved,
    ['skill_shurenchanrao'],
    undefined,
    undefined,
    [],
    [{ species: evolved, skills: ['skill_ziranmianyi'] }],
  )
  second.use('skill_ziranmianyi', second.opponent)
  second.use('skill_shurenchanrao')
  expect(second.opponent.activePet.marks.some(mark => mark.baseId === 'mark_chanrao' && mark.isActive)).toBe(false)
})
