import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import {
  AddMarkContext,
  BaseMark,
  BattleMessageType,
  DamageContext,
  DamageType,
  EffectContext,
  EffectTrigger,
  HealContext,
  SkillPhase,
  StackStrategy,
  TurnContext,
  UseSkillContext,
  addMark,
  consumeMarkStacks,
  dealDamage,
  defineNativeEffect,
  effectAuthoring,
  heal,
  restoreBattle,
  setGlobalLogger,
  snapshotBattle,
  transferMarks,
  BattleHistory,
  type BattleHistoryView,
  type Battle,
  type BattleMessage,
  type baseMarkId,
  type effectId,
} from '../../engine'
import { enableHistory, historyOf } from '../../src/engine/history'
import { makeScenario } from './scenario'
import { advanceDeferredTurn, makeDeferredScenario } from './deferred-scenario'
import { catalogFor } from './snapshot-host'
import { MarkUpdatePhase } from '../../src/engine/phase/MarkUpdatePhase'

const battles: Battle[] = []
const Message = BattleMessageType
beforeAll(() => setGlobalLogger({ debug() {}, info() {}, warn() {}, error() {} }))
afterEach(async () => {
  for (const battle of battles.splice(0)) await battle.cleanup()
})

function setup(capacity = 4096) {
  const fixture = makeScenario()
  const { battle, a, b } = fixture
  battles.push(battle)
  enableHistory(battle, { capacity })
  const skill = a.activePet.skills[0]
  skill.effects.length = 0
  const turn = new TurnContext(battle)
  const cast = new UseSkillContext(turn, a, a.activePet, skill.target, skill)
  const effect = new EffectContext(cast, EffectTrigger.OnHit, skill)
  return { ...fixture, history: battle.history, skill, cast, effect, target: b.activePet }
}

it('filters messages without starting history and keeps raw subscriptions independent', () => {
  const { battle } = makeScenario()
  battles.push(battle)
  const raw = vi.fn()
  battle.registerListener(raw)
  const seen: string[] = []
  const stop = battle.on(Message.Info, message => seen.push(message.data.message))
  battle.emitMessage(Message.TurnStart, { turn: 1 })
  battle.emitMessage(Message.Info, { message: 'before' })
  stop()
  battle.emitMessage(Message.Info, { message: 'after' })
  expect(historyOf(battle)).toBeUndefined()
  expect(seen).toEqual(['before'])
  expect(raw).toHaveBeenCalledTimes(3)
  expect(battle.history.read().messages).toEqual([])
})

it('records the actual debit before refunds and the actual heal after the HP cap', () => {
  const { battle, history, a, skill, cast, effect } = setup()
  a.currentRage = 40
  cast.rage = 30
  skill.effects.push(
    defineNativeEffect({
      id: 'fixture/floor' as effectId,
      triggers: [EffectTrigger.BeforeRageLoss, EffectTrigger.OnRageLoss],
      apply(context) {
        if (context.trigger === EffectTrigger.BeforeRageLoss) context.parent.minimumBalance = 25
        else {
          expect(context.parent.result).toMatchObject({ before: 40, after: 25, spent: 15 })
          a.currentRage = 39
        }
      },
    }),
  )
  const received: BattleMessage[] = []
  const client = new BattleHistory()
  battle.registerListener(message => client.accept(message), { viewerId: a.id })
  const stop = battle.on(Message.RageChange, event => received.push(event))
  battle.phaseManager.run(new SkillPhase(cast))
  stop()
  expect(history.query(Message.SkillUse).all()[0].data.rage).toBe(30)
  expect(received).toMatchObject([{ data: { before: 40, after: 39, spent: 15 } }])
  expect(a.currentRage).toBe(39)
  a.activePet.currentHp -= 2
  const healing = new HealContext(effect, skill, a.activePet, 30)
  heal(healing)
  expect(healing.result).toMatchObject({ requested: 30, amount: 2 })
  expect(Object.isFrozen(healing.result)).toBe(true)
  function achievement(events: Pick<BattleHistoryView, 'query'>) {
    return (
      events
        .query(Message.RageChange)
        .from(a.activePet.id)
        .sum(event => event.data.spent!) === 15 &&
      events.query(Message.Heal).sum(event => event.data.actualAmount!) === 2
    )
  }
  expect(achievement(battle.history)).toBe(true)
  expect(achievement(client)).toBe(true)
  expect(history.findParent(received[0].sequenceId!, Message.SkillUse)?.data.skill).toBe(skill.id)
  expect(client.findParent(client.query(Message.RageChange).all()[0].sequenceId!, Message.SkillUse)?.data.skill).toBe(
    skill.id,
  )
})

