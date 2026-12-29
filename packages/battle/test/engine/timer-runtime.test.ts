import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import {
  AttributeSystem,
  BattleMessageType,
  TimerState,
  snapshotBattle,
  restoreBattle,
  setGlobalLogger,
  type Battle,
  type TimerConfig,
} from '@arcadia-eternity/battle/engine'
import { makeScenario } from './scenario'
import { catalogFor } from './snapshot-host'

const battles: Battle[] = [],
  running: Promise<void>[] = []
let baseline = 0
beforeAll(() => setGlobalLogger({ debug() {}, info() {}, warn() {}, error() {} }))
beforeEach(() => {
  baseline = AttributeSystem.getGlobalMemoryStats().totalInstances
  vi.useFakeTimers()
  vi.setSystemTime(Date.UTC(2026, 9, 23))
})
afterEach(async () => {
  for (const battle of battles.splice(0)) await battle.cleanup()
  for (const task of running.splice(0)) await task
  expect(AttributeSystem.getGlobalMemoryStats().totalInstances).toBe(baseline)
  vi.clearAllTimers()
  vi.useRealTimers()
})
async function fixture(options: Partial<TimerConfig> = {}) {
  const f = makeScenario(201, undefined, false, undefined, undefined, {
    enabled: true,
    turnTimeLimit: 30,
    totalTimeLimit: 100,
    ...options,
  })
  battles.push(f.battle)
  const prompt = new Promise<void>(resolve =>
    f.battle.registerListener(message => {
      if (message.type === BattleMessageType.TurnAction) resolve()
    }),
  )
  running.push(
    f.battle.startBattle().catch(error => {
      if (!(error instanceof Error) || error.message !== 'Battle cancelled') throw error
    }),
  )
  await prompt
  return f
}
function resume(battle: Battle) {
  running.push(
    battle.resumeBattle().catch(error => {
      if (!(error instanceof Error) || error.message !== 'Battle cancelled') throw error
    }),
  )
}

for (const delay of [299, 300, 500])
  it(`checks the accumulated total at input, ${delay}ms into a turn with 300ms left`, async () => {
    const { battle, a, b } = await fixture({ totalTimeLimit: 1 })
    const ended = vi.fn()
    const timeout = vi.fn()
    battle.onTimerEvent('timerTimeout', timeout)
    battle.registerListener(message => {
      if (message.type === BattleMessageType.BattleEnd) ended(message.data)
    })
    const move = (player: typeof a) => battle.getAvailableSelection(player.id).find(s => s.type === 'use-skill')!
    expect(battle.setSelection(move(b))).toBe(true)
    await vi.advanceTimersByTimeAsync(700)
    expect(battle.setSelection(move(a))).toBe(true)
    await battle.waitForInputReady()
    expect(battle.setSelection(move(b))).toBe(true)
    await vi.advanceTimersByTimeAsync(delay)
    const input = move(a)
    expect(battle.getPlayerTimerState(a.id)?.remainingTotalTime).toBe(delay < 300 ? 0.001 : 0)
    expect(battle.setSelection(input)).toBe(delay < 300)
    if (delay < 300) {
      expect(timeout).not.toHaveBeenCalled()
      expect(ended).not.toHaveBeenCalled()
    } else {
      expect(battle.setSelection(input)).toBe(false)
      await vi.advanceTimersByTimeAsync(1000)
      expect(ended).toHaveBeenCalledExactlyOnceWith({ winner: b.id, reason: 'total_time_timeout' })
      expect(timeout).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ player: a.id, type: 'total' }))
      expect(battle.getActionLog()).toHaveLength(3)
      expect(vi.getTimerCount()).toBe(0)
    }
  })

it('adjudicates simultaneous total expiry in the same order at input and on recovery', async () => {
  const f = await fixture({ totalTimeLimit: 1 })
  vi.setSystemTime(Date.now() + 1000)
  const saved = JSON.parse(JSON.stringify(snapshotBattle(f.battle, catalogFor(f))))
  const check = async (battle: Battle, restored: boolean) => {
    const ended = vi.fn()
    const timeout = vi.fn()
    battle.onTimerEvent('timerTimeout', timeout)
    battle.registerListener(message => {
      if (message.type === BattleMessageType.BattleEnd) ended(message.data)
    })
    const action = battle.getAvailableSelection(f.b.id)[0]
    expect(battle.setSelection(action)).toBe(false)
    if (restored) {
      expect(ended).not.toHaveBeenCalled()
      await battle.resumeBattle()
    }
    expect(ended).toHaveBeenCalledExactlyOnceWith({ winner: f.b.id, reason: 'total_time_timeout' })
    expect(timeout).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ player: f.a.id, type: 'total' }))
    expect(battle.getActionLog()).toEqual([])
    expect(battle.getAllPlayerTimerStates().map(clock => clock.remainingTotalTime)).toEqual([0, 0])
    await battle.cleanup()
  }
  await check(f.battle, false)
  const restored = restoreBattle(saved, catalogFor(f))
  battles.push(restored)
  await check(restored, true)
})

