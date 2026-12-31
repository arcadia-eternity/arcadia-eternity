// @vitest-environment node
import { gzipSync } from 'node:zlib'
import { sha256Hex } from '@arcadia-eternity/const'
import {
  commitCheckpoint,
  depart,
  expeditionSlots,
  newProfile,
  readCheckpoint,
  selectExpedition,
  standardCampaign,
  type Checkpoint,
} from '@arcadia-eternity/expedition'
import { describe, expect, it, vi } from 'vitest'
import { content } from '../../../../../expedition/test/base'
import { testDevice } from '../../../../../expedition/test/localStore'
import { checkRecord, decode, type CloudRecord, type CloudSlot } from '../cloud'
import { checkToyRestore, inspectSync } from '../cloudSync'

describe.each(['lamp', 'toy'] as const)('%s cloud sync', platform => {
  const owner = { platform, account: 'account' }
  const device = { platform, account: platform === 'toy' ? owner.account : 'local-profile' }
  const encode = (record: unknown) => platform + '1.' + gzipSync(JSON.stringify(record)).toString('base64')
  async function setup(withRuns = false) {
    let remote: CloudRecord | null = null
    let lost = false
    const write = vi.fn<CloudSlot['write']>(async (previous, payload, guard, extend) => {
      await guard?.()
      checkRecord(previous, remote)
      remote = {
        payload,
        revision: (previous?.revision ?? 0) + 1,
        updatedAt: 1,
        ancestors:
          extend && previous && platform === 'toy'
            ? [sha256Hex(previous.payload), ...(previous.ancestors ?? [])].slice(0, 16)
            : undefined,
      }
      if (lost) {
        lost = false
        throw Error('lost response')
      }
    })
    const slot: CloudSlot = { owner, verifyLineage: platform === 'toy', read: async () => remote, write, check() {} }
    async function create() {
      const open = testDevice(device)
      const storage = new Map<string, string>()
      const legacy = {
        getItem: (k: string) => storage.get(k) ?? null,
        setItem: (k: string, v: string) => {
          storage.set(k, v)
        },
        removeItem: (k: string) => {
          storage.delete(k)
        },
      }
      let current = await commitCheckpoint(open(), content, null, {
        profile: newProfile('seed'),
        run: null,
        attempts: 0,
      })
      return {
        open,
        legacy,
        storage,
        local: () => current,
        async save(next: Pick<Checkpoint, 'campaign' | 'parked'>) {
          current = await commitCheckpoint(open(), content, current, next.campaign, next.parked ?? null)
        },
        inspect: (save = current) => inspectSync(content, open(), save, slot, legacy),
        async play(edit: (next: Checkpoint['campaign']['profile']) => void) {
          const campaign = structuredClone(current.campaign)
          edit(campaign.profile)
          current = await commitCheckpoint(open(), content, current, campaign)
        },
        async receive(merge = false) {
          const preview = await this.inspect()
          expect(preview.decision).toBe(merge ? 'merge' : 'download')
          current = merge ? await preview.merge() : await preview.download()
        },
      }
    }
    const a = await create()
    await a.play(p => {
      p.tickets.gold = 1
    })
    if (withRuns) {
      const rules = { budget: 10, level: 20, stories: ['joseph'] }
      const team = [{ family: 'dilan', name: '迪兰', nature: 'Hardy', skills: ['skill_paida'] }]
      const one = depart(content, standardCampaign(content, 'seed'), 'one', team, rules)
      const two = depart(content, { ...one, run: null }, 'two', team, rules)
      await a.save({ campaign: two, parked: [{ run: one.run }] })
    }
    await (await a.inspect()).upload()
    const b = await create()
    await b.receive()
    return {
      a,
      b,
      create,
      slot,
      write,
      lose: () => {
        lost = true
      },
      record: () => remote!,
      replace: (value: CloudRecord) => {
        remote = value
      },
    }
  }

  it('preserves independent runs and each device’s selection through merge, upload and download', async () => {
    const { a, b } = await setup(true)
    const coins = expeditionSlots(a.local()).map(s => s.run.coins)
    for (const [serial, d] of [a, b].entries()) {
      const selected = selectExpedition(structuredClone(d.local()), serial)
      selected.campaign.run!.coins += serial + 1
      await d.save(selected)
    }
    await (await a.inspect()).upload()
    await b.receive(true)
    expect(b.local().campaign.run!.seed).toBe('two')
    const publish = await b.inspect()
    expect(publish.decision).toBe('upload')
    await publish.upload()
    await a.receive()
    expect(a.local().campaign.run!.seed).toBe('one')
    for (const d of [a, b]) {
      expect(expeditionSlots(d.local()).map(s => s.run.coins)).toEqual([coins[0] + 1, coins[1] + 2])
      expect((await d.inspect()).decision).toBe('idle')
    }
  })

  it.each(['edit', 'delete'])('stops a same-run %s against another device’s purchase', async kind => {
    const { a, b, write } = await setup(true)
    const left = structuredClone(a.local())
    left.campaign.run!.coins--
    await a.save(left)
    const right = structuredClone(b.local())
    if (kind === 'delete') right.campaign.run = null
    else right.campaign.run!.coins++
    await b.save(right)
    await (await a.inspect()).upload()
    expect((await b.inspect()).decision).toBe('conflict')
    expect(write).toHaveBeenCalledTimes(2)
    expect(await b.open().read()).toEqual(b.local())
  })

  it('keeps the confirmed cloud parent until a merged local save has actually been published', async () => {
    const { a, b, record, write } = await setup()
    await a.play(p => {
      p.itemDiscoveries = ['one']
    })
    await b.play(p => {
      p.itemDiscoveries = ['two']
    })
    await (await a.inspect()).upload()
    const prior = record()
    b.storage.clear()
    await b.receive(true)
    expect(record()).toBe(prior)
    expect(b.local().campaign.profile.itemDiscoveries).toEqual(['two', 'one'])
    const retry = await b.inspect()
    expect(retry.decision).toBe('upload')
    await retry.upload()
    await a.receive()
    for (const d of [a, b, a, b]) expect((await d.inspect()).decision).toBe('idle')
    expect(write).toHaveBeenCalledTimes(3)
  })

  it('recovers an exact lost acknowledgement after another offline expense without resending the first one', async () => {
    const { a, lose, write, record } = await setup()
    await a.play(p => {
      p.tickets.gold--
      p.serial++
    })
    lose()
    await expect((await a.inspect()).upload()).rejects.toThrow('lost response')
    await a.play(p => {
      p.serial++
    })
    const retry = await a.inspect()
    expect(retry.decision).toBe('upload')
    await retry.upload()
    expect((await a.inspect()).decision).toBe('idle')
    expect(write).toHaveBeenCalledTimes(3)
    expect((await decode(content, owner, record().payload)).save.campaign.profile.serial).toBe(2)
  })

  it('blocks competing spends even when the same ticket disappeared from both balances', async () => {
    const { a, b, write } = await setup()
    for (const d of [a, b])
      await d.play(p => {
        p.tickets.gold--
        p.itemDiscoveries = [d === a ? 'left' : 'right']
      })
    await (await a.inspect()).upload()
    expect((await b.inspect()).decision).toBe('conflict')
    expect(write).toHaveBeenCalledTimes(2)
  })

  it('links identical offline edits and refuses a stale link after another tab changes the local save', async () => {
    const { a, b, write } = await setup()
    for (const d of [a, b])
      await d.play(p => {
        p.tickets.gold--
      })
    await (await a.inspect()).upload()
    const stale = await b.inspect()
    expect(stale.decision).toBe('equal')
    await b.play(p => {
      p.playMs = 0
    })
    await expect(stale.link()).rejects.toThrow()
    await (await b.inspect()).link()
    expect((await b.inspect()).decision).toBe('idle')
    expect(write).toHaveBeenCalledTimes(2)
  })

  it('never overwrites a broken local record, a damaged base, or a lossy remote automatically', async () => {
    const { a, b, record, replace, write } = await setup()
    const local = b.local()
    const store = b.open()
    const broken = { ...local, revision: 'old', parked: [{ run: {} }] }
    vi.spyOn(store, 'read').mockResolvedValueOnce(broken).mockResolvedValueOnce({ campaign: null })
    for (let i = 0; i < 2; i++)
      expect(
        (await inspectSync(content, store, local, { owner, check() {}, read: async () => record(), write }, b.legacy))
          .decision,
      ).toBe('conflict')
    const original = await store.readSync()
    expect(original).toContain(record().payload)
    expect(await store.compareAndSetSync(local.sequence, original, original!.replace(record().payload, 'broken'))).toBe(
      true,
    )
    expect((await b.inspect()).decision).toBe('conflict')
    replace({
      ...record(),
      payload: encode({ ...broken, owner }),
      revision: 2,
      ancestors: [sha256Hex(record().payload)],
    })
    expect((await a.inspect()).decision).toBe('conflict')
    replace({ ...record(), payload: 'broken' })
    await expect(a.inspect()).rejects.toThrow()
    expect(write).toHaveBeenCalledTimes(1)
    expect(await store.read()).toEqual(local)
  })

  it('refuses to infer an ancestor from the local sequence when a legacy record cannot be verified', async () => {
    const { a, create, record } = await setup()
    const c = await create()
    await c.play(p => {
      p.tickets.gold = 1
    })
    const key = ['arcadia', 'expedition', 'sync', platform, sha256Hex(device.account)].join('.')
    const old = {
      account: owner.account,
      seed: 'seed',
      sequence: 1,
      revision: 1,
      fingerprint: sha256Hex(record().payload),
    }
    c.legacy.setItem(key, JSON.stringify(old))
    const link = await c.inspect()
    expect(link.decision).toBe('equal')
    await link.link()
    expect(await c.open().readSync()).toContain(record().payload)
    const d = await create()
    await d.play(p => {
      p.tickets.gold = 2
    })
    d.legacy.setItem(key, JSON.stringify(old))
    await a.play(p => {
      p.tickets.gold--
    })
    await (await a.inspect()).upload()
    expect((await d.inspect()).decision).toBe('conflict')
    expect((await c.inspect()).decision).toBe('download')
  })

  it('honors a rollback performed in a 7.15.4 tab after installing the new binding', async () => {
    const { a, write } = await setup()
    const key = ['arcadia', 'expedition', 'sync', platform, sha256Hex(device.account)].join('.')
    const before = await a.inspect()
    a.legacy.setItem(key, JSON.stringify({ rollback: true, id: 'old-tab' }))
    await expect(before.upload()).rejects.toThrow()
    await a.play(p => {
      p.tickets.gold = 0
    })
    const restored = await a.inspect()
    expect(restored.decision).toBe('conflict')
    expect(write).toHaveBeenCalledTimes(1)
    await restored.upload()
    expect((await a.inspect()).decision).toBe('idle')
  })

  it('will not download a same-seed rewind over a confirmed reward even at a higher revision', async () => {
    const { a, b, record, replace } = await setup()
    const initial = record()
    await a.play(p => {
      p.defeated = ['trainer-egg/dilan']
    })
    await (await a.inspect()).upload()
    await b.receive()
    replace({ ...initial, revision: 3, ancestors: [sha256Hex(record().payload)] })
    expect((await b.inspect()).decision).toBe('conflict')
  })

  it('keeps the user-selected local branch if an explicit override fails', async () => {
    const { a, b, write, slot } = await setup()
    await a.play(p => {
      p.tickets.plus++
    })
    await (await a.inspect()).upload()
    const preview = await b.inspect()
    expect(preview.decision).toBe('download')
    write.mockRejectedValueOnce(Error('offline'))
    await expect(preview.upload()).rejects.toThrow('offline')
    expect((await b.inspect()).decision).toBe('conflict')
    if (platform === 'toy') {
      await expect(checkToyRestore(b.open(), async () => slot, b.legacy)).rejects.toThrow('云端存档已变化')
    }
    await (await b.inspect()).upload()
    expect((await b.inspect()).decision).toBe('idle')
  })

  it('protects a manual override even if checking the account fails before publication', async () => {
    const { a, b, slot, write } = await setup()
    await a.play(p => {
      p.tickets.plus++
    })
    await (await a.inspect()).upload()
    const preview = await b.inspect()
    expect(preview.decision).toBe('download')
    vi.spyOn(slot, 'check').mockRejectedValueOnce(Error('account timeout'))
    await expect(preview.upload()).rejects.toThrow('account timeout')
    expect(write).toHaveBeenCalledTimes(2)
    expect((await b.inspect()).decision).toBe('conflict')
  })

  it.each(['gzip', 'progress'])(
    'allows explicit repair of damaged %s only against the inspected cloud version',
    async damage => {
      const { a, write, replace, record } = await setup()
      const broken = structuredClone(a.local())
      broken.campaign.profile.tickets.regular = -1
      const payload = damage === 'gzip' ? platform + '1.AAAA' : encode({ ...broken, owner })
      replace({ ...record(), payload })
      const bad = await a.inspect()
      expect(bad).toMatchObject({ decision: 'conflict', unreadable: true, remote: null, revision: 1 })
      await expect(bad.download()).rejects.toThrow()
      expect(write).toHaveBeenCalledTimes(1)
      expect(await a.open().read()).toEqual(a.local())
      replace({ ...record(), revision: 2 })
      await expect(bad.upload()).rejects.toThrow('云端存档已变化')
      await (await a.inspect()).upload()
      expect((await a.inspect()).decision).toBe('idle')
    },
  )

  it('does not offer repair for damaged progress with an incompatible or foreign header', async () => {
    const { a, write, replace, record } = await setup()
    const broken = { ...a.local(), owner, campaign: null }
    for (const header of [
      { owner: { ...owner, account: 'someone-else' } },
      { owner: { ...owner, platform: platform === 'lamp' ? 'toy' : 'lamp' } },
      { format: 'unknown' },
      { version: 2 },
      { revision: 'unknown-content' },
    ]) {
      replace({ ...record(), payload: encode({ ...broken, ...header }) })
      await expect(a.inspect()).rejects.toThrow()
    }
    expect(write).toHaveBeenCalledTimes(1)
  })

  it('rejects a valid but lossy baseline before inferring one-sided changes', async () => {
    const { a, record, replace } = await setup()
    const store = a.open()
    const raw = await store.readSync()
    const state = JSON.parse(raw!)
    const broken = encode({ ...a.local(), owner, revision: '7.15.4', parked: [{ run: {} }] })
    state.base.payload = broken
    state.base.fingerprint = sha256Hex(broken)
    expect(await store.compareAndSetSync(a.local().sequence, raw, JSON.stringify(state))).toBe(true)
    replace({ ...record(), revision: 2, ancestors: [state.base.fingerprint] })
    expect((await a.inspect()).decision).toBe('conflict')
  })

  it('repairs a corrupt binding only through explicit confirmation', async () => {
    const { a, write } = await setup()
    const store = a.open()
    expect(await store.compareAndSetSync(a.local().sequence, await store.readSync(), '')).toBe(true)
    const preview = await a.inspect()
    expect(preview.decision).toBe('conflict')
    await expect(preview.link()).rejects.toThrow()
    await preview.upload()
    expect((await a.inspect()).decision).toBe('idle')
    expect(write).toHaveBeenCalledTimes(2)
  })

  it('keeps an in-flight acknowledgement from overwriting a newer tab’s pause', async () => {
    const { a, write } = await setup()
    await a.play(p => {
      p.tickets.plus++
    })
    const paused = JSON.stringify({ version: 2, rollback: true })
    const store = a.open()
    write.mockImplementationOnce(async () => {
      expect(await store.compareAndSetSync(a.local().sequence, await store.readSync(), paused)).toBe(true)
    })
    await expect((await a.inspect()).upload()).rejects.toThrow('同步设置已变化')
    expect(await store.readSync()).toBe(paused)
    expect((await a.inspect()).decision).toBe('conflict')
  })

  it('migrates all three old payloads using current gameplay rules before comparing', async () => {
    const { a, record, replace } = await setup()
    const source = a.local()
    const store = a.open()
    const value = { ...source, owner, revision: 'before', sequence: 0 }
    const previous = encode(value)
    const saved = await store.readSync()
    expect(saved).toContain(record().payload)
    const snapshot = saved!
      .replace(record().payload, previous)
      .replace(sha256Hex(record().payload), sha256Hex(previous))
    expect(await store.compareAndSetSync(source.sequence, saved, snapshot)).toBe(true)
    const upgraded = readCheckpoint(content, device, { ...source, revision: 'old' }).save
    upgraded.campaign.profile.playMs = 0
    replace({
      revision: 2,
      updatedAt: 1,
      payload: encode({ ...value, campaign: { ...value.campaign, attempts: 1 } }),
      ancestors: [sha256Hex(previous)],
    })
    expect((await a.inspect(upgraded)).decision).toBe('download')
  })
})
