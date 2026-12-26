import {
  addMark,
  AddMarkContext,
  EffectContext,
  EffectTrigger,
  SwitchPetContext,
  SwitchPetPhase,
  TurnContext,
} from '@arcadia-eternity/battle/engine'
import { expect, it, vi } from 'vitest'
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

it.each([0.149, 0.15])('辉之把二连钉拳每击的降防概率提高到15% %f', draw => {
  const { battle, opponent, use } = petBattle('pet_leijinnade', ['skill_erliandingquan'], 'mark_emblem_huizhi')
  vi.spyOn(battle, 'random').mockReturnValue(draw)
  use('skill_erliandingquan')
  expect(opponent.activePet.marks.find(mark => mark.baseId === 'stat_stage_def_down')?.stack ?? 0).toBe(
    draw === 0.149 ? 2 : 0,
  )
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

it('原始怒火在后备不回怒，换回后按剩余回合继续生效', () => {
  const { battle, owner, use } = petBattle('pet_leijinnade', ['skill_yuanshinuhuo'], undefined, undefined, [
    { species: 'pet_dilan', skills: ['skill_paida'] },
  ])
  const self = owner.activePet
  const remaining = () => self.marks.find(mark => mark.baseId === 'mark_yuanshinuhuo' && mark.isActive)?.duration
  const switchTo = (index: number) => {
    const swap = new SwitchPetContext(new TurnContext(battle), owner, owner.team[index]!)
    expect(battle.phaseManager.run(new SwitchPetPhase(swap)).success).toBe(true)
  }
  use('skill_yuanshinuhuo')
  waitTurn(battle)
  expect(remaining()).toBe(11)
  switchTo(1)
  owner.currentRage = 0
  waitTurn(battle)
  expect(owner.currentRage).toBe(owner.activePet.stat.ragePerTurn)
  switchTo(0)
  expect(remaining()).toBe(11)
  owner.currentRage = 0
  waitTurn(battle)
  expect(owner.currentRage).toBe(self.stat.ragePerTurn + 10)
  expect(remaining()).toBe(10)
})

it('疯狂乱打每次未命中独立判定，同次使用可多次强化', () => {
  const skill = 'skill_fengkuangluanda'
  const { battle, owner, use } = petBattle('pet_leijinnade', [skill])
  const stages = () => owner.activePet.marks.find(mark => mark.baseId === 'stat_stage_atk_up')?.stack ?? 0
  const draw = vi.spyOn(battle, 'random').mockReturnValue(0.5)
  use(skill, owner, false)
  expect(stages()).toBe(0)

  draw.mockClear().mockReturnValue(0.49)
  const cast = use(skill, owner, false)
  expect(cast.multihitResult).toBeGreaterThan(1)
  expect(stages()).toBe(cast.multihitResult)
  expect(draw).toHaveBeenCalledTimes(cast.multihitResult * 2)
  use(skill)
  expect(stages()).toBe(cast.multihitResult)
})