it('runs the same damage subscription on the engine, player and replay without sharing private traces', () => {
  const { battle, a, b, cast, target, skill } = setup()
  const player = new BattleHistory()
  const replay = new BattleHistory()
  const messages: BattleMessage[] = []
  function track(history: Pick<BattleHistoryView, 'query'>) {
    const reached = vi.fn()
    function observe(message: BattleMessage) {
      if (message.type !== Message.Damage) return
      const hits = history.query(Message.Damage).from(a.activePet.id)
      if (hits.sum(hit => hit.data.hpLoss!) === 2) reached()
    }
    return { observe, reached }
  }
  const engineObserver = track(battle.history)
  const playerObserver = track(player)
  const replayObserver = track(replay)
  const results: unknown[] = []
  battle.on(Message.Damage, message => {
    results.push(message.data.result)
    engineObserver.observe(message)
  })
  b.registerListener(message => {
    messages.push(message)
    player.accept(message)
    playerObserver.observe(message)
  })
  target.currentHp = 2
  dealDamage(new DamageContext(cast, skill, target, 30, DamageType.Special))
  for (const message of messages) {
    const restored = JSON.parse(JSON.stringify(message))
    replay.accept(restored)
    replayObserver.observe(restored)
  }
  for (const observer of [engineObserver, playerObserver, replayObserver])
    expect(observer.reached).toHaveBeenCalledOnce()
  const hit = battle.history.query(Message.Damage).all()[0]
  expect(results).toEqual([hit.data.result])
  expect(hit.data).toMatchObject({ damage: 30, hpLoss: 2 })
  const { stateDelta: _delta, ...publicHit } = messages.find(message => message.type === Message.Damage)!
  expect(player.query(Message.Damage).all()[0]).toStrictEqual(publicHit)
  expect(hit.sequenceId).toBe(publicHit.sequenceId)
  expect(hit).not.toHaveProperty('id')
  expect(hit).not.toHaveProperty('stateDelta')
  expect(Object.isFrozen(hit.data.result?.intent.origin)).toBe(true)
  expect(player.query(Message.Damage).all()[0].data).not.toHaveProperty('result')
  expect(replay.query(Message.Damage).all()).toEqual(player.query(Message.Damage).all())
})

it('keeps stack debits on their contexts and records only the messages actually emitted', () => {
  const { battle, history, b, cast, skill, target, debuff, effect } = setup()
  const emitted: number[] = []
  battle.registerListener(message => emitted.push(message.sequenceId!))
  const payments: unknown[] = []
  skill.effects.push(
    defineNativeEffect({
      id: 'fixture/debit' as effectId,
      triggers: [EffectTrigger.OnConsumeStack],
      apply({ parent }) {
        payments.push({
          reason: parent.reason,
          requestedAmount: parent.requestedAmount,
          actualAmount: parent.actualAmount,
          owner: parent.mark.owner,
        })
      },
    }),
  )
  const base = new BaseMark('fixture/resource' as baseMarkId, [], {
    ...debuff.config,
    maxStacks: 10,
    stackable: true,
    stackStrategy: StackStrategy.stack,
  })
  addMark(new AddMarkContext(effect, target, base, 2))
  const resource = target.marks[0]
  transferMarks(effect, b.team[1], resource)
  expect(consumeMarkStacks(effect, resource, 3)).toBe(2)
  expect(consumeMarkStacks(effect, resource, 2)).toBe(0)
  const shield = new BaseMark('fixture/shield' as baseMarkId, [], { ...debuff.config, isShield: true, maxStacks: 10 })
  addMark(new AddMarkContext(effect, target, shield, 5))
  dealDamage(new DamageContext(cast, skill, target, 30, DamageType.Special))
  expect(payments).toEqual([
    { reason: 'effect', requestedAmount: 3, actualAmount: 2, owner: b.team[1] },
    { reason: 'shield', requestedAmount: 30, actualAmount: 5, owner: target },
  ])
  expect(history.read().messages.map(message => message.sequenceId)).toEqual(emitted)
  expect(history.query(Message.Damage).all()[0].data.result?.shieldAbsorbed).toBe(5)
  expect(history.query(Message.MarkDestroy).count()).toBe(2)
  expect(battle.history.query(Message.Damage).sum(event => event.data.hpLoss!)).toBe(25)
})

