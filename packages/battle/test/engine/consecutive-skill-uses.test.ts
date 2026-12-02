import { afterEach, expect, it } from 'vitest'
import { compileEffect, conditions, contexts, EffectTrigger, ops } from '@arcadia-eternity/battle/authoring'
import {
  BaseSkill,
  SkillInstance,
  SkillPhase,
  TurnContext,
  UseSkillContext,
  type Battle,
  type baseSkillId,
} from '@arcadia-eternity/battle/engine'
import { evenUse, repeatBonus, repeatedUse } from '../../../../packs/base/src/effects/shared/skills/consecutive-uses'
import { RecordConsecutiveUses } from '../../../../packs/base/src/effects/shared/skills/record-consecutive-uses.effect'
import { engineEffect, makeScenario } from './scenario'

const battles: Battle[] = []

afterEach(async () => {
  for (const battle of battles.splice(0)) await battle.cleanup()
})

it('counts repeated attempts once per cast, including misses and failed checks, until a different skill is attempted', () => {
  const { battle, a, b } = makeScenario()
  battles.push(battle)
  const actor = a.activePet
  const repeat = actor.skills[0]
  const alternate = new SkillInstance(
    new BaseSkill('fixture/alternate' as baseSkillId, repeat.category, repeat.element, 0, 100, 0),
  )
  alternate.owner = actor
  actor.skills.push(alternate)

  const observed: Array<{
    repeat: boolean
    even: boolean
    bonus: number | undefined
  }> = []
  const bonus = repeatBonus(10, 2)
  let forceMiss = false
  repeat.effects.splice(
    0,
    repeat.effects.length,
    engineEffect(RecordConsecutiveUses.build().effect_skill_record_consecutive_attempts),
    engineEffect(
      compileEffect({
        id: 'fixture/read-repeat-state',
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: conditions.selfUsesSkill,
        apply: ctx => {
          observed.push({
            repeat: repeatedUse(ctx),
            even: evenUse(ctx),
            bonus: ctx.read(bonus),
          })
        },
      }),
    ),
    engineEffect(
      compileEffect({
        id: 'fixture/force-skill-miss',
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: ctx => conditions.selfUsesSkill(ctx) && forceMiss,
        apply: contexts.skillUse.apply(ops.setSureMiss()),
      }),
    ),
  )

  const cast = (skill = repeat, pet = actor) => {
    const event = new UseSkillContext(new TurnContext(battle), pet.owner!, pet, skill.target, skill)
    battle.phaseManager.run(new SkillPhase(event))
    return event
  }

  a.currentRage = 0
  cast()
  expect(observed).toEqual([])
  a.currentRage = 100
  forceMiss = true
  expect(cast().hitResult).toBe(false)
  forceMiss = false
  const opponent = b.activePet
  cast(opponent.skills[0], opponent)
  cast()
  cast()
  cast(alternate)
  cast()

  expect(observed).toEqual([
    { repeat: true, even: true, bonus: 10 },
    { repeat: true, even: false, bonus: 20 },
    { repeat: true, even: true, bonus: 20 },
    { repeat: false, even: false, bonus: 0 },
  ])
})
