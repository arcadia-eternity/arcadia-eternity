import { expect, it } from 'vitest'
import { z } from 'zod'
import { LocalBattleSystem } from '../../host'
import { catalogFor } from './snapshot-host'
import { BattleMessageType, restoreBattle, snapshotBattle } from '../../engine'
import { ActionWindow, defineAction, openActionWindow } from '../../systems'
import { makeScenario } from './scenario'

it('closes synchronously on the last accepted input and leaves the host in charge of state', async () => {
  const seats = new Set(['a', 'b'])
  const window = new ActionWindow<string>(
    seat => seats.delete(seat),
    () => seats.size === 0,
  )
  expect(window.submit('a')).toBe(true)
  expect(window.submit('a')).toBe(false)
  expect(window.isOpen).toBe(true)
  expect(window.submit('b')).toBe(true)
  expect(window.isOpen).toBe(false)
  seats.add('a')
  expect(window.submit('a')).toBe(false)
  expect(seats.has('a')).toBe(true)
  await window.done
})

it('accepts prompt replies before publishing a stable wait and closes before turn execution', async () => {
  const { battle, a, b } = makeScenario()
  const boundaries: boolean[] = []
  battle.on(BattleMessageType.TurnAction, () => {
    if (battle.currentTurn !== 0) return
    boundaries.push(battle.isSnapshotBoundary())
    battle.setSelection(a.getAvailableSkills()[0])
    boundaries.push(battle.isSnapshotBoundary())
  })
  const running = battle.startBattle().catch(error => {
    if (error.message !== 'Battle cancelled') throw error
  })
  try {
    await Promise.all([battle.waitForInputReady(), battle.waitForInputReady()])
    expect(boundaries).toEqual([false, false])
    expect(battle.isSnapshotBoundary()).toBe(true)
    expect(a.selection?.type).toBe('use-skill')
    const selected = a.selection
    expect(battle.setSelection(b.getAvailableSkills()[0])).toBe(true)
    expect(battle.isSnapshotBoundary()).toBe(false)
    expect(battle.getAvailableSelection(a.id)).toEqual([])
    expect(battle.setSelection(a.getAvailableSwitch()[0])).toBe(false)
    expect(a.selection).toBe(selected)
    expect(battle.getActionLog()).toHaveLength(2)
    await battle.waitForInputReady()
    expect(battle.currentTurn).toBe(1)
    expect(battle.isSnapshotBoundary()).toBe(true)
  } finally {
    await battle.cleanup()
    await running
  }
})

it('releases waiters at cancellation and rejects later waits through the async API', async () => {
  const { battle, a } = makeScenario()
  const running = battle.startBattle()
  await battle.waitForInputReady()
  const waiting = battle.waitForBothPlayersReady()
  const cancelled = expect(running).rejects.toThrow('Battle cancelled')
  await battle.cleanup()
  await Promise.all([waiting, cancelled])
  await expect(battle.waitForInputReady()).rejects.toThrow('Battle cancelled')
  await expect(battle.waitForBothPlayersReady()).rejects.toThrow('Battle cancelled')
  await expect(battle.waitForSwitchSelections([a])).rejects.toThrow('Battle cancelled')
})

it('checks unlisted inputs without executing and rechecks rules on live and replayed calls', () => {
  const spend = defineAction('spend', z.tuple([z.int().positive()]), (balance: number, amount) => balance - amount, {
    options: () => [1],
    canExecute: (balance, amount) => amount <= balance,
  })
  const initial = { window: 'shop', sequence: 0, state: 5 }
  const input = openActionWindow(initial, [spend], balance => balance === 0)
  expect(input.canExecute(spend(-1))).toBe(false)
  expect(input.canExecute(spend(3))).toBe(true)
  expect(input.checkpoint).toBe(initial)
  expect(input.records).toEqual([])
  input.execute(spend(3))
  expect(input.canExecute(spend(3))).toBe(false)
  expect(() => input.execute(spend(3))).toThrow('Illegal action')
  expect(() => input.replay({ ...spend(3), window: 'shop', sequence: 1 })).toThrow('Illegal action')
  expect(input.records).toHaveLength(1)
  expect(input.checkpoint.state).toBe(2)
  input.execute(spend(2))
  expect(input.canExecute(spend(1))).toBe(false)
  expect(input.records).toHaveLength(2)
})

function hostFixture(training = false) {
  const fixture = makeScenario(201, undefined, training)
  const catalog = catalogFor(fixture)
  const host = new LocalBattleSystem(
    fixture.battle,
    {
      snapshot: battle => snapshotBattle(battle, catalog),
      restore: saved => restoreBattle(saved, catalog),
    },
    { training },
  )
  return { ...fixture, host }
}

it('locks one choice per seat and rejects late replies during resolution and on the next turn', async () => {
  const { battle, a, b, host } = hostFixture()
  try {
    await host.ready()
    const { window, selections } = await host.waitForPendingDecision()
    const first = selections[0].find(s => s.type === 'use-skill')!
    const second = selections[1].find(s => s.type === 'use-skill')!
    expect(await host.canExecute(first)).toBe(true)
    await host.submitAction(first)
    expect(await host.getDecision(a.id)).toEqual({ turn: 0, window, selections: [] })
    expect((await host.waitForPendingDecision()).selections[0]).toEqual([])
    expect(await host.canExecute(first)).toBe(false)
    await expect(host.submitAction(a.getAvailableSwitch()[0])).rejects.toThrow()
    expect(await host.canExecute({ type: 'surrender', player: a.id })).toBe(true)
    expect(battle.getActionLog()).toHaveLength(1)
    const last = host.submitAction(second)
    const late = host.submitAction({ ...first })
    await expect(late).rejects.toThrow('Stale battle decision')
    await last
    const next = await host.waitForPendingDecision()
    expect(next.window).not.toBe(window)
    expect(next.selections[0]).toContainEqual(first)
    expect(await host.canExecute(first)).toBe(false)
    await expect(host.submitAction(first)).rejects.toThrow('Stale battle decision')
    await expect(host.submitAction({ ...first }, window)).rejects.toThrow('Stale battle decision')
    expect(battle.getActionLog()).toHaveLength(2)
    await host.submitAction({ ...first }, next.window)
    await host.submitAction({ type: 'surrender', player: a.id }, next.window)
    expect(battle.isBattleEnded()).toBe(true)
    expect(battle.getActionLog().map(x => x.selection.player)).toEqual([a.id, b.id, a.id, a.id])
  } finally {
    await host.cleanup()
  }
})

it('keeps training edits separate from player submissions and replaces the controller record in place', async () => {
  const { battle, a, host } = hostFixture(true)
  try {
    await host.ready()
    const { window } = await host.waitForPendingDecision()
    const { choices } = await host.runTrainingCommand({ type: 'inspect' })
    const other = choices.find(c => !c.selected && c.type === 'switch-pet')!
    await expect(host.submitAction(a.getAvailableSwitch()[0])).rejects.toThrow()
    const changed = await host.runTrainingCommand({ type: 'choose-ai', key: other.key })
    expect(changed.choices.find(c => c.selected)?.key).toBe(other.key)
    expect(battle.decisionWindow).toBe(window)
    expect(battle.getActionLog()).toMatchObject([{ selection: { type: 'switch-pet', player: a.id, pet: other.key } }])
  } finally {
    await host.cleanup()
  }
})
