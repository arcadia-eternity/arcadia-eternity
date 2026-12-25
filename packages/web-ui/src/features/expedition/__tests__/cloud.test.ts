// @vitest-environment node
import { individualValueSpread, sha256Hex } from '@arcadia-eternity/const'
import { expect, it, vi } from 'vitest'
import {
  collect,
  createHatchery,
  commitCheckpoint,
  newProfile,
  type Checkpoint,
  type SaveStore,
} from '@arcadia-eternity/expedition'
import { content } from '../../../../../expedition/test/base'
import { inspectSync, pauseForRollback } from '../cloudSync'
import { inspectSlot } from '../cloud'
import { lampCloud, toyAccount, toyCloud, type ToyStorage } from '../cloudAdapters'

async function device(account: string, platform: 'toy' | 'lamp' = 'toy', seed = account, game = content) {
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
  const local = await commitCheckpoint(store, game, null, { profile: newProfile(seed), run: null, attempts: 0 })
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
  const a = await device(sha256Hex(id), 'toy', 'first')
  const profile = collect(
    content,
    a.local.campaign.profile,
    {
      family: 'dilan',
      nature: 'Hardy',
      ivs: individualValueSpread(20),
    },
    'starter',
  )
  profile.collection.dilan.lastStarter = { nature: 'Hardy', skills: ['skill_paida'] }
  a.local = await commitCheckpoint(a.store, content, a.local, { ...a.local.campaign, profile })
  const b = await device(sha256Hex(id), 'toy', 'second')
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
  expect(next.campaign.profile.collection.dilan.lastStarter).toEqual(profile.collection.dilan.lastStarter)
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

it('backs off only on Toy quota rejection and rechecks ownership before a write retry', async () => {
  vi.useFakeTimers()
  try {
    let id = 'owner'
    const quota = { type: 'http_error', code: 307044 }
    const read = vi.fn<ToyStorage['getCloudStorage']>().mockRejectedValueOnce(quota).mockResolvedValue({})
    const write = vi.fn<ToyStorage['setCloudStorage']>().mockRejectedValueOnce(quota)
    const sdk: ToyStorage = {
      isSupport: async () => true,
      getUserProfile: async () => ({ toyOpenId: id }),
      getCloudStorage: read,
      setCloudStorage: write,
    }
    const controller = new AbortController()
    const remote = await toyCloud(sdk, controller.signal)
    const loading = remote.read()
    await vi.advanceTimersByTimeAsync(999)
    expect(read).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(await loading).toBeNull()
    const sending = expect(remote.write(null, 'toy1.payload')).rejects.toThrow('登录账号已变化')
    await vi.advanceTimersByTimeAsync(1)
    expect(write).toHaveBeenCalledTimes(1)
    id = 'changed'
    await vi.advanceTimersByTimeAsync(1000)
    await sending
    expect(write).toHaveBeenCalledTimes(1)
    id = 'owner'
    read.mockRejectedValue(quota)
    const repeated = expect(remote.read()).rejects.toThrow('请求过于频繁')
    await vi.advanceTimersByTimeAsync(3000)
    await repeated
    const pending = expect(remote.read()).rejects.toMatchObject({ name: 'AbortError' })
    await vi.advanceTimersByTimeAsync(10)
    controller.abort()
    await pending
    expect(vi.getTimerCount()).toBe(0)
  } finally {
    vi.useRealTimers()
  }
})

function toyFixture() {
  let id = 'alice'
  const records: Record<string, string> = {}
  const read = vi.fn(async () => ({ ...records }))
  const write = vi.fn(async (data: Record<string, string>) => {
    Object.assign(records, data)
  })
  const sdk: ToyStorage = {
    isSupport: async () => true,
    getUserProfile: async () => ({ toyOpenId: id }),
    getCloudStorage: read,
    setCloudStorage: write,
  }
  return {
    sdk,
    read,
    write,
    records,
    change() {
      id = 'bob'
    },
  }
}

it('refuses a guest or another Toy owner and invalidates an inspected download when the host switches users', async () => {
  const host = toyFixture()
  const slot = await toyCloud(host.sdk, new AbortController().signal)
  for (const key of ['local', sha256Hex('bob')]) {
    const other = await device(key)
    await expect(inspectSlot(content, other.store, other.local, slot)).rejects.toThrow('Wrong save owner')
  }
  expect(host.read).not.toHaveBeenCalled()
  const sender = await device(slot.owner.account, 'toy', 'from')
  const receiver = await device(slot.owner.account, 'toy', 'to')
  await (await inspectSlot(content, sender.store, sender.local, slot)).upload()
  const before = await inspectSlot(content, receiver.store, receiver.local, slot)
  host.change()
  await expect(before.download()).rejects.toThrow('登录账号已变化')
  await expect(before.upload()).rejects.toThrow('登录账号已变化')
  expect(await receiver.store.read()).toEqual(receiver.local)
  expect(host.write).toHaveBeenCalledTimes(1)
})

it('shows the Toy host write rejection message and code', async () => {
  const host = toyFixture()
  host.write.mockRejectedValueOnce({ type: 'http_error', code: 40301, message: '云存储写入权限不足' })
  const slot = await toyCloud(host.sdk, new AbortController().signal)
  await expect(slot.write(null, 'payload')).rejects.toThrow('Toy 云存储写入失败 (40301)：云存储写入权限不足')
  expect(host.write).toHaveBeenCalledTimes(1)
})

it('checks Toy identity on completion and does not retry uncertain or mismatched writes', async () => {
  const host = toyFixture()
  const slot = await toyCloud(host.sdk, new AbortController().signal)
  host.write.mockRejectedValueOnce(Error('timeout'))
  await expect(slot.write(null, 'payload')).rejects.toThrow('timeout')
  host.write.mockImplementationOnce(async () => {})
  await expect(slot.write(null, 'payload')).rejects.toThrow('云端存档已变化')
  host.write.mockImplementationOnce(async () => {
    host.change()
  })
  await expect(slot.write(null, 'payload')).rejects.toThrow('登录账号已变化')
  expect(host.write).toHaveBeenCalledTimes(3)
})

it('rejects a concurrent remote update before replacing progress even if another device wrote the same revision', async () => {
  const host = toyFixture()
  const slot = await toyCloud(host.sdk, new AbortController().signal)
  const a = await device(slot.owner.account, 'toy', 'one')
  const b = await device(slot.owner.account, 'toy', 'two')
  await (await inspectSlot(content, a.store, a.local, slot)).upload()
  const observed = await inspectSlot(content, b.store, b.local, slot)
  const [key] = Object.keys(host.records)
  host.records[key] = JSON.stringify({ ...JSON.parse(host.records[key]), payload: 'different' })
  await expect(observed.upload()).rejects.toThrow('云端存档已变化')
  await expect(observed.download()).rejects.toThrow('云端存档已变化')
  expect(await b.store.read()).toEqual(b.local)
  expect(host.write).toHaveBeenCalledTimes(1)
})

it('aborts a slow Toy read and never starts a write after a timeout', async () => {
  vi.useFakeTimers()
  try {
    const host = toyFixture()
    const control = new AbortController()
    const slot = await toyCloud(host.sdk, control.signal)
    let release!: () => void
    host.read.mockImplementationOnce(
      () =>
        new Promise(resolve => {
          release = () => resolve({})
        }),
    )
    const task = expect(slot.write(null, 'payload')).rejects.toThrow('请求超时')
    await vi.advanceTimersByTimeAsync(12000)
    await task
    release()
    await vi.advanceTimersByTimeAsync(10)
    expect(host.write).not.toHaveBeenCalled()
    host.read.mockImplementationOnce(() => new Promise(() => {}))
    const pending = expect(slot.read()).rejects.toMatchObject({ name: 'AbortError' })
    await vi.advanceTimersByTimeAsync(10)
    control.abort()
    await pending
    expect(vi.getTimerCount()).toBe(0)
  } finally {
    vi.useRealTimers()
  }
})

it('requires a fresh Lamp preview before restoring and preserves the server CAS conflict on upload', async () => {
  const auth = {
    serverUrl: 'https://game.invalid',
    serverGeneration: 1,
    session: { serverId: 'one', principal: { kind: 'account', accountId: 'alice' } },
    getAccessToken: () => 'test',
  }
  const slot = lampCloud(auth as Parameters<typeof lampCloud>[0], new AbortController().signal)
  let record: { revision: number; payload: string; updatedAt: number } | null = null
  const fetcher = vi.fn(async (_url: string, options: RequestInit) => {
    if (options.method === 'GET') return Response.json(record)
    const pending = JSON.parse(String(options.body))
    if ((record?.revision ?? 0) !== pending.revision) return new Response(null, { status: 409 })
    record = { revision: pending.revision + 1, updatedAt: Date.now(), payload: pending.payload }
    return Response.json({ revision: record.revision })
  })
  vi.stubGlobal('fetch', fetcher)
  try {
    const a = await device('a', 'lamp')
    const b = await device('b', 'lamp')
    await (await inspectSlot(content, a.store, a.local, slot)).upload()
    const preview = await inspectSlot(content, b.store, b.local, slot)
    await (await inspectSlot(content, a.store, a.local, slot)).upload()
    await expect(preview.download()).rejects.toThrow('云端存档已变化')
    await expect(preview.upload()).rejects.toThrow('云端存档已变化')
    expect(await b.store.read()).toEqual(b.local)
    const next = await (await inspectSlot(content, b.store, b.local, slot)).download()
    expect(next.campaign).toEqual(a.local.campaign)
    expect(next.owner.account).toBe('b')
  } finally {
    vi.unstubAllGlobals()
  }
})

it('invalidates pending actions if the host replaces the SDK object', async () => {
  const original = toyFixture()
  const replacement = toyFixture()
  replacement.change()
  vi.stubGlobal('window', { toy: original.sdk })
  try {
    const slot = await toyCloud(original.sdk, new AbortController().signal)
    vi.stubGlobal('window', { toy: replacement.sdk })
    await expect(slot.write(null, 'toy1.payload')).rejects.toThrow('登录账号已变化')
    expect(original.write).not.toHaveBeenCalled()
    expect(replacement.write).not.toHaveBeenCalled()
  } finally {
    vi.unstubAllGlobals()
  }
})

it('checks local progress again after a Toy quota rejection', async () => {
  const host = toyFixture()
  const slot = await toyCloud(host.sdk, new AbortController().signal)
  const verify = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(Error('Stale expedition save'))
  host.write.mockRejectedValueOnce({ code: 307044 })
  vi.useFakeTimers()
  try {
    const result = expect(slot.write(null, 'toy1.payload', verify)).rejects.toThrow('Stale expedition save')
    await vi.advanceTimersByTimeAsync(1000)
    await result
    expect(verify).toHaveBeenCalledTimes(2)
    expect(host.write).toHaveBeenCalledTimes(1)
  } finally {
    vi.useRealTimers()
  }
})

it.each(['isSupport', 'getUserProfile'] as const)('invalidates %s while an SDK switch is pending', async method => {
  const original = toyFixture()
  const replacement = toyFixture()
  const signal = new AbortController().signal
  vi.stubGlobal('window', { toy: original.sdk })
  try {
    let finish!: () => void
    const task =
      method === 'isSupport'
        ? (() => {
            original.sdk.isSupport = () =>
              new Promise(resolve => {
                finish = () => resolve(true)
              })
            return toyCloud(original.sdk, signal)
          })()
        : (() => {
            original.sdk.getUserProfile = () =>
              new Promise(resolve => {
                finish = () => resolve({ toyOpenId: 'alice' })
              })
            return toyAccount(original.sdk, signal)
          })()
    vi.stubGlobal('window', { toy: replacement.sdk })
    finish()
    await expect(task).rejects.toThrow('登录账号已变化')
    expect(original.read).not.toHaveBeenCalled()
    expect(original.write).not.toHaveBeenCalled()
  } finally {
    vi.unstubAllGlobals()
  }
})

it('will not write an oversized Toy payload that could no longer be opened', async () => {
  const host = toyFixture()
  const slot = await toyCloud(host.sdk, new AbortController().signal)
  await expect(slot.write(null, 'x'.repeat(2 * 1024 * 1024 + 1))).rejects.toThrow('远征存档过大')
  expect(host.write).not.toHaveBeenCalled()
})

it('publishes the new local sequence even if network access ends at the instant of commit', async () => {
  const host = toyFixture()
  const slot = await toyCloud(host.sdk, new AbortController().signal)
  const source = await device(slot.owner.account, 'toy', 'source')
  const target = await device(slot.owner.account, 'toy', 'target')
  await (await inspectSlot(content, source.store, source.local, slot)).upload()
  const preview = await inspectSlot(content, target.store, target.local, slot)
  const commit = target.store.compareAndSet
  target.store.compareAndSet = async (...args) => {
    const done = await commit(...args)
    host.sdk.getUserProfile = async () => {
      throw Error('offline')
    }
    return done
  }
  const saved = await preview.download()
  expect(saved.sequence).toBe(target.local.sequence + 1)
  expect(saved.campaign).toEqual(source.local.campaign)
  expect(await target.store.read()).toEqual(saved)
})

it('downloads eggs from an older cloud revision without rewriting the remote record', async () => {
  const previous = { ...content, revision: 'old' }
  const a = await device('alice', 'toy', 'old-device', previous)
  const b = await device('alice')
  const p = newProfile('eggs')
  const profile = createHatchery(previous).draw.execute({ ...p, tickets: { ...p.tickets, gold: 1 } }, [
    'moves',
    'gold',
    12,
  ])
  const old = await commitCheckpoint(a.store, previous, a.local, { profile, attempts: 0, run: null })
  let record: { revision: number; updatedAt: number; payload: string } | null = null
  const slot = {
    owner: a.store.owner,
    check: () => {},
    read: async () => record,
    write: vi.fn(async (_prior: unknown, payload: string) => {
      record = { revision: 1, updatedAt: 1, payload }
    }),
  }
  await (await inspectSlot(previous, a.store, old, slot)).upload()
  const current = await inspectSlot(content, b.store, b.local, slot)
  expect(current.losses).toEqual([])
  const downloaded = await current.download()
  expect(downloaded.revision).toEqual(content.revision)
  expect(downloaded.campaign.profile.eggs).toHaveLength(25)
  expect(downloaded.campaign.profile).toEqual(profile)
  expect(slot.write).toHaveBeenCalledTimes(1)
})

function syncMetadata() {
  const data = new Map<string, string>()
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value)
    },
  }
}

