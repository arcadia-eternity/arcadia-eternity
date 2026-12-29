import { describe, it, expect } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'
import { mkdtemp, rm, readFile, writeFile, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  MAX_BACKUP_BYTES,
  ProfileRepository,
  defaultData,
  parseBackup,
  rawProfileBytes,
  validateProfileRevision,
} from '../src/index'
import { BrowserProfileStorage } from '../src/browser'
import { FileProfileStorage } from '../src/node'

for (const kind of ['browser', 'file'])
  describe(kind, () => {
    async function fixture() {
      const dir = await mkdtemp(join(tmpdir(), 'arcadia-profile-'))
      const storage = kind === 'browser' ? new BrowserProfileStorage(new IDBFactory()) : new FileProfileStorage(dir)
      return {
        storage,
        repository: new ProfileRepository(storage),
        clean: () => rm(dir, { recursive: true, force: true }),
      }
    }
    it('restores exactly, retains a recovery point, and does not duplicate a repeated import', async () => {
      const f = await fixture()
      try {
        const a = await f.repository.create({ name: '甲' }),
          b = defaultData('乙')
        b.settings.musicVolume = 13
        const backup = await f.repository.exportBackup(b)
        const preview = await f.repository.inspectImport(JSON.stringify(backup))
        preview.data.profile.name = '修改预览不能修改计划'
        const result = await f.repository.commitImport({ ...preview, decision: 'restore' })
        expect(result.data).toEqual(b)
        const reopened = new ProfileRepository(f.storage)
        expect((await reopened.open())?.recovery?.data).toEqual(a.data)
        const again = await reopened.inspectImport(JSON.stringify({ ...backup, exportedAt: new Date().toISOString() }))
        expect((await reopened.commitImport({ ...again, decision: 'restore' })).revision).toBe(result.revision)
        expect((await reopened.recover({ expectedRevision: result.revision })).data).toEqual(a.data)
      } finally {
        await f.clean()
      }
    })
    it('rejects stale previews without replacing valid data', async () => {
      const f = await fixture()
      try {
        const a = await f.repository.create()
        const p = await f.repository.inspectImport(JSON.stringify(await f.repository.exportBackup(defaultData())))
        a.data.profile.name = 'Newer'
        await f.repository.update({ expectedRevision: a.revision, data: a.data })
        await expect(f.repository.commitImport({ ...p, decision: 'restore' })).rejects.toMatchObject({
          code: 'REVISION_CONFLICT',
        })
        expect((await f.repository.open())?.current.data.profile.name).toBe('Newer')
      } finally {
        await f.clean()
      }
    })
    it('rejects edits, old clients and previews from before a same-UID repair', async () => {
      const f = await fixture()
      try {
        const before = await f.repository.create({ name: '旧资料' })
        const replacement = structuredClone(before.data)
        replacement.profile.name = '修复后'
        const bytes = await f.repository.exportBackupBytes(replacement)
        const plan = await f.repository.inspectImport(await f.repository.exportBackupBytes())
        const broken = structuredClone(before)
        broken.data.library.currentTeamIndex = 3
        await f.storage.commit(before.revision, { version: 2, current: broken, recovery: null })
        const corrupt = (await f.repository.rawData())!
        const repair = () => new ProfileRepository(f.storage).repair(bytes, corrupt)
        const repairs = await Promise.allSettled([repair(), repair()])
        expect(repairs.filter(result => result.status === 'fulfilled')).toHaveLength(1)
        const repaired = (await f.repository.open())!.current
        expect(repaired.data).toEqual(replacement)
        expect(repaired.revision).not.toBe(before.revision)
        validateProfileRevision({ corrupt }, repaired.revision)
        expect(() => validateProfileRevision({ corrupt }, before.revision)).toThrow('REVISION_CONFLICT')
        await expect(f.repository.commitImport({ ...plan, decision: 'restore' })).rejects.toMatchObject({
          code: 'REVISION_CONFLICT',
        })
        for (const expectedRevision of [1, before.revision]) {
          await expect(f.repository.update({ expectedRevision, data: before.data })).rejects.toMatchObject({
            code: 'REVISION_CONFLICT',
          })
          await expect(
            f.storage.commit(expectedRevision, { version: 2, current: before, recovery: null }),
          ).rejects.toMatchObject({ code: 'REVISION_CONFLICT' })
        }
        expect((await f.repository.open())!.current).toEqual(repaired)
      } finally {
        await f.clean()
      }
    })
  })