it('charges time up to animation start and cannot freeze an already exhausted clock', async () => {
  const { battle, a, b } = await fixture({ totalTimeLimit: 1 })
  await vi.advanceTimersByTimeAsync(600)
  const animation = battle.startAnimation('fixture/animation', 3000, a.id)
  await vi.advanceTimersByTimeAsync(1500)
  expect(battle.getPlayerTimerState(a.id)).toMatchObject({ remainingTotalTime: 0.4, hasActiveAnimations: true })
  battle.endAnimation(animation, 1500)
  expect(battle.setSelection(battle.getAvailableSelection(b.id)[0])).toBe(true)
  vi.setSystemTime(Date.now() + 400)
  expect(battle.startAnimation('fixture/late', 3000, a.id)).toBe('disabled')
  expect(battle.victor).toBe(b)
  expect(vi.getTimerCount()).toBe(0)
})

it('adjudicates a previously submitted exhausted seat before starting a new decision', async () => {
  const f = await fixture({ totalTimeLimit: 1 })
  f.battle.setSelection(f.battle.getAvailableSelection(f.a.id).find(s => s.type === 'use-skill')!)
  const saved = JSON.parse(JSON.stringify(snapshotBattle(f.battle, catalogFor(f))))
  const runtime = saved.nodes[saved.nodes[saved.root.ref].fields.timerRuntime.ref]
  const seats = saved.nodes[runtime.fields.players.ref]
  saved.nodes[seats.fields['0'].ref].fields.remainingTotalTime = 0
  await f.battle.cleanup()
  const restored = restoreBattle(saved, catalogFor(f))
  battles.push(restored)
  const timeout = vi.fn()
  const prompts = vi.fn()
  restored.onTimerEvent('timerTimeout', timeout)
  restored.registerListener(message => {
    if (message.type === BattleMessageType.TurnAction) prompts()
  })
  resume(restored)
  await restored.waitForInputReady()
  expect(timeout).not.toHaveBeenCalled()
  expect(restored.setSelection(restored.getAvailableSelection(f.b.id).find(s => s.type === 'use-skill')!)).toBe(true)
  await restored.waitForInputReady()
  expect(restored.victor).toBe(restored.playerB)
  expect(timeout).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ player: f.a.id, type: 'total' }))
  expect(prompts).not.toHaveBeenCalled()
})

for (const delay of [1000, 3500])
  it(`preserves a choice submitted ${delay}ms into a deferred recovery before callbacks attach`, async () => {
    const f = await fixture()
    f.battle.startAnimation('fixture/animation', 2000, f.a.id)
    f.battle.timerManager.startNewTurn([f.a.id, f.b.id])
    const saved = JSON.parse(JSON.stringify(snapshotBattle(f.battle, catalogFor(f))))
    await f.battle.cleanup()
    const restored = restoreBattle(saved, catalogFor(f))
    battles.push(restored)
    await vi.advanceTimersByTimeAsync(delay)
    expect(restored.setSelection(restored.getAvailableSelection(f.a.id)[0])).toBe(true)
    await vi.advanceTimersByTimeAsync(4000 - delay)
    resume(restored)
    await restored.waitForInputReady()
    expect(restored.getPlayerTimerState(f.a.id)).toMatchObject({
      state: TimerState.Paused,
      remainingTurnTime: delay < 3000 ? 30 : 29.5,
    })
    expect(restored.getPlayerTimerState(f.b.id)).toMatchObject({ state: TimerState.Running, remainingTurnTime: 29 })
  })

for (const animationPauseEnabled of [false, true])
  it(`honors animationPauseEnabled=${animationPauseEnabled} across real turn transitions`, async () => {
    const { battle, a, b } = await fixture({ animationPauseEnabled })
    const animation = battle.startAnimation('fixture/animation', 3000, a.id)
    for (const player of [a, b])
      expect(battle.setSelection(battle.getAvailableSelection(player.id).find(s => s.type === 'use-skill')!)).toBe(true)
    await battle.waitForInputReady()
    expect(battle.setSelection(battle.getAvailableSelection(a.id)[0])).toBe(true)
    await vi.advanceTimersByTimeAsync(2000)
    expect(battle.getPlayerTimerState(b.id)).toMatchObject({
      state: animationPauseEnabled ? TimerState.Paused : TimerState.Running,
      remainingTurnTime: animationPauseEnabled ? 30 : 28,
      remainingTotalTime: animationPauseEnabled ? 100 : 98,
    })
    battle.endAnimation(animation, 2000)
    await vi.advanceTimersByTimeAsync(1000)
    expect(battle.getPlayerTimerState(a.id)).toMatchObject({ state: TimerState.Paused, remainingTurnTime: 30 })
    expect(battle.getPlayerTimerState(b.id)).toMatchObject({
      state: TimerState.Running,
      remainingTurnTime: animationPauseEnabled ? 29 : 27,
    })
  })

