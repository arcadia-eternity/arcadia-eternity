import { it, expect } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'
import { lampLocalStore, toyLocalStore, migrateToyGuest, toyGuest } from '../src/browser'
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
  const toy = toyLocalStore('server/1', db)
  expect(await toy.read()).toBeNull()
  const toySave = await commitCheckpoint(toy, content, null, c)
  expect(restore(content, toy.owner, await toy.read())).toEqual(toySave)
  expect(() => restore(content, first.owner, toySave)).toThrow('Wrong save owner')
  expect(() => restore(content, toy.owner, current)).toThrow('Wrong save owner')
  expect(await first.read()).toEqual(current)
})

it('moves the legacy Toy slot to one empty account exactly once and rejects stale tabs on both sides', async () => {
  const db = new IDBFactory()
  const guest = toyLocalStore(toyGuest, db)
  const a = toyLocalStore('alice', db)
  const b = toyLocalStore('bob', db)
  const signal = new AbortController().signal
  const create = (store: typeof guest, seed: string) =>
    commitCheckpoint(store, content, null, { profile: newProfile(seed), run: null, attempts: 0 })
  const prior = await create(guest, 'legacy')
  const first = await create(a, 'a')
  const second = await create(b, 'b')
  const updated = await commitCheckpoint(guest, content, prior, { ...prior.campaign, attempts: 1 })
  await expect(migrateToyGuest(content, first, prior, 'reset', signal, db)).rejects.toThrow('Stale expedition save')
  expect(await a.read()).toEqual(first)
  const results = await Promise.allSettled(
    [first, second].map(candidate => migrateToyGuest(content, candidate, updated, 'reset', signal, db)),
  )
  expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1)
  const winner = results.find(r => r.status === 'fulfilled')!
  expect(winner.value.campaign).toEqual(updated.campaign)
  const [target, other, initial] =
    winner.value.owner.account === 'alice' ? ([a, b, second] as const) : ([b, a, first] as const)
  expect(await other.read()).toEqual(initial)
  expect(await target.read()).toEqual(winner.value)
  const empty = restore(content, guest.owner, await guest.read())
  expect(empty.campaign.profile.seed).toBe('reset')
  expect(empty.sequence).toBe(updated.sequence + 1)
  await expect(commitCheckpoint(guest, content, updated, prior.campaign)).rejects.toThrow('Stale expedition save')
  await expect(
    commitCheckpoint(target, content, { ...initial, owner: target.owner }, initial.campaign),
  ).rejects.toThrow('Stale expedition save')
  await expect(migrateToyGuest(content, winner.value, empty, 'blocked', signal, db)).rejects.toThrow(
    '必须使用空白 Toy 档案',
  )
  const cancel = new AbortController()
  cancel.abort()
  await expect(migrateToyGuest(content, initial, empty, 'blocked', cancel.signal, db)).rejects.toMatchObject({
    name: 'AbortError',
  })
  expect(await other.read()).toEqual(initial)
  expect(await guest.read()).toEqual(empty)
})
