import { expect, it } from 'vitest'
import { computed, reactive, watchEffect } from 'vue'
import {
  linkMediaEnvironment,
  registerMediaEnvironment,
  registeredMediaEnvironment,
  type MediaEnvironment,
} from '../mediaRegistry'

const catalog = () => ({ species: [], skills: [], marks: [] })

it('observes late registration and replacements without retaining catalog keys in Vue dependencies', () => {
  const content = catalog()
  const proxy = reactive(content)
  const keys: unknown[] = []
  const active = computed(() => registeredMediaEnvironment(proxy), {
    onTrack: event => keys.push(event.key),
  })
  const seen: MediaEnvironment[] = []
  const stop = watchEffect(
    () => {
      seen.push(active.value)
    },
    { flush: 'sync' },
  )
  try {
    expect(seen[0]?.scope).toMatch(/^session\//)
    const release = registerMediaEnvironment(content, 'first')
    expect(seen[1]).toBe(registeredMediaEnvironment(content))
    registerMediaEnvironment(proxy, 'replacement')
    release()
    registerMediaEnvironment(catalog(), 'unrelated')
    expect(seen[2]).toBe(registeredMediaEnvironment(content))
    expect(seen.map(row => row.scope)).toEqual([seen[0]?.scope, 'first', 'replacement'])
    // Vue's global dependency map holds tracked object keys strongly, even after a computed loses its last subscriber.
    expect(keys.length).toBeGreaterThan(0)
    expect(keys).not.toContain(content)
    expect(keys).not.toContain(proxy)
  } finally {
    stop()
  }
  registerMediaEnvironment(content, 'after-unmount')
  expect(seen).toHaveLength(3)
})

it('shares expedition media until the current display lease is unlinked, including repeated loans', () => {
  const source = catalog()
  const display = catalog()
  registerMediaEnvironment(source, 'installation')
  const installed = registeredMediaEnvironment(source)
  const active = computed(() => registeredMediaEnvironment(display))
  const original = active.value
  const unlinkFirst = linkMediaEnvironment(source, display)
  expect(active.value).toBe(installed)
  const unlinkSecond = linkMediaEnvironment(source, reactive(display))
  unlinkFirst()
  expect(active.value).toBe(installed)
  unlinkSecond()
  expect(active.value.scope).toMatch(/^session\//)
  expect(active.value).not.toBe(original)
  expect(registeredMediaEnvironment(source)).toBe(installed)
  const unlinkLast = linkMediaEnvironment(source, display)
  registerMediaEnvironment(display, 'replacement')
  unlinkLast()
  expect(active.value.scope).toBe('replacement')
})
