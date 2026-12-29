import { afterEach, beforeAll, expect, it } from 'vitest'
import { patch } from 'jsondiffpatch'
import { conditions, contexts, ops, targets } from '@arcadia-eternity/battle/authoring'
import {
  AddMarkContext,
  BaseMark,
  BattleMessageType,
  DamageContext,
  DamageType,
  DurationType,
  Effect,
  EffectContext,
  EffectTrigger,
  Element,
  Category,
  BaseSkill,
  Modifier,
  SkillPhase,
  StackContext,
  StackStrategy,
  SwitchPetContext,
  SwitchPetPhase,
  TransformContext,
  TransformPhase,
  TurnContext,
  UseSkillContext,
  addMark,
  consumeMarkStacks,
  dealDamage,
  removeMark,
  RemoveMarkContext,
  restoreBattle,
  setGlobalLogger,
  snapshotBattle,
  transferMarks,
  type Battle,
  type BattleMessage,
  type BattleState,
  type MarkConfig,
  type MarkInstance,
  type Pet,
  type Player,
  type baseMarkId,
  type effectId,
} from '@arcadia-eternity/battle/engine'
import { compileEffect } from '../../src/engine/content/authoring'
import { MarkSchema } from '../../src/engine/content/schema/mark'
import { MarkInstanceImpl } from '../../src/engine/mark'
import { deferSkillDamage } from '../../src/engine/phase/skill'
import { advanceDeferredTurn } from './deferred-scenario'
import { installEffectParameters, makeScenario } from './scenario'
import { catalogFor } from './snapshot-host'

const battles: Battle[] = []
const global = { kind: 'globalRound' } as const
const nextRound = { kind: 'globalRound', start: 'nextRound' } as const
const petOwner = { kind: 'petAction', bind: 'owner' } as const
const petSource = { kind: 'petAction', bind: 'source' } as const
const playerOwner = { kind: 'playerAction', bind: 'owner' } as const
const playerSource = { kind: 'playerAction', bind: 'source' } as const

beforeAll(() => setGlobalLogger({ debug() {}, info() {}, warn() {}, error() {} }))
afterEach(async () => {
  for (const battle of battles.splice(0)) await battle.cleanup()
})

function fixture() {
  const f = makeScenario()
  battles.push(f.battle)
  f.a.currentRage = f.b.currentRage = 100
  for (const pet of [...f.a.team, ...f.b.team]) pet.skills[0].effects.length = 0
  return f
}

function timed(id: string, config: Partial<MarkConfig> = {}, effects: Effect<EffectTrigger>[] = []) {
  return new BaseMark(`fixture/clock/${id}` as baseMarkId, effects, {
    ...new BaseMark('fixture/default' as baseMarkId, []).config,
    duration: 2,
    persistent: false,
    keepOnSwitchOut: true,
    stackStrategy: StackStrategy.refresh,
    ...config,
  })
}

function effect(id: string, trigger: EffectTrigger, apply: (context: EffectContext<EffectTrigger>) => void) {
  return new Effect(`fixture/clock/${id}` as effectId, [trigger], apply, 0)
}

function event(battle: Battle, source: Pet) {
  return new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, source.skills[0])
}

function apply(battle: Battle, mark: BaseMark, holder: Pet | Battle, source = battle.playerA.activePet) {
  addMark(new AddMarkContext(event(battle, source), holder, mark))
  return [...holder.marks].reverse().find(instance => instance.baseId === mark.id)!
}

it.each(['pet', 'battle'] as const)('gates next-round creation hooks for a %s mark', holderKind => {
  const { battle, a } = fixture()
  const holder = holderKind === 'pet' ? a.activePet : battle
  const payoffs: EffectTrigger[] = []
  const payoff = compileEffect({
    id: 'fixture/clock/creation-payoff',
    triggers: [EffectTrigger.OnMarkCreated, EffectTrigger.TurnEnd],
    when: conditions.markInCountingRound,
    apply: ({ trigger }) => {
      payoffs.push(trigger)
    },
  })
  const base = timed('creation-gate', { duration: 1, durationClock: nextRound }, [payoff])
  apply(battle, base, holder)
  expect(payoffs).toEqual([])
  expect(holder.marks[0].firstEligibleRound).toBe(battle.currentTurn + 1)
  advanceDeferredTurn(battle)
  expect(payoffs).toEqual([EffectTrigger.TurnEnd])
  expect(holder.marks).toHaveLength(0)
})

it.each(['transfer', 'remove'] as const)('keeps a nested %s during next-round creation', operation => {
  const { battle, a } = fixture()
  const holder = a.activePet
  const reserve = a.team[1]
  const messages = listen(battle)
  const creationRound = battle.currentTurn
  let created: MarkInstance | undefined
  const base = timed('reentrant-creation', { duration: 1, durationClock: nextRound }, [
    effect('nested-creation', EffectTrigger.OnMarkCreated, context => {
      if (!(context.source instanceof MarkInstanceImpl)) throw new Error('Expected a creating mark')
      created = context.source
      if (operation === 'transfer') transferMarks(context, reserve, created)
      else removeMark(new RemoveMarkContext(context, created))
      advanceDeferredTurn(battle)
    }),
  ])
  apply(battle, base, holder)
  expect(battle.currentTurn).toBe(creationRound + 1)
  expect(created?.firstEligibleRound).toBe(creationRound + 1)
  expect(holder.marks).toHaveLength(0)
  expect(reserve.marks).toEqual(operation === 'transfer' ? [created] : [])
  const applications = messages.flatMap(message =>
    message.type === BattleMessageType.MarkApply ? [message.data.target] : [],
  )
  expect(applications).toEqual(operation === 'transfer' ? [reserve.id] : [])
})

function skill(turn: TurnContext, player: Player) {
  const pet = player.activePet
  return new UseSkillContext(turn, player, pet, pet.skills[0].target, pet.skills[0])
}

function listen(battle: Battle) {
  const messages: BattleMessage[] = []
  battle.registerListener(message => messages.push(message))
  return messages
}

it('starts at the first future round end for pre-turn, sorting, action, and end-hook placement', () => {
  const { battle, a } = fixture()
  const preTurn = apply(battle, timed('pre-round', { duration: 1, durationClock: nextRound }), battle)
  const legacy = timed('legacy-placement', { duration: 1, durationClock: global })
  const placed: MarkInstance[] = []
  const triggers = [EffectTrigger.BeforeSort, EffectTrigger.TurnStart, EffectTrigger.OnHit, EffectTrigger.TurnEnd]
  for (const trigger of triggers) {
    const mark = timed(`next-${trigger}`, { duration: 1, durationClock: nextRound })
    a.activePet.skills[0].effects.push(
      effect(`place-${trigger}`, trigger, context => {
        if (battle.currentTurn !== 1) return
        addMark(new AddMarkContext(context, battle, mark))
        placed.push(battle.marks.at(-1)!)
        if (trigger === EffectTrigger.OnHit) addMark(new AddMarkContext(context, battle, legacy))
      }),
    )
  }
  const messages = listen(battle)
  advanceDeferredTurn(battle, 'cast')
  expect(preTurn.isActive).toBe(false)
  expect(placed).toHaveLength(4)
  expect(battle.marks.map(mark => [mark.id, mark.duration])).toEqual(placed.map(mark => [mark.id, 1]))
  expect(messages.filter(message => message.type === BattleMessageType.MarkExpire)).toHaveLength(2)
  advanceDeferredTurn(battle)
  expect(battle.marks).toHaveLength(0)
  expect(
    messages
      .filter(message => message.type === BattleMessageType.MarkExpire)
      .slice(2)
      .map(message => message.data.mark),
  ).toEqual(placed.map(mark => mark.id))
})

