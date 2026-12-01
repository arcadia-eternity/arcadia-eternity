import { expect, it } from 'vitest'
import { compileEffect, EffectTrigger, targets } from '@arcadia-eternity/battle/authoring'
import {
  BaseMark,
  BattleMessageType,
  restoreBattle,
  snapshotBattle,
  type baseMarkId,
} from '@arcadia-eternity/battle/engine'
import { engineEffect, makeScenario } from './scenario'
import { catalogFor } from './snapshot-host'

it('applies a mark at the reward switch prompt without blocking the opponent’s forced replacement', async () => {
  const mark = new BaseMark('fixture/restrict-reward' as baseMarkId, [
    engineEffect(
      compileEffect({
        id: 'fixture/restrict-reward',
        triggers: [EffectTrigger.OnDetermineSelections],
        when: ctx => ctx.parent.options.some(option => option.type === 'do-nothing'),
        apply: ctx => ctx.ops.disableSelections(option => option.type === 'switch-pet'),
      }),
    ),
  ])
  const { battle, a, b } = makeScenario()
  const instance = mark.createInstance()
  instance.setOwner(battle, battle.emitter)
  battle.marks.push(instance)
  battle.allowFaintSwitch = true
  const running = battle.startBattle().catch(error => {
    if (!(error instanceof Error) || error.message !== 'Battle cancelled') throw error
  })
  try {
    await battle.waitForInputReady()
    expect(battle.setSelection(a.getAvailableSwitch()[0])).toBe(true)
    expect(battle.setSelection(b.getAvailableSkills()[0])).toBe(true)
    await battle.waitForInputReady()
    expect(battle.setSelection(a.getAvailableSkills()[0])).toBe(true)
    expect(battle.setSelection(b.getAvailableSkills()[0])).toBe(true)
    await battle.waitForInputReady()
    expect(a.getAvailableSelection()).toEqual([{ type: 'do-nothing', player: a.id }])
    expect(battle.setSelection(a.getAvailableSwitch()[0])).toBe(false)
    expect(b.getAvailableSelection()).toEqual(b.getAvailableSwitch())
  } finally {
    await battle.cleanup()
    await running
  }
})

it('applies a skill restriction once per input window and retains it at a restored prompt', async () => {
  const fixture = makeScenario()
  const { battle, a, b } = fixture
  const skill = a.activePet.skills[0]
  let applications = 0
  skill.effects.push(
    engineEffect(
      compileEffect({
        id: 'fixture/disable-own-skill',
        triggers: [EffectTrigger.OnDetermineSelections],
        when: ctx => ctx.parent.player.activePet === ctx.read(targets.ownerPet.first()),
        apply: ctx => {
          applications++
          ctx.ops.disableSelections(option => option.type === 'use-skill' && option.skill === skill.id)
        },
      }),
    ),
  )
  const catalog = catalogFor(fixture)
  let earlySubmission: boolean | undefined
  battle.registerListener(message => {
    if (message.type === BattleMessageType.EffectApply && message.data.effect === 'fixture/disable-own-skill')
      earlySubmission = battle.setSelection(a.getAvailableSkills()[0])
  })
  const running = battle.startBattle().catch(error => {
    if (!(error instanceof Error) || error.message !== 'Battle cancelled') throw error
  })
  try {
    await battle.waitForInputReady()
    expect(earlySubmission).toBe(false)
    const blocked = a.getAvailableSkills()[0]
    const available = battle.getAvailableSelection(a.id)
    expect(available.map(option => option.type)).toEqual(['do-nothing', 'switch-pet', 'surrender'])
    expect(battle.setSelection(blocked)).toBe(false)
    expect(b.getAvailableSelection()).toContainEqual(b.getAvailableSkills()[0])
    const snapshot = snapshotBattle(battle, catalog)
    await battle.cleanup()
    const restored = restoreBattle(snapshot, catalog)
    try {
      expect(restored.getAvailableSelection(a.id)).toEqual(available)
      expect(restored.setSelection(blocked)).toBe(false)
      expect(applications).toBe(1)
    } finally {
      await restored.cleanup()
    }
  } finally {
    await battle.cleanup()
    await running
  }
})
