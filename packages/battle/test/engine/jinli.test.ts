import { DamageType, EffectTrigger, TurnContext, UseSkillContext } from '@arcadia-eternity/battle/engine'
import { expect, it, vi } from 'vitest'
import { petBattle, strike, waitTurn } from './original-pet-battle'

const stream = 'skill_ruyudeshui'

it.each([0.2, 0.8])('grants exactly one of rain and spring at draw %s', draw => {
  const { owner, battle, use } = petBattle('pet_jinli', [stream])
  const random = vi.spyOn(battle, 'random').mockReturnValue(draw)
  try {
    use(stream)
    expect(battle.marks.some(mark => mark.isActive && mark.baseId === 'mark_global_yutian')).toBe(draw < 0.5)
    expect(owner.activePet.marks.some(mark => mark.isActive && mark.baseId === 'mark_quanshui')).toBe(draw >= 0.5)
  } finally {
    random.mockRestore()
  }
})

it('returns spent rage on landed special moves and enables the spring emblem', () => {
  const { battle, owner, opponent, use } = petBattle(
    'pet_liyuwang',
    [stream, 'skill_shuipaochongji', 'skill_shuizhiwei'],
    'mark_emblem_quanshui',
  )
  opponent.activePet.attributeSystem.updateBaseValue('maxHp', 10000)
  opponent.activePet.currentHp = opponent.activePet.stat.maxHp
  const before = strike(battle, owner.activePet, opponent.activePet, 100).modifiedDamage
  const random = vi.spyOn(battle, 'random').mockReturnValue(0.8)
  try {
    use(stream)
  } finally {
    random.mockRestore()
  }
  expect(strike(battle, owner.activePet, opponent.activePet, 100).modifiedDamage).toBe(before + 10)
  use('skill_shuipaochongji', owner, false)
  expect(owner.currentRage).toBe(owner.maxRage - 25)
  use('skill_shuipaochongji')
  expect(owner.currentRage).toBe(owner.maxRage)
})

it('uses live rain for power, priority, and damage reduction', () => {
  const { battle, owner, opponent, use } = petBattle('pet_liyuwang', [
    stream,
    'skill_shuizhiwei',
    'skill_gaosushuijian',
  ])
  const arrow = owner.activePet.skills.find(skill => skill.baseId === 'skill_gaosushuijian')!
  const priority = () => {
    const cast = new UseSkillContext(new TurnContext(battle), owner, owner.activePet, arrow.target, arrow)
    battle.applyEffects(cast, EffectTrigger.BeforeSort, arrow)
    return cast.priority
  }
  expect(priority()).toBe(0)
  expect(use('skill_shuizhiwei', owner, false).power).toBe(75)
  expect(strike(battle, opponent.activePet, owner.activePet, 100).modifiedDamage).toBe(100)
  const random = vi.spyOn(battle, 'random').mockReturnValue(0.2)
  try {
    use(stream)
  } finally {
    random.mockRestore()
  }
  expect(priority()).toBe(1)
  expect(use('skill_shuizhiwei', owner, false).power).toBeCloseTo((75 + 40) * 1.35)
  expect(strike(battle, opponent.activePet, owner.activePet, 100).modifiedDamage).toBe(90)
})

it('halves physical hits for five rounds and leaves special damage intact', () => {
  const { battle, owner, opponent, use } = petBattle('pet_liyuwang', ['skill_jushuidun'])
  use('skill_jushuidun')
  const shield = () => owner.activePet.marks.find(mark => mark.isActive && mark.baseId === 'mark_jushuidun')
  expect(shield()?.duration).toBe(5)
  expect(strike(battle, opponent.activePet, owner.activePet, 80).modifiedDamage).toBe(40)
  expect(strike(battle, opponent.activePet, owner.activePet, 80, DamageType.Special).modifiedDamage).toBe(80)
  for (let i = 0; i < 5; i++) waitTurn(battle)
  expect(shield()).toBeUndefined()
})

it('adds the fixed damage, critical bonus and extra defense drop only during rain', () => {
  const { battle, owner, opponent, use } = petBattle('pet_liyuwang', [
    'skill_zhendangshuibo',
    stream,
    'skill_kuangfengbaoyu',
    'skill_pingxizhiquan',
  ])
  opponent.activePet.attributeSystem.updateBaseValue('maxHp', 10000)
  opponent.activePet.currentHp = opponent.activePet.stat.maxHp
  const damage = () => strike(battle, owner.activePet, opponent.activePet, 100, DamageType.Special).modifiedDamage
  const defenseDropped = () =>
    opponent.activePet.marks.some(mark => mark.isActive && mark.baseId === 'stat_stage_def_down')
  const initialCrit = use('skill_kuangfengbaoyu', owner, false).critRate
  expect(damage()).toBe(100)
  use('skill_pingxizhiquan')
  expect(defenseDropped()).toBe(false)
  const random = vi.spyOn(battle, 'random').mockReturnValue(0.2)
  try {
    use(stream)
  } finally {
    random.mockRestore()
  }
  expect(damage()).toBe(145)
  expect(use('skill_kuangfengbaoyu', owner, false).critRate).toBe(initialCrit + 50)
  use('skill_pingxizhiquan', owner, false)
  expect(defenseDropped()).toBe(false)
  use('skill_pingxizhiquan')
  expect(defenseDropped()).toBe(true)
})