it('restarts on reapplication and explicit refresh, keeps raw edits eligible, and pauses on the bench', () => {
  const { battle, a } = fixture()
  const holder = a.activePet
  const reapply = timed('next-reapply', { duration: 1, durationClock: nextRound })
  const refresh = timed('next-refresh', { duration: 1, durationClock: nextRound })
  const edit = timed('next-edit', { duration: 1, durationClock: nextRound })
  const original = apply(battle, reapply, holder)
  const refreshed = apply(battle, refresh, holder)
  const edited = apply(battle, edit, holder)
  const countingRound = compileEffect({
    id: 'fixture/clock/round-eligibility',
    triggers: [EffectTrigger.TurnEnd],
    when: conditions.markInCountingRound,
    apply: () => {},
  })
  const eligible = (mark: MarkInstance) =>
    countingRound.condition!(new EffectContext(new TurnContext(battle), EffectTrigger.TurnEnd, mark, countingRound))
  holder.skills[0].effects.push(
    effect('next-round-reapply', EffectTrigger.TurnEnd, context => {
      if (battle.currentTurn === 1) addMark(new AddMarkContext(context, holder, reapply))
    }),
    compileEffect({
      id: 'fixture/clock/next-round-writes',
      triggers: [EffectTrigger.TurnEnd],
      when: () => battle.currentTurn === 1,
      apply: context => {
        expect(eligible(refreshed)).toBe(true)
        targets.ownerMarks.where(mark => mark === refreshed).apply(ops.refreshMarkDuration())(context)
        expect(eligible(refreshed)).toBe(false)
        targets.ownerMarks.where(mark => mark === edited).apply(ops.addMarkDuration(-1))(context)
      },
    }),
  )
  advanceDeferredTurn(battle)
  expect(holder.marks.map(mark => mark.id)).toEqual([original.id, refreshed.id])
  expect(edited.isActive).toBe(false)
  expect([original.duration, refreshed.duration]).toEqual([1, 1])
  advanceDeferredTurn(battle, 'switch')
  expect(eligible(refreshed)).toBe(false)
  advanceDeferredTurn(battle)
  expect([original.duration, refreshed.duration]).toEqual([1, 1])
  advanceDeferredTurn(battle, 'switch')
  expect(holder.marks).toHaveLength(0)
})

it('starts expiry-hook placements and refreshes on the next round, even for a candidate already queued to tick', () => {
  const { battle } = fixture()
  const successor = timed('next-successor', { duration: 1, durationClock: nextRound })
  const sibling = timed('next-sibling', { duration: 1, durationClock: nextRound })
  const previous = timed('next-predecessor', { duration: 1, durationClock: nextRound }, [
    effect('next-round-expiry-writes', EffectTrigger.OnMarkDurationEnd, context => {
      addMark(new AddMarkContext(context, battle, successor))
      addMark(new AddMarkContext(context, battle, sibling))
    }),
  ])
  apply(battle, previous, battle)
  const siblingInstance = apply(battle, sibling, battle)
  advanceDeferredTurn(battle)
  expect(battle.marks.map(mark => [mark.baseId, mark.duration])).toEqual([
    [sibling.id, 1],
    [successor.id, 1],
  ])
  expect(battle.marks[0]).toBe(siblingInstance)
  advanceDeferredTurn(battle)
  expect(battle.marks).toHaveLength(0)
})

it('skips a queued next-round mark transferred to the bench by an earlier expiry', () => {
  const { battle, a } = fixture()
  const holder = a.activePet
  const bench = a.team[1]
  const moved = timed('bench-transfer-next-round', { duration: 1, durationClock: nextRound })
  const before = timed('bench-transfer-predecessor', { duration: 1 }, [
    effect('bench-transfer-in-expiry', EffectTrigger.OnMarkDurationEnd, context => {
      transferMarks(context, bench, instance)
    }),
  ])
  apply(battle, before, battle)
  const instance = apply(battle, moved, holder)
  const messages = listen(battle)
  advanceDeferredTurn(battle)
  expect(instance.owner?.id).toBe(bench.id)
  expect(instance.duration).toBe(1)
  expect(bench.marks.map(mark => mark.id)).toEqual([instance.id])
  expect(
    messages.some(message => message.type === BattleMessageType.MarkExpire && message.data.mark === instance.id),
  ).toBe(false)
  advanceDeferredTurn(battle, 'switch')
  expect(instance.isActive).toBe(false)
  expect(bench.marks).toHaveLength(0)
  expect(
    messages.filter(message => message.type === BattleMessageType.MarkExpire && message.data.mark === instance.id),
  ).toHaveLength(1)
})

it.each([1, 2, 5])('counts %i future actions when the mark is placed by the faster or slower actor', duration => {
  for (const fastApplies of [true, false]) {
    const { battle, a, b } = fixture()
    const [caster, target] = fastApplies ? [a, b] : [b, a]
    const mark = timed('initiative', { duration, durationClock: petOwner })
    caster.activePet.skills[0].effects.push(
      effect('placement', EffectTrigger.OnHit, context => {
        if ((context.parent as UseSkillContext).origin === caster && battle.currentTurn === 1)
          addMark(new AddMarkContext(context, target.activePet, mark))
      }),
    )
    const messages = listen(battle)
    advanceDeferredTurn(battle, 'cast', 'cast')
    expect(target.activePet.marks[0]?.duration ?? 0).toBe(duration - Number(fastApplies))
    for (let remaining = duration - Number(fastApplies); remaining > 0; remaining--) {
      advanceDeferredTurn(battle, fastApplies ? 'wait' : 'cast', fastApplies ? 'cast' : 'wait')
      expect(target.activePet.marks[0]?.duration ?? 0).toBe(remaining - 1)
    }
    expect(messages.filter(message => message.type === BattleMessageType.MarkExpire)).toHaveLength(1)
  }
})

it.each([
  [0, 200, 100, true, 1],
  [0, 100, 200, true, 2],
  [1, 100, 200, true, 1],
  [-1, 200, 100, true, 2],
  [0, 100, 100, true, 1],
  [0, 100, 100, false, 2],
] as const)(
  'orders a wait against a cast at priority %i and speeds %i/%i (A casts: %s)',
  (priority, casterSpeed, waiterSpeed, aCasts, remaining) => {
    const { battle, a, b } = fixture()
    const [caster, waiter] = aCasts ? [a, b] : [b, a]
    caster.activePet.attributeSystem.updateBaseValue('spe', casterSpeed)
    waiter.activePet.attributeSystem.updateBaseValue('spe', waiterSpeed)
    caster.activePet.skills[0].priority = priority
    const base = timed('wait-order', { duration: 2, durationClock: petOwner })
    caster.activePet.skills[0].effects.push(
      effect('apply-at-cast', EffectTrigger.OnHit, context => {
        addMark(new AddMarkContext(context, waiter.activePet, base))
      }),
    )
    const messages = listen(battle)
    advanceDeferredTurn(battle, aCasts ? 'cast' : 'wait', aCasts ? 'wait' : 'cast')
    expect(waiter.activePet.marks[0]?.duration).toBe(remaining)
    expect(
      messages.filter(message => message.type === BattleMessageType.SkillUse).map(message => message.data.user),
    ).toEqual([caster.activePet.id])
    for (let window = remaining - 1; window >= 0; window--) {
      advanceDeferredTurn(battle)
      expect(waiter.activePet.marks[0]?.duration ?? 0).toBe(window)
    }
  },
)

