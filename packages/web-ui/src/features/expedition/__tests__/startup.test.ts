import { expect, it, vi } from 'vitest'
import recipe from '../../../../../expedition/standard-packages.json'
import { readExtensions, startupSteps } from '../startup'

const pending = vi.hoisted(() => new Map<string, () => void>())
vi.mock('@/services/bundledPacks', () => ({
  readBundledPacks: ([pin]: { name: string }[]) => new Promise(resolve => pending.set(pin.name, () => resolve([pin]))),
}))

it('counts completed extensions in arrival order and assembles them in manifest order', async () => {
  const steps = startupSteps(true)
  let completed = 2
  const reading = readExtensions(new AbortController().signal, () => completed++)
  for (const [i, pin] of [...recipe.extensions].reverse().entries()) {
    expect(steps[completed]).toBe(`加载扩展包（${i}/${recipe.extensions.length}）`)
    pending.get(pin.name)!()
    await Promise.resolve()
  }
  expect(await reading).toEqual(recipe.extensions)
  expect(steps[completed]).toBe('组装对战环境')
  expect(startupSteps(false)).toEqual(['读取玩家档案', '读取本地环境', '读取对战数据', '准备远征规则', '读取远征存档'])
})

it('ignores archives that finish after cancellation', async () => {
  const controller = new AbortController()
  const advance = vi.fn()
  const reading = readExtensions(controller.signal, advance)
  controller.abort()
  for (const finish of pending.values()) finish()
  await expect(reading).rejects.toMatchObject({ name: 'AbortError' })
  expect(advance).not.toHaveBeenCalled()
})