it('relinks an acknowledged-late Toy upload but requires explicit sync after rollback', async () => {
  const d = await device('alice')
  const storage = syncMetadata()
  let record: { revision: number; payload: string; updatedAt: number } | null = null
  let writes = 0
  const slot = {
    owner: d.store.owner,
    check: () => {},
    read: async () => record,
    write: async (_prior: unknown, payload: string) => {
      record = { revision: ++writes, updatedAt: 1, payload }
      if (writes === 2) throw Error('readback timeout')
    },
  }
  const inspect = () => inspectSync(content, d.store, d.local, slot, storage)
  const play = async (attempts: number) => {
    d.local = await commitCheckpoint(d.store, content, d.local, { ...d.local.campaign, attempts })
  }
  await play(1)
  await (await inspect()).upload()
  await play(2)
  await expect((await inspect()).upload()).rejects.toThrow('readback timeout')
  const retry = await inspect()
  expect(retry.decision).toBe('equal')
  retry.link()
  expect((await inspect()).decision).toBe('idle')
  expect(writes).toBe(2)
  pauseForRollback(d.store, storage)
  await play(1)
  expect((await inspect()).decision).toBe('conflict')
  await (await inspect()).upload()
  expect((await inspect()).decision).toBe('idle')
})

it('syncs one-sided changes but keeps both branches after offline play and detects same-version replacement', async () => {
  const a = await device('alice', 'toy', 'first')
  const b = await device('alice', 'toy', 'second')
  const left = syncMetadata()
  const right = syncMetadata()
  let record: { revision: number; payload: string; updatedAt: number } | null = null
  const slot = {
    owner: a.store.owner,
    check: () => {},
    read: async () => record,
    write: vi.fn(async (_prior: unknown, payload: string) => {
      record = { revision: (record?.revision ?? 0) + 1, updatedAt: 1, payload }
    }),
  }
  const inspect = (d: typeof a) => inspectSync(content, d.store, d.local, slot, d === a ? left : right)
  async function play(d: typeof a) {
    d.local = await commitCheckpoint(d.store, content, d.local, {
      ...d.local.campaign,
      attempts: d.local.campaign.attempts + 1,
    })
  }
  expect((await inspect(a)).decision).toBe('idle')
  await play(a)
  const first = await inspect(a)
  expect(first.decision).toBe('upload')
  await first.upload()
  const v1 = (await slot.read())!
  const fresh = await inspect(b)
  expect(fresh.decision).toBe('download')
  b.local = await fresh.download()
  expect((await inspect(b)).decision).toBe('idle')
  await play(a)
  await (await inspect(a)).upload()
  const v2 = (await slot.read())!
  expect(v2.revision).toBe(2)
  const newer = await inspect(b)
  expect(newer.decision).toBe('download')
  await expect(
    newer.download(() => {
      throw Error('left home')
    }),
  ).rejects.toThrow('left home')
  expect(await b.store.read()).toEqual(b.local)
  b.local = await newer.download()
  record = { ...v2, payload: v1.payload }
  expect((await inspect(b)).decision).toBe('conflict')
  record = v2
  await play(a)
  await play(b)
  await play(b)
  await (await inspect(a)).upload()
  expect((await inspect(b)).decision).toBe('conflict')
  expect(await b.store.read()).toEqual(b.local)
  expect(slot.write).toHaveBeenCalledTimes(3)
  b.local = await (await inspect(b)).download()
  expect((await inspect(b)).decision).toBe('idle')
  expect(b.local.campaign).toEqual(a.local.campaign)
  record = null
  expect((await inspect(b)).decision).toBe('conflict')
})

