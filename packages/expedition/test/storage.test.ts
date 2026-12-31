import 'fake-indexeddb/auto'
import { it, expect, vi } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'
import { toyHistory, lampLocalStore, toyLocalStore, migrateToyGuest, toyGuest } from '../src/browser'
import {
  commitCheckpoint,
  createHatchery,
  readCheckpoint,
  newProfile,
  restore,
  incompatibleCheckpointSequence,
  discardIncompatibleCheckpoint,
} from '../src'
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

it.each([lampLocalStore, toyLocalStore])(
  'binds a single sync snapshot to the expected local head across tabs',
  async open => {
    const db = new IDBFactory()
    const first = open('alice', db)
    const second = open('alice', db)
    const initial = await commitCheckpoint(first, content, null, {
      profile: newProfile('seed'),
      attempts: 0,
      run: null,
    })
    expect(await second.readSync()).toBeNull()
    const results = await Promise.all([
      first.compareAndSetSync(initial.sequence, null, 'first'),
      second.compareAndSetSync(initial.sequence, null, 'second'),
    ])
    expect(results.filter(Boolean)).toHaveLength(1)
    const winner = results[0] ? 'first' : 'second'
    expect(await open('alice', db).readSync()).toBe(winner)
    expect(await open('bob', db).readSync()).toBeNull()
    const other = open === lampLocalStore ? toyLocalStore : lampLocalStore
    expect(await other('alice', db).readSync()).toBeNull()
    const latest = await commitCheckpoint(second, content, initial, { ...initial.campaign, attempts: 1 })
    expect(await first.compareAndSetSync(initial.sequence, winner, 'late')).toBe(false)
    expect(await first.readSync()).toBe(winner)
    expect(await first.read()).toEqual(latest)
    expect(await toyHistory(content, 'alice', db)).toEqual([])
  },
)

it('updates a Toy checkpoint, its protected backup and binding in one conditional transaction', async () => {
  const db = new IDBFactory()
  const store = toyLocalStore('alice', db)
  const tab = toyLocalStore('alice', db)
  const initial = await commitCheckpoint(store, content, null, { profile: newProfile('seed'), attempts: 0, run: null })
  const live = await commitCheckpoint(store, content, initial, { ...initial.campaign, attempts: 1 })
  const apply = (expected: string | null) =>
    commitCheckpoint(store, content, live, initial.campaign, null, 'rollback', { expected, next: 'paused' })
  expect(await tab.compareAndSetSync(live.sequence, null, 'confirmed')).toBe(true)
  await expect(apply(null)).rejects.toThrow('Stale')
  const put = IDBObjectStore.prototype.put
  const quota = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
    this: IDBObjectStore,
    value,
    key,
  ) {
    if (value === 'paused') throw new DOMException('full', 'QuotaExceededError')
    return put.call(this, value, key)
  })
  try {
    await expect(apply('confirmed')).rejects.toMatchObject({ name: 'QuotaExceededError' })
  } finally {
    quota.mockRestore()
  }
  expect(await tab.read()).toEqual(live)
  expect(await tab.readSync()).toBe('confirmed')
  expect(await toyHistory(content, 'alice', db)).toEqual([])
  const restored = await apply('confirmed')
  await expect(apply('paused')).rejects.toThrow('Stale')
  expect(await tab.read()).toEqual(restored)
  expect(await tab.readSync()).toBe('paused')
  expect(await toyHistory(content, 'alice', db)).toMatchObject([{ backup: 'rollback', save: live }])
})

