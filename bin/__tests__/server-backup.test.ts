import { randomUUID, createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, describe, expect, it, vi } from 'vitest'
import pg from 'pg'
import { ContentWorkspace, type StaticPreparer } from '@arcadia-eternity/content-sdk/management-workspace'
import { openStorage, SQLAccountDirectory } from '@arcadia-eternity/database'
import { dropTestDatabase } from './helpers/postgres'
import { runServerBackupCli } from '../server-backup-cli'
import { openServerStorage, readServerStorageStatus } from '../server-persistence'
import {
  createServerBackup,
  createOnlineServerBackup,
  inspectServerBackup,
  restoreServerBackup,
  ServerBackupError,
} from '../server-backup'

const cleanups: (() => Promise<void>)[] = []
afterEach(async () => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  for (const close of cleanups.splice(0).reverse()) await close()
})
const validate: StaticPreparer = async ({ directory }) => ({
  contentRevision: createHash('sha256')
    .update(await readFile(join(directory, 'package.json')))
    .update(await readFile(join(directory, 'node_modules', 'fixture', 'content.txt')))
    .digest('hex'),
  packages: [],
})
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'arcadia-backup-'))
  cleanups.push(() => rm(root, { recursive: true, force: true }))
  const source = join(root, 'project')
  await mkdir(source)
  const project = { name: '@example/fixture', version: '1.0.0', dependencies: { fixture: '1.0.0' } }
  await writeFile(join(source, 'package.json'), JSON.stringify(project))
  await writeFile(
    join(source, 'package-lock.json'),
    JSON.stringify({
      name: project.name,
      version: project.version,
      lockfileVersion: 3,
      packages: { '': project, 'node_modules/fixture': { version: '1.0.0' } },
    }),
  )
  await mkdir(join(source, 'node_modules', 'fixture'), { recursive: true })
  await writeFile(
    join(source, 'node_modules', 'fixture', 'package.json'),
    JSON.stringify({ name: 'fixture', version: '1.0.0' }),
  )
  await writeFile(join(source, 'node_modules', 'fixture', 'content.txt'), 'immutable material')
  const workspace = await ContentWorkspace.open(join(root, 'workspace'), { retentions: { list: async () => [] } })
  cleanups.push(() => workspace.close())
  const draft = await workspace.saveDraft({
    document: {
      schemaVersion: 2,
      id: 'test-env',
      name: 'Test',
      packages: {},
      sources: [],
      rules: { schemaVersion: 1 },
      requires: {},
    },
    expectedRevision: null,
  })
  const version = await workspace.prepareEnvironment(
    { environmentId: draft.document.id, expectedRevision: draft.revision, projectDirectory: source },
    validate,
  )
  const storage = openStorage({ driver: 'sqlite', filename: join(root, 'source.sqlite') })
  cleanups.push(() => storage.close())
  await storage.migrate()
  const serverId = 'stable-source-server',
    bindingId = randomUUID()
  await storage.create('servers', {
    id: serverId,
    scope: 'server:' + serverId,
    value: { name: 'Source', workspaceId: workspace.workspaceId, defaultBindingId: bindingId },
  })
  await storage.create('bindings', {
    id: bindingId,
    scope: 'server:' + serverId,
    value: {
      serverId,
      workspaceId: workspace.workspaceId,
      environmentId: 'test-env',
      enabled: true,
      visibility: 'public',
      matchmakingEnabled: true,
      condition: 'available',
      observedBootId: 'old-boot',
    },
  })
  const account = await new SQLAccountDirectory(storage, serverId).resolveOrCreate({
    providerId: 'email',
    issuer: 'https://example.test',
    subject: 'someone@example.test',
    verifiedAt: Date.now(),
  })
  await storage.create('expeditionSaves', {
    id: serverId + ':' + account.accountId,
    scope: 'server:' + serverId,
    value: { updatedAt: Date.now(), payload: 'lamp1.YQ==' },
  })
  await storage.create('principals', {
    id: 'owner',
    scope: 'management',
    value: { displayName: 'Owner', status: 'active', serverId, accountId: account.accountId },
  })
  await storage.create('grants', {
    id: 'grant',
    scope: 'server:' + serverId,
    value: { principalId: 'owner', scope: { kind: 'server', id: serverId }, actions: ['read'] },
  })
  await storage.create('grants', {
    id: `administrators:${serverId}`,
    scope: `server:${serverId}`,
    value: { format: 'arcadia.administrators/1', workspaceId: workspace.workspaceId, principalIds: ['owner'] },
  })
  await storage.create('credentials', {
    id: 'old-credential-hash',
    scope: 'owner',
    value: { kind: 'session', principalId: 'owner', expiresAt: Date.now() + 100000 },
  })
  await storage.create('sessions', { id: 'old-session', scope: 'owner', value: { old: true } })
  await storage.create('operations', {
    id: 'operation',
    scope: 'server:' + serverId,
    value: { status: 'running', bootId: 'old-boot' },
  })
  const backup = await createServerBackup({ storage, workspace, serverId, maintenance: work => work() })
  return { root, storage, workspace, backup, account, version, bindingId, serverId }
}
async function openRestored(directory: string) {
  const storage = openStorage({ driver: 'sqlite', filename: join(directory, 'server.sqlite') })
  await storage.checkSchema()
  cleanups.push(() => storage.close())
  const workspace = await ContentWorkspace.open(join(directory, 'workspace'), { retentions: { list: async () => [] } })
  cleanups.push(() => workspace.close())
  return { storage, workspace }
}