it('reports the settled mark stacks and does not count cancelled damage', () => {
  const { history, cast, skill, target, debuff, effect } = setup()
  const base = new BaseMark('fixture/resource' as baseMarkId, [], {
    ...debuff.config,
    maxStacks: 5,
    stackable: true,
    stackStrategy: StackStrategy.stack,
  })
  addMark(new AddMarkContext(effect, target, base, 2))
  const other = new EffectContext(cast, EffectTrigger.OnHit, target.skills[0])
  addMark(new AddMarkContext(other, target, base, 4))
  consumeMarkStacks(effect, target.marks[0], 2)
  expect(history.query(Message.MarkApply).all()[0].data.mark.stack).toBe(2)
  expect(
    history
      .query(Message.MarkUpdate)
      .all()
      .map(message => message.data.mark.stack),
  ).toEqual([5, 3])
  const cancelled = new DamageContext(cast, skill, target, 50, DamageType.Special)
  cancelled.available = false
  dealDamage(cancelled)
  expect(history.query(Message.Damage).exists()).toBe(false)
  expect(history.query(Message.DamageFail).all()[0].data.result?.status).toBe('cancelled')
})

it.each([
  StackStrategy.stack,
  StackStrategy.extend,
  StackStrategy.max,
  StackStrategy.refresh,
  StackStrategy.replace,
  StackStrategy.none,
])('keeps the first applier through transfer and %s unless replaced', strategy => {
  const { a, b, cast, effect, target, debuff } = setup()
  const base = new BaseMark('fixture/applier' as baseMarkId, [], {
    ...debuff.config,
    stackable: true,
    maxStacks: 5,
    stackStrategy: strategy,
  })
  addMark(new AddMarkContext(effect, target, base, 1))
  const mark = target.marks[0]
  expect(mark.appliedBy).toMatchObject({ petId: a.activePet.id, skillInstanceId: cast.skill.id })
  expect(mark.toMessage().appliedBy).toEqual({ playerId: a.id, petId: a.activePet.id })
  transferMarks(effect, b.team[1], mark)
  expect(mark.appliedBy?.petId).toBe(a.activePet.id)
  const second = new EffectContext(cast, EffectTrigger.OnHit, a.team[1].skills[0])
  addMark(new AddMarkContext(second, b.team[1], base, 1))
  expect(mark.appliedBy?.petId).toBe(strategy === StackStrategy.replace ? a.team[1].id : a.activePet.id)
  expect(mark.appliedBy?.skillSequenceId).toBeUndefined()
})

