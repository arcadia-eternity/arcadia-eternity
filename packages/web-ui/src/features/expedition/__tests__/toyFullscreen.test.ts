import { expect, it, vi } from 'vitest'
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
