import { BattleMessageType, type BattleMessage, type BattleState } from '@arcadia-eternity/const'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useBattleStore } from '@/stores/battle'
import BattleReplayDock from '../BattleReplayDock.vue'

vi.mock('@/stores/gameSetting', () => ({ useGameSettingStore: () => ({ battleRenderer: 'image' }) }))
vi.mock('../BattleLogPanel.vue', () => ({ default: { template: '<div />' } }))
vi.mock('../BattleSkinToggle.vue', () => ({ default: { template: '<div />' } }))

beforeEach(() => {
  setActivePinia(createPinia())
  vi.useFakeTimers()
})
afterEach(() => vi.useRealTimers())

function recording(firstSequence = 10) {
  const messages: BattleMessage[] = []
  const add = (type: BattleMessageType, data: unknown) => {
    messages.push({
      type,
      data,
      battleId: 'replay',
      sequenceId: firstSequence++,
      stateDelta: undefined,
    } as BattleMessage)
  }
  add(BattleMessageType.TurnStart, { turn: 1 })
  add(BattleMessageType.TurnStart, { turn: 2 })
  for (const user of ['left', 'right']) {
    add(BattleMessageType.SkillUse, { user, skill: user, baseSkill: 'skill_qili', rage: 10, target: 'self' })
    add(BattleMessageType.SkillUseEnd, { user })
  }
  add(BattleMessageType.TurnStart, { turn: 3 })
  add(BattleMessageType.TurnStart, { turn: 4 })
  return messages
}

function replay() {
  const store = useBattleStore()
  store.initReplayMode(recording(), {} as BattleState)
  store.setReplayTurn(1)
  const queue: BattleMessage[] = []
  store._messageSubject.subscribe(message => queue.push(message))
  const dock = mount(BattleReplayDock, {
    props: { ready: true },
    global: { stubs: { ElIcon: true } },
  })
  const commands = dock.findAll('.battle-dock__commands button')
  return { store, dock, commands, queue }
}

it('blocks overlapping steps and autoplay until both skills of a manual turn have played', async () => {
  const { store, dock, commands, queue } = replay()
  const [, play, manual, next] = commands
  const click = manual.trigger('click')
  // A second click can arrive before Vue has patched the disabled attribute.
  await next.trigger('click')
  await click
  expect(store.currentReplayTurn).toBe(1)
  expect(queue.filter(message => message.type === BattleMessageType.SkillUse)).toHaveLength(2)
  for (const button of commands) expect(button.element.hasAttribute('disabled')).toBe(true)
  await play.trigger('click')
  for (const message of queue) await store.applyStateDelta(message)
  await flushPromises()
  await vi.advanceTimersByTimeAsync(2000)
  expect(store.currentReplayTurn).toBe(2)
  expect(next.element.hasAttribute('disabled')).toBe(false)
  expect(vi.getTimerCount()).toBe(0)
  dock.unmount()
})

it('keeps pause available during an automatic turn and stops after that turn', async () => {
  const { store, dock, commands, queue } = replay()
  const play = commands[1]
  await play.trigger('click')
  expect(play.text()).toBe('暂停')
  await play.trigger('click')
  expect(play.text()).toContain('暂停中')
  for (const message of queue) await store.applyStateDelta(message)
  await vi.advanceTimersByTimeAsync(3000)
  expect(store.currentReplayTurn).toBe(2)
  expect(play.text()).toBe('播放')
  expect(vi.getTimerCount()).toBe(0)
  dock.unmount()
})

it.each(['exit', 'unmount', 'replace', 'reset', 'stalled'])(
  'settles a replay wait on %s without advancing',
  async reason => {
    const { store, dock, commands } = replay()
    const playback = vi.spyOn(store, 'playReplayTurnAnimations')
    const advance = vi.spyOn(store, 'nextReplayTurn')
    await commands[1].trigger('click')
    expect(vi.getTimerCount()).toBe(1)
    if (reason === 'exit') await dock.get('.battle-dock__actions button').trigger('click')
    if (reason === 'unmount') dock.unmount()
    if (reason === 'replace') store.initReplayMode(recording(0), {} as BattleState)
    if (reason === 'reset') await store.resetBattle()
    if (reason === 'stalled') await vi.advanceTimersByTimeAsync(90_000)
    await expect(playback.mock.results[0].value).resolves.toBe(false)
    await flushPromises()
    expect(vi.getTimerCount()).toBe(0)
    await vi.advanceTimersByTimeAsync(2000)
    expect(advance).not.toHaveBeenCalled()
    if (reason !== 'unmount') dock.unmount()
  },
)

it('cancels a standalone store wait even when the replacement recording has a lower sequence', async () => {
  const store = useBattleStore()
  store.initReplayMode(recording(), {} as BattleState)
  const pending = store.playSnapshotAnimations(0)
  store.initReplayMode(recording(0), {} as BattleState)
  expect(await pending).toBe(false)
  expect(vi.getTimerCount()).toBe(0)
})

it('waits for unnumbered replay messages to be applied', async () => {
  const store = useBattleStore()
  const messages = recording().map(message => ({ ...message, sequenceId: undefined }))
  store.initReplayMode(messages, {} as BattleState)
  const pending = store.playSnapshotAnimations(0)
  expect(vi.getTimerCount()).toBe(1)
  await store.applyStateDelta(messages[1])
  expect(await pending).toBe(true)
  expect(vi.getTimerCount()).toBe(0)
})