it('credits opted-in expiry damage to the original cast after a switch and JSON restore', async () => {
  const fixture = makeScenario()
  const { battle, a, b, debuff } = fixture
  battles.push(battle)
  enableHistory(battle, true)
  const { compileEffect, defineEffect, targets, ops, actions } = effectAuthoring
  const observe = vi.fn()
  const explosion = compileEffect(
    defineEffect({
      id: 'fixture/explosion',
      triggers: [EffectTrigger.OnMarkDurationEnd],
      apply: actions.sequence(
        ctx => observe(ctx.read(targets.markApplier.first())?.id),
        targets.ownerPet.apply(ops.dealDamage(1)),
        targets.ownerPet.apply(ops.dealDamage(300, { credit: 'markApplier' })),
      ),
    }),
  )
  effectAuthoring.effectParameters(explosion).install(battle.configSystem)
  debuff.effects.push(explosion)
  const catalog = catalogFor(fixture)
  const client = new BattleHistory()
  battle.registerListener(message => client.accept(message), { viewerId: b.id })
  const running = battle.startBattle().catch(() => {})
  await battle.waitForInputReady()
  const caster = a.activePet
  const skill = caster.skills[0]
  battle.phaseManager.run(new SkillPhase(new UseSkillContext(new TurnContext(battle), a, caster, skill.target, skill)))
  const cast = client.query(Message.SkillUse).all()[0]
  const applied = client
    .query(Message.MarkApply)
    .from(caster.id)
    .where(event => event.data.target === b.activePet.id)
    .all()[0]
  expect(applied.data.mark.appliedBy).toEqual({
    playerId: a.id,
    petId: caster.id,
    skillId: skill.baseId,
    skillInstanceId: skill.id,
    skillSequenceId: cast.sequenceId,
  })
  const saved: ReturnType<typeof snapshotBattle> = JSON.parse(JSON.stringify(snapshotBattle(battle, catalog)))
  await battle.cleanup()
  await running
  const legacy = structuredClone(saved)
  const storedMark = legacy.nodes.find(
    node => node.kind === 'MarkInstanceImpl' && node.fields.id === applied.data.mark.id,
  )!
  const applier = storedMark.fields.appliedBy
  if (!applier || typeof applier !== 'object' || !('ref' in applier)) throw new Error('Missing saved mark applier')
  legacy.nodes[applier.ref].fields.playerId = b.id
  expect(() => restoreBattle(legacy, catalog)).toThrow('Invalid mark applier')
  delete storedMark.fields.appliedBy
  const withoutApplier = restoreBattle(legacy, catalog)
  try {
    const oldMark = withoutApplier.playerB.activePet.marks.find(entry => entry.id === applied.data.mark.id)!
    expect(oldMark.appliedBy).toBeUndefined()
  } finally {
    await withoutApplier.cleanup()
  }
  const restored = restoreBattle(saved, catalog)
  battles.push(restored)
  restored.registerListener(message => client.accept(message), { viewerId: b.id })
  const original = restored.playerA.activePet
  restored.playerA.activePet = restored.playerA.team[1]
  const target = restored.playerB.activePet
  const mark = target.marks.find(entry => entry.baseId === debuff.id)!
  expect(Object.isFrozen(mark.appliedBy)).toBe(true)
  target.currentHp = 2
  mark.duration = 1
  restored.phaseManager.run(new MarkUpdatePhase(restored, new TurnContext(restored), mark))
  expect(observe).toHaveBeenCalledExactlyOnceWith(original.id)
  const hits = restored.history.query(Message.Damage).all()
  expect(hits[0].data.result?.origin.petId).toBe(target.id)
  expect(hits[1].data.result?.origin).toMatchObject({ petId: original.id, executorId: mark.id, skillId: skill.baseId })
  expect(client.query(Message.Damage).from(original.id).all()[0].data).not.toHaveProperty('result')
  for (const history of [restored.history, client]) {
    const defeat = history.query(Message.PetDefeated).from(original.id).all()[0]
    expect(history.findCause(defeat.sequenceId!, Message.SkillUse)?.sequenceId).toBe(cast.sequenceId)
  }
})

