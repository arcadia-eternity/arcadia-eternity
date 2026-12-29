import { nonAdministratorSession } from './fixtures/management'
import { shippedCatalogMembers, shippedCatalogRoot, stageShippedCatalog } from './fixtures/npm'
import { mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { join, win32 } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import pg from 'pg'
import { tmpdir } from 'node:os'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openStorage } from '@arcadia-eternity/database'
import { dropTestDatabase } from '../../../bin/__tests__/helpers/postgres'
import {
  ContentWorkspace,
  type EnvironmentExport,
  type StaticPreparer,
} from '@arcadia-eternity/content-sdk/management-workspace'
import { workspaceRetentions } from '../../../bin/server-persistence'
import { createSingleProcessApp } from '../src/runtime/app'
import { ManagementAuth, managementScopeKey } from '../src/runtime/management/auth'
import { OperationService, type Operation, type OperationContext } from '../src/runtime/management/operations'
import { ManagementTransfers } from '../src/runtime/management/transfers'
import { validateWorkspaceProject } from '../src/runtime/management/service'

const removal = vi.hoisted(() => ({ hook: undefined as ((path: unknown) => Promise<void>) | undefined }))
vi.mock('node:fs/promises', async original => {
  const filesystem = await original<typeof import('node:fs/promises')>()
  return {
    ...filesystem,
    rm: async (...args: Parameters<typeof filesystem.rm>) => {
      await removal.hook?.(args[0])
      return filesystem.rm(...args)
    },
  }
})

const cleanups: (() => Promise<unknown>)[] = []
afterEach(async () => {
  vi.restoreAllMocks()
  removal.hook = undefined
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
})
function deferred() {
  let resolve!: () => void
  const promise = new Promise<void>(done => {
    resolve = done
  })
  return { promise, resolve }
}
let currentDriver: 'sqlite' | 'postgres' = 'sqlite'
async function fixture(validator: StaticPreparer = validateWorkspaceProject) {
  const root = await mkdtemp(join(tmpdir(), 'arcadia-transfers-'))
  cleanups.push(() => rm(root, { recursive: true, force: true }))
  const project = await stageShippedCatalog(root)
  let storage: ReturnType<typeof openStorage>
  if (currentDriver === 'postgres') {
    const admin = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL })
    const database = `transfers_${randomUUID().replaceAll('-', '')}`
    await admin.query(`CREATE DATABASE "${database}"`)
    cleanups.push(async () => {
      try {
        await dropTestDatabase(admin, database)
      } finally {
        await admin.end()
      }
    })
    const connection = new URL(process.env.TEST_DATABASE_URL!)
    connection.pathname = `/${database}`
    storage = openStorage({ driver: 'postgres', connectionString: connection.href })
  } else storage = openStorage({ driver: 'sqlite', filename: join(root, 'db.sqlite') })
  await storage.migrate()
  cleanups.push(() => storage.close())
  const workspace: ContentWorkspace = await ContentWorkspace.open(join(root, 'workspace'), {
    resolveProject: () => project,
    bundledPackageRoot: shippedCatalogRoot,
    retentions: workspaceRetentions(storage, () => workspace.workspaceId),
  })
  cleanups.push(() => workspace.close())
  const document = { schemaVersion: 1, id: 'source', name: 'Source', packages: shippedCatalogMembers, sources: [] }
  const draft = await workspace.saveDraft({ document, expectedRevision: null })
  const version = await workspace.prepareEnvironment(
    { environmentId: 'source', expectedRevision: draft.revision },
    validateWorkspaceProject,
  )
  const auth = new ManagementAuth(storage, { serverId: 'transfer-test', workspaceId: workspace.workspaceId })
  const scope = { kind: 'workspace' as const, id: workspace.workspaceId }
  const owner = await auth.exchangeBootstrap((await auth.issueBootstrapCode('export-owner')).code)
  const viewer = await nonAdministratorSession(auth, 'viewer')
  const operations = new OperationService(storage, { ownerId: 'transfer-test' })
  await operations.ready()
  cleanups.push(() => operations.close())
  const transferRoot = join(root, 'transfers')
  const directory = join(transferRoot, `owner-${createHash('sha256').update(operations.ownerId).digest('hex')}`)
  let now = Date.now()
  const transfers = new ManagementTransfers({
    storage,
    workspace,
    operations,
    auth,
    directory: transferRoot,
    validate: validator,
    ttlMs: 1000,
    now: () => now,
  })
  await transfers.ready()
  cleanups.push(() => transfers.close())
  return {
    root,
    storage,
    workspace,
    document,
    draft: await workspace.getDraft('source'),
    version,
    scope,
    owner,
    viewer,
    operations,
    auth,
    directory,
    transferRoot,
    transfers,
    advance: (ms: number) => {
      now += ms
    },
  }
}
async function complete(operations: OperationService, id: string): Promise<Operation> {
  let operation: Operation
  await expect
    .poll(
      async () => {
        operation = await operations.get(id)
        return operation.status
      },
      { timeout: 10000 },
    )
    .not.toMatch(/^(queued|running)$/)
  return operation!
}

