import { afterEach, expect, it, vi } from 'vitest'
import { createToyFullscreen, type ToyContainer } from '../toyFullscreen'

function setup(immersive = false) {
  const state: Awaited<ReturnType<ToyContainer['getContainerState']>> = {
    orientation: 'portrait',
    immersive,
    safeArea: { top: 0, bottom: 0, left: 0, right: 0 },
  }
  const toy = {
    isSupport: vi.fn<ToyContainer['isSupport']>().mockResolvedValue(true),
    onContainerChange: vi.fn(),
    getContainerState: vi.fn(async () => ({ ...state })),
    setContainerMode: vi.fn<ToyContainer['setContainerMode']>().mockResolvedValue(undefined),
  }
  return { ...createToyFullscreen(), toy, state }
}

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

it('leaves the browser in charge when container control is unsupported', async () => {
  const { connect, toy, fullscreen } = setup()
  toy.isSupport.mockResolvedValue(false)
  await connect(toy)
  expect(fullscreen.supported.value).toBe(false)
  expect(toy.getContainerState).not.toHaveBeenCalled()
})

it('tracks confirmed mode changes and restores automatic orientation on exit', async () => {
  const { connect, toy, fullscreen, update, state } = setup()
  await connect(toy)
  expect(fullscreen.supported.value).toBe(true)
  await fullscreen.enter()
  expect(toy.setContainerMode).toHaveBeenCalledWith({ orientation: 'auto', immersive: true })
  expect(fullscreen.active.value).toBe(false)
  update({ ...state, orientation: 'portrait', immersive: true })
  expect(fullscreen.active.value).toBe(true)
  update({ ...state, orientation: 'landscape', immersive: true })
  expect(fullscreen.active.value).toBe(true)
  await fullscreen.exit()
  await fullscreen.restore()
  expect(fullscreen.active.value).toBe(false)
  expect(toy.setContainerMode).toHaveBeenLastCalledWith({ orientation: 'auto', immersive: false })
  expect(toy.setContainerMode).toHaveBeenCalledTimes(2)
})

it('restores prior immersion even when leaving during a repeated enter request', async () => {
  const { connect, toy, fullscreen } = setup(true)
  await connect(toy)
  void fullscreen.enter()
  void fullscreen.enter()
  await fullscreen.restore()
  expect(toy.setContainerMode).toHaveBeenCalledTimes(2)
  expect(toy.setContainerMode).toHaveBeenLastCalledWith({ orientation: 'auto', immersive: true })
})

it('leaves an already fullscreen host alone on unmount', async () => {
  const { connect, toy, fullscreen, state } = setup(true)
  state.orientation = 'landscape'
  await connect(toy)
  await fullscreen.restore()
  expect(toy.setContainerMode).not.toHaveBeenCalled()
})

it('applies initial insets without mode control and clears them on a container change', async () => {
  const { state, toy } = setup()
  toy.isSupport.mockImplementation(async ability => ability !== 'setContainerMode')
  state.safeArea = { top: 92, right: 0, bottom: 34, left: 0 }
  const apply = vi.fn()
  const container = createToyFullscreen(apply)
  await container.connect(toy)
  expect(apply).toHaveBeenCalledWith(state.safeArea)
  expect(container.fullscreen.supported.value).toBe(false)
  const safeArea = { top: 0, right: 20, bottom: 0, left: 48 }
  container.update({ ...state, orientation: 'landscape', safeArea })
  expect(apply).toHaveBeenLastCalledWith(safeArea)
})

it('keeps newer insets when the initial read resolves after a rotation', async () => {
  const { state, toy } = setup()
  const apply = vi.fn()
  const container = createToyFullscreen(apply)
  toy.getContainerState.mockImplementationOnce(async () => {
    container.update({ ...state, safeArea: { ...state.safeArea, left: 48 } })
    return state
  })
  await container.connect(toy)
  expect(apply).toHaveBeenCalledTimes(1)
  expect(apply).toHaveBeenCalledWith(expect.objectContaining({ left: 48 }))
})

