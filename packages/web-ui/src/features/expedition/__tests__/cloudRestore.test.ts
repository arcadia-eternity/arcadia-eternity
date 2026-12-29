// @vitest-environment node
import { gzipSync } from 'node:zlib'
import { expect, it, vi } from 'vitest'
import { sha256Hex } from '@arcadia-eternity/const'
import { commitCheckpoint, newProfile, type Checkpoint } from '@arcadia-eternity/expedition'
import { content } from '../../../../../expedition/test/base'
import { testDevice } from '../../../../../expedition/test/localStore'
import { checkRecord, type CloudRecord, type CloudSlot } from '../cloud'
import { checkToyRestore, inspectSync, restoreLocal } from '../cloudSync'
import { parseSaveFile, saveFileBlob, serializeSaveFile } from '../saveFile'

async function setup(platform: 'lamp' | 'toy' = 'lamp') {
  const owner = { account: 'player', platform }
  const reopen = testDevice(owner)
  const store = reopen()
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
    reopen,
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
  const { initial, live, store, reopen, storage, inspect, write, slot } = await setup()
  const pending = await inspect(live)
  const restored = await restoreLocal(store, content, live, initial, 'download')
  const paused = await store.readSync()
  expect(JSON.parse(paused!)).toMatchObject({ version: 2, rollback: true })
  await expect(pending.upload()).rejects.toThrow(/同步设置已变化|Stale expedition save/)
  expect(await reopen().readSync()).toBe(paused)
  const reloaded = await inspectSync(content, reopen(), restored, slot, { ...storage })
  expect(reloaded.decision).toBe('conflict')
  expect(reloaded.remote?.campaign.attempts).toBe(1)
  expect(write).toHaveBeenCalledTimes(1)
  await reloaded.upload()
  expect((await inspect(restored)).decision).toBe('idle')
  expect(write).toHaveBeenCalledTimes(2)
})

it('preserves both the binding and checkpoint on failed restore and cannot undo another tab’s rollback', async () => {
  const { initial, live, store, reopen, inspect } = await setup()
  const prior = await store.readSync()
  const commit = vi.spyOn(store, 'compareAndSet')
  vi.spyOn(store, 'readSync').mockRejectedValueOnce(Error('unavailable'))
  await expect(restoreLocal(store, content, live, initial, 'download')).rejects.toThrow()
  expect(commit).not.toHaveBeenCalled()
  commit.mockRejectedValueOnce(new DOMException('full', 'QuotaExceededError'))
  await expect(restoreLocal(store, content, live, initial, 'download')).rejects.toThrow()
  expect(await store.readSync()).toBe(prior)
  expect(await store.read()).toEqual(live)
  expect((await inspect(live)).decision).toBe('idle')

  const tab = reopen()
  const restored = await restoreLocal(tab, content, live, initial, 'download')
  const paused = await tab.readSync()
  await expect(restoreLocal(store, content, live, live, 'download')).rejects.toThrow('Stale expedition save')
  expect(await store.read()).toEqual(restored)
  expect(await store.readSync()).toBe(paused)
  expect((await inspect(restored)).decision).toBe('conflict')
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
  await expect(restoreLocal(store, content, live, other.initial, 'rollback', async () => slot)).rejects.toThrow(
    '云端存档已变化',
  )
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

it.each(['lamp', 'toy'] as const)('keeps %s sync paused after a manually accepted lossy download', async platform => {
  const { live, slot, replaceRemote, store, inspect, write } = await setup(platform)
  const prior = (await slot.read())!
  const old = structuredClone(live)
  old.revision = '7.15.4'
  old.sequence = 0
  old.campaign.profile.tickets.gold = 2
  const bytes = gzipSync(JSON.stringify({ ...old, parked: [{ run: {} }] }))
  const payload = platform + '1.' + bytes.toString('base64')
  replaceRemote({ revision: 2, updatedAt: 1, payload, ancestors: [sha256Hex(prior.payload)] })
  const preview = await inspect(live)
  expect(preview.decision).toBe('conflict')
  expect(preview.losses).toEqual(['runs'])
  expect(await store.read()).toEqual(live)
  const restored = await preview.download()
  expect(restored.campaign.profile).toEqual(old.campaign.profile)
  expect(JSON.parse((await store.readSync())!)).toMatchObject({ version: 2, rollback: true })
  expect((await inspect(restored)).decision).toBe('conflict')
  expect((await slot.read())?.payload).toBe(payload)
  expect(write).toHaveBeenCalledTimes(1)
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