it('normalizes an older deferred reset with animation pausing disabled at capture', async () => {
  const f = await fixture({ animationPauseEnabled: false })
  const id = f.battle.startAnimation('fixture/animation', 5000, f.a.id)
  f.battle.setSelection(f.battle.getAvailableSelection(f.a.id)[0])
  f.battle.timerManager.pauseTimers([f.b.id], 'system')
  const saved = JSON.parse(JSON.stringify(snapshotBattle(f.battle, catalogFor(f))))
  const runtime = saved.nodes[saved.nodes[saved.root.ref].fields.timerRuntime.ref]
  runtime.fields.pendingTurnReset = { ref: saved.nodes.length }
  saved.nodes.push({ kind: 'array', fields: { 0: f.a.id, 1: f.b.id } })
  await f.battle.cleanup()
  await vi.advanceTimersByTimeAsync(2000)
  const restored = restoreBattle(saved, catalogFor(f))
  battles.push(restored)
  expect(restored.getPlayerTimerState(f.b.id)).toMatchObject({ state: TimerState.Running, remainingTurnTime: 28 })
  expect(restored.getPlayerTimerState(f.a.id)).toMatchObject({ state: TimerState.Paused, remainingTurnTime: 30 })
  resume(restored)
  await vi.advanceTimersByTimeAsync(500)
  restored.endAnimation(id)
  expect(restored.getPlayerTimerState(f.b.id)?.remainingTurnTime).toBe(27.5)
})

it('pauses a submitted player independently of the animation pause setting', async () => {
  const f = await fixture({ animationPauseEnabled: false })
  await vi.advanceTimersByTimeAsync(2000)
  f.battle.setSelection(f.battle.getAvailableSelection(f.a.id).find(selection => selection.type === 'use-skill')!)
  expect(f.battle.getPlayerTimerState(f.a.id)?.state).toBe(TimerState.Paused)
  await vi.advanceTimersByTimeAsync(1000)
  expect(f.battle.getPlayerTimerState(f.a.id)?.remainingTurnTime).toBe(28)
  expect(f.battle.getPlayerTimerState(f.b.id)?.remainingTurnTime).toBe(27)
})
it('honors disabled animation pausing when updating running clocks', async () => {
  const f = await fixture({ animationPauseEnabled: false })
  f.battle.startAnimation('fixture/animation', 2000, f.a.id)
  await vi.advanceTimersByTimeAsync(1000)
  expect(f.battle.getPlayerTimerState(f.a.id)?.remainingTurnTime).toBe(29)
})
it('forwards animation completion after player timer initialization', async () => {
  const f = await fixture()
  const ended = vi.fn()
  f.battle.timerManager.on('animationForceEnd', ended)
  f.battle.startAnimation('fixture/animation', 1000, f.a.id)
  await vi.advanceTimersByTimeAsync(2000)
  expect(ended).toHaveBeenCalledTimes(1)
})

for (const completion of ['timeout', 'reported-invalid-duration'] as const)
  it(`finishes a deferred turn reset when its last animation ends: ${completion}`, async () => {
    const f = await fixture()
    const ended = vi.fn()
    f.battle.onTimerEvent('animationEnd', ended)
    const id = f.battle.startAnimation('fixture/animation', 1000, f.a.id)
    f.battle.timerManager.startNewTurn([f.a.id, f.b.id])
    expect(f.battle.getPlayerTimerState(f.a.id)?.state).toBe(TimerState.Paused)
    if (completion === 'timeout') await vi.advanceTimersByTimeAsync(2000)
    else f.battle.endAnimation(id, 50)
    expect(ended).toHaveBeenCalledTimes(1)
    expect(f.battle.getAllPlayerTimerStates().map(timer => [timer.state, timer.remainingTurnTime])).toEqual([
      [TimerState.Running, 30],
      [TimerState.Running, 30],
    ])
  })

it('keeps a player selected during an animation paused after the deferred reset', async () => {
  const f = await fixture()
  const id = f.battle.startAnimation('fixture/animation', 1000, f.a.id)
  f.battle.timerManager.startNewTurn([f.a.id, f.b.id])
  f.battle.setSelection(f.battle.getAvailableSelection(f.a.id).find(selection => selection.type === 'use-skill')!)
  f.battle.endAnimation(id, 200)
  expect(f.battle.getPlayerTimerState(f.a.id)).toMatchObject({ state: TimerState.Paused, remainingTurnTime: 30 })
  expect(f.battle.getPlayerTimerState(f.b.id)).toMatchObject({ state: TimerState.Running, remainingTurnTime: 30 })
})

