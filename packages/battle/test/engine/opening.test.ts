import { afterEach, beforeAll, expect, it } from 'vitest'
import { z } from 'zod'
import { patch } from 'jsondiffpatch'
import { targets, ops } from '@arcadia-eternity/battle/authoring'
import {
  AddMarkContext,
  BaseMark,
  BattleMessageType,
  BattleStartPhase,
  ConfigModifierType,
  EffectContext,
  EffectTrigger,
  StackStrategy,
  SwitchPetContext,
  SwitchPetPhase,
  TurnContext,
  addMark,
  consumeMarkStacks,
  defineMarkInstanceParams,
  setGlobalLogger,
  transferMarks,
  updateActionMarks,
  type Battle,
  type BattleMessage,
  type BattleState,
  type baseMarkId,
} from '@arcadia-eternity/battle/engine'
import { compileEffect } from '../../src/engine/content/authoring'
import { prepareOpening } from '../../src/engine/opening'
import { NativeTeamSelection } from '../../src/host/team-selection'
import { makeScenario } from './scenario'

const battles: Battle[] = []
beforeAll(() => setGlobalLogger({ debug() {}, info() {}, warn() {}, error() {} }))
afterEach(async () => {
  for (const battle of battles.splice(0)) await battle.cleanup()
})

function fixture() {
  const scenario = makeScenario()
  const { battle, a, debuff } = scenario
  battles.push(battle)
  const banner = new BaseMark(
    'banner' as baseMarkId,
    [],
    {
      ...debuff.config,
      stackable: true,
      maxStacks: 5,
      stackStrategy: StackStrategy.stack,
      durationClock: { kind: 'playerAction', bind: 'owner' },
    },
    [],
    'player',
  )
  const field = new BaseMark('field' as baseMarkId, [], debuff.config, [], 'battle')
  const resolve = (id: string) => [banner, field, debuff].find(base => base.id === id)
  const messages: BattleMessage[] = []
  battle.registerListener(message => messages.push(message), { viewerId: a.id })
  const turn = new TurnContext(battle)
  const parent = new EffectContext(turn, EffectTrigger.TurnStart, a.activePet.skills[0])
  const start = () => battle.phaseManager.run(new BattleStartPhase(battle))
  return { ...scenario, banner, field, resolve, messages, turn, parent, start }
}

it('publishes the complete opening before creation and start hooks without synthetic combat events', () => {
  const { battle, a, b, field, banner, debuff, counters, resolve, start, messages } = fixture()
  const reserve = a.team[1]
  const ratio = z.number().min(0).max(1).prefault(0.25)
  const params = defineMarkInstanceParams(banner, z.strictObject({ ratio }), {
    ratio: { effectiveSchema: ratio, operations: [ConfigModifierType.delta] },
  })
  params.parameters.install(battle.configSystem)
  const seen: unknown[] = []
  banner.effects.push(
    compileEffect({
      id: 'fixture/banner',
      triggers: [EffectTrigger.OnMarkCreated, EffectTrigger.OnBattleStart, EffectTrigger.OnAnyMarkAdded],
      apply: ctx => {
        seen.push(ctx.trigger)
        if (ctx.trigger !== EffectTrigger.OnMarkCreated) return
        for (const selector of [targets.selfActive, targets.ownerPet, targets.selfTeam])
          selector.apply((_, selected) => seen.push(selected.map(pet => pet.id)))(ctx)
        targets.selfPlayer.apply((_, selected) => seen.push(selected.map(player => player.id)))(ctx)
        targets.opponentActive.apply((_, selected) => seen.push(selected.map(pet => pet.id)))(ctx)
        targets.ownerMarks.apply((_, selected) => seen.push(selected.map(mark => mark.baseId)))(ctx)
        seen.push(params.read(battle.configSystem, a.marks[0], 'ratio'))
      },
    }),
  )
  const setup = {
    marks: [{ baseId: field.id }],
    players: { A: { activePet: reserve.id, rage: 35, marks: [{ baseId: banner.id, stack: 2 }] } },
    pets: { [reserve.id]: { hp: { ratio: 0.5 }, marks: [{ baseId: debuff.id }] }, [a.team[0].id]: { hp: 1 } },
  }
  prepareOpening(battle, setup, resolve)
  setup.players.A.rage = 99
  expect(a.marks).toHaveLength(0)
  start()
  expect(messages[0].type).toBe(BattleMessageType.BattleStart)
  const state = patch({}, messages[0].stateDelta) as BattleState
  expect(state.marks).toMatchObject([{ baseId: field.id }])
  expect(state.players[0]).toMatchObject({
    activePet: reserve.id,
    rage: 35,
    marks: [{ baseId: banner.id, stack: 2 }],
    team: [{ currentHp: 1 }, { currentHp: Math.round(reserve.stat.maxHp / 2), marks: [{ baseId: debuff.id }] }],
  })
  expect(battle.getState(b.id, false).players[0].marks).toEqual(state.players[0].marks)
  expect(a.team.map(pet => pet.appeared)).toEqual([false, true])
  expect(counters.created).toBe(1)
  expect(seen).toEqual([
    EffectTrigger.OnMarkCreated,
    [reserve.id],
    [],
    a.team.map(pet => pet.id),
    [a.id],
    [b.activePet.id],
    [banner.id],
    0.25,
    EffectTrigger.OnBattleStart,
  ])
  expect(messages.slice(1).every(message => message.type === BattleMessageType.EffectApply)).toBe(true)
})

