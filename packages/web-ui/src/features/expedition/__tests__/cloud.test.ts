// @vitest-environment node
import { gzipSync } from 'node:zlib'
import { individualValueSpread, sha256Hex } from '@arcadia-eternity/const'
import { expect, it, vi } from 'vitest'
import {
  archiveJourney,
  award,
  collect,
  createMember,
  createHatchery,
  commitCheckpoint,
  depart,
  expeditionSlots,
  historyRecord,
  journey,
  newProfile,
  readCheckpoint,
  restore,
  selectExpedition,
  starterRibbons,
  type Checkpoint,
} from '@arcadia-eternity/expedition'
import { content } from '../../../../../expedition/test/base'
import { testDevice } from '../../../../../expedition/test/localStore'
import { checkToyRestore, inspectSync, restoreLocal } from '../cloudSync'
import { inspectSlot } from '../cloud'
import { parseSaveFile, serializeSaveFile } from '../saveFile'
import { lampCloud, toyAccount, toyCloud, type ToyStorage } from '../cloudAdapters'

async function device(account: string, platform: 'toy' | 'lamp' = 'toy', seed = account, game = content) {
  const store = testDevice({ platform, account })()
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
    removeCloudStorage: async keys => {
      for (const name of keys) delete records[name]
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
      removeCloudStorage: async () => {},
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
  const remove = vi.fn(async (keys: string[]) => {
    for (const name of keys) delete records[name]
  })
  const sdk: ToyStorage = {
    isSupport: async () => true,
    getUserProfile: async () => ({ toyOpenId: id }),
    getCloudStorage: read,
    setCloudStorage: write,
    removeCloudStorage: remove,
  }
  return {
    sdk,
    read,
    write,
    remove,
    records,
    change() {
      id = 'bob'
    },
  }
}

it('round-trips a complete checkpoint through the manual JSON file format', async () => {
  const { local } = await device('file-owner')
  const text = serializeSaveFile(local)
  expect(parseSaveFile(content, text)).toEqual({ save: local, losses: [] })
  expect(() => parseSaveFile(content, '{')).toThrow()
})

it('checks file egg targets after tier migration without auditing unrelated legacy data', async () => {
  const { local } = await device('file-owner')
  const profile = local.campaign.profile
  profile.serial = 9
  profile.eggs = [{ tier: 'common', source: 'candy', target: 'dilan', remaining: 1, serial: 8 }]
  expect(() => parseSaveFile(content, serializeSaveFile(local))).toThrow('精元蛋 #9')
  local.revision = 'older'
  profile.legacy = 'retained'
  const migrated = parseSaveFile(content, JSON.stringify(local))
  expect(migrated.save.campaign.profile).toMatchObject({
    legacy: 'retained',
    eggs: [{ ...profile.eggs[0], tier: 'rare' }],
  })
  profile.eggs[0].target = 'retired'
  expect(() => parseSaveFile(content, serializeSaveFile(local))).toThrow('精元蛋 #9')
  delete profile.eggs[0].target
  expect(() => parseSaveFile(content, serializeSaveFile(local))).toThrow('精元蛋 #9')
})

it('round-trips Toy cloud saves larger than one value and accepts the legacy record format', async () => {
  const host = toyFixture()
  const slot = await toyCloud(host.sdk, new AbortController().signal)
  const payload = 'toy1.' + 'x'.repeat(5000)
  await slot.write(null, payload)
  expect(Object.keys(host.records).length).toBeGreaterThan(1)
  expect(Object.values(host.records).every(value => new TextEncoder().encode(value).length <= 900)).toBe(true)
  expect(await slot.read()).toMatchObject({ revision: 1, payload })

  const manifest = Object.entries(host.records).find(([, value]) => value.includes('arcadia-expedition-cloud'))
  expect(manifest).toBeDefined()
  const legacy = { revision: 4, updatedAt: 1234, payload: 'toy1.legacy' }
  host.records[manifest![0]] = JSON.stringify(legacy)
  expect(await slot.read()).toEqual(legacy)
  await slot.write(legacy, 'toy1.migrated')
  expect(await slot.read()).toMatchObject({ revision: 5, payload: 'toy1.migrated' })
})

it('keeps detailed expedition history local while syncing progress and avoids history-only cloud writes', async () => {
  const archivedRun = (seed: string) =>
    historyRecord.parse({
      serial: 0,
      seed,
      story: 'joseph',
      path: [],
      wins: 0,
      cleared: false,
      team: [
        createMember(content, 'archived-history-member', {
          name: '迪兰',
          species: 'pet_dilan',
          level: 5,
          nature: 'Hardy',
          skills: ['skill_paida'],
          ivs: individualValueSpread(20),
        }),
      ],
      starters: ['dilan'],
      relics: {},
    })
  const host = toyFixture()
  const slot = await toyCloud(host.sdk, new AbortController().signal)
  const source = await device(slot.owner.account)
  const starter = collect(
    content,
    newProfile('history-source'),
    { family: 'dilan', nature: 'Hardy', ivs: individualValueSpread(20) },
    'starter',
  )
  const clear = { kind: 'clear', starters: ['dilan'], team: ['dilan'] } as const
  const sourceProfile = award(award(starter, clear), clear)
  sourceProfile.wins = 17
  sourceProfile.history = [archivedRun('source-history')]
  source.local = await commitCheckpoint(source.store, content, source.local, {
    profile: sourceProfile,
    attempts: 1,
    run: null,
  })
  const storage = syncMetadata()
  const inspect = () => inspectSync(content, source.store, source.local, slot, storage)
  await (await inspect()).upload()

  const remote = await slot.read()
  const decoded = await (await import('../cloud')).decode(content, slot.owner, remote!.payload)
  expect(decoded.save.campaign.profile.history).toEqual([])
  expect(decoded.save.campaign.profile.wins).toBe(17)

  const localHistoryEdit = {
    ...sourceProfile,
    history: [archivedRun('edited-local-history')],
  }
  source.local = await commitCheckpoint(source.store, content, source.local, {
    ...source.local.campaign,
    profile: localHistoryEdit,
  })
  expect((await inspect()).decision).toBe('idle')
  expect(host.write).toHaveBeenCalledTimes(2)

  const receiver = await device(slot.owner.account, 'toy', 'receiver')
  const receiverProfile = collect(
    content,
    newProfile('receiver-history'),
    { family: 'dilan', nature: 'Hardy', ivs: individualValueSpread(20) },
    'starter',
  )
  receiverProfile.history = [archivedRun('receiver-local-history')]
  receiver.local = await commitCheckpoint(receiver.store, content, receiver.local, {
    profile: receiverProfile,
    attempts: 1,
    run: null,
  })
  const downloaded = await (await inspectSlot(content, receiver.store, receiver.local, slot)).download()
  expect(downloaded.campaign.profile.wins).toBe(17)
  expect(starterRibbons(downloaded.campaign.profile).get('dilan')).toEqual({ count: 2 })
  expect(downloaded.campaign.profile.history.map(record => record.seed)).toEqual(['receiver-local-history'])
})

it.each(['shared', 'other'])('keeps same-numbered departures across downloads from a %s profile', async seed => {
  const slot = await toyCloud(toyFixture().sdk, new AbortController().signal)
  const local = await device(slot.owner.account, 'toy', 'shared')
  const remote = await device(slot.owner.account, 'toy', seed)
  function launch(cp: Checkpoint, runSeed: string) {
    const start = { family: 'dilan', nature: 'Hardy', name: runSeed, skills: ['skill_paida'] }
    const profile = collect(content, cp.campaign.profile, { ...start, ivs: individualValueSpread(20) }, 'starter')
    return depart(content, { ...cp.campaign, profile }, runSeed, [start], {
      budget: 10,
      level: 20,
      stories: ['joseph'],
    })
  }
  function finish(c: ReturnType<typeof launch>) {
    return archiveJourney({ ...c, run: { ...c.run, phase: { kind: 'failed' } } })
  }
  const first = finish(launch(local.local, 'local-run'))
  const before = await commitCheckpoint(local.store, content, local.local, first)
  const other = await commitCheckpoint(remote.store, content, remote.local, launch(remote.local, 'remote-run'))
  await (await inspectSlot(content, remote.store, other, slot)).upload()
  const download = async (cp: Checkpoint) => (await inspectSlot(content, local.store, cp, slot)).download()
  const imported = await download(before)
  const active = restore(content, local.store.owner, imported, 'audit')
  expect(expeditionSlots(active).map(slot => slot.run.seed)).toEqual(['remote-run'])
  if (seed === 'shared') expect(active.campaign.run).toBeNull()
  const settled = finish(journey(selectExpedition(active, 0).campaign))
  expect(archiveJourney(settled)).toBe(settled)
  const result = await commitCheckpoint(local.store, content, imported, settled, null)
  const { history } = restore(content, local.store.owner, await local.store.read(), 'audit').campaign.profile
  expect(history.map(r => [r.serial, r.seed, r.team[0].name])).toEqual([
    [0, 'remote-run', 'remote-run'],
    [0, 'local-run', 'local-run'],
  ])
  const replay = await download(result)
  expect(() => restore(content, local.store.owner, replay, 'audit')).toThrow('Already archived expedition')
  expect(finish(journey(replay.campaign)).profile.history).toEqual(history)
})

it('keeps the committed Toy save readable when staging a replacement fails', async () => {
  const host = toyFixture()
  const slot = await toyCloud(host.sdk, new AbortController().signal)
  const previous = 'toy1.' + 'a'.repeat(3000)
  await slot.write(null, previous)
  const record = await slot.read()
  host.write.mockRejectedValueOnce(Error('staging failed'))
  await expect(slot.write(record, 'toy1.' + 'b'.repeat(3000))).rejects.toThrow('staging failed')
  expect(await slot.read()).toEqual(record)
})

it('keeps a Toy branch conflict when the remote generation has no ancestry proof', async () => {
  const host = toyFixture()
  const slot = await toyCloud(host.sdk, new AbortController().signal)
  const a = await device(slot.owner.account, 'toy', 'shared-seed')
  const b = await device(slot.owner.account, 'toy', 'shared-seed')
  const left = syncMetadata()
  const right = syncMetadata()
  const inspect = (d: typeof a, metadata: ReturnType<typeof syncMetadata>) =>
    inspectSync(content, d.store, d.local, slot, metadata)
  const addDiscovery = async (d: typeof a, id: string) => {
    const { profile } = d.local.campaign
    d.local = await commitCheckpoint(d.store, content, d.local, {
      ...d.local.campaign,
      profile: { ...profile, itemDiscoveries: [...(profile.itemDiscoveries ?? []), id] },
    })
  }

  a.local = await commitCheckpoint(a.store, content, a.local, { ...a.local.campaign, attempts: 1 })
  await (await inspect(a, left)).upload()
  b.local = await (await inspect(b, right)).download()
  await addDiscovery(a, 'aim.substitute-burn')
  await (await inspect(a, left)).upload()
  await addDiscovery(b, 'partner.survival')
  expect((await inspect(b, right)).decision).toBe('merge')

  const remote = await slot.read()
  await slot.write(remote, remote!.payload)
  expect((await inspect(b, right)).decision).toBe('conflict')
})

it.each([false, true])(
  'excludes a second Toy publisher while a manifest is in flight (existing save: %s)',
  async existing => {
    const host = toyFixture()
    const writer = await toyCloud(host.sdk, new AbortController().signal)
    const challenger = await toyCloud({ ...host.sdk }, new AbortController().signal)
    if (existing) await writer.write(null, 'toy1.original')
    const previous = await writer.read()
    const pending = Promise.withResolvers<void>()
    const resume = Promise.withResolvers<void>()
    let switches = 0
    host.write.mockImplementation(async items => {
      if (Object.values(items).some(value => value.includes('arcadia-expedition-cloud')) && ++switches === 1) {
        pending.resolve()
        await resume.promise
      }
      Object.assign(host.records, items)
    })
    const first = writer.write(previous, 'toy1.first')
    await pending.promise
    try {
      await expect(challenger.write(previous, 'toy1.second')).rejects.toThrow('另一台设备')
      expect(await challenger.read()).toEqual(previous)
    } finally {
      resume.resolve()
      await first
    }
    expect(switches).toBe(1)
    expect(await challenger.read()).toMatchObject({ payload: 'toy1.first' })
    expect(Object.keys(host.records).some(name => name.startsWith('ARCADIAEXPEDITION_WRITE_'))).toBe(false)
    await challenger.write(await challenger.read(), 'toy1.next')
    expect(await writer.read()).toMatchObject({ payload: 'toy1.next' })
  },
)

it('rechecks competing Toy claims after both devices started from the same cloud snapshot', async () => {
  const host = toyFixture()
  const first = await toyCloud(host.sdk, new AbortController().signal)
  const second = await toyCloud({ ...host.sdk }, new AbortController().signal)
  const staged = Promise.withResolvers<void>()
  let count = 0
  host.write.mockImplementation(async items => {
    if (Object.values(items).some(value => value.includes('arcadia-expedition-cloud'))) {
      Object.assign(host.records, items)
      return
    }
    if (++count === 2) staged.resolve()
    await staged.promise
    Object.assign(host.records, items)
  })
  const results = await Promise.allSettled([first.write(null, 'toy1.a'), second.write(null, 'toy1.b')])
  expect(results.filter(r => r.status === 'fulfilled').length).toBeLessThanOrEqual(1)
  expect(results.some(r => r.status === 'rejected' && r.reason.message.includes('另一台设备'))).toBe(true)
  expect(Object.keys(host.records).some(name => name.startsWith('ARCADIAEXPEDITION_WRITE_'))).toBe(false)
  await first.write(await first.read(), 'toy1.recovered')
  expect(await second.read()).toMatchObject({ payload: 'toy1.recovered' })
})

it.each([-1, 1])('times a stalled Toy writer locally despite a clock offset of %i day', async offset => {
  vi.useFakeTimers()
  try {
    const host = toyFixture()
    const signal = new AbortController().signal
    const generation = (Date.now() + offset * 86_400_000).toString(36).toUpperCase().padStart(9, '0') + 'CAFE0123'
    const claim = 'ARCADIAEXPEDITION_WRITE_' + generation
    const otherChunk = 'ARCADIAEXPEDITION_V2_' + generation + '_0'
    host.records[claim] = sha256Hex('')
    host.records[otherChunk] = 'staged'
    const slot = await toyCloud(host.sdk, signal)
    await expect(slot.write(null, 'toy1.test')).rejects.toThrow('另一台设备')
    await vi.advanceTimersByTimeAsync(59_999)
    await expect((await toyCloud(host.sdk, signal)).write(null, 'toy1.test')).rejects.toThrow('另一台设备')
    expect(host.remove).not.toHaveBeenCalled()
    expect(host.write).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    await (await toyCloud(host.sdk, signal)).write(null, 'toy1.retry')
    expect(host.records[claim]).toBeUndefined()
    expect(await slot.read()).toMatchObject({ payload: 'toy1.retry' })
  } finally {
    vi.useRealTimers()
  }
})

it('reclaims abandoned Toy shards after a full local grace period even if the other clock was ahead', async () => {
  vi.useFakeTimers()
  try {
    const host = toyFixture()
    for (let i = 0; i < 124; i++) host.records['OTHER_' + i] = 'reserved'
    const generation = (Date.now() + 86_400_000).toString(36).toUpperCase().padStart(9, '0') + 'CAFE0123'
    const shard = 'ARCADIAEXPEDITION_V2_' + generation + '_0'
    host.records['ARCADIAEXPEDITION_WRITE_' + generation] = sha256Hex('')
    host.records[shard] = 'unconfirmed'
    const slot = await toyCloud(host.sdk, new AbortController().signal)
    await expect(slot.write(null, 'toy1.next')).rejects.toThrow('另一台设备')
    await vi.advanceTimersByTimeAsync(60_000)
    await expect(slot.write(null, 'toy1.next')).rejects.toThrow('云存档空间不足')
    await vi.advanceTimersByTimeAsync(3_539_999)
    await expect(slot.write(null, 'toy1.next')).rejects.toThrow('云存档空间不足')
    expect(host.records[shard]).toBe('unconfirmed')
    await vi.advanceTimersByTimeAsync(1)
    await slot.write(null, 'toy1.next')
    expect(host.records[shard]).toBeUndefined()
    expect(await slot.read()).toMatchObject({ payload: 'toy1.next' })
    expect(Object.keys(host.records)).toHaveLength(126)
  } finally {
    vi.useRealTimers()
  }
})

it('does not reuse another Toy account’s observed timeout', async () => {
  vi.useFakeTimers()
  try {
    const host = toyFixture()
    const signal = new AbortController().signal
    host.records.ARCADIAEXPEDITION_WRITE_000000000CAFE0123 = sha256Hex('')
    await expect((await toyCloud(host.sdk, signal)).write(null, 'toy1.test')).rejects.toThrow('另一台设备')
    await vi.advanceTimersByTimeAsync(61_000)
    host.change()
    await expect((await toyCloud(host.sdk, signal)).write(null, 'toy1.test')).rejects.toThrow('另一台设备')
    expect(host.remove).not.toHaveBeenCalled()
  } finally {
    vi.useRealTimers()
  }
})

it('stops before publishing when the host loses just the Toy writer announcement', async () => {
  const host = toyFixture()
  const slot = await toyCloud(host.sdk, new AbortController().signal)
  host.write.mockImplementationOnce(async items => {
    for (const [name, value] of Object.entries(items))
      if (!name.startsWith('ARCADIAEXPEDITION_WRITE_')) host.records[name] = value
  })
  await expect(slot.write(null, 'toy1.test')).rejects.toThrow('本次上传已失效')
  expect(host.write).toHaveBeenCalledTimes(1)
  expect(host.records).toEqual({})
})

it('will not publish a suspended Toy write on resuming after the writer window', async () => {
  vi.useFakeTimers()
  try {
    const host = toyFixture()
    const slot = await toyCloud(host.sdk, new AbortController().signal)
    const pause = async () => {
      if (host.write.mock.calls.length) await vi.advanceTimersByTimeAsync(61_000)
    }
    await expect(slot.write(null, 'toy1.test', pause)).rejects.toThrow('本次上传已失效')
    expect(host.write).toHaveBeenCalledTimes(1)
    expect(host.records).toEqual({})
  } finally {
    vi.useRealTimers()
  }
})

it('keeps the 128-key Toy limit through publication, replacement and a quota retry', async () => {
  vi.useFakeTimers()
  try {
    const host = toyFixture()
    for (let i = 0; i < 124; i++) host.records['OTHER_' + i] = 'reserved'
    const slot = await toyCloud(host.sdk, new AbortController().signal)
    let peak = 0
    let rejected = false
    host.write.mockImplementation(async items => {
      if (!rejected && Object.values(items).some(value => value.includes('arcadia-expedition-cloud'))) {
        rejected = true
        throw { code: 307044 }
      }
      Object.assign(host.records, items)
      peak = Math.max(peak, Object.keys(host.records).length)
    })
    const upload = slot.write(null, 'toy1.first')
    await vi.advanceTimersByTimeAsync(1000)
    await upload
    expect(rejected).toBe(true)
    await slot.write(await slot.read(), 'toy1.next')
    expect(peak).toBe(128)
    expect(Object.keys(host.records)).toHaveLength(126)
    host.records.OTHER_EXTRA = 'reserved'
    await expect(slot.write(await slot.read(), 'toy1.excess')).rejects.toThrow('云存档空间不足')
    expect(await slot.read()).toMatchObject({ payload: 'toy1.next' })
  } finally {
    vi.useRealTimers()
  }
})

// Model a legacy writer, or an SDK snapshot that does not expose another
// device's announcement yet. Manifest and chunk visibility stay unchanged.
function hideOutstandingClaims(host: ReturnType<typeof toyFixture>) {
  const hidden = new Set(Object.keys(host.records).filter(name => name.startsWith('ARCADIAEXPEDITION_WRITE_')))
  host.read.mockImplementation(async () =>
    Object.fromEntries(Object.entries(host.records).filter(([key]) => !hidden.has(key))),
  )
}

it('detects a competing Toy upload that changes the manifest while this upload stages shards', async () => {
  const host = toyFixture()
  const slot = await toyCloud(host.sdk, new AbortController().signal)
  await slot.write(null, 'toy1.original')
  const previous = await slot.read()
  host.write.mockImplementationOnce(async items => {
    Object.assign(host.records, items)
    hideOutstandingClaims(host)
    await slot.write(previous, 'toy1.concurrent-winner')
  })

  await expect(slot.write(previous, 'toy1.concurrent-loser')).rejects.toThrow('云端存档已变化')
  expect(await slot.read()).toMatchObject({ revision: 2, payload: 'toy1.concurrent-winner' })
})

it('keeps the prior Toy save when the manifest switch fails after writing new shards', async () => {
  const host = toyFixture()
  const slot = await toyCloud(host.sdk, new AbortController().signal)
  await slot.write(null, 'toy1.' + 'a'.repeat(2600))
  const previous = await slot.read()
  host.write.mockImplementationOnce(async items => {
    Object.assign(host.records, items)
  })
  host.write.mockRejectedValueOnce(Error('manifest switch failed'))
  await expect(slot.write(previous, 'toy1.' + 'b'.repeat(3600))).rejects.toThrow('manifest switch failed')
  expect(await slot.read()).toEqual(previous)
})

it('recognizes a manifest write that committed before its acknowledgement was lost', async () => {
  const host = toyFixture()
  const slot = await toyCloud(host.sdk, new AbortController().signal)
  host.write.mockImplementationOnce(async items => {
    Object.assign(host.records, items)
  })
  host.write.mockImplementationOnce(async items => {
    Object.assign(host.records, items)
    throw Error('manifest acknowledgement lost')
  })
  await slot.write(null, 'toy1.' + 'c'.repeat(3200))
  expect((await slot.read())?.revision).toBe(1)
})

it('keeps staged shards when a manifest write outcome cannot be read back', async () => {
  const host = toyFixture()
  const slot = await toyCloud(host.sdk, new AbortController().signal)
  host.write.mockImplementationOnce(async items => {
    Object.assign(host.records, items)
  })
  host.write.mockImplementationOnce(async items => {
    Object.assign(host.records, items)
    host.read.mockRejectedValueOnce(Error('readback unavailable'))
    throw Error('manifest acknowledgement lost')
  })
  await expect(slot.write(null, 'toy1.' + 'd'.repeat(3200))).rejects.toThrow('manifest acknowledgement lost')
  expect((await slot.read())?.revision).toBe(1)
})

it('checks Toy key capacity before staging and leaves existing cloud entries untouched', async () => {
  const host = toyFixture()
  for (let index = 0; index < 128; index++) host.records[`OTHER_${index}`] = 'reserved'
  const slot = await toyCloud(host.sdk, new AbortController().signal)
  await expect(slot.write(null, 'toy1.payload')).rejects.toThrow(
    '云存档空间不足，当前云档未更改（现有 128 项，旧档 0 个分片，新档 1 个分片，替换峰值 131 项，后续更新预留 132 项，上限 128 项）',
  )
  expect(host.write).not.toHaveBeenCalled()
  expect(host.remove).not.toHaveBeenCalled()
  expect(Object.keys(host.records)).toHaveLength(128)
})

it('reserves enough Toy keys to stage a future save without deleting the current one', async () => {
  const host = toyFixture()
  const slot = await toyCloud(host.sdk, new AbortController().signal)
  await expect(slot.write(null, 'toy1.' + 'x'.repeat(900 * 64))).rejects.toThrow('云存档空间不足')
  expect(host.write).not.toHaveBeenCalled()
  expect(host.records).toEqual({})
})

it('removes the previous Toy generation only after the replacement is readable', async () => {
  const host = toyFixture()
  const slot = await toyCloud(host.sdk, new AbortController().signal)
  await slot.write(null, 'toy1.' + 'a'.repeat(2400))
  const firstKeys = Object.keys(host.records).filter(name => name.startsWith('ARCADIAEXPEDITION_V2_'))
  expect(firstKeys.length).toBeGreaterThan(1)
  await slot.write(await slot.read(), 'toy1.' + 'b'.repeat(3400))
  expect((await slot.read())?.revision).toBe(2)
  expect(firstKeys.some(name => Object.hasOwn(host.records, name))).toBe(false)
})

it('rejects a Toy cloud generation whose shard contents fail integrity verification', async () => {
  const host = toyFixture()
  const slot = await toyCloud(host.sdk, new AbortController().signal)
  await slot.write(null, 'toy1.' + 'x'.repeat(3000))
  const chunkKey = Object.keys(host.records).find(name => name.startsWith('ARCADIAEXPEDITION_V2_'))!
  host.records[chunkKey] = 'corrupt'
  await expect(slot.read()).rejects.toThrow('校验失败')
})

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
  expect(host.write).toHaveBeenCalledTimes(2)
})