it('does not revive stopped clocks when an outstanding animation later times out', async () => {
  const f = await fixture()
  f.battle.startAnimation('fixture/animation', 1000, f.a.id)
  f.battle.timerManager.startNewTurn([f.a.id, f.b.id])
  f.battle.timerManager.stopAllTimers()
  await vi.advanceTimersByTimeAsync(2000)
  expect(f.battle.getAllPlayerTimerStates().map(timer => timer.state)).toEqual([TimerState.Stopped, TimerState.Stopped])
  expect(vi.getTimerCount()).toBe(0)
})

it('restores running and submitted clocks without resetting the turn or scheduling before resume', async () => {
  const f = await fixture()
  await vi.advanceTimersByTimeAsync(2000)
  f.battle.setSelection(f.battle.getAvailableSelection(f.a.id).find(selection => selection.type === 'use-skill')!)
  const saved = JSON.parse(JSON.stringify(snapshotBattle(f.battle, catalogFor(f))))
  await f.battle.cleanup()
  await vi.advanceTimersByTimeAsync(3000)
  const fresh = makeScenario()
  battles.push(fresh.battle)
  const catalog = catalogFor(fresh)
  await fresh.battle.cleanup()
  const restored = restoreBattle(saved, catalog)
  battles.push(restored)
  expect(vi.getTimerCount()).toBe(0)
  expect(restored.getPlayerTimerState(restored.playerA.id)).toMatchObject({
    state: TimerState.Paused,
    remainingTurnTime: 28,
    remainingTotalTime: 98,
  })
  expect(restored.getPlayerTimerState(restored.playerB.id)).toMatchObject({
    state: TimerState.Running,
    remainingTurnTime: 25,
    remainingTotalTime: 95,
  })
  running.push(
    restored.resumeBattle().catch(error => {
      if (!(error instanceof Error) || error.message !== 'Battle cancelled') throw error
    }),
  )
  await Promise.resolve()
  await Promise.resolve()
  await vi.advanceTimersByTimeAsync(1000)
  expect(restored.getPlayerTimerState(restored.playerA.id)?.remainingTurnTime).toBe(28)
  expect(restored.getPlayerTimerState(restored.playerB.id)?.remainingTurnTime).toBe(24)
})

it('round-trips unlimited counters through JSON using explicit null instead of infinity', async () => {
  const f = await fixture({ turnTimeLimit: undefined, totalTimeLimit: undefined })
  const saved = JSON.parse(JSON.stringify(snapshotBattle(f.battle, catalogFor(f))))
  await f.battle.cleanup()
  const restored = restoreBattle(saved, catalogFor(f))
  battles.push(restored)
  expect(restored.getPlayerTimerState(restored.playerA.id)).toMatchObject({
    remainingTurnTime: Infinity,
    remainingTotalTime: Infinity,
  })
  expect(vi.getTimerCount()).toBe(0)
})

it('activates an expired total deadline only after resumed observers have attached', async () => {
  const f = await fixture({ totalTimeLimit: 2 })
  const saved = JSON.parse(JSON.stringify(snapshotBattle(f.battle, catalogFor(f))))
  await f.battle.cleanup()
  await vi.advanceTimersByTimeAsync(3000)
  const restored = restoreBattle(saved, catalogFor(f))
  battles.push(restored)
  const ended = vi.fn()
  restored.registerListener(message => {
    if (message.type === BattleMessageType.BattleEnd) ended(message.data)
  })
  expect(ended).not.toHaveBeenCalled()
  await restored.resumeBattle()
  expect(ended).toHaveBeenCalledTimes(1)
  expect(ended).toHaveBeenCalledWith({ winner: restored.playerB.id, reason: 'total_time_timeout' })
  expect(vi.getTimerCount()).toBe(0)
  expect(restored.getAllPlayerTimerStates().map(timer => timer.remainingTotalTime)).toEqual([0, 0])
})

it('resolves an expired turn once without overwriting a submitted peer selection', async () => {
  const f = await fixture({ turnTimeLimit: 2 })
  f.battle.setSelection(f.battle.getAvailableSelection(f.a.id).find(selection => selection.type === 'use-skill')!)
  const saved = JSON.parse(JSON.stringify(snapshotBattle(f.battle, catalogFor(f))))
  await f.battle.cleanup()
  await vi.advanceTimersByTimeAsync(3000)
  const restored = restoreBattle(saved, catalogFor(f))
  battles.push(restored)
  const next = new Promise<void>(resolve =>
    restored.registerListener(message => {
      if (message.type === BattleMessageType.TurnAction) resolve()
    }),
  )
  running.push(
    restored.resumeBattle().catch(error => {
      if (!(error instanceof Error) || error.message !== 'Battle cancelled') throw error
    }),
  )
  await next
  expect(restored.currentTurn).toBe(1)
  expect(
    restored.getActionLog().filter(action => action.turn === 0 && action.selection.player === f.a.id),
  ).toHaveLength(1)
  expect(
    restored.getActionLog().filter(action => action.turn === 0 && action.selection.player === f.b.id),
  ).toHaveLength(1)
})

