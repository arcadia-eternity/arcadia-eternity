import { BattleMessageType, SkillPhase, TurnContext, UseSkillContext } from '@arcadia-eternity/battle/engine'
import { afterEach, expect, it, vi } from 'vitest'
import { petBattle, strike, waitTurn } from './original-pet-battle'

afterEach(() => vi.restoreAllMocks())

function rageBattle(skills: string[], emblem?: string) {
  const fixture = petBattle('pet_huobaohou', skills, emblem)
  const { battle, opponent, owner } = fixture
  opponent.activePet.attributeSystem.updateBaseValue('maxHp', 10000)
  opponent.activePet.currentHp = 10000

  function cast(id: string, rage: number, hit?: boolean) {
    owner.currentRage = rage
    const skill = owner.activePet.skills.find(candidate => candidate.baseId === id)!
    const use = new UseSkillContext(new TurnContext(battle), owner, owner.activePet, skill.target, skill)
    if (hit !== undefined) use.hitOverrides.push({ willHit: hit, priority: 1000 })
    expect(battle.phaseManager.run(new SkillPhase(use)).success).toBe(true)
    return use
  }
  return { ...fixture, cast }
}

it('暴怒重拳、横冲直撞、火爆拳分别检查支付技能消耗后的怒气', () => {
  const punch = 'skill_baonuzhongquan'
  const rush = 'skill_hengchongzhizhuang'
  const sureHit = 'skill_huobaoquan'
  const { battle, cast } = rageBattle([punch, rush, sureHit])
  vi.spyOn(battle, 'random').mockReturnValue(0.9999)
  expect(cast(punch, 45, true).power).toBe(80)
  expect(cast(punch, 46, true).power).toBe(110)
  const baseline = cast(rush, 60, true).damageSummary!.totalHpLoss
  expect(cast(rush, 61, true).damageSummary!.totalHpLoss).toBe(baseline + 40)
  expect(cast(sureHit, 70).hitResult).toBe(false)
  expect(cast(sureHit, 71).hitResult).toBe(true)
})

it('怒劫增加己方攻击伤害，逆怒仅在己方怒气低于30时减少受伤', () => {
  const { battle, owner, opponent } = rageBattle(['skill_huobaoquan'], 'mark_emblem_ninu')
  const outgoing = () => strike(battle, owner.activePet, opponent.activePet, 100).hpLoss
  const incoming = () => strike(battle, opponent.activePet, owner.activePet, 100).hpLoss
  owner.currentRage = 30
  expect(outgoing()).toBe(100)
  owner.currentRage = 31
  expect(outgoing()).toBe(105)
  owner.currentRage = 29
  expect(incoming()).toBe(85)
  owner.currentRage = 30
  expect(incoming()).toBe(100)
})

it('控制情绪只按成功清空的怒气回复，落空或无剩余怒气时不回复', () => {
  const id = 'skill_kongzhiqingxu'
  const { battle, owner, cast } = rageBattle([id])
  const hp = owner.activePet
  hp.currentHp = 1
  const heals: number[] = []
  battle.registerListener(msg => {
    if (msg.type === BattleMessageType.Heal) heals.push(msg.data.amount)
  })
  cast(id, 42, false)
  expect(owner.currentRage).toBe(22)
  cast(id, 20, true)
  expect(heals).toEqual([])
  cast(id, 43, true)
  const expected = Math.floor((23 * hp.stat.maxHp) / 200)
  expect(owner.currentRage).toBe(0)
  expect(heals).toEqual([expected])
  expect(hp.currentHp).toBe(1 + expected)
})

it('战斗狂怒连续十个回合各回怒一次，持续结束后停止', () => {
  const id = 'skill_zhandoukuangnu'
  const { battle, owner, cast } = rageBattle([id])
  cast(id, 30, true)
  const bonus = owner.activePet.stat.ragePerTurn + 10
  for (let round = 0; round < 10; round++) {
    owner.currentRage = 0
    waitTurn(battle)
    expect(owner.currentRage).toBe(bonus)
  }
  owner.currentRage = 0
  waitTurn(battle)
  expect(owner.currentRage).toBe(owner.activePet.stat.ragePerTurn)
})

it('暴怒冲烈轰对每个完整的已损失体力百分比附加两点伤害', () => {
  const id = 'skill_baonuchongliehong'
  const { battle, opponent, cast } = rageBattle([id])
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
  const damage = (hp: number) => {
    opponent.activePet.currentHp = hp
    return cast(id, 100).damageSummary!.totalHpLoss
  }
  const full = damage(10000)
  expect(damage(9901)).toBe(full)
  expect(damage(9900)).toBe(full + 2)
  expect(damage(5000)).toBe(full + 100)
})

it('迅猛、激怒与无尽怒火强化对应能力，蓄怒打击在命中后额外回怒', () => {
  const { cast, owner } = rageBattle(['skill_xunmeng', 'skill_jinu', 'skill_xunudaji', 'skill_wujinnuhuo'])
  const stage = (id: string) => owner.activePet.marks.find(mark => mark.isActive && mark.baseId === id)?.stack
  cast('skill_xunmeng', 40, true)
  expect(stage('stat_stage_spe_up')).toBe(1)
  cast('skill_jinu', 40, true)
  expect(stage('stat_stage_atk_up')).toBe(1)
  cast('skill_wujinnuhuo', 40, true)
  expect(stage('stat_stage_atk_up')).toBe(2)
  expect(owner.currentRage).toBe(40)
  cast('skill_xunudaji', 40, false)
  expect(owner.currentRage).toBe(30)
  cast('skill_xunudaji', 40, true)
  expect(owner.currentRage).toBe(65)
})

it('激怒杀劫在剩余怒气低于30时降防，蔑视直接降防，截击穿透防御强化', () => {
  const { cast, opponent } = rageBattle(['skill_jinushajie', 'skill_mieshi', 'skill_baonujieji', 'skill_xuanfengdaji'])
  const decrease = () => opponent.activePet.marks.find(mark => mark.isActive && mark.baseId === 'stat_stage_def_down')
  cast('skill_jinushajie', 55, true)
  expect(decrease()).toBeUndefined()
  cast('skill_jinushajie', 54, true)
  expect(decrease()?.stack).toBe(1)
  cast('skill_mieshi', 30, true)
  expect(decrease()?.stack).toBe(2)
  expect(cast('skill_baonujieji', 30, true).ignoreStageStrategy).toBe('positive')
  expect(cast('skill_xuanfengdaji', 30, true).priority).toBe(1)
})

it('狂暴打击命中后才清空怒气并将实际扣除量附加到本次伤害', () => {
  const id = 'skill_kuangbaodaji'
  const { battle, owner, cast } = rageBattle([id])
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
  cast(id, 60, false)
  expect(owner.currentRage).toBe(40)
  const baseline = cast(id, 20, true).damageSummary!.totalHpLoss
  expect(cast(id, 60, true).damageSummary!.totalHpLoss).toBe(baseline + 40)
  expect(owner.currentRage).toBe(15)
})