it('shows the Toy host write rejection message and code', async () => {
  const host = toyFixture()
  host.write.mockRejectedValueOnce({ type: 'http_error', code: 40301, message: '云存储写入权限不足' })
  const slot = await toyCloud(host.sdk, new AbortController().signal)
  await expect(slot.write(null, 'payload')).rejects.toThrow('Toy 云存储写入失败 (40301)：云存储写入权限不足')
  expect(host.write).toHaveBeenCalledTimes(1)
})

it('shows the Toy per-value size rejection when a host still rejects a bounded shard', async () => {
  const host = toyFixture()
  host.write.mockRejectedValueOnce({ type: 'http_error', code: 307035, message: '存储数据值超过大小限制' })
  const slot = await toyCloud(host.sdk, new AbortController().signal)
  await expect(slot.write(null, 'toy1.payload')).rejects.toThrow('Toy 云存储写入失败 (307035)：存储数据值超过大小限制')
})

it('checks Toy identity on completion and does not retry uncertain or mismatched writes', async () => {
  const host = toyFixture()
  const slot = await toyCloud(host.sdk, new AbortController().signal)
  host.write.mockRejectedValueOnce(Error('timeout'))
  await expect(slot.write(null, 'payload')).rejects.toThrow('timeout')
  host.write.mockImplementationOnce(async () => {})
  await expect(slot.write(null, 'payload')).rejects.toThrow('分片写入校验失败')
  host.write.mockImplementationOnce(async items => {
    Object.assign(host.records, items)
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
  const current = await slot.read()
  await slot.write(current, 'different')
  await expect(observed.upload()).rejects.toThrow('云端存档已变化')
  await expect(observed.download()).rejects.toThrow('云端存档已变化')
  expect(await b.store.read()).toEqual(b.local)
  expect(host.write).toHaveBeenCalledTimes(4)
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
    removeItem: (key: string) => {
      data.delete(key)
    },
  }
}

function releasedCheckpoint(local: Checkpoint) {
  const starter = { family: 'dilan', name: '迪兰', nature: 'Hardy', skills: ['skill_paida'] }
  const profile = collect(content, local.campaign.profile, { ...starter, ivs: individualValueSpread(20) }, 'starter')
  const run = depart(content, { ...local.campaign, profile }, 'trip', [starter], {
    budget: 10,
    level: 20,
    stories: ['joseph'],
  })
  const { modifiers: _modifiers, ...position } = run.run
  return {
    ...local,
    revision: 'released',
    campaign: { ...run, run: { ...position, relics: { battery: 1 }, nextRage: 30, tailwind: true } },
  }
}

it.each(['toy', 'lamp'] as const)(
  'imports the same released effects from a file and %s cloud without re-uploading',
  async platform => {
    const { store, local } = await device('migrating', platform)
    const raw = JSON.stringify(releasedCheckpoint(local))
    const file = parseSaveFile(content, raw)
    const payload = platform + '1.' + gzipSync(raw).toString('base64')
    const slot = {
      owner: store.owner,
      check() {},
      read: async () => ({ revision: 1, updatedAt: 1, payload }),
      write: vi.fn(),
    }
    const metadata = syncMetadata()
    const preview = await inspectSync(content, store, local, slot, metadata)
    expect(preview.losses).toEqual([])
    expect(preview.remote).toEqual(file.save)
    expect(preview.decision).toBe('download')
    expect(await store.read()).toEqual(local)
    const loaded = await preview.download()
    expect(loaded.campaign.run?.modifiers).toEqual({ relics: { battery: 1 }, rally: true, tailwind: true })
    expect((await inspectSync(content, store, loaded, slot, metadata)).decision).toBe('idle')
    expect(slot.write).not.toHaveBeenCalled()
  },
)

it.each(['toy', 'lamp'] as const)(
  'accepts one-sided %s progress across modifier migration only with a matching pre-upgrade baseline',
  async platform => {
    const { store, local } = await device('migrating', platform)
    const old = releasedCheckpoint(local)
    const campaign = platform === 'lamp' ? old.campaign : { ...old.campaign, run: null }
    const parked = platform === 'toy' ? [{ run: old.campaign.run }] : undefined
    const shared = { ...old, sequence: 0, campaign, parked }
    const { team, starters, relics } = old.campaign.run
    const history = [
      { serial: 0, seed: 'earlier', story: 'joseph', path: [], wins: 0, cleared: false, team, starters, relics },
    ]
    const before = { ...shared, sequence: 1, campaign: { ...campaign, profile: { ...campaign.profile, history } } }
    const { owner } = store
    const original = readCheckpoint(content, owner, before).save
    // Seed the original serialized shape without passing it through today's writer.
    expect(await store.compareAndSet(local.sequence, JSON.parse(JSON.stringify(before)))).toBe(true)
    const read = vi.spyOn(store, 'read')
    const commit = vi.spyOn(store, 'compareAndSet')
    const encode = (value: unknown) => platform + '1.' + gzipSync(JSON.stringify(value)).toString('base64')
    const fingerprint = sha256Hex(encode(shared))
    const base = {
      account: owner.account,
      seed: campaign.profile.seed,
      sequence: before.sequence,
      revision: 1,
      fingerprint,
      progress: sha256Hex(JSON.stringify([campaign, parked])),
    }
    const metadata = syncMetadata()
    const key = ['arcadia', 'expedition', 'sync', platform, sha256Hex(owner.account)].join('.')
    metadata.setItem(key, JSON.stringify(base))
    const remote = { ...shared, campaign: { ...campaign, attempts: 2 } }
    const record = { revision: 2, updatedAt: 2, payload: encode(remote), ancestors: [fingerprint] }
    const slot = {
      owner,
      verifyLineage: platform === 'toy',
      check() {},
      read: async () => record,
      write: vi.fn(),
    }
    const inspect = (save = original) => inspectSync(content, store, save, slot, metadata)
    read.mockRejectedValueOnce(Error('IndexedDB unavailable'))
    expect((await inspect()).decision).toBe('conflict')
    read.mockResolvedValueOnce({ ...before, campaign: null })
    expect((await inspect()).decision).toBe('conflict')
    const lossy = { ...before, campaign: { ...campaign, profile: { ...campaign.profile, history: [{}] } } }
    expect(readCheckpoint(content, owner, lossy).losses).toEqual(['history'])
    read.mockResolvedValueOnce(lossy)
    expect((await inspect()).decision).toBe('conflict')
    const edited = { ...before, campaign: { ...campaign, attempts: 3 } }
    read.mockResolvedValueOnce(edited)
    expect((await inspect(readCheckpoint(content, owner, edited).save)).decision).toBe('conflict')
    expect((await inspect(readCheckpoint(content, owner, edited).save)).decision).toBe('conflict')
    metadata.setItem(key, JSON.stringify({ ...base, progress: undefined }))
    expect((await inspect()).decision).toBe('conflict')
    metadata.setItem(key, JSON.stringify(base))
    if (platform === 'toy') {
      record.ancestors = []
      expect((await inspect()).decision).toBe('conflict')
      record.ancestors = [fingerprint]
    }
    expect(commit).not.toHaveBeenCalled()
    expect(await store.readSync()).toBeNull()
    const next = await inspect()
    expect(next.decision).toBe('download')
    const downloaded = await next.download()
    expect(downloaded.campaign.attempts).toBe(2)
    expect(downloaded.campaign.profile.history).toEqual(history)
    expect(JSON.parse((await store.readSync())!)).toMatchObject({
      version: 2,
      base: { account: owner.account, revision: 2, payload: record.payload },
    })
    expect((await inspect(downloaded)).decision).toBe('idle')
    expect(slot.write).not.toHaveBeenCalled()
  },
)

it('migrates a verified Toy ancestor once and keeps both offline branches when the old progress digest is absent', async () => {
  const { store, local } = await device('migrating')
  const owner = store.owner
  const key = ['arcadia', 'expedition', 'sync', 'toy', sha256Hex(owner.account)].join('.')
  const legacy = syncMetadata()
  const encode = (value: Checkpoint) => 'toy1.' + gzipSync(JSON.stringify(value)).toString('base64')
  const ancestor = encode(local)
  const fingerprint = sha256Hex(ancestor)
  const old = {
    account: owner.account,
    seed: local.campaign.profile.seed,
    sequence: local.sequence,
    revision: 1,
    fingerprint,
  }
  legacy.setItem(key, JSON.stringify(old))
  const discover = (id: string) => ({
    ...local.campaign,
    profile: { ...local.campaign.profile, itemDiscoveries: [id] },
  })
  const current = await commitCheckpoint(store, content, local, discover('here'))
  const payload = encode({ ...local, campaign: discover('away') })
  const slot = {
    owner,
    verifyLineage: true,
    check() {},
    read: async () => ({ revision: 2, payload, updatedAt: 1, ancestors: [fingerprint] }),
    write: vi.fn(),
  }
  const inspect = (save: Checkpoint) => inspectSync(content, store, save, slot, legacy)
  legacy.setItem(key + '.ancestor', 'corrupt')
  expect((await inspect(current)).decision).toBe('conflict')
  expect(await store.readSync()).toBeNull()
  legacy.setItem(key + '.ancestor', ancestor)
  const next = await inspect(current)
  expect(next.decision).toBe('merge')
  const merged = await next.merge()
  expect(merged.campaign.profile.itemDiscoveries).toEqual(['here', 'away'])
  expect(JSON.parse((await store.readSync())!)).toMatchObject({ version: 2, base: { payload, revision: 2 } })
  expect(legacy.getItem(key + '.ancestor')).toBeNull()
  expect(JSON.parse(legacy.getItem(key)!)).toMatchObject({ rollback: true })
  expect((await inspect(merged)).decision).toBe('upload')
  expect(slot.write).not.toHaveBeenCalled()
})

it('protects the confirmed local Toy branch if a delayed manifest replaces it after readback', async () => {
  const host = toyFixture()
  const slot = await toyCloud(host.sdk, new AbortController().signal)
  const a = await device(slot.owner.account, 'toy', 'left')
  const b = await device(slot.owner.account, 'toy', 'right')
  const left = syncMetadata()
  const right = syncMetadata()
  const paused = Promise.withResolvers<void>()
  const resume = Promise.withResolvers<void>()
  let hold = true
  host.write.mockImplementation(async data => {
    if (hold && Object.values(data).some(value => value.includes('arcadia-expedition-cloud'))) {
      hold = false
      paused.resolve()
      await resume.promise
    }
    Object.assign(host.records, data)
  })
  for (const d of [a, b]) {
    d.local = await commitCheckpoint(d.store, content, d.local, { ...d.local.campaign, attempts: 1 })
  }
  const inspectLeft = () => inspectSync(content, a.store, a.local, slot, left)
  const first = await inspectLeft()
  const second = await inspectSync(content, b.store, b.local, slot, right)
  expect([first.decision, second.decision]).toEqual(['upload', 'upload'])
  const delayed = second.upload()
  await paused.promise
  hideOutstandingClaims(host)
  try {
    await first.upload()
    await checkToyRestore(a.store, async () => slot, left)
  } finally {
    resume.resolve()
    await delayed
  }
  await expect(checkToyRestore(a.store, async () => slot, left)).rejects.toThrow('云端存档已变化')
  const current = await inspectLeft()
  expect(current.decision).toBe('conflict')
  expect(current.revision).toBe(1)
  expect(current.remote?.campaign.profile.seed).toBe('right')
  expect(await a.store.read()).toEqual(a.local)
})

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
  const rollback = d.local
  await (await inspect()).upload()
  await play(2)
  await expect((await inspect()).upload()).rejects.toThrow('readback timeout')
  const retry = await inspect()
  expect(retry.decision).toBe('equal')
  await retry.link()
  expect((await inspect()).decision).toBe('idle')
  expect(writes).toBe(2)
  d.local = await restoreLocal(d.store, content, d.local, rollback, 'rollback', async () => slot)
  expect(JSON.parse((await d.store.readSync())!)).toMatchObject({ rollback: true })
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

it('publishes a merged Toy save even when the local branch already contains all remote progress', async () => {
  const host = toyFixture()
  const slot = await toyCloud(host.sdk, new AbortController().signal)
  const a = await device(slot.owner.account)
  const b = await device(slot.owner.account)
  const left = syncMetadata()
  const right = syncMetadata()
  const inspect = (d: typeof a) => inspectSync(content, d.store, d.local, slot, d === a ? left : right)
  await (await inspect(a)).upload()
  b.local = await (await inspect(b)).download()
  for (const d of [a, b]) {
    d.local = await commitCheckpoint(d.store, content, d.local, {
      ...d.local.campaign,
      profile: { ...d.local.campaign.profile, playMs: d === a ? 100 : 200 },
    })
  }
  await (await inspect(a)).upload()
  b.local = await (await inspect(b)).merge()
  expect(b.local.campaign.profile.playMs).toBe(200)
  const next = await inspect(b)
  expect(next.decision).toBe('upload')
  await next.upload()
  expect((await inspect(a)).remote?.campaign.profile.playMs).toBe(200)
  expect((await inspect(b)).decision).toBe('idle')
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
  const healthy = (await b.store.readSync())!
  const damaged = JSON.parse(healthy)
  damaged.base.payload = 'corrupt'
  const corrupted = JSON.stringify(damaged)
  expect(await b.store.compareAndSetSync(b.local.sequence, healthy, corrupted)).toBe(true)
  expect((await inspect(b)).decision).toBe('conflict')
  expect(await b.store.readSync()).toBe(corrupted)
  expect(await b.store.compareAndSetSync(b.local.sequence, corrupted, healthy)).toBe(true)
  const retry = await inspect(b)
  expect(retry.decision).toBe('merge')
  b.local = await retry.merge()
  expect(b.local.campaign.profile.itemDiscoveries).toEqual(['common', 'right', 'left', 'later'])
  expect(host.write).toHaveBeenCalledTimes(6)
  expect((await inspect(b)).decision).toBe('upload')
  host.write.mockRejectedValueOnce(Error('offline'))
  await expect((await inspect(b)).upload()).rejects.toThrow('offline')
  expect(await b.store.read()).toEqual(b.local)
  await (await inspect(b)).upload()
  expect((await inspect(b)).decision).toBe('idle')
  expect((await inspect(a)).remote?.campaign).toEqual(b.local.campaign)
})
