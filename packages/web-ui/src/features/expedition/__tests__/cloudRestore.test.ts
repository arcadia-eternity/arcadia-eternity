// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { commitCheckpoint, newProfile, type Checkpoint, type SaveStore } from '@arcadia-eternity/expedition'
import { content } from '../../../../../expedition/test/base'
import { checkRecord, type CloudRecord, type CloudSlot } from '../cloud'
import { checkToyRestore, inspectSync, pauseForRollback } from '../cloudSync'
import { parseSaveFile, saveFileBlob, serializeSaveFile } from '../saveFile'

async function setup(platform: 'lamp' | 'toy' = 'lamp') {
  const owner = { account: 'player', platform }
  let value: Checkpoint | null = null
  const store: SaveStore = {
    owner,
    read: async () => value,
    compareAndSet: async (seq, next) => {
      if ((value?.sequence ?? null) !== seq) return false
      value = next
      return true
    },
  }
  let remote: CloudRecord | null = null
  const write = vi.fn<CloudSlot['write']>(async (previous, payload, checkLocal) => {
    await checkLocal?.()
    checkRecord(previous, remote)
    remote = { revision: (previous?.revision ?? 0) + 1, updatedAt: 100, payload }
  })
  const slot: CloudSlot = { owner, check: () => {}, read: async () => remote, write, verifyLineage: platform === 'toy' }
  const entries = new Map<string, string>()
  const storage = {
    getItem: (k: string) => entries.get(k) ?? null,
    setItem: (k: string, v: string) => {
      entries.set(k, v)
    },
    removeItem: (k: string) => {
      entries.delete(k)
    },
  }
  const initial = await commitCheckpoint(store, content, null, { profile: newProfile('种子'), attempts: 0, run: null })
  const live = await commitCheckpoint(store, content, initial, { ...initial.campaign, attempts: 1 })
  const inspect = (local: Checkpoint) => inspectSync(content, store, local, slot, storage)
  await (await inspect(live)).upload()
  return {
    store,
    slot,
    storage,
    initial,
    live,
    inspect,
    write,
    replaceRemote: (next: CloudRecord) => {
      remote = next
    },
  }
}

it('leaves an imported branch paused across reloads until the player explicitly replaces the cloud copy', async () => {
  const { initial, live, store, storage, inspect, write, slot } = await setup()
  const pending = await inspect(live)
  pauseForRollback(store, storage)
  await expect(pending.upload()).rejects.toThrow('同步设置已变化')
  const restored = await commitCheckpoint(store, content, live, initial.campaign, null, 'download')
  pending.link()
  const reloaded = await inspectSync(content, store, restored, slot, { ...storage })
  expect(reloaded.decision).toBe('conflict')
  expect(reloaded.remote?.campaign.attempts).toBe(1)
  expect(write).toHaveBeenCalledTimes(1)
  await reloaded.upload()
  expect((await inspect(restored)).decision).toBe('idle')
  expect(write).toHaveBeenCalledTimes(2)
})

it('undoes only its own failed restore and refuses to start when sync metadata is unavailable', async () => {
  const { store, storage, live, inspect } = await setup()
  const first = pauseForRollback(store, storage)
  first()
  expect((await inspect(live)).decision).toBe('idle')
  const stale = pauseForRollback(store, storage)
  pauseForRollback(store, storage)
  stale()
  expect((await inspect(live)).decision).toBe('conflict')
  expect(() =>
    pauseForRollback(store, {
      ...storage,
      setItem() {
        throw Error('full')
      },
    }),
  ).toThrow('full')
  expect(await store.read()).toEqual(live)
})

it('keeps the last local Toy branch when another device wins the same revision and later advances', async () => {
  const { live, store, slot, storage, inspect, replaceRemote, write } = await setup('toy')
  await checkToyRestore(store, async () => slot, storage)
  const other = await setup('toy')
  const prior = await other.slot.read()
  await (
    await other.inspect(
      await commitCheckpoint(other.store, content, other.live, { ...other.live.campaign, attempts: 2 }),
    )
  ).upload()
  const displaced = (await other.slot.read())!
  replaceRemote({ ...displaced, revision: prior!.revision })
  await expect(checkToyRestore(store, async () => slot, storage)).rejects.toThrow('云端存档已变化')
  expect((await inspect(live)).decision).toBe('conflict')
  replaceRemote({ ...displaced, ancestors: ['0'.repeat(64)] })
  expect((await inspect(live)).decision).toBe('conflict')
  expect(await store.read()).toEqual(live)
  expect(write).toHaveBeenCalledTimes(1)
})

it('does not republish a lossless migration until gameplay changes', async () => {
  const { live, slot, storage, store, write } = await setup()
  const game = { ...content, revision: 'next' }
  const local = parseSaveFile(game, serializeSaveFile(live)).save
  const inspect = (save: Checkpoint) => inspectSync(game, store, save, slot, storage)
  expect((await inspect(local)).decision).toBe('idle')
  const changed = await commitCheckpoint(store, game, local, { ...local.campaign, attempts: 2 })
  const next = await inspect(changed)
  expect(next.decision).toBe('upload')
  await next.upload()
  expect(write).toHaveBeenCalledTimes(2)
})

it('measures exported files in UTF-8 and keeps every record when falling back to compact JSON', async () => {
  const { live } = await setup()
  const pretty = serializeSaveFile(live)
  const compact = serializeSaveFile(live, 'compact')
  const bytes = Buffer.byteLength(pretty)
  expect(bytes).toBeGreaterThan(pretty.length)
  expect(await saveFileBlob(live, bytes).text()).toBe(pretty)
  const small = await saveFileBlob(live, bytes - 1).text()
  expect(small).toBe(compact)
  expect(parseSaveFile(content, small).save).toEqual(live)
  expect(await saveFileBlob(live, 1).text()).toBe(compact)
})
