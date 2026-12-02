import {
  AttackTargetOpinion,
  BaseMark,
  BaseSkill,
  Category,
  EffectTrigger,
  Element,
  SkillPhase,
  TurnContext,
  UseSkillContext,
  consumeMarkStacks,
  defineNativeEffect,
  setGlobalLogger,
  type baseMarkId,
  type baseSkillId,
  type effectId,
} from '@arcadia-eternity/battle/engine'
import { beforeAll, expect, it } from 'vitest'
import { makeScenario } from './scenario'

beforeAll(() => setGlobalLogger({ debug() {}, info() {}, warn() {}, error() {} }))

it.each([
  { hit: true, critical: false, expectedStacks: 0, expectedPower: 16 },
  { hit: true, critical: true, expectedStacks: 3, expectedPower: 16 },
  { hit: false, critical: true, expectedStacks: 3, expectedPower: 10 },
])(
  'settles a stack-funded power bonus (hit=$hit, critical=$critical)',
  async ({ hit, critical, expectedStacks, expectedPower }) => {
    const action = new BaseSkill(
      'fixture/charge-release' as baseSkillId,
      Category.Physical,
      Element.Normal,
      10,
      100,
      0,
      0,
      AttackTargetOpinion.opponent,
      2,
      true,
    )
    const { battle, a, debuff } = makeScenario(841, undefined, false, undefined, undefined, undefined, action)
    try {
      const actor = a.activePet
      const charge = new BaseMark('fixture/charge' as baseMarkId, [], debuff.config).createInstance({ stack: 3 })
      charge.setOwner(actor, battle.emitter)
      actor.marks.push(charge)

      const uses = actor.skills[0]
      const context = new UseSkillContext(new TurnContext(battle), a, actor, AttackTargetOpinion.opponent, uses)
      context.hitOverrides.push({ willHit: hit, priority: 100 })
      context.critOverrides.push({ willCrit: critical, priority: 100 })
      uses.effects.push(
        defineNativeEffect({
          id: 'fixture/scale-power-with-charge' as effectId,
          triggers: [EffectTrigger.BeforeMultiHit],
          apply(effect) {
            if (effect.parent === context && context.hitResult) context.addPower(charge.stack * 2)
          },
        }),
        defineNativeEffect({
          id: 'fixture/spend-charge-after-normal-hits' as effectId,
          triggers: [EffectTrigger.AfterSkillHits],
          apply(effect) {
            if (effect.parent === context && context.hitResult && !context.crit) {
              consumeMarkStacks(effect, charge, charge.stack)
            }
          },
        }),
      )

      battle.phaseManager.run(new SkillPhase(context))

      expect(context.power).toBe(expectedPower)
      expect(charge.stack).toBe(expectedStacks)
      expect(context.damageSummary?.hits).toHaveLength(hit ? 2 : 0)
    } finally {
      await battle.cleanup()
    }
  },
)