it('a forced replacement does not create a window and a displaced scheduled side still closes one', () => {
  const { battle, a, b } = fixture()
  const [original, reserve] = b.team
  const bound = apply(battle, timed('displaced', { duration: 2, durationClock: petOwner }), original)
  const side = apply(battle, timed('displaced-side', { duration: 2, durationClock: petSource }), battle, original)
  a.activePet.skills[0].effects.push(
    effect('force-replacement', EffectTrigger.OnHit, () => {
      battle.phaseManager.run(new SwitchPetPhase(new SwitchPetContext(battle, b, reserve)))
      expect(side.duration).toBe(2)
    }),
  )
  advanceDeferredTurn(battle, 'cast', 'cast')
  expect(b.activePet).toBe(reserve)
  expect([bound.duration, side.duration]).toEqual([2, 1])
  advanceDeferredTurn(battle)
  expect([bound.duration, side.isActive]).toEqual([2, false])
})

it('pauses a source-clock mark on the outgoing holder and ticks the same clock on an active opponent', () => {
  const { battle, a, b } = fixture()
  const outgoing = a.activePet
  const source = a.team[1]
  const prototype = timed('switch-source', { duration: 3, durationClock: petSource })
  const outgoingMark = apply(battle, prototype, outgoing, source)
  const opponentMark = apply(battle, prototype, b.activePet, source)
  const ownerMark = apply(battle, timed('switch-owner', { duration: 3, durationClock: petOwner }), outgoing)

  advanceDeferredTurn(battle, 'switch')
  expect(a.activePet).toBe(source)
  expect([outgoingMark.duration, opponentMark.duration, ownerMark.duration]).toEqual([3, 2, 2])
  advanceDeferredTurn(battle)
  expect([outgoingMark.duration, opponentMark.duration, ownerMark.duration]).toEqual([3, 1, 2])
  advanceDeferredTurn(battle, 'switch')
  expect(a.activePet).toBe(outgoing)
  expect([outgoingMark.duration, opponentMark.isActive, ownerMark.duration]).toEqual([2, false, 2])
})

it('ticks preparation-phase placement on the upcoming action, but waits through its own in-action placement', () => {
  const { battle, a } = fixture()
  const placements = [
    EffectTrigger.BeforeSort,
    EffectTrigger.TurnStart,
    EffectTrigger.BeforeUseSkillCheck,
    EffectTrigger.SkillUseEnd,
  ]
  for (const trigger of placements) {
    const mark = timed(trigger, { duration: 1, durationClock: petOwner })
    a.activePet.skills[0].effects.push(
      effect(trigger, trigger, context => {
        if (battle.currentTurn === 1) addMark(new AddMarkContext(context, a.activePet, mark))
      }),
    )
  }
  const messages = listen(battle)
  advanceDeferredTurn(battle, 'cast')
  expect(a.activePet.marks.map(mark => mark.baseId)).toEqual(
    placements.slice(2).map(trigger => `fixture/clock/${trigger}`),
  )
  const skillEnd = messages.findIndex(message => message.type === BattleMessageType.SkillUseEnd)
  const expiry = messages.findIndex(message => message.type === BattleMessageType.MarkExpire)
  expect(expiry).toBeGreaterThan(skillEnd)
  advanceDeferredTurn(battle, 'cast')
  expect(a.activePet.marks).toHaveLength(0)
})

it('preserves the global round window, application-round tick, and off-field freeze alongside action clocks', () => {
  const { battle, a } = fixture()
  const leave = timed('leave', { duration: 1 })
  const explicit = timed('explicit', { duration: 1, durationClock: global })
  const player = timed('player', { duration: 1, durationClock: playerOwner })
  const pet = timed('pet', { duration: 2, durationClock: petOwner })
  const oldLead = a.activePet
  for (const mark of [leave, explicit, player, pet]) apply(battle, mark, oldLead)
  const messages = listen(battle)
  advanceDeferredTurn(battle, 'switch')
  expect(oldLead.marks.map(mark => mark.base)).toEqual([leave, explicit, pet])
  advanceDeferredTurn(battle)
  expect(oldLead.marks.map(mark => mark.duration)).toEqual([1, 1, 1])
  advanceDeferredTurn(battle, 'switch')
  expect(oldLead.marks.map(mark => mark.base)).toEqual([pet])
  expect(
    messages.filter(message => message.type === BattleMessageType.MarkExpire).map(message => message.data.target),
  ).toEqual([oldLead.id, oldLead.id, oldLead.id])
  advanceDeferredTurn(battle)
  expect(oldLead.marks).toHaveLength(0)

  const field = timed('turn-end', { duration: 1 })
  a.activePet.skills[0].effects.push(
    effect('place-at-turn-end', EffectTrigger.TurnEnd, context => addMark(new AddMarkContext(context, battle, field))),
  )
  const start = messages.length
  advanceDeferredTurn(battle)
  expect(battle.marks).toHaveLength(0)
  const round = messages.slice(start)
  const order = round.map(message => message.type)
  expect(order.indexOf(BattleMessageType.MarkExpire)).toBeGreaterThan(order.lastIndexOf(BattleMessageType.RageChange))
  expect(order.indexOf(BattleMessageType.MarkExpire)).toBeLessThan(order.indexOf(BattleMessageType.TurnEnd))
})

it('closes one window for denial, insufficient rage, a miss with an extra skill, a fainted actor, and a wait', () => {
  const { battle, a, b } = fixture()
  const pet = apply(battle, timed('pet', { duration: 5, durationClock: petSource }), battle)
  const player = apply(battle, timed('player', { duration: 5, durationClock: playerSource }), battle)
  const actor = a.activePet
  const attempt = () => advanceDeferredTurn(battle, 'cast')
  actor.skills[0].effects.push(
    effect('deny', EffectTrigger.BeforeUseSkillCheck, context => {
      const use = context.parent as UseSkillContext
      if (use.pet === actor) use.available = false
    }),
  )
  attempt()
  expect([pet.duration, player.duration]).toEqual([4, 4])
  actor.skills[0].effects.pop()
  a.currentRage = 0
  attempt()
  expect([pet.duration, player.duration]).toEqual([3, 3])
  a.currentRage = 100
  let extra = false
  actor.skills[0].effects.push(
    effect('miss', EffectTrigger.AfterUseSkillCheck, context => {
      const use = context.parent as UseSkillContext
      use.setSureMiss()
      if (extra) return
      extra = true
      battle.phaseManager.run(new SkillPhase(skill(use.parent, a)))
      expect([pet.duration, player.duration]).toEqual([3, 3])
    }),
  )
  const messages = listen(battle)
  attempt()
  expect(messages.some(message => message.type === BattleMessageType.SkillMiss)).toBe(true)
  expect(extra).toBe(true)
  expect([pet.duration, player.duration]).toEqual([2, 2])
  const cause = event(battle, b.activePet)
  dealDamage(new DamageContext(cause, b.activePet, actor, 99999, DamageType.Effect))
  attempt()
  expect([pet.duration, player.duration]).toEqual([1, 1])
  battle.phaseManager.run(new SwitchPetPhase(new SwitchPetContext(battle, a, a.team[1])))
  expect([pet.duration, player.duration]).toEqual([1, 1])
  advanceDeferredTurn(battle)
  expect([pet.isActive, player.isActive]).toEqual([false, false])
})

