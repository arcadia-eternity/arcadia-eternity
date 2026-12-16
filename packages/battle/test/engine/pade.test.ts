import {
  addMark,
  AddMarkContext,
  EffectContext,
  EffectTrigger,
  SwitchPetContext,
  SwitchPetPhase,
  TurnContext,
  UseSkillContext,
} from '@arcadia-eternity/battle/engine'
import { expect, it } from 'vitest'
import { duringNextTurn, officialMark, petBattle, strike } from './original-pet-battle'

type Fixture = ReturnType<typeof petBattle>

function stacks(f: Fixture, id: string) {
  return f.owner.activePet.marks.find(mark => mark.baseId === id && mark.isActive)?.stack ?? 0
}

function priority(f: Fixture, id: string) {
  const actor = f.owner.activePet
  const skill = actor.skills.find(skill => skill.baseId === id)!
  const cast = new UseSkillContext(new TurnContext(f.battle), f.owner, actor, skill.target, skill)
  f.battle.applyEffects(cast, EffectTrigger.BeforeSort)
  return cast.priority
}

it('starts pursuit on the lead emblem and builds killing aura only on attack hits', () => {
  const f = petBattle('pet_leiaopade', ['skill_jingzhunsiyao', 'skill_kuangben'], 'mark_emblem_zhuipo')
  expect(stacks(f, 'mark_zhuiji')).toBe(1)
  f.use('skill_kuangben')
  f.use('skill_jingzhunsiyao', f.owner, false)
  expect(stacks(f, 'mark_shaqi')).toBe(0)
  f.use('skill_jingzhunsiyao')
  expect(stacks(f, 'mark_shaqi')).toBe(1)
  expect(f.opponent.activePet.marks.some(mark => mark.baseId === 'mark_qiangliliuxie' && mark.isActive)).toBe(true)
})

it.each(['追迫', '疯狂追击'])('%s 获得的追击和已积累的杀气随原精灵换回，仍能触发先制和叠层', source => {
  const f = petBattle(
    'pet_leiaopade',
    ['skill_fengkuangzhuiji', 'skill_jiyingxunji', 'skill_jingzhunsiyao'],
    source === '追迫' ? 'mark_emblem_zhuipo' : undefined,
    undefined,
    [{ species: 'pet_dilan', skills: ['skill_paida'] }],
  )
  const { battle, owner } = f
  if (source === '疯狂追击') f.use('skill_fengkuangzhuiji')
  expect(stacks(f, 'mark_zhuiji')).toBe(1)
  giveAura(f, 2)

  const switchTo = (index: number) => {
    const change = new SwitchPetContext(new TurnContext(battle), owner, owner.team[index]!)
    expect(battle.phaseManager.run(new SwitchPetPhase(change)).success).toBe(true)
    expect(owner.activePet).toBe(owner.team[index])
  }
  switchTo(1)
  expect(stacks(f, 'mark_zhuiji')).toBe(0)
  expect(stacks(f, 'mark_shaqi')).toBe(0)
  switchTo(0)
  expect(stacks(f, 'mark_zhuiji')).toBe(1)
  expect(stacks(f, 'mark_shaqi')).toBe(2)
  expect(priority(f, 'skill_jiyingxunji')).toBe(2)
  f.use('skill_jingzhunsiyao')
  expect(stacks(f, 'mark_shaqi')).toBe(3)
})

it('builds two aura stacks from the climax and spends them for rage even on a miss', () => {
  const f = petBattle('pet_leiaopade', ['skill_baofengjiyingzhao', 'skill_douzhanzhinu'])
  expect(stacks(f, 'mark_zhuiji')).toBe(0)
  f.use('skill_baofengjiyingzhao')
  expect(stacks(f, 'mark_shaqi')).toBe(2)
  const cast = f.use('skill_douzhanzhinu', f.owner, false)
  expect(cast.hitResult).toBe(false)
  expect(stacks(f, 'mark_shaqi')).toBe(0)
  expect(f.owner.currentRage).toBe(f.owner.maxRage)
  f.use('skill_douzhanzhinu', f.owner, false)
  expect(f.owner.currentRage).toBe(f.owner.maxRage - 20)
})