it.each([EffectTrigger.OnBattleStart, EffectTrigger.OnDetermineSelections] as const)(
  'ends on a side rule at %s before requesting input',
  async trigger => {
    const { battle, a, b, banner, resolve, messages } = fixture()
    banner.effects.push(
      compileEffect({
        id: 'fixture/opponent-wins',
        triggers: [trigger],
        apply: targets.opponentPlayer.apply(ops.win()),
      }),
    )
    prepareOpening(battle, { players: { [a.id]: { marks: [{ baseId: banner.id }] } } }, resolve)
    await battle.startBattle()
    expect(battle.getVictor()).toBe(b)
    expect(battle.getAvailableSelection(a.id)).toEqual([])
    expect(messages.some(message => message.type === BattleMessageType.TurnAction)).toBe(false)
    expect(messages.at(-1)).toMatchObject({
      type: BattleMessageType.BattleEnd,
      data: { winner: b.id, reason: 'direct_win' },
    })
  },
)

it('keeps the first declared winner and closes the current action without a defeat or another move', async () => {
  const { battle, a, b, banner, resolve, messages } = fixture()
  banner.effects.push(
    compileEffect({
      id: 'fixture/other-win',
      triggers: [EffectTrigger.OnHit],
      apply: targets.opponentPlayer.apply(ops.win()),
    }),
    compileEffect({
      id: 'fixture/first-win',
      triggers: [EffectTrigger.OnHit],
      priority: 100,
      apply: targets.selfPlayer.apply(ops.win()),
    }),
  )
  prepareOpening(battle, { players: { [a.id]: { marks: [{ baseId: banner.id }] } } }, resolve)
  const run = battle.startBattle()
  await battle.waitForInputReady()
  for (const player of [a, b]) {
    const move = battle.getAvailableSelection(player.id).find(choice => choice.type === 'use-skill')!
    expect(battle.setSelection(move)).toBe(true)
  }
  await run
  expect(battle.getVictor()).toBe(a)
  expect(battle.isBattleEnded()).toBe(true)
  expect(b.team.every(pet => pet.isAlive && pet.currentHp === pet.stat.maxHp)).toBe(true)
  const types = messages.map(message => message.type)
  expect(types).not.toContain(BattleMessageType.PetDefeated)
  expect(types.filter(type => type === BattleMessageType.SkillUse)).toHaveLength(1)
  expect(types.filter(type => type === BattleMessageType.BattleEnd)).toHaveLength(1)
  expect(types.slice(-3)).toEqual([
    BattleMessageType.SkillUseEnd,
    BattleMessageType.TurnEnd,
    BattleMessageType.BattleEnd,
  ])
  expect(messages.at(-1)?.data).toEqual({ winner: a.id, reason: 'direct_win' })
})

it('keeps side marks independent through switches, stacking, consumption, expiration and state deltas', () => {
  const { battle, a, b, banner, messages, parent, turn, start } = fixture()
  const switches: EffectTrigger[] = []
  banner.effects.push(
    compileEffect({
      id: 'fixture/banner-switch',
      triggers: [EffectTrigger.OnOwnerSwitchIn, EffectTrigger.OnOwnerSwitchOut, EffectTrigger.OnSwitchIn],
      apply: ctx => {
        switches.push(ctx.trigger)
      },
    }),
  )
  start()
  addMark(new AddMarkContext(parent, a, banner, 1))
  addMark(new AddMarkContext(parent, a, banner, 2))
  addMark(new AddMarkContext(parent, b, banner, 1))
  const mark = a.marks[0]
  expect(mark.stack).toBe(3)
  expect(consumeMarkStacks(parent, mark, 1)).toBe(1)
  const tick = () => updateActionMarks(turn, { pet: a.activePet, playerId: a.id, excluded: new WeakSet() })
  tick()
  battle.phaseManager.run(new SwitchPetPhase(new SwitchPetContext(battle, a, a.team[1])))
  expect(a.activePet).toBe(a.team[1])
  expect(switches).toEqual([EffectTrigger.OnSwitchIn, EffectTrigger.OnSwitchIn])
  expect(a.marks[0]).toBe(mark)
  expect(mark.duration).toBe(1)
  tick()
  expect(a.marks).toHaveLength(0)
  expect(b.marks[0]).toMatchObject({ duration: 2, stack: 1 })
  for (const type of [
    BattleMessageType.MarkApply,
    BattleMessageType.MarkUpdate,
    BattleMessageType.MarkExpire,
    BattleMessageType.MarkDestroy,
  ])
    expect(messages).toContainEqual(
      expect.objectContaining({ type, data: expect.objectContaining({ target: 'battle', targetPlayerId: a.id }) }),
    )
  let state = {} as BattleState
  for (const message of messages) if (message.stateDelta) state = patch(state, message.stateDelta) as BattleState
  expect(state.players[0].marks).toBeUndefined()
  expect(state.players[1].marks).toMatchObject([{ baseId: banner.id }])
  expect(state.marks).toEqual([])
})