it('reopens SQLite and listens after torn uncommitted imports, preserving committed and unowned receipts', async () => {
  const root = await mkdtemp(join(tmpdir(), 'arcadia-import-recovery-'))
  cleanups.push(() => rm(root, { recursive: true, force: true }))
  const active: (() => Promise<unknown>)[] = []
  const close = async () => {
    for (const cleanup of active.splice(0).reverse()) await cleanup()
  }
  cleanups.push(close)
  const open = async () => {
    const storage = openStorage({ driver: 'sqlite', filename: join(root, 'server.sqlite') })
    active.push(() => storage.close())
    await storage.migrate()
    const workspace = await ContentWorkspace.open(join(root, 'workspace'))
    active.push(() => workspace.close())
    const app = createSingleProcessApp({
      port: 0,
      host: '127.0.0.1',
      serverId: 'import-recovery',
      management: { storage, workspace, transferDirectory: join(root, 'transfers') },
    })
    active.push(() => app.stop())
    await app.start()
    expect(app.httpServer.listening).toBe(true)
    return { workspace, management: app.management! }
  }
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const torn = async (env: Awaited<ReturnType<typeof open>>, bytes: string, committed: boolean) => {
    const operations = env.management.operations
    const operation = await operations.submit(
      {
        kind: 'environment.import',
        scope: managementScopeKey(env.management.workspaceScope),
        actor: { principalId: 'test' },
        idempotencyKey: randomUUID(),
        input: { environmentId: 'copy', expectedRevision: null },
      },
      async context => {
        await writeFile(join(env.workspace.root, 'imports', context.operationId + '.json'), bytes, { flag: 'wx' })
        if (committed)
          await context.commit(async () => ({ imported: false, environmentId: 'copy' }), { finalize: false })
        throw new Error('interrupted import')
      },
    )
    expect(await complete(operations, operation.id)).toMatchObject({ status: 'failed', committed })
    return operation.id
  }
  const original = await open()
  await original.workspace.saveDraft({
    document: { schemaVersion: 1, id: 'prior', name: 'Prior', packages: {}, sources: [] },
    expectedRevision: null,
  })
  const empty = await torn(original, '', false)
  const partial = await torn(original, '{"env', false)
  await close()
  for (let i = 0; i < 2; i++) {
    const { workspace } = await open()
    const quarantine = join(workspace.root, 'quarantine')
    const names = await readdir(quarantine)
    expect(names).toHaveLength(2)
    for (const [id, data] of [
      [empty, ''],
      [partial, '{"env'],
    ]) {
      expect(warn).toHaveBeenCalledWith('IMPORT_INTENT_QUARANTINED', id)
      const name = names.find(name => name.startsWith(`import-${id}-`))
      expect(name).toBeDefined()
      expect(await readFile(join(quarantine, name!), 'utf8')).toBe(data)
    }
    expect(await readdir(join(workspace.root, 'imports'))).toEqual([])
    expect((await workspace.captureSnapshot()).snapshot.drafts[0].document.id).toBe('prior')
    await close()
  }
  const before = await open()
  const committed = await torn(before, '{"co', true)
  const orphan = 'f'.repeat(64)
  await writeFile(join(before.workspace.root, 'imports', orphan + '.json'), '{"or')
  await close()
  const { workspace } = await open()
  expect(await readFile(join(workspace.root, 'imports', committed + '.json'), 'utf8')).toBe('{"co')
  expect(await readFile(join(workspace.root, 'imports', orphan + '.json'), 'utf8')).toBe('{"or')
  expect(warn).toHaveBeenCalledWith('IMPORT_RECONCILIATION_REQUIRED', committed, 'IMPORT_INTENT_INVALID')
  await expect(workspace.captureSnapshot()).rejects.toMatchObject({ code: 'WORKSPACE_SNAPSHOT_UNSETTLED' })
}, 30_000)