it('spends exactly two stacks to blunt a single incoming attack', () => {
  const f = petBattle('pet_leiaopade', ['skill_baofengjiyingzhao', 'skill_shaqinvexi'])
  f.use('skill_baofengjiyingzhao')
  f.opponent.activePet.currentHp = f.opponent.activePet.stat.maxHp
  f.use('skill_shaqinvexi')
  expect(stacks(f, 'mark_jianshang')).toBe(1)
  expect(stacks(f, 'mark_shaqi')).toBe(0)
  const attacker = f.opponent.activePet
  const defender = f.owner.activePet
  const initialHp = defender.currentHp
  strike(f.battle, attacker, defender, 100)
  expect(defender.currentHp).toBe(initialHp - 65)
  expect(stacks(f, 'mark_jianshang')).toBe(0)
  strike(f.battle, attacker, defender, 100)
  expect(defender.currentHp).toBe(initialHp - 165)
})

it('combines pursuit priority with the one-round window from camouflage', () => {
  const f = petBattle('pet_leiaopade', ['skill_jiyingxunji', 'skill_huawenweizhuang'], 'mark_emblem_zhuipo')
  expect(priority(f, 'skill_jiyingxunji')).toBe(2)
  f.use('skill_huawenweizhuang')
  expect(stacks(f, 'mark_shanbitisheng')).toBe(1)
  expect(priority(f, 'skill_jiyingxunji')).toBe(2)
  expect(duringNextTurn(f.battle, () => priority(f, 'skill_jiyingxunji'))).toBe(3)
  expect(duringNextTurn(f.battle, () => priority(f, 'skill_jiyingxunji'))).toBe(2)
})

function giveAura(f: Fixture, count: number) {
  const setup = new EffectContext(new TurnContext(f.battle), EffectTrigger.TurnStart, f.owner.activePet.skills[0]!)
  addMark(new AddMarkContext(setup, f.owner.activePet, officialMark('mark_shaqi'), count))
}

it.each([
  ['skill_douzhanzhili', 'atk', 'def'],
  ['skill_douzhanzhiyi', 'spa', 'spd'],
])('%s always raises offense and spends two aura for its defense boost', (id, offense, defense) => {
  const f = petBattle('pet_leiaopade', [id])
  giveAura(f, 1)
  f.use(id)
  expect(stacks(f, 'mark_shaqi')).toBe(1)
  expect(stacks(f, `stat_stage_${offense}_up`)).toBe(1)
  expect(stacks(f, `stat_stage_${defense}_up`)).toBe(0)
  giveAura(f, 1)
  f.use(id)
  expect(stacks(f, 'mark_shaqi')).toBe(0)
  expect(stacks(f, `stat_stage_${offense}_up`)).toBe(2)
  expect(stacks(f, `stat_stage_${defense}_up`)).toBe(1)
})

it('caps killing aura at six and debits the precise power and critical costs', () => {
  const f = petBattle('pet_leiaopade', ['skill_weisheshaqi', 'skill_shayibaofa'])
  giveAura(f, 6)
  giveAura(f, 2)
  expect(stacks(f, 'mark_shaqi')).toBe(6)
  expect(f.use('skill_weisheshaqi').power).toBe(130)
  expect(stacks(f, 'mark_shaqi')).toBe(5)
  expect(f.use('skill_shayibaofa').crit).toBe(true)
  expect(stacks(f, 'mark_shaqi')).toBe(2)
})

it('recovers a quarter of maximum HP from the defeating blow', () => {
  const f = petBattle('pet_leiaopade', ['skill_jikui'])
  f.owner.activePet.currentHp = 1
  f.opponent.activePet.currentHp = 1
  f.use('skill_jikui')
  expect(f.owner.activePet.currentHp).toBe(1 + Math.floor(f.owner.activePet.stat.maxHp / 4))
})
