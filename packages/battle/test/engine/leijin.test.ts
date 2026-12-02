import { addMark, AddMarkContext, EffectContext, EffectTrigger, TurnContext } from '@arcadia-eternity/battle/engine'
import { expect, it } from 'vitest'
import { officialMark, petBattle, waitTurn } from './original-pet-battle'

it('counts each landed nail punch toward dizziness and skips a missed attack', () => {
  const { battle, owner, opponent, use } = petBattle('pet_leijinnade', ['skill_erliandingquan'])
  const counter = 'mark_dingquan'
  const target = opponent.activePet
  const source = owner.activePet.skills[0]
  const effect = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, source)
  addMark(new AddMarkContext(effect, target, officialMark(counter), 19))
  const stacks = () => target.marks.find(mark => mark.baseId === counter && mark.isActive)?.stack ?? 0

  use('skill_erliandingquan', owner, false)
  expect(stacks()).toBe(19)
  use('skill_erliandingquan')
  expect(stacks()).toBe(0)
  expect(target.marks.some(mark => mark.baseId === 'mark_xuanyun' && mark.isActive)).toBe(true)
})

it('reduces the cost of both rage buffs and applies their independent end-of-round gains', () => {
  const primal = 'skill_yuanshinuhuo'
  const adamant = 'skill_jingangnuhuo'
  const { battle, owner, use } = petBattle('pet_leijinnade', [primal, adamant], 'mark_emblem_yuannu')

  expect(use(primal).rage).toBe(0)
  expect(use(adamant).rage).toBe(5)

  owner.currentRage = 0
  waitTurn(battle)
  expect(owner.currentRage).toBe(25 + owner.activePet.stat.ragePerTurn)
})
