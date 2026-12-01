import { afterEach, expect, it } from 'vitest'
import {
  AddMarkContext,
  BaseMark,
  BattleMessageType,
  DurationType,
  Effect,
  EffectContext,
  EffectTrigger,
  Modifier,
  StackContext,
  TurnContext,
  addMark,
  type Battle,
  type BattleMessage,
  type baseMarkId,
  type effectId,
} from '@arcadia-eternity/battle/engine'
import { advanceDeferredTurn } from './deferred-scenario'
import { makeScenario } from './scenario'

const battles: Battle[] = []
afterEach(async () => {
  for (const battle of battles.splice(0)) await battle.cleanup()
})

it.each([
  ['implicit', {}],
  ['explicit', { durationClock: { kind: 'globalRound' } as const }],
] as const)(
  'keeps the cd4429a3 duration arithmetic and destruction policy for the %s global clock',
  (_label, config) => {
    const { battle, a, debuff } = makeScenario()
    battles.push(battle)
    const target = a.activePet
    const skill = target.skills[0]
    const source = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, skill)
    const modified = new BaseMark('fixture/legacy-duration' as baseMarkId, [], {
      ...debuff.config,
      ...config,
      duration: 1,
    })
    const guarded = new BaseMark('fixture/legacy-undestroyable' as baseMarkId, [], {
      ...modified.config,
      destroyable: false,
    })
    addMark(new AddMarkContext(source, target, modified))
    addMark(new AddMarkContext(source, target, guarded))
    const [durationMark, guardedMark] = target.marks
    durationMark.attributeSystem.addModifier(
      'duration',
      new Modifier(DurationType.binding, 'extra-duration', 1, 'delta', 0),
    )
    const messages: BattleMessage[] = []
    battle.registerListener(message => messages.push(message))
    advanceDeferredTurn(battle)
    expect([durationMark.duration, guardedMark.duration]).toEqual([2, 0])
    advanceDeferredTurn(battle)
    expect([durationMark.duration, guardedMark.duration]).toEqual([2, -1])
    expect(target.marks.map(mark => mark.id)).toEqual([durationMark.id, guardedMark.id])
    expect(
      messages.filter(message => message.type === BattleMessageType.MarkExpire).map(message => message.data.mark),
    ).toEqual([guardedMark.id, guardedMark.id])
    expect(messages.filter(message => message.type === BattleMessageType.MarkDestroy)).toHaveLength(0)

    const beforeStack: number[] = []
    skill.effects.push(
      new Effect<EffectTrigger>(
        'fixture/legacy-stack-duration' as effectId,
        [EffectTrigger.OnStackBefore],
        context => {
          const stack = context.parent as StackContext
          beforeStack.push(stack.durationBefore, stack.durationAfter)
        },
        0,
      ),
    )
    addMark(new AddMarkContext(source, target, modified))
    expect(beforeStack).toEqual([2, 2])
    expect(durationMark.duration).toBe(3)
  },
)
