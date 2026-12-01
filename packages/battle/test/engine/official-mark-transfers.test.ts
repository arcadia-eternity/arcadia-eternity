import { patch } from 'jsondiffpatch'
import { expect, it } from 'vitest'
import {
  AddMarkContext,
  BattleMessageType,
  EffectContext,
  EffectTrigger,
  StackContext,
  StatTypeWithoutHp,
  TurnContext,
  addMark,
  defineNativeEffect,
  effectAuthoring,
  type BattleState,
  type effectId,
} from '@arcadia-eternity/battle/engine'
import { addStatStage } from '../../src/engine/phase/AddMarkPhase'
import { officialMark, petBattle } from './original-pet-battle'

for (const markId of ['mark_wuzhezhixin', 'mark_renzhezhixin']) {
  it.each([
    { case: 'merge', receiving: 1, expected: 4 },
    { case: 'capped merge', receiving: 3, expected: 5 },
    { case: 'direct move', receiving: 0, expected: 3 },
    { case: 'cancelled merge', receiving: 1, expected: 1 },
  ])(`${markId} awards the transfer stack after a hit ($case)`, ({ case: scenario, receiving, expected }) => {
    const { battle, owner, opponent, use } = petBattle('pet_dilan', ['skill_paida'])
    const attacker = owner.activePet
    const defender = opponent.activePet
    const skill = attacker.skills[0]!
    const event = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, skill)
    const base = officialMark(markId)
    const findMark = () => attacker.marks.find(mark => mark.baseId === markId)
    if (receiving) addMark(new AddMarkContext(event, attacker, base, receiving))
    const destination = findMark()
    addMark(new AddMarkContext(event, defender, base, 2))
    const incoming = defender.marks.find(mark => mark.baseId === markId)!
    const cancelled = scenario === 'cancelled merge'
    const observations: unknown[] = []
    skill.effects.push(
      defineNativeEffect({
        id: 'fixture/observe-heart-stack' as effectId,
        triggers: [EffectTrigger.OnStackBefore, EffectTrigger.OnStack],
        apply: ({ parent, trigger }) => {
          if (!(parent instanceof StackContext) || parent.incomingMark !== incoming) return
          observations.push([trigger, parent.existingMark.stack, parent.stacksAfter])
          if (cancelled) parent.available = false
        },
      }),
    )
    const view = {} as BattleState
    battle.registerListener(
      message => {
        patch(view, message.stateDelta)
        if (message.type !== BattleMessageType.MarkUpdate || message.data.mark.baseId !== markId) return
        const projected = view.players[0]?.team
          ?.find(pet => pet.id === attacker.id)
          ?.marks.find(mark => mark.baseId === markId)
        observations.push([message.type, message.data.mark.stack, projected?.stack])
      },
      { showAll: true },
    )

    use('skill_paida')

    const survivor = findMark()
    expect(survivor?.id).toBe((destination ?? incoming).id)
    expect(survivor?.stack).toBe(expected)
    expect(defender.marks.find(mark => mark.baseId === markId)?.id).toBe(cancelled ? incoming.id : undefined)
    if (cancelled) expect(incoming.stack).toBe(2)
    if (receiving) {
      expect(observations).toEqual([
        [EffectTrigger.OnStackBefore, receiving, receiving + 2],
        ...(cancelled
          ? []
          : [
              [EffectTrigger.OnStack, receiving + 2, receiving + 2],
              [BattleMessageType.MarkUpdate, expected, expected],
            ]),
      ])
    } else {
      expect(observations).toEqual([])
    }
  })
}

it('rejects a stat-stage operand before transferring any mark in a bonus batch', () => {
  const { battle, owner, opponent } = petBattle('pet_dilan', ['skill_paida'])
  const source = owner.activePet
  const destination = opponent.activePet
  const skill = source.skills[0]!
  const turn = new TurnContext(battle)
  const event = new EffectContext(turn, EffectTrigger.TurnStart, skill)
  const heart = officialMark('mark_wuzhezhixin')
  addMark(new AddMarkContext(event, source, heart, 2))
  const normalMark = source.marks.find(mark => mark.baseId === heart.id)!
  addStatStage(event, source, StatTypeWithoutHp.atk, 1)
  const stageMark = [...source.getClearableStatStageMarks(undefined, StatTypeWithoutHp.atk)][0]!
  const { compileEffect, ops, selectFrom } = effectAuthoring
  const transfer = ops.transferMarks(selectFrom([normalMark, stageMark]).all(), { stackBonus: 1 })
  let error: unknown
  skill.effects.push(
    compileEffect({
      id: 'fixture/invalid-transfer-operand',
      triggers: [EffectTrigger.TurnStart],
      apply(ctx) {
        try {
          transfer(ctx, [destination])
        } catch (cause) {
          error = cause
        }
      },
    }),
  )

  battle.applyEffects(turn, EffectTrigger.TurnStart, skill)

  expect(normalMark.owner?.id).toBe(source.id)
  expect(normalMark.stack).toBe(2)
  expect(stageMark.owner?.id).toBe(source.id)
  expect(stageMark.stack).toBe(1)
  expect(error).toMatchObject({ message: expect.stringMatching(/stack bonus.*stat-stage/i) })
})
