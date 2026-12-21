import {
  addMark,
  AddMarkContext,
  DetermineSelectionsContext,
  EffectContext,
  EffectTrigger,
  SwitchPetContext,
  SwitchPetPhase,
  TurnContext,
  type Pet,
} from '@arcadia-eternity/battle/engine'
import { expect, it } from 'vitest'
import { petBattle, officialMark, strike, waitTurn } from './original-pet-battle'
const mark = (pet: Pet, id: string) => pet.marks.find(m => m.isActive && m.baseId === id)

it('幻象黑幕需要迷惘 只封锁对手主动换场 五回合后解除', () => {
  const reserve = { species: 'pet_dilan', skills: ['skill_paida'] }
  const { battle, owner, opponent, use } = petBattle(
    'pet_salaier',
    ['skill_renxinpoce', 'skill_huanxiangheimu'],
    undefined,
    undefined,
    [reserve],
    [reserve, reserve],
  )
  const blocked = (player = opponent) => {
    const options = [...player.getAvailableSwitch(), ...player.getAvailableSkills()]
    const ctx = new DetermineSelectionsContext(battle, player, options)
    battle.applyEffects(ctx, EffectTrigger.OnDetermineSelections)
    return ctx.disabledOptions.map(o => o.type)
  }
  use('skill_huanxiangheimu')
  expect(blocked()).toEqual([])
  use('skill_renxinpoce')
  use('skill_huanxiangheimu')
  expect(blocked(owner)).toEqual([])
  for (let i = 0; i < 5; i++) {
    expect(blocked()).toEqual(['switch-pet'])
    waitTurn(battle)
  }
  expect(blocked()).toEqual([])
})

it('狭缝游走需要邪念与两只存活差距 仅抵挡两回合致死伤害', () => {
  const foe = { species: 'pet_dilan', skills: ['skill_paida'] }
  const { battle, owner, opponent, use } = petBattle(
    'pet_salaier',
    ['skill_xiafengyouzou'],
    undefined,
    undefined,
    [],
    [foe, foe, foe],
  )
  const self = owner.activePet
  use('skill_xiafengyouzou')
  expect(mark(self, 'mark_busi_lianghuihe')).toBeUndefined()
  strike(battle, self, opponent.activePet, 10)
  use('skill_xiafengyouzou')
  for (let i = 0; i < 2; i++) {
    strike(battle, opponent.activePet, self, 9999)
    expect(self.currentHp).toBe(1)
    waitTurn(battle)
  }
  strike(battle, opponent.activePet, self, 9999)
  expect(self.currentHp).toBe(0)
})

it.each([
  [undefined, 30],
  ['mark_emblem_weishe', 50],
] as const)('荼毒配合%s按实际伤害获得邪念 世间万恶只计一次', (emblem, percent) => {
  const { battle, owner, opponent, use } = petBattle(
    'pet_salaier',
    ['skill_renxinpoce', 'skill_shijianwane', 'skill_xuanpinkongying'],
    emblem,
  )
  const self = owner.activePet,
    foe = opponent.activePet
  const speed = self.actualStat.spe
  expect(strike(battle, self, foe, 100).hpLoss).toBe(100)
  expect(self.actualStat.spe).toBe(speed + percent)
  const hit = use('skill_shijianwane').damageSummary!.totalHpLoss
  const total = hit + percent
  expect(mark(self, 'mark_xienian')?.stack).toBe(total)
  self.currentHp = 1
  use('skill_xuanpinkongying')
  expect(self.currentHp).toBe(1 + Math.floor((2 * total) / 3))
  expect(self.actualStat.spe).toBe(speed + total - Math.ceil(total / 3))
})

it.each([
  [0, 0],
  [200, 1],
  [201, 2],
  [500, 2],
  [501, 3],
])('枭魔遁邪在%d点邪念时强化物攻物防%d级', (n, expected) => {
  const { battle, owner, use } = petBattle('pet_salaier', ['skill_xiaomodunxie'])
  const self = owner.activePet
  const effect = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, self.skills[0]!)
  if (n) addMark(new AddMarkContext(effect, self, officialMark('mark_xienian'), n))
  use('skill_xiaomodunxie', owner, false)
  expect(mark(self, 'stat_stage_atk_up')).toBeUndefined()
  use('skill_xiaomodunxie')
  for (const stat of ['atk', 'def']) expect(mark(self, 'stat_stage_' + stat + '_up')?.stack ?? 0).toBe(expected)
})

it('虚伪只在迷惘期间限制连击 明辨是非按邪念结算并解除物攻惩罚', () => {
  const { battle, owner, opponent, use } = petBattle(
    'pet_salaier',
    ['skill_renxinpoce', 'skill_caomujiebing_xuwei', 'skill_mingbianshifei'],
    undefined,
    undefined,
    [],
    [{ species: 'pet_dilante', skills: ['skill_shuiqiangliansha'] }],
  )
  const foe = opponent.activePet
  const atk = foe.actualStat.atk
  use('skill_renxinpoce')
  use('skill_caomujiebing_xuwei')
  expect(use('skill_shuiqiangliansha', opponent, false).multihitResult).toBe(1)
  strike(battle, owner.activePet, foe, 10)
  expect(foe.actualStat.atk).toBe(atk - 30)
  const hp = foe.currentHp
  const amount = mark(owner.activePet, 'mark_xienian')!.stack
  use('skill_mingbianshifei')
  expect(foe.currentHp).toBe(hp - amount)
  expect(foe.actualStat.atk).toBe(atk)
  expect(mark(foe, 'mark_xuwei')).toBeUndefined()
  expect(use('skill_shuiqiangliansha', opponent, false).multihitResult).toBeGreaterThan(1)
})

it('主动换下时传递一半邪念 弑魂本能仅在当回合未受伤时免怒', () => {
  const { battle, owner, opponent, use } = petBattle(
    'pet_salaier',
    ['skill_zhuzhouweinue', 'skill_shihunbenneng'],
    undefined,
    undefined,
    [{ species: 'pet_dilan', skills: ['skill_paida'] }],
  )
  expect(use('skill_shihunbenneng', owner, false).rage).toBe(0)
  strike(battle, opponent.activePet, owner.activePet, 1)
  expect(use('skill_shihunbenneng', owner, false).rage).toBe(40)
  waitTurn(battle)
  expect(use('skill_shihunbenneng', owner, false).rage).toBe(0)
  use('skill_zhuzhouweinue')
  const half = Math.floor(mark(owner.activePet, 'mark_xienian')!.stack / 2)
  const change = new SwitchPetContext(new TurnContext(battle), owner, owner.team[1]!)
  expect(battle.phaseManager.run(new SwitchPetPhase(change)).success).toBe(true)
  expect(mark(owner.activePet, 'mark_xienian')?.stack).toBe(half)
})
