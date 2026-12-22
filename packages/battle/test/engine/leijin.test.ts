import { addMark, AddMarkContext, EffectContext, EffectTrigger, TurnContext } from '@arcadia-eternity/battle/engine'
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

it('疯狂乱打每次未命中独立判定，强化成功后本次使用不再判定', () => {
  const skill = 'skill_fengkuangluanda'
  const { battle, owner, use } = petBattle('pet_leijinnade', [skill])
  const stages = () => owner.activePet.marks.find(mark => mark.baseId === 'stat_stage_atk_up')?.stack ?? 0
  const draw = vi.spyOn(battle, 'random').mockReturnValue(0.5)
  use(skill, owner, false)
  expect(stages()).toBe(0)

  // First strike rolls crit and misses the boost. The second strike succeeds.
  draw.mockClear().mockReturnValueOnce(0.9).mockReturnValueOnce(0.5).mockReturnValue(0.49)
  const cast = use(skill, owner, false)
  expect(stages()).toBe(1)
  expect(draw).toHaveBeenCalledTimes(cast.multihitResult + 2)
  use(skill, owner, false)
  expect(stages()).toBe(2)
  use(skill)
  expect(stages()).toBe(2)
})