for (const driver of ['sqlite', 'postgres'] as const) {
  describe.skipIf(driver === 'postgres' && !process.env.TEST_DATABASE_URL)(
    `${driver} file-backed managed environment transfer operations`,
    { timeout: 30_000 },
    () => {
      beforeEach(() => {
        currentDriver = driver
      })
      it('exports a real immutable environment and downloads only a bounded artifact with no private paths in SQL', async () => {
        const env = await fixture()
        const operation = await env.transfers.export(env.owner.actor, env.version.installationId, 'export-one')
        const finished = await complete(env.operations, operation.id)
        expect(finished.status, JSON.stringify(finished)).toBe('succeeded')
        expect(finished.result).toMatchObject({
          downloadPath: `/api/management/v1/transfers/${operation.id}`,
          filename: 'environment-source.json',
        })
        const download = await env.transfers.download(env.owner.actor, operation.id)
        const bytes = await readFile(download.file)
        const bundle = JSON.parse(bytes.toString('utf8')) as EnvironmentExport
        expect(bundle.format).toBe('arcadia.environment-export/4')
        expect(bundle.document.id).toBe('source')
        expect(bundle.files.map(file => file.path).sort()).toEqual(['package-lock.json', 'package.json'])
        expect(download.bytes).toBe(bytes.length)
        expect(bytes.toString('utf8')).not.toContain(env.root)
        const rows = JSON.stringify(await env.storage.list('operations'))
        expect(rows).not.toContain(env.root)
        expect(rows).not.toContain(bundle.files[0].data)
        await download.release()
        const replay = await env.transfers.export(env.owner.actor, env.version.installationId, 'export-one')
        expect(replay.id).toBe(operation.id)
      })

      it('imports the portable bundle as a new fixed version and stores only a digest/reference in task input', async () => {
        const env = await fixture()
        const bundle = await env.workspace.exportEnvironment(env.version.installationId)
        const started = await env.transfers.import(env.owner.actor, bundle, {
          environmentId: 'copy',
          idempotencyKey: 'import-one',
        })
        const finished = await complete(env.operations, started.id)
        expect(finished.status, JSON.stringify(finished)).toBe('succeeded')
        expect(finished.result).toMatchObject({ environmentId: 'copy', status: 'ready' })
        expect(finished.committed).toBe(true)
        const result = finished.result as { installationId: string }
        expect((await env.workspace.getInstallation(result.installationId)).contentRevision).toBe(
          env.version.contentRevision,
        )
        expect(JSON.stringify(finished)).not.toContain(env.root)
        expect(JSON.stringify(finished.input)).not.toContain(bundle.files[0].data)
        expect((await env.workspace.getDraft('copy')).document.name).toBe('Source')
      })

      it('reports the incompatible package range without committing an import', async () => {
        const env = await fixture()
        const bundle = await env.workspace.exportEnvironment(env.version.installationId)
        const name = 'future-content'
        const range = '>9999.0.0'
        bundle.document.packages[name] = '1.0.0'
        const pkg = { name, version: '1.0.0', engines: { arcadia: range } }
        for (const file of bundle.files) {
          const json = JSON.parse(Buffer.from(file.data, 'base64').toString())
          if (file.path === 'package.json') json.dependencies[name] = pkg.version
          else if (file.path === 'package-lock.json') {
            json.packages[''].dependencies[name] = pkg.version
            json.packages['node_modules/' + name] = pkg
          }
          file.data = Buffer.from(JSON.stringify(json)).toString('base64')
        }
        bundle.files.push({
          path: 'node_modules/' + name + '/package.json',
          data: Buffer.from(JSON.stringify(pkg)).toString('base64'),
        })
        const started = await env.transfers.import(env.owner.actor, bundle, {
          environmentId: 'future',
          idempotencyKey: 'range-check',
        })
        const finished = await complete(env.operations, started.id)
        expect(finished.status).toBe('failed')
        expect(finished.error).toMatchObject({ code: 'ARCADIA_VERSION_INCOMPATIBLE', retryable: false })
        expect(finished.error?.message).toContain(name + ' 要求 Arcadia ' + range)
        expect((await env.workspace.listDrafts()).map(draft => draft.document.id)).toEqual(['source'])
      })

      it('rejects unprivileged export/import/download and rejects mismatched idempotency input', async () => {
        const env = await fixture()
        const bundle = await env.workspace.exportEnvironment(env.version.installationId)
        await expect(
          env.transfers.export(env.viewer.actor, env.version.installationId, 'forbidden'),
        ).rejects.toMatchObject({
          status: 403,
        })
        await expect(
          env.transfers.import(env.viewer.actor, bundle, { idempotencyKey: 'forbidden' }),
        ).rejects.toMatchObject({ status: 403 })
        const exported = await env.transfers.export(env.owner.actor, env.version.installationId, 'allowed')
        await complete(env.operations, exported.id)
        await expect(env.transfers.download(env.viewer.actor, exported.id)).rejects.toMatchObject({ status: 403 })
        await expect(env.transfers.download(env.owner.actor, '../outside')).rejects.toMatchObject({ status: 404 })
        await env.transfers.import(env.owner.actor, bundle, { environmentId: 'copy-one', idempotencyKey: 'collision' })
        await expect(
          env.transfers.import(env.owner.actor, bundle, { environmentId: 'copy-two', idempotencyKey: 'collision' }),
        ).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' })
        const pending = (await env.operations.list()).find(op => op.kind === 'environment.import')!
        await complete(env.operations, pending.id)
      })

      it('preserves the original draft and installations when an imported archive contains an escaping file', async () => {
        const env = await fixture()
        const bundle = await env.workspace.exportEnvironment(env.version.installationId)
        bundle.files.push({ path: '../outside.json', data: Buffer.from('bad').toString('base64') })
        const operation = await env.transfers.import(env.owner.actor, bundle, {
          environmentId: 'source',
          expectedRevision: env.draft.revision,
          idempotencyKey: 'bad-path',
        })
        expect((await complete(env.operations, operation.id)).status).toBe('failed')
        expect((await env.workspace.getDraft('source')).revision).toBe(env.draft.revision)
        expect((await env.workspace.listInstallations()).map(version => version.installationId)).toEqual([
          env.version.installationId,
        ])
      })

      it('cancels validation before the import commit without creating the requested draft', async () => {
        const entered = deferred(),
          proceed = deferred()
        const env = await fixture(async input => {
          const result = await validateWorkspaceProject(input)
          entered.resolve()
          await proceed.promise
          return result
        })
        const operation = await env.transfers.import(
          env.owner.actor,
          await env.workspace.exportEnvironment(env.version.installationId),
          { environmentId: 'cancelled', idempotencyKey: 'cancel-me' },
        )
        await entered.promise
        await env.operations.cancel(operation.id)
        proceed.resolve()
        expect((await complete(env.operations, operation.id)).status).toBe('cancelled')
        await expect(env.workspace.getDraft('cancelled')).rejects.toMatchObject({ code: 'ENOENT' })
        expect((await env.workspace.listInstallations()).map(version => version.installationId)).toEqual([
          env.version.installationId,
        ])
        const retry = await env.transfers.retry(env.owner.actor, operation.id, 'retry-cancelled')
        const retried = await complete(env.operations, retry.id)
        expect(retried).toMatchObject({ status: 'succeeded', attempt: 2, rootOperationId: operation.id })
        expect((await env.workspace.getDraft('cancelled')).document.id).toBe('cancelled')
      })

      it('expires downloads, protects already open downloads from GC, and removes expired artifacts', async () => {
        const env = await fixture()
        const operation = await env.transfers.export(env.owner.actor, env.version.installationId, 'expires')
        await complete(env.operations, operation.id)
        const download = await env.transfers.download(env.owner.actor, operation.id)
        const secondDownload = await env.transfers.download(env.owner.actor, operation.id)
        env.advance(5000)
        await expect(env.transfers.download(env.owner.actor, operation.id)).rejects.toMatchObject({
          code: 'TRANSFER_EXPIRED',
          status: 410,
        })
        expect((await env.transfers.cleanup()).removed).toBe(0)
        await download.release()
        await download.release()
        expect((await env.transfers.cleanup()).removed).toBe(0)
        expect((await readFile(secondDownload.file)).length).toBe(secondDownload.bytes)
        await secondDownload.release()
        expect((await env.transfers.cleanup()).removed).toBe(1)
        expect(await readdir(env.directory)).toEqual([])
      })

      it('refuses symlink artifacts', async () => {
        const env = await fixture()
        const operation = await env.transfers.export(env.owner.actor, env.version.installationId, 'tamper')
        await complete(env.operations, operation.id)
        const file = join(env.directory, `export-${operation.id}.json`)
        await rm(file)
        await symlink(join(env.root, 'db.sqlite'), file)
        await expect(env.transfers.download(env.owner.actor, operation.id)).rejects.toMatchObject({
          code: 'TRANSFER_ARTIFACT_INVALID',
        })
      })
      it('reopens completed downloads from the same owner after the management service restarts', async () => {
        const env = await fixture()
        const operation = await env.transfers.export(env.owner.actor, env.version.installationId, 'restart')
        await complete(env.operations, operation.id)
        await env.transfers.close()
        await env.operations.close()
        const operations = new OperationService(env.storage, { ownerId: 'transfer-test' })
        await operations.ready()
        cleanups.push(() => operations.close())
        const reopened = new ManagementTransfers({
          storage: env.storage,
          workspace: env.workspace,
          operations,
          auth: env.auth,
          directory: env.transferRoot,
          validate: validateWorkspaceProject,
        })
        cleanups.push(() => reopened.close())
        const download = await reopened.download(env.owner.actor, operation.id)
        expect(JSON.parse(await readFile(download.file, 'utf8')).document.id).toBe('source')
        await download.release()
      })

      it('rechecks authority inside the import commit after a long validation', async () => {
        const entered = deferred(),
          proceed = deferred()
        const env = await fixture(async input => {
          const result = await validateWorkspaceProject(input)
          entered.resolve()
          await proceed.promise
          return result
        })
        const operation = await env.transfers.import(
          env.owner.actor,
          await env.workspace.exportEnvironment(env.version.installationId),
          { environmentId: 'revoked', idempotencyKey: 'revoke-me' },
        )
        await entered.promise
        const recovery = await env.auth.exchangeBootstrap((await env.auth.issueBootstrapCode('recovery')).code)
        await env.auth.removeAdministrator(
          recovery.actor,
          env.owner.actor.principalId,
          (await env.auth.listAdministrators(recovery.actor)).revision,
        )
        proceed.resolve()
        const final = await complete(env.operations, operation.id)
        expect(final.status).toBe('failed')
        expect(final.error?.code).toBe('MANAGEMENT_FORBIDDEN')
        await expect(env.workspace.getDraft('revoked')).rejects.toMatchObject({ code: 'ENOENT' })
        expect((await env.workspace.listInstallations()).map(version => version.installationId)).toEqual([
          env.version.installationId,
        ])
      })

      it('preserves a downloadable export when the database commit succeeded but its acknowledgement was lost', async () => {
        const env = await fixture()
        const submit = env.operations.submit.bind(env.operations)
        vi.spyOn(env.operations, 'submit').mockImplementation((input, work) =>
          submit(input, context =>
            work({
              ...context,
              commit: async <T>(action: Parameters<OperationContext['commit']>[0]): Promise<T> => {
                await context.commit(action)
                throw new Error('database connection closed after commit')
              },
            }),
          ),
        )
        const operation = await env.transfers.export(env.owner.actor, env.version.installationId, 'uncertain-commit')
        const finished = await complete(env.operations, operation.id)
        expect(finished.status).toBe('succeeded')
        const download = await env.transfers.download(env.owner.actor, operation.id)
        expect(JSON.parse(await readFile(download.file, 'utf8')).format).toBe('arcadia.environment-export/4')
        await download.release()
      })
      it('serializes a renewed upload behind expiry deletion of the same content artifact', async () => {
        const env = await fixture()
        const bundle = await env.workspace.exportEnvironment(env.version.installationId)
        const previous = await env.transfers.import(env.owner.actor, bundle, {
          environmentId: 'old-copy',
          idempotencyKey: 'old-upload',
        })
        const completed = await complete(env.operations, previous.id)
        expect(completed.status).toBe('succeeded')
        env.advance(5000)
        const upload = join(env.directory, `upload-${(completed.input as { uploadId: string }).uploadId}.json`)
        const deleting = deferred(),
          proceed = deferred()
        removal.hook = async path => {
          if (typeof path === 'string' && path.endsWith(upload.split('/').at(-1)!)) {
            deleting.resolve()
            await proceed.promise
          }
        }
        const cleanup = env.transfers.cleanup()
        await deleting.promise
        const renewed = env.transfers.import(env.owner.actor, bundle, {
          environmentId: 'new-copy',
          idempotencyKey: 'new-upload',
        })
        proceed.resolve()
        await cleanup
        const operation = await renewed
        expect((await complete(env.operations, operation.id)).status).toBe('succeeded')
        expect((await env.workspace.getDraft('new-copy')).document.id).toBe('new-copy')
      })
      it('retries an export after a transient material read failure with the same task lineage', async () => {
        const env = await fixture()
        vi.spyOn(env.workspace, 'exportEnvironment').mockRejectedValueOnce(
          Object.assign(new Error('transient read'), { code: 'MATERIAL_BUSY' }),
        )
        const operation = await env.transfers.export(env.owner.actor, env.version.installationId, 'read-failure')
        expect((await complete(env.operations, operation.id)).status).toBe('failed')
        const retried = await env.transfers.retry(env.owner.actor, operation.id, 'retry-export')
        expect(await complete(env.operations, retried.id)).toMatchObject({
          status: 'succeeded',
          attempt: 2,
          rootOperationId: operation.id,
        })
        const download = await env.transfers.download(env.owner.actor, retried.id)
        expect(JSON.parse(await readFile(download.file, 'utf8')).document.id).toBe('source')
        await download.release()
      })
      it.each(['portable', 'legacy Windows'])(
        'recovers a %s import after its DB commit succeeds but the caller loses the response',
        async format => {
          const env = await fixture()
          const bundle = await env.workspace.exportEnvironment(env.version.installationId)
          const original = env.workspace.importEnvironment.bind(env.workspace)
          vi.spyOn(env.workspace, 'importEnvironment').mockImplementationOnce((archive, input, validate) =>
            original(
              archive,
              {
                ...input,
                beforeCommit: async () => {
                  await input.beforeCommit?.()
                  throw new Error('lost durable commit response')
                },
              },
              validate,
            ),
          )
          const operation = await env.transfers.import(env.owner.actor, bundle, {
            environmentId: 'recover-copy',
            idempotencyKey: 'commit-interrupted',
          })
          expect(await complete(env.operations, operation.id)).toMatchObject({ status: 'failed', committed: true })
          await expect(env.workspace.getDraft('recover-copy')).rejects.toMatchObject({ code: 'ENOENT' })
          if (format === 'legacy Windows') {
            const file = join(env.workspace.root, 'imports', operation.id + '.json')
            const receipt = JSON.parse(await readFile(file, 'utf8'))
            receipt.staging = win32.join(env.workspace.root, 'staging', receipt.staging)
            await writeFile(file, JSON.stringify({ ...receipt, expectedRevision: 'd'.repeat(64) }))
            await expect(env.transfers.retry(env.owner.actor, operation.id, 'mismatch')).rejects.toMatchObject({
              code: 'IMPORT_INTENT_INVALID',
            })
            await writeFile(file, JSON.stringify(receipt))
          }
          const resumed = await env.transfers.retry(env.owner.actor, operation.id, 'resume-commit')
          expect(resumed).toMatchObject({ id: operation.id, status: 'succeeded', committed: true })
          expect((await env.workspace.getDraft('recover-copy')).document.id).toBe('recover-copy')
          await env.transfers.cleanup()
          expect(await env.workspace.listInstallations('recover-copy')).toHaveLength(1)
          expect(await readdir(join(env.workspace.root, 'imports'))).toEqual([])
          expect((await env.workspace.captureSnapshot()).snapshot.installations).toHaveLength(2)
        },
      )
    },
  )
}