it('keeps scope across transfer and transforms, and merges only applications bound to the same kind and actor', () => {
  const { battle, a, b } = fixture()
  const mark = timed('shared', { duration: 3, durationClock: petSource })
  const aMark = apply(battle, mark, b.activePet, a.activePet)
  const bMark = apply(battle, mark, b.activePet, b.activePet)
  const player = new BaseMark(mark.id, [], { ...mark.config, durationClock: playerSource })
  const playerMark = apply(battle, player, b.activePet, a.activePet)
  apply(battle, player, b.activePet, a.team[1])
  expect(b.activePet.marks).toEqual([aMark, bMark, playerMark])
  const oldHolder = b.activePet
  xfer(battle, b.team[1], aMark)
  const actor = a.activePet
  battle.phaseManager.run(
    new TransformPhase(
      new TransformContext(battle, actor, 'pet', actor.base, { ...actor.base, element: Element.Water }, 'temporary', 0),
    ),
  )
  advanceDeferredTurn(battle, 'cast')
  expect([aMark.duration, bMark.duration, playerMark.duration]).toEqual([3, 2, 2])
  const owned = apply(battle, timed('original-owner', { durationClock: petOwner }), oldHolder)
  const duplicate = apply(battle, owned.base, b.team[1])
  xfer(battle, b.team[1], owned)
  expect(b.team[1].marks).toEqual([aMark, duplicate, owned])
  advanceDeferredTurn(battle, 'wait', 'cast')
  expect([owned.duration, duplicate.duration, bMark.duration]).toEqual([2, 2, 1])
  advanceDeferredTurn(battle, 'wait', 'switch')
  advanceDeferredTurn(battle, 'wait', 'cast')
  expect([owned.duration, duplicate.duration, bMark.duration, bMark.isActive]).toEqual([1, 1, 1, true])
  advanceDeferredTurn(battle, 'wait', 'switch')
  expect(b.activePet).toBe(oldHolder)
  expect(bMark.isActive).toBe(false)
  expect(aMark.toMessage().durationClock).toEqual(petSource)
  expect(aMark.toMessage()).not.toHaveProperty('actionClock')
})

function xfer(battle: Battle, target: Pet, mark: MarkInstance) {
  transferMarks(new SwitchPetContext(new TurnContext(battle), target.owner!, target), target, mark)
}

it('keeps reapplication, refresh, and explicit adjustment in effect order, with consumption independent of duration', () => {
  const { battle, a } = fixture()
  const actor = a.activePet
  const reapply = timed('reapply', { duration: 1, durationClock: petOwner })
  const reapplied = apply(battle, reapply, actor)
  const refreshed = apply(battle, timed('refresh', { duration: 2, durationClock: petOwner }), actor)
  refreshed.duration = 1
  const adjusted = apply(battle, timed('adjust', { duration: 2, durationClock: petOwner }), actor)
  const consumed = apply(battle, timed('consume', { duration: 1, durationClock: petOwner }), actor)
  const messages = listen(battle)
  const use = actor.skills[0]
  use.effects.push(
    effect('direct-edits', EffectTrigger.SkillUseEnd, context => {
      addMark(new AddMarkContext(context, actor, reapply))
      consumeMarkStacks(context, consumed, 1)
    }),
    compileEffect({
      id: 'fixture/clock/adjustments',
      triggers: [EffectTrigger.SkillUseEnd],
      when: conditions.selfUsesSkill,
      apply: context => {
        targets.ownerMarks.where(mark => mark === refreshed).apply(ops.refreshMarkDuration())(context)
        const selected = targets.ownerMarks.where(mark => mark === adjusted)
        selected.apply(ops.addMarkDuration(3))(context)
        selected.apply(ops.addMarkDuration(-5))(context)
      },
    }),
  )
  advanceDeferredTurn(battle, 'cast')
  expect([reapplied.duration, refreshed.duration, adjusted.isActive, consumed.isActive]).toEqual([1, 2, false, false])
  expect(
    messages.filter(message => message.type === BattleMessageType.MarkExpire).map(message => message.data.mark),
  ).toEqual([adjusted.id])
  expect(
    messages.filter(message => message.type === BattleMessageType.MarkDestroy).map(message => message.data.mark),
  ).toEqual([consumed.id, adjusted.id])
  use.effects.length = 0
  advanceDeferredTurn(battle, 'cast')
  expect([reapplied.isActive, refreshed.duration]).toEqual([false, 1])
})

it('merges base durations through every reapplication strategy and keeps stack-only events independent', () => {
  const { battle, a } = fixture()
  const actor = a.activePet
  const strategies = [
    [StackStrategy.stack, 4, 2],
    [StackStrategy.refresh, 4, 1],
    [StackStrategy.extend, 6, 2],
    [StackStrategy.max, 4, 1],
    [StackStrategy.replace, 2, 1],
    [StackStrategy.none, 3, 1],
    [StackStrategy.remove, 4, 1],
  ] as const
  for (const [stackStrategy, duration, stack] of strategies) {
    const base = timed(stackStrategy, { maxStacks: 2, stackStrategy, durationClock: petOwner })
    addMark(new AddMarkContext(event(battle, actor), actor, base, 1, 4))
    const mark = actor.marks.at(-1)!
    actor.skills[0].effects.push(
      effect(`reapply-${stackStrategy}`, EffectTrigger.SkillUseEnd, context => {
        addMark(new AddMarkContext(context, actor, base, 1, 2))
      }),
    )
    advanceDeferredTurn(battle, 'cast')
    actor.skills[0].effects.pop()
    expect([mark.duration, mark.stack, mark.isActive], stackStrategy).toEqual([
      duration,
      stack,
      stackStrategy !== StackStrategy.remove,
    ])
  }
})

it('applies duration modifiers once per opt-in tick and expires suppressed undestroyable marks once', () => {
  const { battle, a } = fixture()
  let suppressedEffects = 0
  const marks = [petOwner, nextRound].map((clock, index) =>
    apply(
      battle,
      timed(`duration-${index}`, { duration: 1, durationClock: clock, destroyable: false }, [
        effect(`suppressed-${index}`, EffectTrigger.OnMarkDurationEnd, () => {
          suppressedEffects++
        }),
      ]),
      a.activePet,
    ),
  )
  for (const mark of marks) {
    mark.isSuppressed = true
    mark.attributeSystem.addModifier('duration', new Modifier(DurationType.binding, 'one-extra', 1, 'delta', 0))
    removeMark(new RemoveMarkContext(event(battle, a.activePet), mark))
    expect(mark.isActive).toBe(true)
  }
  const messages = listen(battle)
  advanceDeferredTurn(battle, 'cast')
  expect(marks.map(mark => [mark.duration, mark.baseDuration])).toEqual([
    [1, 0],
    [1, 0],
  ])
  advanceDeferredTurn(battle, 'cast')
  advanceDeferredTurn(battle, 'cast')
  expect(marks.map(mark => mark.isActive)).toEqual([false, false])
  expect(messages.filter(message => message.type === BattleMessageType.MarkExpire)).toHaveLength(2)
  expect(suppressedEffects).toBe(0)
})

