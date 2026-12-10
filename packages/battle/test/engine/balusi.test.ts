import type { Pet } from '@arcadia-eternity/battle/engine'
import { DamageType } from '@arcadia-eternity/const'
import { expect, it } from 'vitest'
import { duringNextTurn, petBattle, strike, waitTurn } from './original-pet-battle'

function strawBattle(skills: string[], emblem?: string) {
  return petBattle(
    'pet_balujinsi',
    skills,
    emblem,
    undefined,
    [],
    [{ species: 'pet_balujinsi', skills: ['skill_chongzhuang'] }],
  )
}

const count = (pet: Pet) => pet.marks.find(mark => mark.isActive && mark.baseId === 'mark_daocao')?.stack ?? 0

it('孤单稻草落空不留稻草，命中时暴击并获得六根，每三根使稻草连袭多打一击', () => {
  const { owner, opponent, use, battle } = strawBattle([
    'skill_gudandaocao',
    'skill_daocaolianxi',
    'skill_gaoweidaocao',
  ])
  const caster = owner.activePet
  use('skill_gudandaocao', owner, false)
  expect(count(caster)).toBe(0)
  expect(use('skill_gaoweidaocao').power).toBe(125)
  opponent.activePet.currentHp = opponent.activePet.stat.maxHp
  expect(use('skill_gudandaocao').crit).toBe(true)
  expect(count(caster)).toBe(6)
  opponent.activePet.currentHp = opponent.activePet.stat.maxHp
  expect(use('skill_daocaolianxi').multihitResult).toBe(3)
  waitTurn(battle)
  expect(count(caster)).toBe(5)
})

it('五根为物盾和特盾的共同边界，两种减伤按攻击类别分别生效', () => {
  const { owner, opponent, use, battle } = strawBattle(['skill_gudandaocao', 'skill_tuicao'], 'mark_emblem_tedun')
  const caster = owner.activePet
  const hit = (type: DamageType) => {
    caster.currentHp = caster.stat.maxHp
    return strike(battle, opponent.activePet, caster, 100, type).hpLoss
  }
  expect(hit(DamageType.Special)).toBe(80)
  expect(hit(DamageType.Physical)).toBe(100)
  use('skill_gudandaocao')
  expect(count(caster)).toBe(6)
  expect(hit(DamageType.Physical)).toBe(80)
  expect(hit(DamageType.Special)).toBe(100)
  use('skill_tuicao')
  expect(count(caster)).toBe(5)
  expect(hit(DamageType.Physical)).toBe(100)
  expect(hit(DamageType.Special)).toBe(100)
})

it('护身稻草仅在下回合减伤，超过七根时不能续期', () => {
  const { owner, opponent, use, battle } = strawBattle(['skill_hushendaocao', 'skill_yikundaocao'])
  const caster = owner.activePet
  const received = () => strike(battle, opponent.activePet, caster, 100, DamageType.Special).hpLoss
  use('skill_hushendaocao')
  expect(count(caster)).toBe(3)
  expect(received()).toBe(100)
  opponent.activePet.currentHp = opponent.activePet.stat.maxHp
  use('skill_yikundaocao')
  expect(count(caster)).toBe(10)
  expect(
    duringNextTurn(battle, () => {
      opponent.activePet.currentHp = opponent.activePet.stat.maxHp
      use('skill_hushendaocao')
      return received()
    }),
  ).toBe(70)
  caster.currentHp = caster.stat.maxHp
  expect(duringNextTurn(battle, received)).toBe(100)
})

it('救命稻草按本击实际扣血和缺少的根数回复，击倒时只计对手剩余体力', () => {
  const { owner, opponent, use } = strawBattle(['skill_jiumingdaocao', 'skill_gudandaocao'])
  const caster = owner.activePet
  use('skill_gudandaocao')
  expect(count(caster)).toBe(6)
  caster.currentHp = 1
  opponent.activePet.currentHp = 20
  expect(use('skill_jiumingdaocao').damageSummary?.totalHpLoss).toBe(20)
  expect(caster.currentHp).toBe(9)
})