it('uses the cast summary for hits and links an expiry defeat back to the original cast', () => {
  const { battle, a, b } = makeDeferredScenario({ hits: 2 })
  battles.push(battle)
  const history = battle.history
  const caster = a.activePet
  advanceDeferredTurn(battle, 'cast')
  const cast = history.query(Message.SkillUse).all()[0]
  const summary = history.query(Message.SkillUseEnd).within(cast.sequenceId!).all()
  expect(summary).toHaveLength(1)
  expect(summary[0].data.landedHitCount).toBe(2)
  advanceDeferredTurn(battle, 'switch', 'switch')
  b.activePet.currentHp = 1
  advanceDeferredTurn(battle)
  const defeat = history.query(Message.PetDefeated).during('turn').from(caster.id).all()[0]
  expect(defeat.data.pet).toBe(b.activePet.id)
  expect(history.findParent(defeat.sequenceId!, Message.TurnStart)?.turn).toBe(3)
  expect(history.findParent(defeat.sequenceId!, Message.SkillUse)).toBeUndefined()
  expect(history.findCause(defeat.sequenceId!, Message.SkillUse)).toBe(cast)
  expect(
    history
      .query(Message.Damage)
      .during(3)
      .before(defeat.sequenceId!)
      .sum(event => event.data.hpLoss!),
  ).toBe(1)
  expect(history.query(Message.PetSwitch).during(2).count()).toBe(2)
})

it('bounds retained events, reports missing prefixes, detaches listeners and isolates failures', () => {
  const { battle, history, cast } = setup(2)
  const first = vi.fn()
  battle.registerListener(first)
  battle.on(Message.SkillUse, event => {
    Object.assign(event.data, { rage: 999 })
  })
  const observer = vi.fn()
  battle.on(Message.SkillUse, observer)
  battle.phaseManager.run(new SkillPhase(cast))
  battle.unregisterListener(first)
  expect(observer).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ rage: 5 }) }))
  expect(Object.isFrozen(observer.mock.calls[0][0])).toBe(true)
  const page = history.read({ limit: 1 })
  expect(observer.mock.calls[0][0].sequenceId).toBe(0)
  expect(page.droppedThrough).toBe(0)
  expect(page.complete).toBe(false)
  expect(history.get(0)).toBeUndefined()
  expect(page.messages[0].sequenceId).toBe(page.droppedThrough + 1)
  expect(history.read({ after: page.messages[0].sequenceId }).messages).toHaveLength(1)
  expect(history.findParent(page.latestSequenceId, Message.SkillUse)).toBeUndefined()
  battle.abandonPlayer(battle.playerA.id)
  expect(first).toHaveBeenCalledTimes(page.latestSequenceId + 1)
  expect(history.query(Message.BattleEnd).all()[0].data.reason).toBe('surrender')
})

it('leaves message ordering, domain IDs and RNG unchanged when recording is enabled', () => {
  function play(enabled: boolean) {
    const { battle, b } = makeDeferredScenario()
    battles.push(battle)
    if (enabled) enableHistory(battle, true)
    else expect(historyOf(battle)).toBeUndefined()
    const messages: string[] = []
    const damageIds: string[] = []
    battle.registerListener(message => {
      messages.push(message.type)
      if (message.type === BattleMessageType.Damage) damageIds.push(message.data.result!.id)
    })
    advanceDeferredTurn(battle, 'cast')
    advanceDeferredTurn(battle)
    advanceDeferredTurn(battle)
    return { messages, damageIds, hp: b.activePet.currentHp, sample: battle.random() }
  }
  expect(play(true)).toEqual(play(false))
})

it('rejects forward references during snapshot restoration', async () => {
  const fixture = setup()
  const { battle } = fixture
  const catalog = catalogFor(fixture)
  const saved = snapshotBattle(battle, catalog, { boundary: 'initial' })
  await battle.cleanup()
  const fields = saved.nodes.find(node => node.kind === 'Battle')!.fields
  if (typeof fields.historyState !== 'string') throw new Error('Missing history')
  const state = JSON.parse(fields.historyState)
  fields.historyState = JSON.stringify({ ...state, latestSequenceId: 99 })
  expect(() => restoreBattle(saved, catalog)).toThrow('Invalid battle history sequence')
  state.messages.push({
    battleId: battle.id,
    sequenceId: 0,
    parentSequenceId: 1,
    type: Message.TurnStart,
    turn: 0,
    data: { turn: 0 },
  })
  fields.historyState = JSON.stringify(state)
  expect(() => restoreBattle(saved, catalog)).toThrow('Invalid battle history reference')
})