it('creates fresh instances at expiry without ticking them at the same boundary, including recursive extra actions', () => {
  const { battle, a } = fixture()
  const actor = a.activePet
  let recreated = false
  const otherMark = timed('after-extra', { duration: 1, durationClock: petOwner })
  const onExpiry = effect('spawn-on-expiry', EffectTrigger.OnMarkDurationEnd, context => {
    if (recreated) return
    recreated = true
    addMark(new AddMarkContext(context, actor, mark))
    battle.phaseManager.run(new SkillPhase(skill(context.parent as TurnContext, a)))
    addMark(new AddMarkContext(context, actor, otherMark))
  })
  const mark = timed('recreate', { duration: 1, durationClock: petOwner }, [onExpiry])
  const original = apply(battle, mark, actor)
  const messages = listen(battle)
  advanceDeferredTurn(battle, 'cast')
  expect(actor.marks.map(mark => [mark.base, mark.duration])).toEqual([
    [mark, 1],
    [otherMark, 1],
  ])
  const expired = messages
    .filter(message => message.type === BattleMessageType.MarkExpire)
    .map(message => message.data.mark)
  expect(expired).toEqual([original.id])
  advanceDeferredTurn(battle, 'cast')
  expect(actor.marks).toHaveLength(0)
})

it('keeps a zero-base action mark until its positive duration override ends', () => {
  const { battle, a } = fixture()
  const mark = apply(battle, timed('duration-override', { duration: 1, durationClock: petOwner }), a.activePet)
  const removeOverride = mark.attributeSystem.addModifier(
    'duration',
    new Modifier(DurationType.binding, 'duration-override', 2, 'override', 0),
  )
  advanceDeferredTurn(battle)
  advanceDeferredTurn(battle)
  expect([mark.baseDuration, mark.duration, mark.isActive]).toEqual([0, 2, true])
  removeOverride()
  advanceDeferredTurn(battle)
  expect(mark.isActive).toBe(false)
})

it('keeps an expiring mark on its original holder through removal, transfer, and switch-out reactions', () => {
  const { battle, a, b } = fixture()
  const holder = a.activePet
  const next = a.team[1]
  const trace: string[] = []
  const prototype = timed('committed-expiry', { duration: 1, durationClock: petOwner, transferOnSwitch: true }, [
    effect('try-detach', EffectTrigger.OnMarkDurationEnd, context => {
      trace.push('expiry-start')
      removeMark(new RemoveMarkContext(context, instance))
      transferMarks(context, b.activePet, instance)
      battle.phaseManager.run(new SwitchPetPhase(new SwitchPetContext(battle, a, next)))
      trace.push(instance.owner === holder && holder.marks.includes(instance) ? 'holder-retained' : 'holder-changed')
    }),
    effect('continue-expiry', EffectTrigger.OnMarkDurationEnd, () => trace.push('expiry-finish')),
    effect('try-detach-during-destroy', EffectTrigger.OnMarkDestroy, context => {
      trace.push('destroy-hook')
      if (trace.filter(step => step === 'destroy-hook').length === 1) {
        removeMark(new RemoveMarkContext(context, instance, 'expiry'))
        transferMarks(context, b.activePet, instance)
      }
    }),
  ])
  const instance = apply(battle, prototype, holder)
  const messages = listen(battle)
  battle.registerListener(message => {
    if (message.type === BattleMessageType.MarkExpire && message.data.mark === instance.id) {
      trace.push('expire-message')
      removeMark(new RemoveMarkContext(event(battle, holder), instance))
      transferMarks(event(battle, holder), b.activePet, instance)
    }
    if (message.type === BattleMessageType.MarkDestroy && message.data.mark === instance.id)
      trace.push('destroy-message')
  })

  advanceDeferredTurn(battle, 'cast')
  expect(trace).toEqual([
    'expiry-start',
    'holder-retained',
    'expiry-finish',
    'expire-message',
    'destroy-hook',
    'destroy-message',
  ])
  expect(
    messages.filter(message => message.type === BattleMessageType.MarkDestroy).map(message => message.data.target),
  ).toEqual([holder.id])
  expect(instance.owner).toBeNull()
  expect([holder, next, b.activePet].every(pet => !pet.marks.includes(instance))).toBe(true)
})

it.each([EffectTrigger.OnMarkDestroy, EffectTrigger.OnRemoveMark])(
  'locks an ordinary removal against nested ticks and transfers during %s',
  trigger => {
    const { battle, a, b } = fixture()
    const holder = a.activePet
    const trace: string[] = []
    const reaction = effect('reenter-removal', trigger, context => {
      if ((context.parent as RemoveMarkContext).mark !== instance) return
      trace.push('hook-start')
      if (trace.length === 1) {
        removeMark(new RemoveMarkContext(context, instance))
        transferMarks(context, b.activePet, instance)
        battle.phaseManager.run(new SkillPhase(skill(new TurnContext(battle), a)))
      }
      trace.push(instance.owner === holder && holder.marks.includes(instance) ? 'hook-end' : 'detached')
    })
    const mark = timed('ordinary-removal', { duration: 1, durationClock: petOwner }, [
      ...(trigger === EffectTrigger.OnMarkDestroy ? [reaction] : []),
      effect('unexpected-expiry', EffectTrigger.OnMarkDurationEnd, () => trace.push('expiry-hook')),
    ])
    if (trigger === EffectTrigger.OnRemoveMark) holder.skills[0].effects.push(reaction)
    const instance = apply(battle, mark, holder)
    const messages = listen(battle)
    battle.registerListener(message => {
      if (message.type === BattleMessageType.SkillUseEnd) trace.push('skill-end')
      if (message.type === BattleMessageType.MarkDestroy && message.data.mark === instance.id) trace.push('destroy')
    })

    removeMark(new RemoveMarkContext(event(battle, holder), instance))

    expect(trace).toEqual(['hook-start', 'skill-end', 'hook-end', 'destroy'])
    expect(instance.duration).toBe(1)
    expect(instance.owner).toBeNull()
    expect(holder.marks.concat(b.activePet.marks)).not.toContain(instance)
    expect(messages.filter(message => message.type === BattleMessageType.MarkExpire)).toHaveLength(0)
    expect(
      messages.filter(message => message.type === BattleMessageType.MarkDestroy).map(message => message.data.target),
    ).toEqual([holder.id])
  },
)

