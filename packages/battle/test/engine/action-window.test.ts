import { expect, it } from 'vitest'
import { BattleMessageType } from '../../engine'
import { ActionWindow } from '../../systems'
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
