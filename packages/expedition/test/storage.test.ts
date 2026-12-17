import { it, expect } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'
import { lampLocalStore } from '../src/browser'
import { commitCheckpoint, newProfile, restore } from '../src'
import { content } from './base'

it('persists a single atomic account checkpoint across reloads and competing tabs', async () => {
  const db = new IDBFactory()
  const first = lampLocalStore('server/1', db)
  const second = lampLocalStore('server/1', db)
  const c = { profile: newProfile('collect'), attempts: 0, run: null }
  const saved = await commitCheckpoint(first, content, null, c)
  const results = await Promise.allSettled([first, second].map(store => commitCheckpoint(store, content, saved, c)))
  expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1)
  expect(results.filter(r => r.status === 'rejected')).toHaveLength(1)
  const reopened = lampLocalStore('server/1', db)
  const current = restore(content, reopened.owner, await reopened.read())
  expect(current.sequence).toBe(1)
  expect(current.campaign).toEqual(c)
  expect(await lampLocalStore('server/2', db).read()).toBeNull()
  await expect(
    first.compareAndSet(1, { ...current, sequence: 2, owner: { platform: 'toy', account: 'server/1' } }),
  ).rejects.toThrow()
  expect(await first.read()).toEqual(current)
})
