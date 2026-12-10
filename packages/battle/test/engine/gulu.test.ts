import { DamageType } from '@arcadia-eternity/const'
import { EffectTrigger, TurnContext, UseSkillContext, type Pet } from '@arcadia-eternity/battle/engine'
import { expect, it } from 'vitest'
import { petBattle, strike, waitTurn } from './original-pet-battle'

const clear = 'skill_qingtanghuoguo'
const steam = 'skill_gaowenzhengqi'
const oil = 'skill_lajiaoyou'
const chili = 'skill_mianyilajiao'
const pellet = 'skill_zibudahuandan'
const broth = 'pet_gulumu'
const has = (pet: Pet, id: string) => pet.marks.some(mark => mark.isActive && mark.baseId === id)

it('咕噜的清汤只在自己使用带辣字技能后转为麻辣 再用清汤火锅可以切回', () => {
  const { owner, opponent, use } = petBattle(
    'pet_gulu',
    [clear, steam, 'skill_malatang'],
    undefined,
    undefined,
    [],
    [{ species: broth, skills: [chili] }],
  )
  const pet = owner.activePet
  use(clear, owner, false)
  expect(has(pet, 'mark_qingtang')).toBe(false)
  use(clear)
  use(chili, opponent)
  expect(has(pet, 'mark_qingtang')).toBe(true)
  use(steam)
  expect(has(pet, 'mark_qingtang')).toBe(true)
  use('skill_malatang', owner, false)
  expect(has(pet, 'mark_qingtang')).toBe(false)
  expect(has(pet, 'mark_mala')).toBe(true)
  use(clear)
  expect(has(pet, 'mark_qingtang')).toBe(true)
  expect(has(pet, 'mark_mala')).toBe(false)
})

it('高温蒸汽只在清汤时施加烫伤 受特攻后额外扣除最大体力的13% 三回合消退', () => {
  const { battle, owner, opponent, use } = petBattle(broth, [clear, steam])
  const target = opponent.activePet
  use(steam)
  expect(has(target, 'mark_tangshang')).toBe(false)
  use(clear)
  use(steam)
  expect(has(target, 'mark_tangshang')).toBe(true)
  const before = target.currentHp
  strike(battle, owner.activePet, target, 1)
  expect(target.currentHp).toBe(before - 1)
  strike(battle, owner.activePet, target, 1, DamageType.Special)
  expect(target.currentHp).toBe(before - 2 - Math.floor(target.stat.maxHp * 0.13))
  waitTurn(battle)
  waitTurn(battle)
  waitTurn(battle)
  expect(has(target, 'mark_tangshang')).toBe(false)
})

it.each([false, true])('麻辣击败回复和清汤纹章反伤随大还丹翻倍（携带大还丹 %s）', enhanced => {
  const amount = enhanced ? 110 : 55
  const attacker = petBattle(broth, [clear, chili, pellet])
  attacker.use(clear)
  attacker.use(chili)
  if (enhanced) attacker.use(pellet)
  const pet = attacker.owner.activePet
  pet.currentHp = 1
  const target = attacker.opponent.activePet
  strike(attacker.battle, pet, target, target.currentHp)
  expect(pet.currentHp).toBe(1 + amount)

  const defender = petBattle(broth, [clear, oil, pellet], 'mark_emblem_qingtang')
  defender.use(clear)
  if (enhanced) defender.use(pellet)
  const killer = defender.opponent.activePet
  const enemyHp = killer.currentHp
  strike(defender.battle, killer, defender.owner.activePet, defender.owner.activePet.currentHp)
  expect(killer.currentHp).toBe(enemyHp - amount)
})

it('麻辣提高热辣蒸汽的先制 灼热炭火的烧伤触发辣椒酱威力加成', () => {
  const hotSteam = 'skill_relazhengqi'
  const coal = 'skill_zhuoretanhuo'
  const sauce = 'skill_lajiaojiang'
  const { battle, owner, opponent, use } = petBattle(broth, [clear, hotSteam, coal, sauce])
  const pet = owner.activePet
  const enemy = opponent.activePet
  enemy.attributeSystem.updateBaseValue('maxHp', 5000)
  enemy.currentHp = enemy.stat.maxHp
  const skill = pet.skills.find(skill => skill.baseId === hotSteam)!
  const priority = () => {
    const cast = new UseSkillContext(new TurnContext(battle), owner, pet, skill.target, skill)
    battle.applyEffects(cast, EffectTrigger.BeforeSort, skill)
    return cast.priority
  }
  expect(priority()).toBe(0)
  use(coal)
  expect(has(enemy, 'mark_shaoshang')).toBe(false)
  use(clear)
  expect(use(sauce).power).toBe(90)
  expect(priority()).toBe(1)
  use(coal)
  expect(has(enemy, 'mark_shaoshang')).toBe(true)
  expect(use(sauce).power).toBe(135)
})