async function postgresTarget() {
  const admin = new pg.Pool({ connectionString: process.env.TEST_BACKUP_DATABASE_URL })
  const name = 'arcadia_backup_' + randomUUID().replaceAll('-', '')
  await admin.query('CREATE DATABASE "' + name + '"')
  cleanups.push(async () => {
    try {
      await dropTestDatabase(admin, name)
    } finally {
      await admin.end()
    }
  })
  const url = new URL(process.env.TEST_BACKUP_DATABASE_URL!)
  url.pathname = '/' + name
  return url.toString()
}

describe('server backup, restore and clone', { timeout: 30_000 }, () => {
  it('captures portable materials and durable identity while invalidating runtime credentials', async () => {
    const { backup, version } = await fixture()
    expect(inspectServerBackup(backup)).toMatchObject({ servers: 1, installations: 1, environments: 1, accounts: 1 })
    expect(backup.storage.records.credentials).toEqual([])
    expect(backup.storage.records.sessions).toEqual([])
    expect(backup.storage.records.operations[0]?.value).toMatchObject({ status: 'interrupted', bootId: '' })
    expect(backup.storage.records.bindings[0]?.value).toMatchObject({ condition: 'unavailable', observedBootId: '' })
    expect(backup.workspace.installations[0]?.version.installationId).toBe(version.installationId)
    expect(JSON.stringify(backup)).not.toContain('materialDirectory')
    expect(JSON.stringify(backup)).not.toContain('old-credential-hash')
  })

  it('restores a real SQLite database and materials with original server, account and version IDs', async () => {
    const { root, backup, account, version, bindingId, serverId } = await fixture()
    const target = join(root, 'restored')
    const result = await restoreServerBackup({ backup, targetDirectory: target, mode: 'restore', preparer: validate })
    expect(result).toMatchObject({ serverId, workspaceId: backup.workspace.workspaceId, storageDriver: 'sqlite' })
    expect(JSON.parse(await readFile(join(target, 'identity.json'), 'utf8')).serverId).toBe(serverId)
    const restored = await openRestored(target)
    expect((await restored.storage.get('bindings', bindingId))?.id).toBe(bindingId)
    expect((await restored.storage.get('grants', `administrators:${serverId}`))?.value).toMatchObject({
      principalIds: ['owner'],
      workspaceId: backup.workspace.workspaceId,
    })
    expect(await new SQLAccountDirectory(restored.storage, serverId).getStatus(account.accountId)).toBe('active')
    expect(await restored.storage.get('expeditionSaves', serverId + ':' + account.accountId)).toEqual(
      backup.storage.records.expeditionSaves[0],
    )
    const restoredVersion = await restored.workspace.getInstallation(version.installationId)
    expect(await readFile(join(restoredVersion.directory, 'node_modules', 'fixture', 'content.txt'), 'utf8')).toBe(
      'immutable material',
    )
    expect(await restored.storage.list('credentials')).toEqual([])
    expect(await readdir(target)).not.toContain('restore-intent.json')
  })

  it('clones content/configuration with remapped IDs and no inherited accounts or management grants', async () => {
    const { root, backup, version, serverId, bindingId } = await fixture()
    const target = join(root, 'cloned')
    const result = await restoreServerBackup({ backup, targetDirectory: target, mode: 'clone', preparer: validate })
    expect(result.serverId).not.toBe(serverId)
    expect(result.workspaceId).not.toBe(backup.workspace.workspaceId)
    const cloned = await openRestored(target)
    const snapshot = await cloned.storage.exportSnapshot()
    expect(snapshot.accounts).toEqual([])
    expect(snapshot.identities).toEqual([])
    expect(snapshot.records.expeditionSaves).toEqual([])
    for (const collection of ['principals', 'grants', 'credentials', 'operations', 'audit', 'sessions'] as const)
      expect(snapshot.records[collection]).toEqual([])
    const binding = snapshot.records.bindings[0]!
    expect(binding.id).not.toBe(bindingId)
    expect(binding.value).toMatchObject({ serverId: result.serverId, workspaceId: result.workspaceId })
    const environmentId = (binding.value as { environmentId: string }).environmentId
    expect(environmentId).toBe(version.environmentId)
    expect((await cloned.workspace.getInstallation(environmentId)).contentRevision).toBe(version.contentRevision)
    expect((snapshot.records.servers[0]?.value as { defaultBindingId: string }).defaultBindingId).toBe(binding.id)
    expect(snapshot.records.retentions).toHaveLength(1)
  })

  it('preserves saves of deactivated accounts and accepts v1 snapshots without a save collection', async () => {
    const { root, backup } = await fixture()
    const account = backup.storage.accounts[0]!
    account.status = 'deactivated'
    account.deactivated_at = Date.now()
    const targetDirectory = join(root, 'deactivated')
    await restoreServerBackup({ backup, targetDirectory, mode: 'restore', preparer: validate })
    const restored = await openRestored(targetDirectory)
    expect(await restored.storage.list('expeditionSaves')).toEqual(backup.storage.records.expeditionSaves)
    backup.storage.schemaVersion = 1
    Reflect.deleteProperty(backup.storage.records, 'expeditionSaves')
    const legacy = join(root, 'legacy')
    await restoreServerBackup({ backup, targetDirectory: legacy, mode: 'restore', preparer: validate })
    expect(await (await openRestored(legacy)).storage.list('expeditionSaves')).toEqual([])
  })

  it('rejects unowned and unreadable saves by row number without disclosing the checkpoint', async () => {
    const { root, backup, serverId } = await fixture()
    const targetDirectory = join(root, 'unpublished')
    const payload = 'lamp1.YQ=='
    for (const change of [
      { id: serverId + ':' + randomUUID() },
      { scope: 'server:other-server' },
      { value: { payload } },
      { value: { payload, updatedAt: -1 } },
      { value: { payload, updatedAt: 1.1 } },
      { value: { payload, updatedAt: Number.MAX_SAFE_INTEGER } },
      { value: { payload: 'bad-format', updatedAt: Date.now() } },
      { value: { payload: 'lamp1.' + 'a'.repeat(2 * 1024 * 1024), updatedAt: Date.now() } },
      { value: { payload, updatedAt: Date.now(), revision: 0 } },
    ]) {
      const broken = structuredClone(backup)
      Object.assign(broken.storage.records.expeditionSaves[0]!, change)
      await expect(
        restoreServerBackup({ backup: broken, targetDirectory, mode: 'restore', preparer: validate }),
      ).rejects.toThrow(/^BACKUP_EXPEDITION_SAVE_(REFERENCE_)?INVALID: expeditionSaves\[0\]$/)
    }
    expect(await readdir(root)).not.toContain('unpublished')
  })

  it('captures and restores large materials and standalone skin recipes online and offline', async () => {
    const { root, storage, workspace, serverId, version, backup } = await fixture()
    const materials = [
      ['node_modules/fixture/small.bin', Buffer.alloc(1024, 1)],
      ['node_modules/fixture/large.bin', Buffer.alloc(4 * 1024 * 1024, 2)],
      ['skins/0/skins.json', Buffer.from('{"name":"Skin","resources":[]}')],
      ['skins/0/assets/icon.bin', Buffer.from([0, 255])],
    ] as const
    await mkdir(join(version.directory, 'skins/0/assets'), { recursive: true })
    for (const [path, bytes] of materials) await writeFile(join(version.directory, path), bytes)
    const total =
      inspectServerBackup(backup).materialBytes + materials.reduce((sum, [, bytes]) => sum + bytes.length, 0)
    const offline = await createServerBackup({ storage, workspace, serverId, maintenance: work => work() })
    const online = await createOnlineServerBackup({ storage, workspace, serverId })
    for (const [mode, archive] of [
      ['restore', offline],
      ['clone', online],
    ] as const) {
      expect(inspectServerBackup(archive).materialBytes).toBe(total)
      const targetDirectory = join(root, mode)
      await restoreServerBackup({ backup: archive, targetDirectory, mode, preparer: validate })
      const restored = await openRestored(targetDirectory)
      const installed = await restored.workspace.getInstallation(version.installationId)
      for (const [path, bytes] of materials)
        expect((await readFile(join(installed.directory, path))).equals(bytes)).toBe(true)
    }
  })

  it('rejects malformed material paths, aliases and Base64 before publishing a server', async () => {
    const { root, backup } = await fixture()
    const targetDirectory = join(root, 'unpublished')
    for (const path of ['skins/a/skins.json', 'skins/1/unexpected.json', 'node_modules/fixture/CONTENT.txt']) {
      const broken = structuredClone(backup)
      broken.workspace.installations[0]!.files.push({ path, data: 'YQ==' })
      expect(() => inspectServerBackup(broken)).toThrow('BACKUP_MATERIAL_PATH_INVALID')
    }
    for (const data of ['A', 'A===', '=AAA', 'AA=1', 'AA$=', 'YZ==', 'YWJ=', 'AA==AA==', 'AAA\n']) {
      const broken = structuredClone(backup)
      broken.workspace.installations[0]!.files.push({ path: 'skins/0/assets/a.bin', data })
      await expect(
        restoreServerBackup({ backup: broken, targetDirectory, mode: 'clone', preparer: validate }),
      ).rejects.toThrow('BACKUP_MATERIAL_INVALID')
    }
    expect(await readdir(root)).not.toContain('unpublished')
  })

  it('rejects changed installed content on recovery and reports new revisions on explicit migration or clone', async () => {
    const { root, backup, version } = await fixture()
    const changed = structuredClone(backup)
    const content = changed.workspace.installations[0]!.files.find(
      file => file.path === 'node_modules/fixture/content.txt',
    )!
    content.data = Buffer.from('changed material').toString('base64')
    const targetDirectory = join(root, 'recovery')
    await expect(
      restoreServerBackup({ backup: changed, targetDirectory, mode: 'restore', preparer: validate }),
    ).rejects.toThrow(/CONTENT_REVISION_MISMATCH.*test-env/)
    expect((await readdir(root)).filter(name => name.includes('recovery'))).toEqual([])

    const preparer = async () => ({ contentRevision: 'next-engine' })
    for (const mode of ['restore', 'clone'] as const) {
      const result = await restoreServerBackup({
        backup,
        targetDirectory: join(root, mode),
        mode,
        allowContentRevisionChange: mode === 'restore',
        preparer,
      })
      expect(result.contentRevisionChanges).toEqual([
        { environmentId: version.environmentId, previous: version.contentRevision, current: 'next-engine' },
      ])
      const restored = await openRestored(result.directory)
      expect((await restored.workspace.getInstallation(version.installationId)).contentRevision).toBe('next-engine')
    }
  })

  it('refuses conflicting CLI paths before staging and reopens recovery with matching path overrides', async () => {
    const { root, workspace, storage, serverId, account, bindingId } = await fixture()
    // A draft-only workspace needs no author code or compiled package for CLI preflight.
    await workspace.clearInstallation('test-env')
    const backup = await createServerBackup({ storage, workspace, serverId, maintenance: work => work() })
    const file = join(root, 'backup.json')
    await writeFile(file, JSON.stringify(backup))
    const target = join(root, 'new', 'restored')
    const existing = join(root, 'existing.sqlite')
    await writeFile(existing, 'keep')
    vi.stubEnv('DATABASE_URL', undefined)
    vi.stubEnv('STORAGE_DRIVER', 'sqlite')
    vi.stubEnv('ARCADIA_WORKSPACE_ROOT', undefined)
    vi.spyOn(console, 'log').mockImplementation(() => {})
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const run = (action: string, ...options: string[]) =>
      runServerBackupCli([action, '--file', file, '--target', target, ...options])
    for (const action of ['restore', 'clone']) {
      for (const path of [join(root, 'missing.sqlite'), existing]) {
        vi.stubEnv('SQLITE_PATH', path)
        expect(await run(action)).toBe(1)
        expect(errors).toHaveBeenLastCalledWith(expect.stringContaining(join(target, 'server.sqlite')))
      }
      vi.stubEnv('SQLITE_PATH', join(target, 'server.sqlite'))
      vi.stubEnv('ARCADIA_WORKSPACE_ROOT', workspace.root)
      expect(await run(action)).toBe(1)
      expect(errors).toHaveBeenLastCalledWith(expect.stringContaining(join(target, 'workspace')))
      vi.stubEnv('ARCADIA_WORKSPACE_ROOT', undefined)
      expect(await run(action, '--workspace-root', workspace.root)).toBe(1)
      expect(errors).toHaveBeenLastCalledWith(expect.stringContaining(join(target, 'workspace')))
    }
    expect(await readFile(existing, 'utf8')).toBe('keep')
    expect(await readdir(root)).not.toContain('missing.sqlite')
    expect(await readdir(root)).not.toContain('new')

    vi.stubEnv('ARCADIA_WORKSPACE_ROOT', join(target, 'workspace'))
    expect(await run('restore')).toBe(0)
    expect(await readServerStorageStatus({ dataDir: target })).toMatchObject({ serverId, status: 'ready' })
    const opened = await openServerStorage({ dataDir: target })
    cleanups.push(opened.close)
    expect(await new SQLAccountDirectory(opened.storage, serverId).getStatus(account.accountId)).toBe('active')
    expect(await opened.storage.get('bindings', bindingId)).toMatchObject({ value: { environmentId: 'test-env' } })
    const recovered = await ContentWorkspace.open(opened.config.workspaceRoot)
    cleanups.push(() => recovered.close())
    expect(recovered.workspaceId).toBe(workspace.workspaceId)
    expect((await recovered.getDraft('test-env')).document.name).toBe('Test')
  })

  it('rejects invalid domain references before creating any target or touching the source', async () => {
    const { root, backup, storage, serverId } = await fixture()
    const broken = structuredClone(backup)
    ;(broken.storage.records.servers[0]!.value as { defaultBindingId: string }).defaultBindingId = 'missing'
    await expect(
      restoreServerBackup({
        backup: broken,
        targetDirectory: join(root, 'target'),
        mode: 'restore',
        preparer: validate,
      }),
    ).rejects.toThrow('BACKUP_DEFAULT_BINDING_INVALID')
    expect(await readdir(root)).not.toContain('target')
    expect(await storage.get('servers', serverId)).not.toBeNull()
  })

  it('validates archive paths and static material identity; failed staged restore leaves no partial server', async () => {
    const { root, backup } = await fixture()
    const escaped = structuredClone(backup)
    escaped.workspace.installations[0]!.files.push({ path: '../outside', data: 'eA==' })
    expect(() => inspectServerBackup(escaped)).toThrow('BACKUP_MATERIAL_PATH_INVALID')
    const mismatched = structuredClone(backup)
    const packageFile = mismatched.workspace.installations[0]!.files.find(
      file => file.path === 'node_modules/fixture/package.json',
    )!
    packageFile.data = Buffer.from(JSON.stringify({ name: 'fixture', version: '2.0.0' })).toString('base64')
    await expect(
      restoreServerBackup({
        backup: mismatched,
        targetDirectory: join(root, 'target'),
        mode: 'restore',
        preparer: validate,
      }),
    ).rejects.toThrow(/Installed package does not match|npm rejected the installed dependency tree/)
    expect((await readdir(root)).filter(name => name.includes('restore-') || name === 'target')).toEqual([])
  })

  it('never overwrites an existing target deployment', async () => {
    const { root, backup } = await fixture()
    const target = join(root, 'existing')
    await mkdir(target)
    await writeFile(join(target, 'keep'), 'unchanged')
    await expect(
      restoreServerBackup({ backup, targetDirectory: target, mode: 'restore', preparer: validate }),
    ).rejects.toThrow('RESTORE_TARGET_EXISTS')
    expect(await readFile(join(target, 'keep'), 'utf8')).toBe('unchanged')
  })

  it.skipIf(!process.env.TEST_BACKUP_DATABASE_URL)(
    'roundtrips real SQLite → PostgreSQL → SQLite with stable identity and references',
    async () => {
      const { root, backup, serverId, account, version } = await fixture()
      const connectionString = await postgresTarget()
      const pgDirectory = join(root, 'postgres-restored')
      await restoreServerBackup({
        backup,
        targetDirectory: pgDirectory,
        mode: 'restore',
        postgres: { connectionString },
        preparer: validate,
      })
      const storage = openStorage({ driver: 'postgres', connectionString })
      cleanups.push(() => storage.close())
      const workspace = await ContentWorkspace.open(join(pgDirectory, 'workspace'), {
        retentions: { list: async () => [] },
      })
      cleanups.push(() => workspace.close())
      const pgBackup = await createServerBackup({ storage, workspace, serverId, maintenance: work => work() })
      expect(pgBackup.storage.accounts).toEqual(backup.storage.accounts)
      expect(pgBackup.storage.identities).toEqual(backup.storage.identities)
      expect(pgBackup.storage.records.bindings).toEqual(backup.storage.records.bindings)
      const sqliteDirectory = join(root, 'sqlite-again')
      await restoreServerBackup({
        backup: pgBackup,
        targetDirectory: sqliteDirectory,
        mode: 'restore',
        preparer: validate,
      })
      const restored = await openRestored(sqliteDirectory)
      expect(await new SQLAccountDirectory(restored.storage, serverId).getStatus(account.accountId)).toBe('active')
      expect((await restored.workspace.getInstallation(version.installationId)).contentRevision).toBe(
        version.contentRevision,
      )
    },
  )

  it.skipIf(!process.env.TEST_BACKUP_DATABASE_URL)(
    'keeps recoverable files and imported PostgreSQL data if final publication conflicts',
    async () => {
      const { root, backup, serverId } = await fixture()
      const connectionString = await postgresTarget()
      const target = join(root, 'publication-conflict')
      let failure: unknown
      try {
        await restoreServerBackup({
          backup,
          targetDirectory: target,
          mode: 'restore',
          postgres: { connectionString },
          preparer: async input => {
            await mkdir(target, { recursive: true })
            await writeFile(join(target, 'operator-file'), 'keep')
            return validate(input)
          },
        })
      } catch (error) {
        failure = error
      }
      expect(failure).toBeInstanceOf(ServerBackupError)
      const error = failure as ServerBackupError
      expect(error.code).toBe('RESTORE_REQUIRES_RECOVERY')
      expect(error.recoveryDirectory).toBeTruthy()
      const intent = JSON.parse(await readFile(join(error.recoveryDirectory!, 'restore-intent.json'), 'utf8'))
      expect(intent.phase).toBe('database-imported')
      expect(await readFile(join(target, 'operator-file'), 'utf8')).toBe('keep')
      const storage = openStorage({ driver: 'postgres', connectionString })
      cleanups.push(() => storage.close())
      expect(await storage.get('servers', serverId)).not.toBeNull()
      expect((await storage.exportSnapshot()).accounts).toHaveLength(1)
    },
  )
})