it('removes team modifiers when their side mark is consumed and rejects foreign targets', () => {
  const { a, b, banner, parent } = fixture()
  banner.effects.push(
    compileEffect({
      id: 'fixture/team-accuracy',
      triggers: [EffectTrigger.OnMarkCreated],
      apply: targets.selfTeam.apply(ops.addAttributeModifier('accuracy', 'delta', -10)),
    }),
  )
  const accuracy = () => [...a.team, ...b.team].map(pet => pet.stat.accuracy)
  const original = accuracy()
  addMark(new AddMarkContext(parent, a, banner, 1))
  expect(accuracy()).toEqual(original.map((value, index) => (index < a.team.length ? value - 10 : value)))
  consumeMarkStacks(parent, a.marks[0], 1)
  expect(accuracy()).toEqual(original)
  const foreign = fixture()
  expect(() => addMark(new AddMarkContext(parent, foreign.a, banner))).toThrow(/Foreign mark target/)
  expect(foreign.a.marks).toHaveLength(0)
})

it('applies a side mark through the authoring API and refuses an incompatible transfer', () => {
  const { battle, a, banner, debuff, resolve, start, parent } = fixture()
  debuff.effects.push(
    compileEffect({
      id: 'fixture/add-banner',
      triggers: [EffectTrigger.OnBattleStart],
      apply: targets.selfPlayer.apply(ops.addMark(banner)),
    }),
  )
  prepareOpening(battle, { pets: { [a.activePet.id]: { marks: [{ baseId: debuff.id }] } } }, resolve)
  start()
  expect(a.marks[0].owner).toBe(a)
  expect(() => transferMarks(parent, a.activePet, a.marks[0])).toThrow(/cannot be attached/)
  expect(a.marks[0].owner).toBe(a)
})

it('uses the opening starter as the default and respects the actual selection', async () => {
  const { battle, a, b, banner, debuff, resolve, counters, start } = fixture()
  prepareOpening(
    battle,
    {
      players: { A: { activePet: a.team[1].id, marks: [{ baseId: banner.id }] } },
      pets: { [b.team[1].id]: { marks: [{ baseId: debuff.id }] } },
    },
    resolve,
  )
  const selection = new NativeTeamSelection(battle, {
    mode: 'TEAM_SELECTION',
    allowStarterSelection: true,
    minTeamSize: 1,
    maxTeamSize: 2,
  })
  const waiting = selection.run()
  expect(selection.available(a.id)[0]).toMatchObject({ starterPetId: a.team[1].id })
  for (const player of [a, b])
    selection.submit({
      type: 'team-selection',
      player: player.id,
      selectedPets: player === a ? player.team.map(pet => pet.id) : [player.team[0].id],
      starterPetId: player.team[0].id,
    })
  await waiting
  start()
  expect(a.activePet).toBe(a.team[0])
  expect(a.marks[0].owner).toBe(a)
  expect(counters.created).toBe(0)
})

it('validates the complete plan before installing anything', () => {
  const { battle, a, b, resolve } = fixture()
  for (const invalid of [
    { players: { unknown: {} } },
    { pets: { unknown: {} } },
    { players: { A: { activePet: b.activePet.id } } },
    { players: { A: { rage: a.maxRage + 1 } } },
    { pets: { [a.activePet.id]: { hp: 0 } } },
    { pets: { [a.activePet.id]: { hp: { ratio: 1.1 } } } },
    { marks: [{ baseId: 'unknown' }] },
    { marks: [{ baseId: 'banner' }] },
    { players: { A: { marks: [{ baseId: 'banner', stack: 6 }] } } },
    { players: { A: { marks: [{ baseId: 'banner' }, { baseId: 'banner' }] } } },
  ])
    expect(() => prepareOpening(battle, invalid, resolve)).toThrow()
  expect(battle.getAllMarks()).toEqual([])
})
