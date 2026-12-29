import { afterEach, expect, it, vi } from 'vitest'
import { installationCheckpoint } from '../installationTasks'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('coalesces cheap batches and observes cancellation while a browser task is pending', async () => {
  const controller = new AbortController()
  const resume = vi.fn(async () => controller.abort())
  vi.stubGlobal('scheduler', { yield: resume })
  const clock = vi.spyOn(performance, 'now').mockReturnValue(0)
  const checkpoint = installationCheckpoint(controller.signal)
  await checkpoint()
  expect(resume).not.toHaveBeenCalled()
  clock.mockReturnValue(20)
  await expect(checkpoint()).rejects.toMatchObject({ name: 'AbortError' })
  expect(resume).toHaveBeenCalledOnce()
})

it('allows other queued tasks to run without the scheduler API', async () => {
  vi.stubGlobal('scheduler', undefined)
  const clock = vi.spyOn(performance, 'now').mockReturnValue(0)
  const checkpoint = installationCheckpoint()
  let processed = false
  setTimeout(() => {
    processed = true
  }, 0)
  clock.mockReturnValue(20)
  await checkpoint()
  expect(processed).toBe(true)
})