it.each([
  ['apply', false],
  ['transfer', false],
  ['apply', true],
  ['transfer', true],
] as const)('handles destination expiry during %s (author cancellation %s)', (operation, cancel) => {
  const { battle, a, b } = fixture()
  const source = a.activePet
  const target = b.activePet
  let replacement: MarkInstance | undefined
  const renew = effect('replace-expired-destination', EffectTrigger.OnMarkDurationEnd, context => {
    if (operation !== 'apply' || cancel) return
    addMark(new AddMarkContext(context, target, base, 1, 2, undefined, undefined, source))
    replacement = target.marks.at(-1)
  })
  const base = timed('destination-expires', { duration: 1, durationClock: petSource }, [renew])
  const old = apply(battle, base, target, source)
  const transferred = operation === 'transfer' ? apply(battle, base, source) : undefined
  const messages = listen(battle)
  const operands: MarkInstance[] = []
  let afterStack = 0
  source.skills[0].effects.push(
    effect('expire-destination-before-stack', EffectTrigger.OnStackBefore, context => {
      const stack = context.parent as StackContext
      operands.push(stack.incomingMark)
      if (operands.length === 1) advanceDeferredTurn(battle)
      if (cancel) stack.available = false
    }),
    effect('unexpected-stack', EffectTrigger.OnStack, () => {
      afterStack++
    }),
  )

  if (transferred) transferMarks(event(battle, source), target, transferred)
  else addMark(new AddMarkContext(event(battle, source), target, base, 1, 3))

  expect(operands).toHaveLength(1)
  expect(afterStack).toBe(0)
  expect(old.owner).toBeNull()
  expect(old.isActive).toBe(false)
  const incoming = operands[0]
  if (transferred) expect(incoming).toBe(transferred)
  if (operation === 'apply' && !cancel) expect(replacement).toBeDefined()
  expect(target.marks).toEqual([...(replacement ? [replacement] : []), ...(cancel ? [] : [incoming])])
  if (replacement) expect(replacement.owner).toBe(target)
  expect(source.marks).toEqual(cancel && transferred ? [incoming] : [])
  expect(incoming.owner).toBe(cancel ? (transferred ? source : null) : target)
  expect(incoming.duration).toBe(transferred ? 1 : 3)
  const lifecycle = messages.flatMap<[BattleMessageType, string]>(message => {
    if (message.type === BattleMessageType.MarkApply) return [[message.type, message.data.mark.id]]
    if (message.type === BattleMessageType.MarkExpire || message.type === BattleMessageType.MarkDestroy)
      return [[message.type, message.data.mark]]
    return []
  })
  expect(lifecycle).toEqual([
    ...(replacement ? [[BattleMessageType.MarkApply, replacement.id]] : []),
    [BattleMessageType.MarkExpire, old.id],
    [BattleMessageType.MarkDestroy, old.id],
    ...(!cancel && !transferred ? [[BattleMessageType.MarkApply, incoming.id]] : []),
  ])
})

it.each([
  ['apply', false, false],
  ['apply', true, false],
  ['apply', false, true],
  ['apply', true, true],
  ['transfer', false, false],
  ['transfer', true, false],
  ['transfer', false, true],
  ['transfer', true, true],
] as const)(
  'does not resurrect a destroyed incoming mark during %s (expires %s, cancels %s)',
  (operation, expires, cancels) => {
    const { battle, a, b } = fixture()
    const source = a.activePet
    const target = b.activePet
    const base = timed('incoming-is-destroyed', { duration: 3, durationClock: petSource })
    const destination = apply(battle, base, target, source)
    destination.duration = expires ? 1 : 2
    const messages = listen(battle)
    const incomingInstances: MarkInstance[] = []
    let stackEvents = 0
    source.skills[0].effects.push(
      effect('destroy-incoming-before-merge', EffectTrigger.OnStackBefore, context => {
        const stack = context.parent as StackContext
        incomingInstances.push(stack.incomingMark)
        removeMark(new RemoveMarkContext(context, stack.incomingMark))
        if (expires && incomingInstances.length === 1) advanceDeferredTurn(battle)
        if (cancels) stack.available = false
      }),
      effect('incoming-must-not-merge', EffectTrigger.OnStack, () => {
        stackEvents++
      }),
    )
    const incoming = operation === 'transfer' ? apply(battle, base, source, source) : undefined
    messages.length = 0
    if (incoming) transferMarks(event(battle, source), target, incoming)
    else addMark(new AddMarkContext(event(battle, source), target, base, 1, 3))

    expect(incomingInstances).toHaveLength(1)
    const destroyed = incomingInstances[0]
    if (incoming) expect(destroyed).toBe(incoming)
    expect(destroyed.isActive).toBe(false)
    expect(destroyed.owner).toBeNull()
    expect(source.marks.map(mark => mark.id)).toEqual([])
    expect(target.marks.map(mark => mark.id)).toEqual(expires ? [] : [destination.id])
    expect(destination.isActive).toBe(!expires)
    expect(destination.owner?.id).toBe(expires ? undefined : target.id)
    if (!expires) expect(destination.duration).toBe(2)
    expect(stackEvents).toBe(0)
    const lifecycle = messages.flatMap<[BattleMessageType, string]>(message => {
      if (message.type === BattleMessageType.MarkApply || message.type === BattleMessageType.MarkUpdate)
        return [[message.type, message.data.mark.id]]
      if (message.type === BattleMessageType.MarkExpire || message.type === BattleMessageType.MarkDestroy)
        return [[message.type, message.data.mark]]
      return []
    })
    expect(lifecycle).toEqual([
      [BattleMessageType.MarkDestroy, destroyed.id],
      ...(expires
        ? [
            [BattleMessageType.MarkExpire, destination.id],
            [BattleMessageType.MarkDestroy, destination.id],
          ]
        : []),
    ])
  },
)

it.each([
  { destroyable: false, suppressed: false },
  { destroyable: true, suppressed: false },
  { destroyable: false, suppressed: true },
])(
  'releases non-retained switch bindings once (destroyable=$destroyable, suppressed=$suppressed)',
  ({ destroyable, suppressed }) => {
    const { battle, a } = fixture()
    const holder = a.activePet
    const defense = holder.actualStat.def
    const destroyed: string[] = []
    const base = timed('switch-defense', { destroyable, keepOnSwitchOut: false }, [
      compileEffect({
        id: 'fixture/clock/switch-debuff',
        triggers: [EffectTrigger.OnMarkCreated],
        apply: targets.ownerPet.apply(ops.addAttributeModifier('def', 'delta', -5)),
      }),
      effect('nested-destroy', EffectTrigger.OnMarkDestroy, context => {
        if (!(context.source instanceof MarkInstanceImpl)) throw new Error('Expected mark')
        destroyed.push(context.source.id)
        removeMark(new RemoveMarkContext(context, context.source))
      }),
    ])
    const mark = apply(battle, base, holder)
    expect(holder.actualStat.def).toBe(defense - 5)
    expect(mark.attributeModifierCleanups).toHaveLength(1)
    if (!destroyable) {
      removeMark(new RemoveMarkContext(new TurnContext(battle), mark))
      expect(holder.marks).toContain(mark)
    }
    mark.isSuppressed = suppressed
    const messages = listen(battle)
    advanceDeferredTurn(battle, 'switch')
    advanceDeferredTurn(battle, 'switch')
    expect(a.activePet).toBe(holder)
    expect(holder.marks).not.toContain(mark)
    expect(mark.isActive).toBe(false)
    expect(mark.owner).toBeNull()
    expect(mark.attributeModifierCleanups).toEqual([])
    expect(destroyed).toEqual(suppressed ? [] : [mark.id])
    expect(messages.filter(m => m.type === BattleMessageType.MarkDestroy).map(m => m.data.mark)).toEqual([mark.id])
    expect(holder.actualStat.def).toBe(defense)
    apply(battle, base, holder)
    expect(holder.actualStat.def).toBe(defense - 5)
  },
)