for (const corruption of [
  'negative-counter',
  'foreign-player',
  'inconsistent-selection',
  'missing-runtime',
  'invalid-unlimited',
] as const)
  it(`rejects malformed timer state without runtime registrations: ${corruption}`, async () => {
    const f = await fixture()
    const saved = JSON.parse(JSON.stringify(snapshotBattle(f.battle, catalogFor(f))))
    await f.battle.cleanup()
    const root = saved.nodes[saved.root.ref]
    const runtime = saved.nodes[root.fields.timerRuntime.ref]
    const rows = saved.nodes[runtime.fields.players.ref]
    const first = saved.nodes[rows.fields['0'].ref]
    if (corruption === 'negative-counter') first.fields.remainingTurnTime = -1
    if (corruption === 'foreign-player') first.fields.playerId = 'foreign'
    if (corruption === 'invalid-unlimited') first.fields.remainingTotalTime = null
    if (corruption === 'missing-runtime') delete root.fields.timerRuntime
    if (corruption === 'inconsistent-selection') {
      const selections = saved.nodes[runtime.fields.selections.ref]
      saved.nodes[selections.fields['0'].ref].fields['1'] = true
    }
    const before = AttributeSystem.getGlobalMemoryStats().totalInstances
    expect(() => restoreBattle(saved, catalogFor(f))).toThrow()
    expect(AttributeSystem.getGlobalMemoryStats().totalInstances).toBe(before)
    expect(vi.getTimerCount()).toBe(0)
  })

it('preserves an active animation identity and its original safety deadline across quiet hydration', async () => {
  const f = await fixture()
  const id = f.battle.startAnimation('fixture/animation', 2000, f.a.id)
  const saved = JSON.parse(JSON.stringify(snapshotBattle(f.battle, catalogFor(f))))
  await f.battle.cleanup()
  await vi.advanceTimersByTimeAsync(1000)
  const restored = restoreBattle(saved, catalogFor(f))
  battles.push(restored)
  expect(vi.getTimerCount()).toBe(0)
  expect(restored.getPlayerTimerState(f.a.id)?.remainingTurnTime).toBe(30)
  const ended = vi.fn()
  restored.onTimerEvent('animationEnd', ended)
  resume(restored)
  await vi.advanceTimersByTimeAsync(1000)
  expect(ended).not.toHaveBeenCalled()
  expect(restored.getPlayerTimerState(f.a.id)?.remainingTurnTime).toBe(30)
  await vi.advanceTimersByTimeAsync(1000)
  expect(ended).toHaveBeenCalledTimes(1)
  expect(ended.mock.calls[0][0].animationId).toBe(id)
  await vi.advanceTimersByTimeAsync(1000)
  expect(restored.getPlayerTimerState(f.a.id)?.remainingTurnTime).toBe(29)
})

it('charges only downtime after the last animation deadline and defers expiry events until resume', async () => {
  const f = await fixture()
  f.battle.setSelection(f.battle.getAvailableSelection(f.a.id).find(selection => selection.type === 'use-skill')!)
  const id = f.battle.startAnimation('fixture/animation', 2000, f.b.id)
  const saved = JSON.parse(JSON.stringify(snapshotBattle(f.battle, catalogFor(f))))
  await f.battle.cleanup()
  await vi.advanceTimersByTimeAsync(5000)
  const restored = restoreBattle(saved, catalogFor(f))
  battles.push(restored)
  const ended = vi.fn()
  restored.onTimerEvent('animationEnd', ended)
  expect(vi.getTimerCount()).toBe(0)
  expect(restored.getPlayerTimerState(f.a.id)?.remainingTurnTime).toBe(30)
  expect(restored.getPlayerTimerState(f.b.id)?.remainingTurnTime).toBe(28)
  expect(ended).not.toHaveBeenCalled()
  resume(restored)
  await vi.advanceTimersByTimeAsync(1000)
  expect(ended).toHaveBeenCalledTimes(1)
  expect(ended.mock.calls[0][0].animationId).toBe(id)
  expect(restored.getPlayerTimerState(f.b.id)?.remainingTurnTime).toBe(27)
  restored.endAnimation(id, 2000)
  expect(ended).toHaveBeenCalledTimes(1)
})