it('accepts a mode event without a write reply, exits, and ignores the late reply on re-entry', async () => {
  const { connect, toy, fullscreen, state, update } = setup()
  await connect(toy)
  const lost = Promise.withResolvers<void>()
  toy.setContainerMode.mockImplementation(({ immersive }) => {
    state.immersive = immersive
    update({ ...state })
    return toy.setContainerMode.mock.calls.length === 1 ? lost.promise : Promise.resolve()
  })
  await fullscreen.enter()
  expect(fullscreen.active.value).toBe(true)
  await fullscreen.exit()
  expect(fullscreen.active.value).toBe(false)
  await fullscreen.enter()
  lost.resolve()
  await fullscreen.restore()
  expect(fullscreen.active.value).toBe(false)
  expect(toy.setContainerMode.mock.calls.map(([mode]) => mode.immersive)).toEqual([true, false, true, false])
})

it('reads back a lost acknowledgement on unmount without repeating the requested mode', async () => {
  vi.useFakeTimers()
  const { connect, toy, fullscreen, state } = setup()
  await connect(toy)
  toy.setContainerMode.mockImplementationOnce(({ immersive }) => {
    state.immersive = immersive
    return new Promise(() => {})
  })
  toy.setContainerMode.mockImplementation(async ({ immersive }) => {
    state.immersive = immersive
  })
  void fullscreen.enter()
  const restored = fullscreen.restore()
  await vi.runAllTimersAsync()
  await restored
  expect(fullscreen.active.value).toBe(false)
  expect(toy.setContainerMode.mock.calls.map(([mode]) => mode.immersive)).toEqual([true, false])
})

it('preserves ownership when a late enter event overtakes a stalled timeout read', async () => {
  vi.useFakeTimers()
  const { connect, toy, fullscreen, state, update } = setup()
  await connect(toy)
  const stale = Promise.withResolvers<typeof state>()
  toy.getContainerState.mockResolvedValueOnce(state).mockReturnValueOnce(stale.promise)
  toy.setContainerMode.mockReturnValueOnce(new Promise(() => {}))
  void fullscreen.enter()
  const restored = fullscreen.restore()
  await vi.advanceTimersByTimeAsync(3100)
  expect(toy.getContainerState).toHaveBeenCalledTimes(3)
  update({ ...state, immersive: true })
  await restored
  stale.resolve({ ...state, immersive: true, orientation: 'landscape' })
  await vi.runAllTimersAsync()
  expect(toy.setContainerMode.mock.calls.map(([mode]) => mode.immersive)).toEqual([true, false])
  expect(fullscreen.active.value).toBe(false)
})

it('allows explicit retry after an unobserved write times out or is rejected', async () => {
  vi.useFakeTimers()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const { connect, toy, fullscreen } = setup()
  await connect(toy)
  const late = Promise.withResolvers<void>()
  toy.setContainerMode.mockReturnValueOnce(late.promise).mockRejectedValueOnce(new Error('cancelled'))
  const entered = fullscreen.enter()
  await vi.runAllTimersAsync()
  await entered
  await fullscreen.restore()
  expect(toy.setContainerMode).toHaveBeenCalledTimes(1)
  await fullscreen.enter()
  late.resolve()
  await fullscreen.restore()
  expect(toy.setContainerMode).toHaveBeenCalledTimes(2)
  await fullscreen.enter()
  expect(toy.setContainerMode.mock.calls.map(([mode]) => mode.immersive)).toEqual([true, true, true])
})

it('retries a stalled initial read and never writes based on a stalled or superseded entry read', async () => {
  vi.useFakeTimers()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const { connect, toy, fullscreen, state, update } = setup()
  const late = Promise.withResolvers<typeof state>()
  toy.getContainerState.mockReturnValueOnce(late.promise).mockReturnValueOnce(late.promise)
  const connected = connect(toy)
  await vi.runAllTimersAsync()
  await connected
  expect(fullscreen.supported.value).toBe(true)
  const entered = fullscreen.enter()
  await vi.runAllTimersAsync()
  await entered
  expect(toy.setContainerMode).not.toHaveBeenCalled()
  toy.getContainerState.mockImplementationOnce(async () => {
    update({ ...state, immersive: true, orientation: 'landscape' })
    return state
  })
  await fullscreen.enter()
  late.resolve(state)
  await fullscreen.restore()
  expect(fullscreen.active.value).toBe(true)
  expect(toy.setContainerMode).not.toHaveBeenCalled()
})