it.each([true, false])('preserves an undispellable mark on its configured owner (transfer=%s)', transferOnSwitch => {
  const { battle, a } = fixture()
  const holder = a.activePet
  const base = timed('switch-keep', { destroyable: false, transferOnSwitch, keepOnSwitchOut: !transferOnSwitch })
  const mark = apply(battle, base, holder)
  const messages = listen(battle)
  advanceDeferredTurn(battle, 'switch')
  const owner = transferOnSwitch ? a.activePet : holder
  expect(owner.marks).toContain(mark)
  expect(mark.owner).toBe(owner)
  expect(mark.isActive).toBe(true)
  expect(messages.filter(m => m.type === BattleMessageType.MarkDestroy)).toEqual([])
})

it('keeps the live switch-out mark list when removing a later mark expires an earlier retained mark', () => {
  const { battle, a } = fixture()
  const holder = a.activePet
  const retained = apply(battle, timed('switch-retained', { duration: 1, durationClock: petOwner }), holder)
  const added = timed('added-mid-switch', { duration: 2, durationClock: petOwner })
  const removed = apply(
    battle,
    timed('switch-removed', { keepOnSwitchOut: false }, [
      effect('extra-skill-on-switch-removal', EffectTrigger.OnMarkDestroy, context => {
        battle.phaseManager.run(new SkillPhase(skill(new TurnContext(battle), a)))
        addMark(new AddMarkContext(context, holder, added))
      }),
    ]),
    holder,
  )
  const messages = listen(battle)

  advanceDeferredTurn(battle, 'switch')

  expect(holder.marks.map(mark => mark.base)).toEqual([added])
  expect(holder.marks[0].owner).toBe(holder)
  expect([retained.owner, removed.owner]).toEqual([null, null])
  expect(
    messages.filter(message => message.type === BattleMessageType.MarkExpire).map(message => message.data.mark),
  ).toEqual([retained.id])
  expect(
    messages
      .filter(message => message.type === BattleMessageType.MarkDestroy)
      .map(message => [message.data.mark, message.data.target]),
  ).toEqual([
    [removed.id, holder.id],
    [retained.id, holder.id],
  ])
})

it.each(['cancel', 'faint'] as const)('handles an actor that encounters %s during its own started skill', outcome => {
  const { battle, a, b } = fixture()
  const actor = a.activePet
  const mark = apply(battle, timed('started', { duration: 1, durationClock: petOwner }), actor)
  actor.skills[0].effects.push(
    effect('interrupt-started-skill', EffectTrigger.AfterUseSkillCheck, context => {
      if (outcome === 'cancel')
        battle.phaseManager
          .getAllPhases()
          .find(phase => phase instanceof SkillPhase && phase.context === context.parent)!
          .cancel()
      else dealDamage(new DamageContext(context, b.activePet, actor, 99999, DamageType.Effect))
    }),
  )
  const messages = listen(battle)

  advanceDeferredTurn(battle, 'cast')
  expect(actor.isAlive).toBe(outcome === 'cancel')
  expect(mark.isActive).toBe(false)
  const expiry = messages.findIndex(message => message.type === BattleMessageType.MarkExpire)
  expect(expiry).toBeGreaterThan(messages.findIndex(message => message.type === BattleMessageType.SkillUseEnd))
})

it('restores a pending next-round clock and replays its next waiting round identically', async () => {
  const f = fixture()
  const { battle, a, b } = f
  const countingEffect = compileEffect({
    id: 'fixture/clock/eligible-round-effect',
    triggers: [EffectTrigger.TurnEnd],
    when: conditions.markInCountingRound,
    apply: () => {},
  })
  const base = timed('pending-snapshot', { duration: 1, durationClock: nextRound }, [countingEffect])
  const place = effect('next-round-snapshot-placement', EffectTrigger.OnHit, context => {
    if (battle.currentTurn === 1) addMark(new AddMarkContext(context, battle, base))
  })
  a.activePet.skills[0].effects.push(place)
  const catalog = catalogFor(f)
  catalog.registerContent(`mark:${base.id}`, base)
  catalog.registerEffect(countingEffect.id, countingEffect)
  const applications = listen(battle)
  const ready = new Promise<void>(resolve => {
    battle.registerListener(message => {
      if (message.type !== BattleMessageType.TurnAction) return
      if (battle.currentTurn === 1) resolve()
      else
        for (const player of [a, b]) {
          battle.setSelection(
            battle.getAvailableSelection(player.id).find(selection => selection.type === 'use-skill')!,
          )
        }
    })
  })
  const running = battle.startBattle().catch(error => {
    if (!(error instanceof Error) || error.message !== 'Battle cancelled') throw error
  })
  await ready
  expect(battle.marks[0]?.firstEligibleRound).toBe(2)
  const eligibleEffects = (messages: BattleMessage[]) =>
    messages.filter(
      message => message.type === BattleMessageType.EffectApply && message.data.effect === countingEffect.id,
    )
  expect(eligibleEffects(applications)).toHaveLength(0)
  const saved = JSON.parse(JSON.stringify(snapshotBattle(battle, catalog)))
  const run = (battle: Battle) => {
    const messages = listen(battle)
    advanceDeferredTurn(battle)
    expect(battle.marks).toHaveLength(0)
    expect(messages.filter(message => message.type === BattleMessageType.MarkExpire)).toHaveLength(1)
    expect(eligibleEffects(messages)).toHaveLength(1)
    return messages
  }
  const expected = run(battle)
  await battle.cleanup()
  await running
  const invalid = structuredClone(saved)
  const node = invalid.nodes.find((node: { fields: Record<string, unknown> }) => node.fields.firstEligibleRound === 2)
  node.fields.firstEligibleRound = 3
  expect(() => restoreBattle(invalid, catalog)).toThrow('Invalid first eligible round for a mark duration clock')
  const restored = restoreBattle(saved, catalog)
  battles.push(restored)
  expect(restored.marks[0]?.firstEligibleRound).toBe(2)
  expect(run(restored)).toEqual(expected)
})

it('strictly parses the optional native clock and rejects applications that cannot bind their actor', () => {
  for (const clock of [undefined, global, petOwner, petSource, playerOwner, playerSource]) {
    expect(MarkSchema.parse({ id: 'test', config: { durationClock: clock } }).config?.durationClock).toEqual(clock)
  }
  for (const clock of [null, { kind: 'petAction' }, { ...global, bind: 'owner' }, { ...petOwner, extra: true }]) {
    expect(MarkSchema.safeParse({ id: 'test', config: { durationClock: clock } }).success).toBe(false)
  }
  const { battle } = fixture()
  expect(() => apply(battle, timed('missing-owner', { durationClock: playerOwner }), battle)).toThrow(
    'Cannot bind mark duration clock playerAction to owner without a pet in this battle',
  )
  const field = apply(battle, timed('field'), battle)
  const actorless = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, field)
  expect(() =>
    addMark(new AddMarkContext(actorless, battle, timed('missing-source', { durationClock: petSource }))),
  ).toThrow('Cannot bind mark duration clock petAction to source without a pet in this battle')
  expect(battle.marks).toEqual([field])
})