it('starts a separate revision sequence when recreating a removed profile', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'profile-rebuild-'))
  try {
    const repository = new ProfileRepository(new FileProfileStorage(dir))
    const before = await repository.create()
    await rm(join(dir, 'profile.json'))
    const after = await repository.create()
    expect(after.revision).not.toBe(before.revision)
    validateProfileRevision(null, after.revision)
    expect(() => validateProfileRevision(null, 1)).toThrow('REVISION_CONFLICT')
    await expect(repository.update({ expectedRevision: before.revision, data: before.data })).rejects.toMatchObject({
      code: 'REVISION_CONFLICT',
    })
    expect((await repository.open())!.current).toEqual(after)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

it('increments existing low revisions and refuses imprecise updates at the numeric limit', async () => {
  const storage = new BrowserProfileStorage(new IDBFactory())
  const repo = new ProfileRepository(storage)
  const data = defaultData('旧档')
  await storage.commit(null, { version: 2, current: { revision: 1, data }, recovery: null })
  const edit = { ...data, settings: { ...data.settings, mute: true } }
  expect((await repo.update({ expectedRevision: 1, data: edit })).revision).toBe(2)
  const limit = Number.MAX_SAFE_INTEGER
  await storage.commit(2, { version: 2, current: { revision: limit, data }, recovery: null })
  await expect(repo.update({ expectedRevision: limit, data: edit })).rejects.toMatchObject({
    code: 'REVISION_CONFLICT',
  })
  expect((await repo.open())?.current).toEqual({ revision: limit, data })
})

it('round-trips exactly the maximum number of UTF-8 backup bytes and rejects one more', async () => {
  const repo = new ProfileRepository(new BrowserProfileStorage(new IDBFactory()))
  const data = defaultData('多字节姓名�')
  const text = '队'.repeat(2048)
  const teams = Array.from({ length: 1000 }, (_, i) => ({
    ...data.library.teams[0],
    id: String(i).padStart(21, '0'),
    name: text,
    ruleSetId: text,
    environmentPreference: { source: text, environmentId: text, environmentVersion: 'v' },
  }))
  data.library.teams = teams
  const remaining = MAX_BACKUP_BYTES - (await repo.exportBackupBytes(data)).byteLength
  for (const [index, team] of teams.entries()) {
    const extra = Math.floor(remaining / teams.length) + Number(index < remaining % teams.length)
    team.environmentPreference.environmentVersion += 'a'.repeat(extra)
  }
  const bytes = await repo.exportBackupBytes(data)
  expect(bytes.byteLength).toBe(MAX_BACKUP_BYTES)
  const preview = await repo.inspectImport(bytes)
  expect(preview.data.profile.name).toBe('多字节姓名�')
  expect(preview.data.library.teams).toHaveLength(1000)
  teams[0].environmentPreference.environmentVersion += 'a'
  await expect(repo.exportBackupBytes(data)).rejects.toMatchObject({ code: 'BACKUP_TOO_LARGE' })
}, 30000)
it('ignores field order on import and preserves the pre-import recovery point across edits', async () => {
  const storage = new BrowserProfileStorage(new IDBFactory())
  const repository = new ProfileRepository(storage)
  const original = await repository.create({ name: '局域网玩家' })
  const backup = await repository.exportBackup(defaultData('导入玩家'))
  const plan = await repository.inspectImport(JSON.stringify(backup))
  const { data, revision } = await repository.commitImport({ ...plan, decision: 'restore' })
  expect(revision).toBe(original.revision + 1)
  const reordered = { settings: data.settings, library: data.library, profile: data.profile }
  expect((await repository.inspectImport(JSON.stringify({ ...backup, data: reordered }))).unchanged).toBe(true)
  const updated = await repository.update({
    expectedRevision: revision,
    data: { ...data, profile: { ...data.profile, name: '访客' } },
  })
  expect(updated.revision).toBe(original.revision + 2)
  expect(await storage.read()).toEqual({
    version: 2,
    current: { revision: original.revision + 2, data: updated.data },
    recovery: original,
  })
})
it('exchanges a browser backup with a file repository without losing settings or unresolved references', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'profile-exchange-'))
  try {
    const browser = new ProfileRepository(new BrowserProfileStorage(new IDBFactory()))
    const file = new ProfileRepository(new FileProfileStorage(dir))
    const data = defaultData()
    data.library.teams[0].ruleSetId = 'missing:rules'
    await browser.create({ data })
    const p = await file.inspectImport(JSON.stringify(await browser.exportBackup()))
    await file.commitImport({ ...p, decision: 'restore' })
    expect((await file.exportBackup()).data).toEqual((await browser.exportBackup()).data)
    await writeFile(join(dir, 'profile.json'), '{broken')
    await expect(file.open()).rejects.toMatchObject({ code: 'PROFILE_CORRUPT' })
    await expect(file.create()).rejects.toMatchObject({ code: 'PROFILE_CORRUPT' })
    expect(await readFile(join(dir, 'profile.json'), 'utf8')).toBe('{broken')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
it('rejects credentials, unknown versions and malformed data instead of stripping fields', () => {
  const backup = {
    format: 'arcadia.profile',
    version: 2,
    exportedAt: new Date().toISOString(),
    appVersion: 'test',
    data: defaultData(),
  }
  expect(() => parseBackup(JSON.stringify({ ...backup, token: 'secret' }))).toThrow()
  expect(() => parseBackup(JSON.stringify({ ...backup, version: 3 }))).toThrow('UNSUPPORTED_VERSION')
  const { id: _id, ...teamWithoutId } = backup.data.library.teams[0]
  expect(() =>
    parseBackup(
      JSON.stringify({
        ...backup,
        data: { ...backup.data, library: { ...backup.data.library, teams: [teamWithoutId] } },
      }),
    ),
  ).toThrow()
  backup.data.library.currentTeamIndex = 9
  expect(() => parseBackup(JSON.stringify(backup))).toThrow()
})

it('keeps a live desktop owner exclusive, and only recovers a dead owner', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'profile-owner-'))
  const owner = new FileProfileStorage(dir),
    other = new FileProfileStorage(dir)
  try {
    await owner.acquireOwner()
    await new ProfileRepository(owner).create()
    await expect(other.acquireOwner()).rejects.toMatchObject({ code: 'PROFILE_BUSY' })
    await expect(other.unlock()).rejects.toMatchObject({ code: 'PROFILE_BUSY' })
    const repo = new ProfileRepository(other),
      state = (await repo.open())!
    state.current.data.profile.name = 'Other'
    await expect(
      repo.update({ expectedRevision: state.current.revision, data: state.current.data }),
    ).rejects.toMatchObject({
      code: 'PROFILE_BUSY',
    })
    await owner.close()
    await writeFile(join(dir, 'owner.lock'), JSON.stringify({ pid: 2147483647 }))
    await other.acquireOwner()
    await repo.update({ expectedRevision: state.current.revision, data: state.current.data })
    expect((await repo.open())?.current.data.profile.name).toBe('Other')
  } finally {
    await other.close()
    await owner.close()
    await rm(dir, { recursive: true, force: true })
  }
})

