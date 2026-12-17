// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { commitCheckpoint, newProfile, type Checkpoint, type SaveStore } from '@arcadia-eternity/expedition'
import { content } from '../../../../../expedition/test/base'
import { inspectSlot } from '../cloud'
import { lampCloud, toyCloud, type ToyStorage } from '../cloudAdapters'

async function device(account: string, platform: 'toy' | 'lamp' = 'toy') {
  let current: Checkpoint | undefined
  const store: SaveStore = {
    owner: { platform, account },
    read: async () => current ?? null,
    async compareAndSet(sequence, next) {
      if ((current?.sequence ?? null) !== sequence) return false
      current = structuredClone(next)
      return true
    },
  }
  const local = await commitCheckpoint(store, content, null, { profile: newProfile(account), run: null, attempts: 0 })
  return { store, local }
}

it('restores an independently validated Toy checkpoint on another device without accepting cross-account or stale writes', async () => {
  let id = 'owner'
  const records: Record<string, string> = {}
  const sdk: ToyStorage = {
    isSupport: async () => true,
    getUserProfile: async () => ({ toyOpenId: id }),
    getCloudStorage: async () => ({ ...records }),
    setCloudStorage: async values => {
      Object.assign(records, values)
    },
  }
  const signal = new AbortController().signal
  const a = await device('first')
  const b = await device('second')
  const lamp = await device('second', 'lamp')
  const remote = await toyCloud(sdk, signal)
  const fromA = await inspectSlot(content, a.store, a.local, remote)
  const fromB = await inspectSlot(content, b.store, b.local, remote)
  expect(fromA.remote).toBeNull()
  await fromA.upload()
  await expect(fromB.upload()).rejects.toThrow('云端存档已变化')
  await expect(inspectSlot(content, lamp.store, lamp.local, remote)).rejects.toThrow('存档平台不匹配')
  const retrieval = await inspectSlot(content, b.store, b.local, remote)
  const next = await retrieval.download()
  expect(next.campaign).toEqual(a.local.campaign)
  expect(next.owner).toEqual(b.store.owner)
  expect(next.sequence).toBe(b.local.sequence + 1)
  await expect(retrieval.download()).rejects.toThrow('Stale expedition save')
  await expect(retrieval.upload()).rejects.toThrow('Stale expedition save')
  id = 'another'
  await expect(inspectSlot(content, b.store, next, await toyCloud(sdk, signal))).rejects.toThrow('Wrong save owner')
  expect(await b.store.read()).toEqual(next)
})
it('prevents Lamp requests after switching servers and leaves progress local on legacy servers', async () => {
  const auth = {
    serverUrl: 'https://game.invalid',
    serverGeneration: 1,
    session: { serverId: 'one', principal: { kind: 'account', accountId: 'alice' } },
    getAccessToken: () => 'test',
  }
  const remote = lampCloud(auth as Parameters<typeof lampCloud>[0], new AbortController().signal)
  const request = vi.fn(async () => new Response(null, { status: 404 }))
  vi.stubGlobal('fetch', request)
  try {
    const { store, local } = await device('a', 'lamp')
    await expect(inspectSlot(content, store, local, remote)).rejects.toThrow('当前服务器不支持云存档')
    expect(await store.read()).toEqual(local)
    auth.serverGeneration++
    await expect(remote.read()).rejects.toThrow('登录账号已变化')
    expect(request).toHaveBeenCalledTimes(1)
  } finally {
    vi.unstubAllGlobals()
  }
})