it('restores bound actors and produces identical events and state deltas when replaying the same action schedule', async () => {
  const f = fixture()
  const { battle, a, b } = f
  const mark = timed('replay', { duration: 2, durationClock: playerSource })
  const actor = a.activePet
  const instance = apply(battle, mark, b.team[1], actor)
  const legacy = timed('legacy-replay')
  apply(battle, legacy, battle)
  const catalog = catalogFor(f)
  catalog.registerContent(`mark:${mark.id}`, mark)
  catalog.registerContent(`mark:${legacy.id}`, legacy)
  const ready = new Promise<void>(resolve =>
    battle.registerListener(message => {
      if (message.type === BattleMessageType.TurnAction) resolve()
    }),
  )
  const running = battle.startBattle().catch(error => {
    if (!(error instanceof Error) || error.message !== 'Battle cancelled') throw error
  })
  await ready
  const saved = JSON.parse(JSON.stringify(snapshotBattle(battle, catalog)))
  const initial = battle.toMessage(undefined, true)
  const run = (b: Battle) => {
    const messages = listen(b)
    advanceDeferredTurn(b, 'cast')
    advanceDeferredTurn(b, 'switch')
    return { messages, state: b.toMessage(undefined, true) }
  }
  const baseline = run(battle)
  expect(instance.isActive).toBe(false)
  await battle.cleanup()
  await running
  const malformed = structuredClone(saved)
  const clockNode = malformed.nodes.find(
    (node: { fields: Record<string, unknown> }) => node.fields.actorId === actor.owner?.id,
  )
  expect(clockNode).toBeDefined()
  clockNode.fields.extra = true
  expect(() => restoreBattle(malformed, catalog)).toThrow('Invalid action duration clock binding')
  const restored = restoreBattle(saved, catalog)
  battles.push(restored)
  const replay = run(restored)
  expect(replay).toEqual(baseline)
  const client = structuredClone(initial) as BattleState
  for (const message of replay.messages) patch(client, message.stateDelta)
  expect(client).toEqual({ ...replay.state, sequenceId: replay.messages.at(-1)?.sequenceId })
})

function deferredClockFixture(clock: typeof petSource | typeof playerSource, reject?: (error: unknown) => void) {
  const holder = timed('deferred', { durationClock: clock })
  const strike = new BaseSkill.Builder()
    .withID('fixture/clock/deferred-cast')
    .withType(Element.Fire)
    .withSkillType(Category.Special)
    .withPower(20)
    .setSureHit()
    .addEffect(
      reject
        ? effect('raw-cast', EffectTrigger.BeforeHit, context => {
            const use = context.parent as UseSkillContext
            if (use.skill !== context.source) return
            try {
              deferSkillDamage(context, use, holder, { afterActions: 1 })
            } catch (error) {
              reject(error)
            }
          })
        : compileEffect({
            id: 'fixture/clock/cast',
            triggers: [EffectTrigger.BeforeHit],
            when: conditions.selfUsesSkill,
            apply: contexts.skillUse.apply(ops.deferSkillDamage(holder, { afterActions: 1 })),
          }),
    )
    .build()
  const f = makeScenario(201, undefined, false, undefined, undefined, undefined, strike)
  if (!reject) installEffectParameters(f.battle.configSystem, { cast: strike.effects[0]! })
  battles.push(f.battle)
  return { ...f, holder }
}

it.each([petSource, playerSource])('rejects a deferred $kind overwritten to another side by OnBeforeAddMark', clock => {
  const errors: unknown[] = []
  const { battle, a, b } = deferredClockFixture(clock, error => errors.push(error))
  const messages = listen(battle)
  a.activePet.skills[0].effects.push(
    effect('misbind-deferred', EffectTrigger.OnBeforeAddMark, context => {
      const application = context.parent as AddMarkContext
      application.sourceActor = b.activePet
    }),
  )
  advanceDeferredTurn(battle, 'cast')
  expect(errors).toEqual([new Error('Deferred action clock must bind to the caster’s side')])
  expect(battle.marks).toHaveLength(0)
  expect(messages.filter(message => message.type === BattleMessageType.Damage)).toHaveLength(0)
})

it.each([petSource, playerSource])(
  'restores a deferred $kind only when it binds to the recorded caster’s side',
  async clock => {
    const f = deferredClockFixture(clock)
    const { battle, a, b, holder } = f
    const catalog = catalogFor(f)
    catalog.registerContent(`mark:${holder.id}`, holder)
    const ready = new Promise<void>(resolve =>
      battle.registerListener(message => {
        if (message.type !== BattleMessageType.TurnAction) return
        if (battle.currentTurn === 1) resolve()
        else
          for (const player of [a, b])
            battle.setSelection(
              battle.getAvailableSelection(player.id).find(selection => selection.type === 'use-skill')!,
            )
      }),
    )
    const running = battle.startBattle().catch(error => {
      if (!(error instanceof Error) || error.message !== 'Battle cancelled') throw error
    })
    await ready
    expect(battle.marks[0]?.deferredDamage?.origin.petId).toBe(a.activePet.id)
    const saved = JSON.parse(JSON.stringify(snapshotBattle(battle, catalog)))
    await battle.cleanup()
    await running

    const wrongActor = structuredClone(saved)
    const binding = wrongActor.nodes.find(
      (node: { fields: Record<string, unknown> }) => node.fields.kind === clock.kind && node.fields.actorId,
    )
    binding.fields.actorId = b.id
    expect(() => restoreBattle(wrongActor, catalog)).toThrow('Deferred action clock must bind to the caster’s side')
    const wrongPolicy = structuredClone(saved)
    const policy = wrongPolicy.nodes.find(
      (node: { fields: Record<string, unknown> }) => node.fields.kind === clock.kind && node.fields.bind === 'source',
    )
    policy.fields.bind = 'owner'
    expect(() => restoreBattle(wrongPolicy, catalog)).toThrow(
      clock.kind === 'petAction'
        ? 'Invalid action duration clock binding'
        : 'Deferred action clock must bind to the caster’s side',
    )
    const restored = restoreBattle(saved, catalog)
    battles.push(restored)
    expect(restored.marks[0]?.actionClock).toEqual({
      kind: clock.kind,
      actorId: a.id,
    })
    const messages = listen(restored)
    advanceDeferredTurn(restored, 'switch')
    expect(messages.filter(message => message.type === BattleMessageType.Damage)).toHaveLength(1)
    expect(restored.marks).toHaveLength(0)
  },
)

it('resolves delayed damage on the source side’s next waiting window using current target and source stats', () => {
  const { battle, a, b } = deferredClockFixture(playerSource)
  const source = a.activePet
  const oldTarget = b.activePet
  const messages = listen(battle)
  advanceDeferredTurn(battle, 'cast')
  expect(battle.marks[0]?.duration).toBe(1)
  expect(messages.filter(message => message.type === BattleMessageType.Damage)).toHaveLength(0)
  source.attributeSystem.updateBaseValue('spa', 500)
  advanceDeferredTurn(battle, 'wait', 'switch')
  const damage = messages.filter(message => message.type === BattleMessageType.Damage)
  expect(damage).toHaveLength(1)
  expect(damage[0].data.result?.origin).toMatchObject({ petId: source.id, trigger: 'deferred' })
  expect(damage[0].data.target).toBe(b.activePet.id)
  expect(damage[0].data.damage).toBeGreaterThan(20)
  expect(oldTarget.currentHp).toBe(oldTarget.stat.maxHp)
  expect(battle.marks).toHaveLength(0)
})
