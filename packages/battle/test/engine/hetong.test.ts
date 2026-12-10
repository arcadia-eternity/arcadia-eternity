import type { Pet } from '@arcadia-eternity/battle/engine'
import { expect, it, vi } from 'vitest'
import { petBattle, strike, waitTurn } from './original-pet-battle'

const kappa = 'pet_lvwenhetong'
const hasMark = (pet: Pet, id: string) => pet.marks.some(mark => mark.isActive && mark.baseId === id)

it('雨灵由双方改变天气触发，在已有雨天时不重复恢复，只有求雨者的雨露附加蓄水', () => {
  const { owner, opponent, use } = petBattle(
    kappa,
    ['skill_qiuyu'],
    'mark_emblem_yulu',
    undefined,
    [],
    [{ species: 'pet_aka', skills: ['skill_huanyu'] }],
  )
  const pet = owner.activePet
  pet.currentHp = 1
  use('skill_huanyu', opponent)
  const recovered = 1 + Math.floor(pet.stat.maxHp / 4)
  expect(pet.currentHp).toBe(recovered)
  expect(hasMark(pet, 'mark_xushui')).toBe(false)
  use('skill_qiuyu')
  expect(pet.currentHp).toBe(recovered)
  expect(hasMark(pet, 'mark_xushui')).toBe(true)
})

it('蓄水维持五回合，期间增加角力威力并使蛮踢和飞踹在命中时可能改变能力', () => {
  const { owner, opponent, battle, use } = petBattle(kappa, [
    'skill_xushui',
    'skill_hetongjiaoli',
    'skill_hetongmanti',
    'skill_hetongfeichuai',
  ])
  vi.spyOn(battle, 'random').mockReturnValue(0.31)
  const pet = owner.activePet
  const foe = opponent.activePet
  foe.attributeSystem.updateBaseValue('maxHp', 10000)
  foe.currentHp = 10000
  pet.currentHp = 100
  const attack = pet.actualStat.atk
  const speed = foe.actualStat.spe
  expect(use('skill_hetongjiaoli', owner, false).power).toBe(75)
  use('skill_hetongmanti')
  expect(pet.actualStat.atk).toBe(attack)
  use('skill_xushui')
  expect(use('skill_hetongjiaoli', owner, false).power).toBe(115)
  use('skill_hetongmanti', owner, false)
  expect(pet.actualStat.atk).toBe(attack)
  use('skill_hetongmanti')
  use('skill_hetongfeichuai')
  expect(pet.actualStat.atk).toBeGreaterThan(attack)
  expect(foe.actualStat.spe).toBeLessThan(speed)
  for (let turn = 1; turn <= 5; turn++) {
    waitTurn(battle)
    expect(pet.currentHp).toBe(100 + 30 * turn)
  }
  expect(hasMark(pet, 'mark_xushui')).toBe(false)
  expect(use('skill_hetongjiaoli', owner, false).power).toBe(75)
})

it.each([false, true])('催眠瞳孔增加雨中命中且落空仍令自身害怕（命中 %s）', hit => {
  const { owner, opponent, use } = petBattle(kappa, ['skill_qiuyu', 'skill_cuimiantongkong'])
  use('skill_qiuyu')
  expect(use('skill_cuimiantongkong', owner, hit).accuracy).toBe(65)
  expect(hasMark(opponent.activePet, 'mark_shuimian')).toBe(hit)
  expect(hasMark(owner.activePet, 'mark_haipa')).toBe(true)
})

it('可乐只对下一次攻击按整次实际失血的一半治疗，烈酒同次攻击消耗', () => {
  const { owner, opponent, use } = petBattle(kappa, ['skill_kele', 'skill_liejiu', 'skill_lianti'])
  owner.activePet.currentHp = 1
  opponent.activePet.currentHp = 41
  use('skill_kele')
  use('skill_liejiu')
  expect(hasMark(owner.activePet, 'mark_kele')).toBe(true)
  const cast = use('skill_lianti')
  expect(cast.crit).toBe(true)
  expect(cast.damageSummary?.totalHpLoss).toBe(41)
  expect(owner.activePet.currentHp).toBe(21)
  expect(hasMark(owner.activePet, 'mark_kele')).toBe(false)
  expect(hasMark(owner.activePet, 'mark_liejiu')).toBe(false)
})

it('雨衣限制两回合内每回合累计损血，回合切换更新剩余额度', () => {
  const { owner, opponent, battle, use } = petBattle(kappa, ['skill_yuyi'])
  use('skill_yuyi')
  const hit = (n: number) => strike(battle, opponent.activePet, owner.activePet, n).hpLoss
  expect(hit(80)).toBe(80)
  expect(hit(80)).toBe(40)
  expect(hit(15)).toBe(0)
  waitTurn(battle)
  expect(hit(150)).toBe(120)
  waitTurn(battle)
  expect(hasMark(owner.activePet, 'mark_yuyi')).toBe(false)
})