it('projects an overdue deferred reset once, preserving submitted players and elapsed post-reset time', async () => {
  const f = await fixture()
  await vi.advanceTimersByTimeAsync(2000)
  f.battle.startAnimation('fixture/animation', 2000, f.b.id)
  f.battle.timerManager.startNewTurn([f.a.id, f.b.id])
  f.battle.setSelection(f.battle.getAvailableSelection(f.a.id).find(selection => selection.type === 'use-skill')!)
  const saved = JSON.parse(JSON.stringify(snapshotBattle(f.battle, catalogFor(f))))
  await f.battle.cleanup()
  await vi.advanceTimersByTimeAsync(5000)
  const restored = restoreBattle(saved, catalogFor(f))
  battles.push(restored)
  const started = vi.fn()
  restored.onTimerEvent('timerStart', started)
  expect(restored.getPlayerTimerState(f.a.id)).toMatchObject({
    state: TimerState.Paused,
    remainingTurnTime: 30,
    remainingTotalTime: 98,
  })
  expect(restored.getPlayerTimerState(f.b.id)).toMatchObject({
    state: TimerState.Running,
    remainingTurnTime: 28,
    remainingTotalTime: 96,
  })
  expect(vi.getTimerCount()).toBe(0)
  resume(restored)
  await vi.advanceTimersByTimeAsync(1000)
  expect(started).toHaveBeenCalledTimes(1)
  expect(restored.getPlayerTimerState(f.b.id)?.remainingTurnTime).toBe(27)
  expect(restored.getPlayerTimerState(f.a.id)?.remainingTurnTime).toBe(30)
})

it('waits for the last overlapping animation before completing a restored deferred reset', async () => {
  const f = await fixture()
  const first = f.battle.startAnimation('fixture/first', 1000, f.a.id)
  const last = f.battle.startAnimation('fixture/last', 3000, f.b.id)
  f.battle.timerManager.startNewTurn([f.a.id, f.b.id])
  const saved = JSON.parse(JSON.stringify(snapshotBattle(f.battle, catalogFor(f))))
  await f.battle.cleanup()
  await vi.advanceTimersByTimeAsync(3000)
  const restored = restoreBattle(saved, catalogFor(f))
  battles.push(restored)
  const ended: string[] = []
  restored.onTimerEvent('animationEnd', event => ended.push(event.animationId))
  expect(restored.getPlayerTimerState(f.a.id)?.state).toBe(TimerState.Paused)
  resume(restored)
  await vi.advanceTimersByTimeAsync(1000)
  expect(ended).toEqual([first, last])
  expect(restored.getPlayerTimerState(f.a.id)).toMatchObject({ state: TimerState.Running, remainingTurnTime: 30 })
  await vi.advanceTimersByTimeAsync(1000)
  expect(restored.getPlayerTimerState(f.a.id)?.remainingTurnTime).toBe(29)
})

it('keeps charging running clocks across restored animations when animation pausing is disabled', async () => {
  const f = await fixture({ animationPauseEnabled: false })
  f.battle.startAnimation('fixture/animation', 10000, f.a.id)
  const saved = JSON.parse(JSON.stringify(snapshotBattle(f.battle, catalogFor(f))))
  await f.battle.cleanup()
  await vi.advanceTimersByTimeAsync(3000)
  const restored = restoreBattle(saved, catalogFor(f))
  battles.push(restored)
  expect(restored.getPlayerTimerState(f.a.id)?.remainingTurnTime).toBe(27)
  expect(vi.getTimerCount()).toBe(0)
})

it('settles the final paused interval before removing the last animation', async () => {
  const f = await fixture()
  f.battle.startAnimation('fixture/animation', 1500, f.a.id)
  await vi.advanceTimersByTimeAsync(2500)
  expect(f.battle.getPlayerTimerState(f.a.id)?.remainingTurnTime).toBe(30)
  await vi.advanceTimersByTimeAsync(1000)
  expect(f.battle.getPlayerTimerState(f.a.id)?.remainingTurnTime).toBe(29)
})

it('keeps a projected deferred reset stable through a second-generation save before resume', async () => {
  const f = await fixture()
  await vi.advanceTimersByTimeAsync(2000)
  f.battle.startAnimation('fixture/animation', 2000, f.a.id)
  f.battle.timerManager.startNewTurn([f.a.id, f.b.id])
  const saved = JSON.parse(JSON.stringify(snapshotBattle(f.battle, catalogFor(f))))
  await f.battle.cleanup()
  await vi.advanceTimersByTimeAsync(5000)
  const restored = restoreBattle(saved, catalogFor(f))
  battles.push(restored)
  const next = JSON.parse(JSON.stringify(snapshotBattle(restored, catalogFor(f))))
  const states = restored.getAllPlayerTimerStates()
  await restored.cleanup()
  const twice = restoreBattle(next, catalogFor(f))
  battles.push(twice)
  expect(twice.getAllPlayerTimerStates()).toEqual(states)
  const started = vi.fn()
  twice.onTimerEvent('timerStart', started)
  resume(twice)
  await vi.advanceTimersByTimeAsync(1000)
  expect(twice.getPlayerTimerState(f.a.id)).toMatchObject({ remainingTurnTime: 27, remainingTotalTime: 95 })
  expect(started).toHaveBeenCalledTimes(1)
})

