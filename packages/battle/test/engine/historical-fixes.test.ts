import { addStatStage } from '../../src/engine/phase/AddMarkPhase'
import {
  changeRage,
  dealDamage,
  heal,
  BaseSkill,
  DamageContext,
  DamageType,
  Effect,
  EffectContext,
  EffectTrigger,
  HealContext,
  IgnoreStageStrategy,
  DurationType,
  Modifier,
  PhaseState,
  RageContext,
  StatTypeWithoutHp,
  TurnContext,
  setGlobalLogger,
  type Battle,
  type effectId,
} from '@arcadia-eternity/battle/engine'
import { afterEach, beforeAll, expect, it } from 'vitest'
import { makeScenario } from './scenario'
const battles: Battle[] = []
function fixture() {
  const f = makeScenario()
  battles.push(f.battle)
  return f
}
function context(battle: Battle) {
  return new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, battle.playerA.activePet.skills[0])
}
beforeAll(() => setGlobalLogger({ debug() {}, info() {}, warn() {}, error() {} }))
afterEach(async () => {
  for (const battle of battles.splice(0)) await battle.cleanup()
})
it('keeps a stat-stage mark and modifier attached when the level changes sign', () => {
  const { a, battle } = fixture(),
    ctx = context(battle)
  addStatStage(ctx, a.activePet, StatTypeWithoutHp.atk, 1)
  addStatStage(ctx, a.activePet, StatTypeWithoutHp.atk, -2)
  expect(battle.phaseManager.getPhasesByState(PhaseState.Failed)).toHaveLength(0)
  expect(a.activePet.stat.atk).toBe(36)
  expect(a.activePet.marks[0].owner).toBe(a.activePet)
  expect(a.activePet.marks[0].baseId).toBe('stat_stage_atk_down')
})
it('ignores only the selected stage signs, preserving live base values and other modifiers in order', () => {
  const { battle, a } = fixture()
  const pet = a.activePet
  const setup = context(battle)
  const system = pet.attributeSystem
  system.updateBaseValue('def', 201)
  system.updateBaseValue('spd', 201)
  system.addModifier('def', new Modifier(DurationType.binding, 'percent', 15, 'percent', 10))
  system.addModifier('def', new Modifier(DurationType.binding, 'penalty', -160, 'delta', 0))
  system.addModifier('spd', new Modifier(DurationType.binding, 'bonus', 140, 'delta', 0))
  addStatStage(setup, pet, StatTypeWithoutHp.def, 1)
  addStatStage(setup, pet, StatTypeWithoutHp.spd, -1)
  const defenseStage = pet.marks.find(mark => mark.baseId === 'stat_stage_def_up')!
  system.addModifier('atk', new Modifier(DurationType.binding, 'other-bonus', 35, 'delta', 0, defenseStage))
  const actual = pet.stat
  expect(actual.def).toBeLessThan(201)
  expect(actual.spd).toBeGreaterThan(201)
  expect(pet.getEffectiveStat(false, IgnoreStageStrategy.all)).toMatchObject({ def: 71, spd: 341, atk: actual.atk })
  expect(pet.getEffectiveStat(false, IgnoreStageStrategy.positive)).toMatchObject({ def: 71, spd: actual.spd })
  expect(pet.getEffectiveStat(false, IgnoreStageStrategy.negative)).toMatchObject({ def: actual.def, spd: 341 })
  expect(pet.stat).toEqual(actual)
})
it('does not heal a benched pet just because isActive is a function', () => {
  const { a, battle } = fixture(),
    pet = a.team[1]
  pet.currentHp = 10
  heal(new HealContext(context(battle), a.activePet.skills[0], pet, 20))
  expect(pet.currentHp).toBe(10)
})
it('gives a default Builder one hit and 100 percent accuracy', () => {
  const skill = new BaseSkill.Builder().withID('default').build()
  expect(skill.multihit).toBe(1)
  expect(skill.accuracy).toBe(100)
})

it('retains sureCrit and opponent-stage strategy in the actual skill context', async () => {
  const { SkillInstance, Category, Element, IgnoreStageStrategy, UseSkillContext } =
    await import('@arcadia-eternity/battle/engine')
  const { a, battle } = fixture()
  const base = new BaseSkill.Builder().withID('sure-crit').withMultihit(1).build()
  const sureCrit = new BaseSkill(
    base.id,
    Category.Physical,
    Element.Normal,
    50,
    100,
    0,
    0,
    undefined,
    1,
    true,
    true,
    false,
    IgnoreStageStrategy.positive,
  )
  const skill = new SkillInstance(sureCrit)
  skill.setOwner(a.activePet)
  const ctx = new UseSkillContext(new TurnContext(battle), a, a.activePet, skill.target, skill)
  ctx.critRate = 0
  ctx.updateCritResult()
  expect(ctx.crit).toBe(true)
  expect(ctx.ignoreStageStrategy).toBe(IgnoreStageStrategy.positive)
})

it('sets rejected damage to zero and retains the caller context', () => {
  const { a, b, battle } = fixture()
  a.activePet.skills[0].effects.push(
    new Effect<EffectTrigger>(
      'block' as effectId,
      [EffectTrigger.OnBeforeCalculateDamage],
      ctx => {
        if (ctx.parent instanceof DamageContext) ctx.parent.available = false
      },
      0,
    ),
  )
  const ctx = new DamageContext(context(battle), b.activePet, a.activePet, 30, DamageType.Physical)
  const hp = a.activePet.currentHp
  dealDamage(ctx)
  expect(a.activePet.currentHp).toBe(hp)
  expect(ctx.available).toBe(false)
  expect(ctx.damageResult).toBe(0)
})
it('honors a denied rage gain and returns its outcome in the caller context', () => {
  const { a, battle } = fixture()
  a.activePet.skills[0].effects.push(
    new Effect<EffectTrigger>(
      'deny-rage' as effectId,
      [EffectTrigger.BeforeRageGain],
      ctx => {
        if (ctx.parent instanceof RageContext) ctx.parent.available = false
      },
      0,
    ),
  )
  const ctx = new RageContext(new TurnContext(battle), a, 'effect', 'add', 10)
  changeRage(ctx)
  expect(a.currentRage).toBe(20)
  expect(ctx.available).toBe(false)
  expect(ctx.rageChangeResult).toBe(0)
})