for (const driver of ['sqlite', 'postgres'] as const) {
  describe.skipIf(driver === 'postgres' && !process.env.TEST_BACKUP_DATABASE_URL)(
    `online consistent backup (${driver})`,
    { timeout: 30_000 },
    () => {
      async function onlineFixture() {
        const source = await fixture()
        if (driver === 'sqlite') return source
        const connectionString = await postgresTarget()
        const storage = openStorage({ driver: 'postgres', connectionString })
        cleanups.push(() => storage.close())
        await storage.migrate()
        await storage.importSnapshot(await source.storage.exportSnapshot())
        return { ...source, storage }
      }
      function barrier() {
        let resolve!: () => void
        const promise = new Promise<void>(done => {
          resolve = done
        })
        return { promise, resolve }
      }
      it('retries a prepare/publication crossing the DB capture and includes consistent account/config/job state', async () => {
        const { storage, workspace, serverId, bindingId, root } = await onlineFixture()
        const entered = barrier(),
          resume = barrier()
        let exports = 0,
          attempts = 0
        const pending = createOnlineServerBackup({
          storage: {
            exportSnapshot: async () => {
              if (++exports === 1) {
                entered.resolve()
                await resume.promise
              }
              return storage.exportSnapshot()
            },
          },
          workspace,
          serverId,
          onAttempt: () => {
            attempts++
          },
        })
        await entered.promise
        let newVersionId: string, newAccountId: string
        try {
          const draft = await workspace.getDraft('test-env')
          const changed = await workspace.saveDraft({
            document: { ...draft.document, name: 'Published during capture' },
            expectedRevision: draft.revision,
          })
          const version = await workspace.prepareEnvironment(
            { environmentId: 'test-env', expectedRevision: changed.revision, projectDirectory: join(root, 'project') },
            validate,
          )
          newVersionId = version.installationId
          await storage.transaction(async tx => {
            const binding = (await tx.get<Record<string, unknown>>('bindings', bindingId))!
            await tx.replace('bindings', bindingId, binding.revision, {
              ...binding.value,
              environmentId: newVersionId,
            })
            const server = (await tx.get<Record<string, unknown>>('servers', serverId))!
            await tx.replace('servers', serverId, server.revision, { ...server.value, name: 'Published' })
            await tx.create('operations', {
              id: 'publish-concurrent',
              scope: 'server:' + serverId,
              value: { status: 'succeeded', committed: true },
            })
          })
          const account = await new SQLAccountDirectory(storage, serverId).resolveOrCreate({
            providerId: 'email',
            issuer: 'https://example.test',
            subject: 'new-during-capture@example.test',
            verifiedAt: Date.now(),
          })
          newAccountId = account.accountId
        } finally {
          resume.resolve()
        }
        const backup = await pending
        expect(attempts).toBe(2)
        expect(backup.workspace.installations.some(entry => entry.version.installationId === newVersionId!)).toBe(true)
        expect(backup.storage.records.bindings[0]!.value).toMatchObject({ environmentId: newVersionId! })
        expect(backup.storage.records.servers[0]!.value).toMatchObject({ name: 'Published' })
        expect(backup.storage.accounts.some(account => account.account_id === newAccountId!)).toBe(true)
        expect(backup.storage.records.operations.find(op => op.id === 'publish-concurrent')?.value).toMatchObject({
          status: 'succeeded',
        })
        expect(backup.storage.records.credentials).toEqual([])
        expect(() => inspectServerBackup(backup)).not.toThrow()
      })
      it('retries GC occurring after the DB snapshot instead of returning mismatched files', async () => {
        const { storage, workspace, serverId, root } = await onlineFixture()
        const current = await workspace.getDraft('test-env')
        const draft = await workspace.saveDraft({
          document: { ...current.document, id: 'unused' },
          expectedRevision: null,
        })
        const unused = await workspace.prepareEnvironment(
          { environmentId: 'unused', expectedRevision: draft.revision, projectDirectory: join(root, 'project') },
          validate,
        )
        const entered = barrier(),
          resume = barrier()
        let exports = 0
        const pending = createOnlineServerBackup({
          storage: {
            exportSnapshot: async () => {
              const snapshot = await storage.exportSnapshot()
              if (++exports === 1) {
                entered.resolve()
                await resume.promise
              }
              return snapshot
            },
          },
          workspace,
          serverId,
        })
        await entered.promise
        try {
          await workspace.clearInstallation(unused.installationId)
        } finally {
          resume.resolve()
        }
        const backup = await pending
        expect(exports).toBe(2)
        expect(
          backup.workspace.installations.some(entry => entry.version.installationId === unused.installationId),
        ).toBe(false)
        expect(() => inspectServerBackup(backup)).not.toThrow()
      })
      it('bounds retries under continuous changes and consumes observations on cancellation', async () => {
        const { storage, workspace, serverId } = await onlineFixture()
        let exports = 0
        await expect(
          createOnlineServerBackup({
            storage: {
              exportSnapshot: async () => {
                exports++
                const draft = await workspace.getDraft('test-env')
                await workspace.saveDraft({
                  document: { ...draft.document, name: 'Changed ' + exports },
                  expectedRevision: draft.revision,
                })
                return storage.exportSnapshot()
              },
            },
            workspace,
            serverId,
            maxAttempts: 2,
          }),
        ).rejects.toThrow('BACKUP_BUSY')
        expect(exports).toBe(2)
        const controller = new AbortController()
        let capture: Awaited<ReturnType<ContentWorkspace['captureSnapshot']>> | undefined
        await expect(
          createOnlineServerBackup({
            workspace: {
              captureSnapshot: async () => {
                capture = await workspace.captureSnapshot()
                return capture
              },
              isSnapshotCurrent: stamp => workspace.isSnapshotCurrent(stamp),
            },
            storage: {
              exportSnapshot: async () => {
                controller.abort(new Error('caller cancelled'))
                return storage.exportSnapshot()
              },
            },
            serverId,
            signal: controller.signal,
          }),
        ).rejects.toThrow('caller cancelled')
        expect(await workspace.isSnapshotCurrent(capture!.stamp)).toBe(false)
      })
    },
  )
}