it('accepts the original completion ID before a restored animation deadline', async () => {
  const f = await fixture()
  const id = f.battle.startAnimation('fixture/animation', 2000, f.b.id)
  f.battle.timerManager.startNewTurn([f.a.id, f.b.id])
  f.battle.setSelection(f.battle.getAvailableSelection(f.a.id).find(selection => selection.type === 'use-skill')!)
  const saved = JSON.parse(JSON.stringify(snapshotBattle(f.battle, catalogFor(f))))
  await f.battle.cleanup()
  await vi.advanceTimersByTimeAsync(1000)
  const restored = restoreBattle(saved, catalogFor(f))
  battles.push(restored)
  const ended = vi.fn()
  restored.onTimerEvent('animationEnd', ended)
  resume(restored)
  await vi.advanceTimersByTimeAsync(0)
  restored.endAnimation(id, 1000)
  expect(ended).toHaveBeenCalledTimes(1)
  expect(restored.getPlayerTimerState(f.a.id)).toMatchObject({ state: TimerState.Paused, remainingTurnTime: 30 })
  await vi.advanceTimersByTimeAsync(1000)
  expect(restored.getPlayerTimerState(f.b.id)?.remainingTurnTime).toBe(29)
})

it('does not schedule an animation removed by a completion observer during activation', async () => {
  const f = await fixture()
  const first = f.battle.startAnimation('fixture/first', 1000, f.a.id)
  const last = f.battle.startAnimation('fixture/last', 3000, f.b.id)
  const saved = JSON.parse(JSON.stringify(snapshotBattle(f.battle, catalogFor(f))))
  await f.battle.cleanup()
  await vi.advanceTimersByTimeAsync(3000)
  const restored = restoreBattle(saved, catalogFor(f))
  battles.push(restored)
  restored.onTimerEvent('animationEnd', event => {
    if (event.animationId === first) restored.endAnimation(last, 3000)
  })
  resume(restored)
  await vi.advanceTimersByTimeAsync(0)
  expect(vi.getTimerCount()).toBe(2) // The two player intervals; neither animation still has a timeout.
})

for (const corruption of ['foreign-owner', 'duplicate-animation', 'reset-without-animations', 'future-start'] as const)
  it(`rejects invalid animation runtime without timers or registrations: ${corruption}`, async () => {
    const f = await fixture()
    f.battle.startAnimation('fixture/animation', 2000, f.a.id)
    f.battle.timerManager.startNewTurn([f.a.id, f.b.id])
    const saved = JSON.parse(JSON.stringify(snapshotBattle(f.battle, catalogFor(f))))
    await f.battle.cleanup()
    const root = saved.nodes[saved.root.ref]
    const runtime = saved.nodes[root.fields.timerRuntime.ref]
    const animations = saved.nodes[runtime.fields.animations.ref]
    const first = saved.nodes[animations.fields['0'].ref]
    if (corruption === 'foreign-owner') first.fields.ownerId = 'foreign'
    if (corruption === 'future-start') first.fields.startTime = Date.now() + 1000
    if (corruption === 'duplicate-animation') {
      animations.fields['1'] = animations.fields['0']
    }
    if (corruption === 'reset-without-animations') {
      delete animations.fields['0']
    }
    const before = AttributeSystem.getGlobalMemoryStats().totalInstances
    expect(() => restoreBattle(saved, catalogFor(f))).toThrow(
      corruption === 'reset-without-animations' ? 'Invalid pending timer reset' : 'Invalid timer animation',
    )
    expect(AttributeSystem.getGlobalMemoryStats().totalInstances).toBe(before)
    expect(vi.getTimerCount()).toBe(0)
  })

async function forcedSwitchFixture(options: Partial<TimerConfig> = {}, animationDuration?: number) {
  const f = await fixture(options)
  f.battle.allowFaintSwitch = false
  const next = new Promise<void>(resolve =>
    f.battle.registerListener(message => {
      if (message.type === BattleMessageType.TurnAction) resolve()
    }),
  )
  f.battle.setSelection(f.battle.getAvailableSelection(f.a.id).find(action => action.type === 'switch-pet')!)
  f.battle.setSelection(f.battle.getAvailableSelection(f.b.id).find(action => action.type === 'use-skill')!)
  await next
  const switching = new Promise<void>(resolve =>
    f.battle.registerListener(message => {
      if (message.type === BattleMessageType.ForcedSwitch) resolve()
    }),
  )
  if (animationDuration) f.battle.startAnimation('fixture/replacement', animationDuration, f.a.id)
  f.battle.setSelection(f.battle.getAvailableSelection(f.a.id).find(action => action.type === 'use-skill')!)
  f.battle.setSelection(f.battle.getAvailableSelection(f.b.id).find(action => action.type === 'use-skill')!)
  await switching
  return f
}