it('requires a first Lamp upload and blocks automatic rebinding when the server account changes', async () => {
  const d = await device('local', 'lamp')
  d.local = await commitCheckpoint(d.store, content, d.local, { ...d.local.campaign, attempts: 1 })
  const storage = syncMetadata()
  const slot = {
    owner: { platform: 'lamp' as const, account: 'alice' },
    check: () => {},
    read: async () => null,
    write: vi.fn(async () => {}),
  }
  const initial = await inspectSync(content, d.store, d.local, slot, storage)
  expect(initial.decision).toBe('unbound')
  await initial.upload()
  slot.owner.account = 'bob'
  expect((await inspectSync(content, d.store, d.local, slot, storage)).decision).toBe('conflict')
  expect(slot.write).toHaveBeenCalledTimes(1)
})

it('merges proven Toy branches locally before retryable publication and rechecks the cloud', async () => {
  const host = toyFixture()
  const slot = await toyCloud(host.sdk, new AbortController().signal)
  const a = await device(slot.owner.account)
  const b = await device(slot.owner.account)
  const left = syncMetadata(),
    right = syncMetadata()
  const inspect = (d: typeof a) => inspectSync(content, d.store, d.local, slot, d === a ? left : right)
  async function discover(d: typeof a, id: string) {
    const { profile } = d.local.campaign
    d.local = await commitCheckpoint(d.store, content, d.local, {
      ...d.local.campaign,
      profile: { ...profile, itemDiscoveries: [...(profile.itemDiscoveries ?? []), id] },
    })
  }
  await discover(a, 'common')
  await (await inspect(a)).upload()
  b.local = await (await inspect(b)).download()
  await discover(a, 'left')
  await discover(b, 'right')
  await (await inspect(a)).upload()
  const pending = await inspect(b)
  expect(pending.decision).toBe('merge')
  await discover(a, 'later')
  await (await inspect(a)).upload()
  await expect(pending.merge()).rejects.toThrow('云端存档已变化')
  expect(await b.store.read()).toEqual(b.local)
  const key = Object.keys(host.records)[0]
  const raw = host.records[key]
  host.records[key] = JSON.stringify({ ...JSON.parse(raw), ancestors: undefined })
  expect((await inspect(b)).decision).toBe('conflict')
  host.records[key] = raw
  const corrupted = {
    ...right,
    getItem: (name: string) => (name.endsWith('.ancestor') ? 'corrupt' : right.getItem(name)),
  }
  expect((await inspectSync(content, b.store, b.local, slot, corrupted)).decision).toBe('conflict')
  const retry = await inspect(b)
  expect(retry.decision).toBe('merge')
  b.local = await retry.merge()
  expect(b.local.campaign.profile.itemDiscoveries).toEqual(['common', 'right', 'left', 'later'])
  expect(host.write).toHaveBeenCalledTimes(3)
  expect((await inspect(b)).decision).toBe('upload')
  host.write.mockRejectedValueOnce(Error('offline'))
  await expect((await inspect(b)).upload()).rejects.toThrow('offline')
  expect(await b.store.read()).toEqual(b.local)
  await (await inspect(b)).upload()
  expect((await inspect(b)).decision).toBe('idle')
  expect((await inspect(a)).remote?.campaign).toEqual(b.local.campaign)
})