it('requires an explicit CAS to repair a malformed binding without blocking local play', async () => {
  const factory = new IDBFactory()
  const store = lampLocalStore('alice', factory)
  const initial = await commitCheckpoint(store, content, null, { profile: newProfile('seed'), attempts: 0, run: null })
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = factory.open('arcadia.expedition.lamp')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  const paused = JSON.stringify({ version: 2, rollback: true })
  const corrupt = (value: unknown) =>
    db.transaction('checkpoints', 'readwrite').objectStore('checkpoints').put(value, [0, 'sync', 'alice'])
  try {
    for (const broken of [null, undefined, { revision: 1 }]) {
      corrupt(broken)
      expect(await store.readSync()).toBe('')
      expect(await store.compareAndSetSync(initial.sequence, null, paused)).toBe(false)
      expect(await store.compareAndSetSync(initial.sequence, '', paused)).toBe(true)
      expect(await store.compareAndSetSync(initial.sequence, '', 'late')).toBe(false)
      expect(await store.readSync()).toBe(paused)
    }
    corrupt(42)
  } finally {
    db.close()
  }
  const next = await commitCheckpoint(store, content, initial, { ...initial.campaign, attempts: 1 })
  expect(await store.read()).toEqual(next)
  expect(await store.readSync()).toBe('')
  const restore = (expected: string | null) =>
    commitCheckpoint(store, content, next, initial.campaign, null, 'rollback', { expected, next: paused })
  await expect(restore(null)).rejects.toThrow('Stale')
  expect(await store.read()).toEqual(next)
  const restored = await restore('')
  expect(await store.read()).toEqual(restored)
  expect(await store.readSync()).toBe(paused)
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

it('replaces an incompatible save only on explicit deletion and refuses to overwrite a newer write', async () => {
  const store = toyLocalStore('alice', new IDBFactory())
  const previous = { ...content, revision: 'previous-release' }
  const old = { profile: newProfile('existing'), attempts: 2, run: null }
  const fresh = { profile: newProfile('fresh'), attempts: 0, run: null }
  const first = await commitCheckpoint(store, previous, null, old)
  expect(() => restore(content, store.owner, first)).toThrow('Content revision mismatch')
  const stale = incompatibleCheckpointSequence(content, store.owner, await store.read())!
  expect(stale).toBe(first.sequence)
  expect(incompatibleCheckpointSequence(content, { ...store.owner, account: 'bob' }, first)).toBeUndefined()
  expect(await store.read()).toEqual(first)

  const latest = await commitCheckpoint(store, previous, first, old)
  await expect(discardIncompatibleCheckpoint(store, content, stale, fresh)).rejects.toThrow('Stale expedition save')
  expect(await store.read()).toEqual(latest)
  const sequence = incompatibleCheckpointSequence(content, store.owner, await store.read())!
  await discardIncompatibleCheckpoint(store, content, sequence, fresh)
  const next = restore(content, store.owner, await store.read())
  expect(next).toMatchObject({ sequence: latest.sequence + 1, revision: content.revision, campaign: fresh })
  expect(incompatibleCheckpointSequence(content, store.owner, next)).toBeUndefined()
})

it('imports old eggs without changing storage and isolates incompatible slots', async () => {
  const store = toyLocalStore('alice', new IDBFactory())
  const previous = { ...content, revision: 'previous-release' }
  const p = newProfile('existing')
  const profile = createHatchery(previous).draw.execute({ ...p, tickets: { ...p.tickets, gold: 1 } }, [
    'moves',
    'gold',
    12,
  ])
  const first = await commitCheckpoint(store, previous, null, { profile, attempts: 2, run: null })
  const migrated = readCheckpoint(content, store.owner, first)
  expect(migrated.save.campaign.profile).toEqual(profile)
  expect(migrated.save.campaign.profile.eggs).toHaveLength(25)
  expect(migrated.save.revision).toBe(content.revision)
  expect(migrated.losses).toEqual([])
  const broken = { ...first, parked: [{ run: { serial: 1 } }] }
  const partial = readCheckpoint(content, store.owner, broken)
  expect(partial.losses).toEqual(['runs'])
  expect(partial.save.campaign).toEqual(first.campaign)
  expect(() => readCheckpoint(content, store.owner, { ...broken, revision: content.revision })).toThrow()
  expect(() => readCheckpoint(content, { ...store.owner, account: 'other' }, first)).toThrow('Wrong save owner')
  const olderSerial = readCheckpoint(content, store.owner, {
    ...first,
    campaign: { ...first.campaign, profile: { ...profile, serial: 0 } },
  })
  expect(olderSerial.save.campaign.profile.eggs).toEqual(profile.eggs)
  expect(() => restore(content, store.owner, olderSerial.save, 'audit')).toThrow()
  expect(await store.read()).toEqual(first)
  const updated = await commitCheckpoint(store, content, migrated.save, migrated.save.campaign)
  expect(updated.sequence).toBe(first.sequence + 1)
  await expect(commitCheckpoint(store, content, partial.save, partial.save.campaign)).rejects.toThrow(
    'Stale expedition save',
  )
})

it.each(['candy', 'trainer'] as const)(
  'keeps the target and remaining wins when a %s egg moves up a tier',
  async source => {
    const store = toyLocalStore('alice', new IDBFactory())
    const first = await commitCheckpoint(store, content, null, {
      profile: newProfile('existing'),
      attempts: 0,
      run: null,
    })
    first.revision = 'old'
    first.campaign.profile.serial = 1
    first.campaign.profile.eggs.push({ serial: 0, source, target: 'dilan', tier: 'common', remaining: 4 })
    const { profile } = readCheckpoint(content, store.owner, first).save.campaign
    expect(profile.eggs[0]).toMatchObject({ tier: 'rare', remaining: 4 })
    expect(first.campaign.profile.eggs[0].tier).toBe('common')
    expect(createHatchery(content).victory(profile, 4).hatched[0].family).toBe('dilan')
  },
)

it('bounds Toy history, isolates owners and retains the pre-download and pre-rollback branches', async () => {
  const db = new IDBFactory()
  const store = toyLocalStore('alice', db)
  const campaign = { profile: newProfile('history'), attempts: 0, run: null }
  let head = await commitCheckpoint(store, content, null, campaign)
  for (let attempts = 1; attempts <= 10; attempts++) {
    head = await commitCheckpoint(
      store,
      content,
      head,
      { ...campaign, attempts },
      null,
      attempts === 2 ? 'download' : undefined,
    )
  }
  const list = await toyHistory(content, 'alice', db)
  expect(list.map(v => v.save.sequence)).toEqual([9, 8, 7, 6, 5, 1])
  expect(await toyHistory(content, 'bob', db)).toEqual([])
  const restored = await commitCheckpoint(store, content, head, list[5].save.campaign, null, 'rollback')
  expect(restored.sequence).toBe(11)
  expect(restored.campaign.attempts).toBe(1)
  await expect(commitCheckpoint(store, content, head, campaign)).rejects.toThrow('Stale')
  expect((await toyHistory(content, 'alice', db))[0]).toMatchObject({ backup: 'rollback', save: head })
  await commitCheckpoint(store, content, restored, head.campaign, null, 'merge')
  expect((await toyHistory(content, 'alice', db))[0]).toMatchObject({ backup: 'merge', save: restored })
})
