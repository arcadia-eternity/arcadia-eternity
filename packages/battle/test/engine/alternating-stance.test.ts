import {
  AttackTargetOpinion,
  BaseMark,
  BaseSkill,
  BattleMessageType,
  Category,
  Element,
  SkillPhase,
  SkillInstance,
  StackStrategy,
  TurnContext,
  UseSkillContext,
  setGlobalLogger,
  type baseSkillId,
  type baseMarkId,
} from '@arcadia-eternity/battle/engine'
import { afterEach, beforeAll, expect, it } from 'vitest'
import { AlternatingStanceEffects } from '../../../../packs/base/src/effects/groups/loulan/alternating-stance.effect'
import { engineEffect, installEffectParameters, makeScenario } from './scenario'

const battles: ReturnType<typeof makeScenario>['battle'][] = []
beforeAll(() => setGlobalLogger({ debug() {}, info() {}, warn() {}, error() {} }))
afterEach(async () => {
  for (const battle of battles.splice(0)) await battle.cleanup()
})

function fixture() {
  const mark = (id: string, stackLimit = 1, isShield = false) =>
    new BaseMark(id as baseMarkId, [], {
      duration: -1,
      persistent: true,
      maxStacks: stackLimit,
      stackable: true,
      stackStrategy: isShield ? StackStrategy.max : StackStrategy.refresh,
      destroyable: true,
      keepOnSwitchOut: false,
      transferOnSwitch: false,
      inheritOnFaint: false,
      isShield,
    })

  const braced = mark('mark_zhanli')
  const poised = mark('mark_duli')
  const guard = mark('mark_huoyuzhiwang')
  const accuracy = mark('mark_lieyanpifeng')
  const shield = mark('mark_huoyanpingzhang', 130, true)
  const effects = AlternatingStanceEffects.build({
    marks: new Map([braced, poised, guard, accuracy, shield].map(base => [base.id, base])),
  })
  guard.effects.push(engineEffect(effects.effect_mark_reduce_next_incoming_attack_power_40))
  accuracy.effects.push(engineEffect(effects.effect_mark_make_next_successfully_started_skill_sure_hit))
  const { battle, a, b } = makeScenario(986)
  installEffectParameters(battle.configSystem, effects)
  battles.push(battle)

  function cast(
    player: typeof a,
    category: Category,
    hit: boolean | undefined,
    ...rules: (typeof effects)[keyof typeof effects][]
  ) {
    const target = category === Category.Status ? AttackTargetOpinion.self : AttackTargetOpinion.opponent
    const base = new BaseSkill(
      'fixture/stance-test-action' as baseSkillId,
      category,
      Element.Normal,
      category === Category.Status ? 0 : 50,
      hit === undefined ? 0 : 100,
      0,
      0,
      target,
    )
    const skill = new SkillInstance(base)
    skill.setOwner(player.activePet)
    skill.effects.push(...rules.map(engineEffect))
    player.activePet.skills.splice(0, 1, skill)
    const context = new UseSkillContext(new TurnContext(battle), player, player.activePet, target, skill)
    if (hit !== undefined) context.hitOverrides.push({ willHit: hit, priority: 100 })
    battle.phaseManager.run(new SkillPhase(context))
    return context
  }

  const has = (base: BaseMark) => a.activePet.marks.some(instance => instance.isActive && instance.baseId === base.id)
  return { battle, a, b, braced, poised, guard, accuracy, shield, effects, cast, has }
}

it('advances stance only on a landed use and grants the shield capacity for the current stance', () => {
  const { a, braced, poised, shield, effects, cast, has } = fixture()
  const advance = effects.effect_skill_alternate_braced_and_poised_stances_on_hit
  const shieldRule = effects.effect_skill_add_absorption_shield_70_or_130_while_braced
  cast(a, Category.Physical, false, advance)
  expect([has(braced), has(poised)]).toEqual([false, false])

  cast(a, Category.Status, true, shieldRule)
  expect(a.activePet.marks.find(mark => mark.baseId === shield.id)?.stack).toBe(70)

  cast(a, Category.Physical, true, advance)
  expect([has(braced), has(poised)]).toEqual([true, false])
  cast(a, Category.Status, true, shieldRule)
  expect(a.activePet.marks.find(mark => mark.baseId === shield.id)?.stack).toBe(130)

  cast(a, Category.Physical, true, advance)
  expect([has(braced), has(poised)]).toEqual([false, true])
  cast(a, Category.Physical, true, advance)
  expect([has(braced), has(poised)]).toEqual([true, false])
})

it('keeps a single-use power penalty through status actions and spends it on an offensive attempt', () => {
  const { a, b, guard, effects, cast, has } = fixture()
  cast(a, Category.Status, true, effects.effect_skill_add_next_incoming_attack_power_reduction)
  cast(b, Category.Status, true)
  expect(has(guard)).toBe(true)

  expect(cast(b, Category.Physical, false).power).toBe(10)
  expect(has(guard)).toBe(false)
  expect(cast(b, Category.Physical, false).power).toBe(50)
})

it('guarantees one subsequent use at zero accuracy before reverting to normal accuracy', () => {
  const { a, accuracy, effects, cast, has } = fixture()
  cast(a, Category.Status, true, effects.effect_skill_add_next_use_guaranteed_hit)
  expect(has(accuracy)).toBe(true)
  expect(cast(a, Category.Physical, undefined).hitResult).toBe(true)
  expect(has(accuracy)).toBe(false)
  expect(cast(a, Category.Physical, undefined).hitResult).toBe(false)
})

it('refunds exactly 15 rage each time the owner grants the accuracy mark with a successful use', () => {
  const { battle, a, accuracy, effects, cast, has } = fixture()
  const emblem = new BaseMark('fixture/accuracy-emblem' as baseMarkId, [
    engineEffect(effects.effect_emblem_gain_15_rage_when_own_skill_grants_next_use_guaranteed_hit),
  ]).createInstance()
  emblem.setOwner(a.activePet, battle.emitter)
  a.activePet.marks.push(emblem)
  a.currentRage = 3
  const refunds: number[] = []
  battle.registerListener(message => {
    if (message.type === BattleMessageType.RageChange && message.data.reason === 'effect') {
      refunds.push(message.data.after - message.data.before)
    }
  })

  const grant = effects.effect_skill_add_next_use_guaranteed_hit
  cast(a, Category.Status, false, grant)
  expect(refunds).toEqual([])
  cast(a, Category.Status, true, grant)
  expect(has(accuracy)).toBe(true)
  cast(a, Category.Status, true, grant)
  expect(refunds).toEqual([15, 15])
  expect(has(accuracy)).toBe(true)
})