it('repairs corrupt bytes only with their exact original value, preserving unknown versions', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'profile-repair-'))
  try {
    const storage = new FileProfileStorage(dir),
      repo = new ProfileRepository(storage)
    const backup = JSON.stringify(await repo.exportBackup(defaultData('Restored')))
    await writeFile(join(dir, 'profile.json'), '{broken')
    await expect(repo.repair(backup, '{stale')).rejects.toMatchObject({ code: 'REVISION_CONFLICT' })
    expect(await storage.readRaw()).toBe('{broken')
    expect((await repo.repair(backup, '{broken')).data.profile.name).toBe('Restored')
    await writeFile(join(dir, 'profile.json'), '{"version":999}')
    await expect(repo.repair(backup, '{"version":999}')).rejects.toMatchObject({ code: 'UNSUPPORTED_VERSION' })
    expect(await storage.readRaw()).toBe('{"version":999}')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

it('leaves the current snapshot and recovery intact after a rejected commit', async () => {
  const storage = new BrowserProfileStorage(new IDBFactory())
  const repo = new ProfileRepository(storage)
  await repo.create()
  const before = await storage.readRaw()
  const denied = new ProfileRepository({
    read: () => storage.read(),
    readRaw: () => storage.readRaw(),
    commit: async () => {
      throw new Error('QuotaExceededError')
    },
  })
  const plan = await denied.inspectImport(JSON.stringify(await repo.exportBackup(defaultData())))
  await expect(denied.commitImport({ ...plan, decision: 'restore' })).rejects.toThrow('QuotaExceededError')
  expect(await storage.readRaw()).toBe(before)
})

it('recovers after a recovery process dies without deleting a live recovery gate', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'profile-gate-'))
  try {
    const storage = new FileProfileStorage(dir)
    await writeFile(join(dir, 'recovery-aaaaaaaa.lock'), JSON.stringify({ pid: 2147483647 }))
    await writeFile(join(dir, 'owner.lock'), JSON.stringify({ pid: 2147483647 }))
    await storage.unlock()
    await new ProfileRepository(storage).create()
    const live = join(dir, 'recovery-bbbbbbbb.lock')
    await writeFile(live, JSON.stringify({ pid: process.pid }))
    await expect(storage.unlock()).rejects.toMatchObject({ code: 'PROFILE_BUSY' })
    expect(await readFile(live, 'utf8')).toBe(JSON.stringify({ pid: process.pid }))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

for (const kind of ['browser', 'file'])
  it(`${kind}: simultaneous restores cannot both overwrite one revision`, async () => {
    const dir = await mkdtemp(join(tmpdir(), 'profile-race-'))
    try {
      const factory = new IDBFactory()
      const storage = () => (kind === 'file' ? new FileProfileStorage(dir) : new BrowserProfileStorage(factory))
      const a = new ProfileRepository(storage()),
        b = new ProfileRepository(storage())
      const initial = await a.create()
      const pa = await a.inspectImport(JSON.stringify(await a.exportBackup(defaultData('A'))))
      const pb = await b.inspectImport(JSON.stringify(await b.exportBackup(defaultData('B'))))
      const results = await Promise.allSettled([
        a.commitImport({ ...pa, decision: 'restore' }),
        b.commitImport({ ...pb, decision: 'restore' }),
      ])
      expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
      const final = await new ProfileRepository(storage()).open()
      expect(final?.current.revision).toBe(initial.revision + 1)
      expect(final?.recovery).toEqual(initial)
      expect(['A', 'B']).toContain(final?.current.data.profile.name)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

it('preserves undecodable corrupt file bytes through raw export and compare-and-repair', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'profile-binary-'))
  try {
    const storage = new FileProfileStorage(dir),
      repo = new ProfileRepository(storage)
    const bytes = Buffer.from([0xff, 0xfe, 0x00, 0x81])
    await writeFile(join(dir, 'profile.json'), bytes)
    const raw = (await repo.rawData())!
    expect(Buffer.from(rawProfileBytes(raw))).toEqual(bytes)
    await expect(repo.open()).rejects.toMatchObject({ code: 'PROFILE_CORRUPT' })
    const backup = await repo.exportBackup(defaultData())
    await repo.repair(JSON.stringify(backup), raw)
    expect((await repo.open())?.current.data).toEqual(backup.data)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

it('migrates both v1 snapshots, keeping independent builds, order and the original file', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'profile-library-'))
  try {
    const { profile, settings } = defaultData()
    const ivs = { hp: 10, atk: 10, def: 10, spa: 10, spd: 10, spe: 10 }
    const pet = {
      id: 'x'.repeat(21),
      name: 'one',
      species: 'pet_dilante',
      level: 100,
      nature: 'Modest',
      ivs,
      evs: ivs,
      skills: [],
    }
    const old = (name: string) => ({
      profile,
      settings,
      library: {
        storage: [pet],
        currentTeamIndex: 0,
        teams: [{ name, ruleSetId: 'standard', pets: [{ ...pet, name }] }],
      },
    })
    const current = old('current'),
      recovery = old('historical')
    const raw = JSON.stringify({
      version: 1,
      current: { revision: 5, data: current, digest: 'obsolete' },
      recovery: { revision: 2, data: recovery, digest: 'obsolete' },
    })
    await writeFile(join(dir, 'profile.json'), raw)
    const repository = new ProfileRepository(new FileProfileStorage(dir))
    const migrated = await repository.open()
    expect(migrated?.version).toBe(2)
    expect(migrated?.current.revision).toBe(6)
    const library = migrated!.current.data.library
    expect(library.storage.map(row => row.name)).toEqual(['one', 'current'])
    expect(library.teams[0].memberIds).toEqual([library.storage[1].id])
    expect(library.storage[0].id).not.toBe(library.storage[1].id)
    expect(await repository.open()).toEqual(migrated)
    expect((await repository.recover({ expectedRevision: 6 })).data.library.storage[1].name).toBe('historical')
    const [backup] = (await readdir(dir)).filter(file => file.startsWith('profile-v1-'))
    expect(await readFile(join(dir, backup), 'utf8')).toBe(raw)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