for (const animationPauseEnabled of [false, true])
  it(`charges only the switching seat after recovery with animationPauseEnabled=${animationPauseEnabled}`, async () => {
    const f = await forcedSwitchFixture({ animationPauseEnabled, turnTimeLimit: 2 }, 3000)
    const saved = JSON.parse(JSON.stringify(snapshotBattle(f.battle, catalogFor(f))))
    await f.battle.cleanup()
    await vi.advanceTimersByTimeAsync(1000)
    const battle = restoreBattle(saved, catalogFor(f))
    battles.push(battle)
    const timeout = vi.fn()
    battle.onTimerEvent('timerTimeout', timeout)
    resume(battle)
    await battle.waitForInputReady()
    expect(battle.getPlayerTimerState(f.a.id)).toMatchObject({ state: TimerState.Paused, remainingTotalTime: 100 })
    expect(battle.getPlayerTimerState(f.b.id)).toMatchObject({
      state: animationPauseEnabled ? TimerState.Paused : TimerState.Running,
      remainingTotalTime: animationPauseEnabled ? 100 : 99,
    })
    await vi.advanceTimersByTimeAsync(animationPauseEnabled ? 5000 : 1000)
    expect(timeout).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ player: f.b.id, type: 'turn' }))
    expect(battle.playerB.activePet.id).toBe('B/reserve')
  })

it('times only the required switch player and automatically selects a replacement at the turn deadline', async () => {
  const f = await forcedSwitchFixture({ turnTimeLimit: 2 })
  expect(f.battle.getPlayerTimerState(f.a.id)).toMatchObject({ state: TimerState.Paused, remainingTotalTime: 100 })
  expect(f.battle.getPlayerTimerState(f.b.id)).toMatchObject({ state: TimerState.Running, remainingTurnTime: 2 })
  const next = new Promise<void>(resolve =>
    f.battle.registerListener(message => {
      if (message.type === BattleMessageType.TurnAction) resolve()
    }),
  )
  await vi.advanceTimersByTimeAsync(2100)
  await next
  expect(f.b.activePet.id).toBe('B/reserve')
  expect(f.battle.currentTurn).toBe(2)
  expect(f.battle.getPlayerTimerState(f.a.id)?.remainingTotalTime).toBeCloseTo(99.9)
  expect(
    f.battle
      .getActionLog()
      .filter(action => action.selection.player === f.b.id && action.selection.type === 'switch-pet'),
  ).toHaveLength(1)
})

it('charges the forced switch participant total deadline without timing out the waiting opponent', async () => {
  const f = await forcedSwitchFixture({ totalTimeLimit: 2 }),
    ended = vi.fn()
  f.battle.registerListener(message => {
    if (message.type === BattleMessageType.BattleEnd) ended(message.data)
  })
  await vi.advanceTimersByTimeAsync(2000)
  expect(ended).toHaveBeenCalledExactlyOnceWith({ winner: f.a.id, reason: 'total_time_timeout' })
  expect(f.battle.getPlayerTimerState(f.a.id)?.remainingTotalTime).toBe(2)
  expect(vi.getTimerCount()).toBe(0)
})

it('rejects a forced switch submitted at the turn deadline and only records the default', async () => {
  const { battle, b } = await forcedSwitchFixture({ turnTimeLimit: 2 })
  const timeout = vi.fn()
  battle.onTimerEvent('timerTimeout', timeout)
  const action = battle.getAvailableSelection(b.id).find(s => s.type === 'switch-pet')!
  vi.setSystemTime(Date.now() + 2000)
  expect(battle.setSelection(action)).toBe(false)
  await battle.waitForInputReady()
  expect(timeout).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ player: b.id, type: 'turn' }))
  expect(b.activePet.id).toBe('B/reserve')
  expect(
    battle.getActionLog().filter(row => row.selection.player === b.id && row.selection.type === 'switch-pet'),
  ).toHaveLength(1)
})

it('preserves a synchronous prompt listener selection in the new turn timer state', async () => {
  const f = await fixture({ turnTimeLimit: 2 })
  const next = new Promise<void>(resolve =>
    f.battle.registerListener(message => {
      if (message.type === BattleMessageType.TurnAction) {
        f.battle.setSelection(f.battle.getAvailableSelection(f.a.id).find(action => action.type === 'use-skill')!)
        resolve()
      }
    }),
  )
  f.battle.setSelection(f.battle.getAvailableSelection(f.a.id).find(action => action.type === 'use-skill')!)
  f.battle.setSelection(f.battle.getAvailableSelection(f.b.id).find(action => action.type === 'use-skill')!)
  await next
  expect(f.battle.getPlayerTimerState(f.a.id)?.state).toBe(TimerState.Paused)
  await vi.advanceTimersByTimeAsync(1000)
  expect(f.battle.getPlayerTimerState(f.a.id)?.remainingTurnTime).toBe(2)
  expect(f.battle.getPlayerTimerState(f.b.id)?.remainingTurnTime).toBe(1)
})
