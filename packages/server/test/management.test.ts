import { nonAdministratorSession } from './fixtures/management'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createServer } from 'node:https'
import { promisify } from 'node:util'
import { tmpdir } from 'node:os'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { openStorage, type DurableStorage } from '@arcadia-eternity/database'
import { ContentWorkspace } from '@arcadia-eternity/content-sdk/management-workspace'
import { ManagedProjects } from '@arcadia-eternity/content-sdk/managed-projects'
import { createSingleProcessApp } from '../src/runtime/app'
import { loadServerBase } from '../src/runtime/native'
import { createNpmFixture, shippedCatalogMembers, shippedCatalogRoot, stageShippedCatalog } from './fixtures/npm'
import type { Binding } from '../src/runtime/management/service'
import { workspaceRetentions } from '../../../bin/server-persistence'
import { ServerWorkshop, createWorkshopGraphCheck, parseHostRegistries } from '../src/runtime/management/workshop'
import { createWorkshopFixture } from './fixtures/workshop'

const cleanups: (() => Promise<unknown>)[] = []
beforeAll(async () => {
  await loadServerBase()
}, 60_000)
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
})
async function portableFixture(prebuilt = false) {
  const fixture = await createNpmFixture({ prebuilt })
  const manifest = JSON.parse(await readFile(join(fixture.directory, 'package.json'), 'utf8'))
  const lock = JSON.parse(await readFile(join(fixture.directory, 'package-lock.json'), 'utf8'))
  await mkdir(join(fixture.directory, 'candidates'))
  for (const [name, source] of Object.entries(manifest.dependencies as Record<string, string>)) {
    const file = source.slice(5)
    const path = 'candidates/content.tgz'
    await cp(file, join(fixture.directory, path))
    manifest.dependencies[name] = `file:${path}`
    lock.packages[''].dependencies[name] = `file:${path}`
    lock.packages[`node_modules/${name}`].resolved = `file:${path}`
  }
  await writeFile(join(fixture.directory, 'package.json'), JSON.stringify(manifest))
  await writeFile(join(fixture.directory, 'package-lock.json'), JSON.stringify(lock))
  await promisify(execFile)('npm', ['ci', '--offline', '--ignore-scripts', '--omit=dev', '--no-audit', '--no-fund'], {
    cwd: fixture.directory,
  })
  return fixture
}
async function setup(
  project?: string,
  allowThirdPartyExecution = true,
  workshop?: ServerWorkshop,
  projects?: ManagedProjects,
) {
  const directory = await mkdtemp(join(tmpdir(), 'arcadia-management-api-'))
  cleanups.push(() => rm(directory, { recursive: true, force: true }))
  const storage = openStorage({ driver: 'sqlite', filename: join(directory, 'server.sqlite') })
  await storage.migrate()
  cleanups.push(() => storage.close())
  const workspace: ContentWorkspace = await ContentWorkspace.open(join(directory, 'workspace'), {
    retentions: workspaceRetentions(storage, () => workspace.workspaceId),
    resolveProject: () => project,
    bundledPackageRoot: shippedCatalogRoot,
  })
  cleanups.push(() => workspace.close())
  const make = () =>
    createSingleProcessApp({
      port: 0,
      host: '127.0.0.1',
      serverId: 'managed-test',
      corsOrigins: ['http://admin.test'],
      management: {
        storage,
        workspace,
        secureCookies: false,
        allowThirdPartyExecution,
        workshop,
        prepareEnvironment: projects
          ? (input, validate) => projects.prepareEnvironment(workspace, input, validate)
          : undefined,
        transferDirectory: join(directory, 'transfers'),
      },
    })
  let app = make()
  cleanups.push(async () => {
    await app.stop()
  })
  await app.start()
  let url = `http://127.0.0.1:${app.address!.port}/api/management/v1`
  let cookie = '',
    csrf = ''
  const request = async (path: string, method = 'GET', body?: unknown, headers: Record<string, string> = {}) => {
    const response = await fetch(url + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Origin: 'http://admin.test',
        ...(cookie ? { Cookie: cookie, 'X-CSRF-Token': csrf } : {}),
        ...headers,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    return { response, body: await response.json() }
  }
  const login = async () => {
    const code = await app.management!.auth.issueBootstrapCode()
    const response = await request('/session/bootstrap', 'POST', { code: code.code })
    expect(response.response.status).toBe(200)
    cookie = response.response.headers.get('set-cookie')!.split(';')[0]
    csrf = response.body.csrfToken
    return code.code
  }
  await login()
  return {
    get app() {
      return app
    },
    get url() {
      return url
    },
    storage,
    workspace,
    request,
    login,
    async restart() {
      await app.stop()
      app = make()
      await app.start()
      url = `http://127.0.0.1:${app.address!.port}/api/management/v1`
    },
  }
}
async function completed(storage: DurableStorage, id: string) {
  let result: { status: string; result?: unknown; error?: unknown } | undefined
  await expect
    .poll(
      async () => {
        result = (await storage.get<{ status: string; result?: unknown; error?: unknown }>('operations', id))!.value
        return result.status
      },
      { timeout: 60000 },
    )
    .not.toMatch(/^(queued|running)$/)
  return result!
}

describe('unified management HTTP and durable environment publication', () => {
  it('limits desktop-assisted dependency previews to the trusted local session', async () => {
    const env = await setup()
    const service = env.app.management!
    service.options.desktopWorkspace = true
    const local = await service.localRequest({ method: 'GET', path: '/capabilities' })
    expect(local.body).toMatchObject({ supportedFeatures: expect.arrayContaining(['workspace.dependency-preview']) })
    expect((await env.request('/capabilities')).body.supportedFeatures).not.toContain('workspace.dependency-preview')
    const response = await env.request(
      `/workspaces/${env.workspace.workspaceId}/environments/demo/dependency-update`,
      'POST',
      {
        expectedRevision: 'demo',
        versions: { sample: '1.1.0' },
      },
    )
    expect(response.response.status).toBe(404)
  })
  it('keeps operational metadata behind separate permissions and reports the actual listening port', async () => {
    const env = await setup()
    const servers = await env.request('/servers')
    expect(servers.body.servers[0].listenAddress.port).toBe(env.app.address!.port)
    expect(servers.body.servers[0].listenAddress.port).not.toBe(0)
    const guest = await fetch(env.url.replace('/api/management/v1', '/api/v1/sessions'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profile: { id: 'private-profile', name: 'Visitor' } }),
    }).then(response => response.json())
    const players = await env.request('/servers/managed-test/players')
    expect(players.body.players).toHaveLength(1)
    expect(players.body.players[0]).toMatchObject({ name: 'Visitor', kind: 'guest', connected: false })
    expect(JSON.stringify(players.body)).not.toContain('private-profile')
    expect(JSON.stringify(players.body)).not.toContain(guest.token)
    await fetch(env.url.replace('/api/management/v1', '/api/v1/sessions'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profile: { id: 'second-private-profile', name: 'Second visitor' } }),
    })
    const firstPage = await env.request('/servers/managed-test/players?limit=1')
    expect(firstPage.body.players).toHaveLength(1)
    const secondPage = await env.request(
      '/servers/managed-test/players?limit=1&cursor=' + encodeURIComponent(firstPage.body.nextCursor),
    )
    expect(secondPage.body.players).toHaveLength(1)
    expect(secondPage.body.players[0].seatId).not.toBe(firstPage.body.players[0].seatId)
    expect((await env.request('/servers/managed-test/players?limit=10000')).response.status).toBe(422)
    const viewer = await nonAdministratorSession(env.app.management!.auth, 'viewer')
    for (const path of ['/servers/managed-test/players', '/servers/managed-test/battles']) {
      await expect(env.app.management!.request(viewer.actor, { method: 'GET', path })).rejects.toMatchObject({
        code: 'MANAGEMENT_FORBIDDEN',
      })
    }
    await expect(
      env.app.management!.request(viewer.actor, {
        method: 'POST',
        path: '/servers/managed-test/battles/unknown/terminate',
        body: { reason: 'test' },
        headers: { 'idempotency-key': 'denied' },
      }),
    ).rejects.toMatchObject({ code: 'MANAGEMENT_FORBIDDEN' })
    expect((await env.request('/servers/managed-test/battles')).body.battles).toEqual([])
  })
  it('deletes only revision-matching drafts and treats repeated termination of an ended match as one operation', async () => {
    const env = await setup()
    const path = `/workspaces/${env.workspace.workspaceId}/environments`
    const draft = {
      body: await env.workspace.saveDraft({
        document: {
          schemaVersion: 2,
          id: 'unused',
          name: 'Unused',
          packages: {},
          sources: [],
          rules: { schemaVersion: 1 },
          requires: {},
        },
        expectedRevision: null,
      }),
    }
    expect((await env.request(path + '/unused', 'DELETE', undefined, { 'If-Match': 'stale' })).response.status).toBe(
      412,
    )
    expect(
      (await env.request(path + '/unused', 'DELETE', undefined, { 'If-Match': draft.body.revision })).response.status,
    ).toBe(200)
    const route = '/servers/managed-test/battles/ended/terminate'
    const first = await env.request(route, 'POST', undefined, { 'Idempotency-Key': 'one-ended-match' })
    expect(first.response.status).toBe(202)
    const result = await completed(env.storage, first.body.id)
    expect(result).toMatchObject({ status: 'succeeded', result: { terminated: false, status: 'already-ended' } })
    const repeated = await env.request(route, 'POST', undefined, { 'Idempotency-Key': 'one-ended-match' })
    expect(repeated.body.id).toBe(first.body.id)
  })
  it('rejects forged cookies, unsigned admin claims and guest tokens over real HTTP', async () => {
    const env = await setup()
    const guestResponse = await fetch(env.url.replace('/api/management/v1', '/api/v1/sessions'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profile: { id: 'owner', name: 'Administrator' } }),
    })
    const guest = await guestResponse.json()
    expect(guestResponse.status).toBe(201)
    for (const headers of [
      { Cookie: 'arcadia_management=ae_mgt_forged' },
      { Authorization: 'Bearer eyJhbGciOiJub25lIn0.eyJyb2xlIjoiYWRtaW4iLCJhY2NvdW50SWQiOiJvd25lciJ9.' },
      { Authorization: `Bearer ${guest.token}` },
      { 'X-User-Id': 'owner', 'X-Role': 'admin' },
    ] as Record<string, string>[]) {
      expect((await fetch(env.url + '/servers', { headers })).status).toBe(401)
      expect((await fetch(env.url + '/servers/managed-test/drain', { method: 'POST', headers })).status).toBe(401)
    }
    const exchange = await fetch(env.url + '/session/account', {
      method: 'POST',
      headers: { Authorization: `Bearer ${guest.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ accountId: 'owner', principalId: 'owner', role: 'admin' }),
    })
    expect(exchange.status).toBe(401)
    expect((await exchange.json()).error.code).toBe('VERIFIED_ACCOUNT_REQUIRED')
  })

  it('does not spend the login budget on anonymous session discovery', async () => {
    const env = await setup()
    for (let i = 0; i < 15; i++) {
      const response = await fetch(env.url + '/session/refresh', {
        method: 'POST',
        headers: { Origin: 'http://admin.test' },
      })
      expect(response.status).toBe(401)
    }
    await env.login()
  })

  it('issues HttpOnly remembered-device cookies, requires an origin to refresh and clears them at logout', async () => {
    const env = await setup()
    const code = await env.app.management!.auth.issueBootstrapCode()
    const login = await env.request('/session/bootstrap', 'POST', { code: code.code, remember: true })
    const cookies = login.response.headers.getSetCookie()
    expect(cookies).toHaveLength(2)
    expect(cookies.every(value => value.includes('HttpOnly'))).toBe(true)
    const device = cookies.find(value => value.startsWith('arcadia_management_device='))!.split(';')[0]
    expect((await fetch(env.url + '/session/refresh', { method: 'POST', headers: { Cookie: device } })).status).toBe(
      403,
    )
    const refresh = await env.request('/session/refresh', 'POST', {}, { Cookie: device })
    expect(refresh.response.status).toBe(200)
    const renewed = refresh.response.headers
      .getSetCookie()
      .map(value => value.split(';')[0])
      .join('; ')
    expect((await env.request('/session/refresh', 'POST', {}, { Cookie: device })).response.status).toBe(401)
    const logout = await env.request(
      '/session/logout',
      'POST',
      {},
      { Cookie: renewed, 'X-CSRF-Token': refresh.body.csrfToken },
    )
    expect(logout.response.status).toBe(200)
    expect(logout.response.headers.getSetCookie().every(value => value.includes('Max-Age=0'))).toBe(true)
    expect((await env.request('/session/refresh', 'POST', {}, { Cookie: renewed })).response.status).toBe(401)
  })

  it('keeps guest gameplay independent from authenticated management, enforces CSRF and scope', async () => {
    const env = await setup()
    const anonymous = await fetch(env.url + '/servers')
    expect(anonymous.status).toBe(401)
    const capabilities = await fetch(env.url + '/capabilities').then(r => r.json())
    expect(capabilities.isAdministrator).toBe(false)
    expect((await env.request('/servers')).body.servers[0].id).toBe('managed-test')
    expect((await env.request('/servers/other/drain', 'POST')).response.status).toBe(404)
    expect(
      (await env.request('/servers/managed-test/drain', 'POST', {}, { 'X-CSRF-Token': 'forged' })).response.status,
    ).toBe(403)
    expect(
      (await env.request('/servers/managed-test/drain', 'POST', {}, { Origin: 'https://evil.test' })).response.status,
    ).toBe(403)
    expect((await env.request('/passkeys/options', 'POST', {}, { 'X-CSRF-Token': 'forged' })).response.status).toBe(403)
    expect((await env.request('/session')).body.csrfToken).toBeTruthy()
    expect((await env.request('/servers/managed-test/drain', 'POST')).body.draining).toBe(true)
    expect((await env.request('/servers/managed-test/drain', 'POST', { draining: false })).body.draining).toBe(false)
    const code = await env.login()
    expect((await env.request('/session/bootstrap', 'POST', { code })).response.status).toBe(401)
    expect((await env.request('/session/logout', 'POST')).response.status).toBe(200)
    expect((await env.request('/servers')).response.status).toBe(401)
  })

  it('prepares actual captured npm materials, publishes only explicitly, survives restart, and preserves installations', async () => {
    const source = await portableFixture()
    cleanups.push(() => source.dispose())
    const env = await setup(source.directory)
    const base = `/workspaces/${env.workspace.workspaceId}/environments`
    const draft = {
      body: await env.workspace.saveDraft({
        document: { schemaVersion: 1, id: 'community', name: 'Community', packages: {}, sources: [] },
        expectedRevision: null,
      }),
    }
    const prepared = await env.request(
      base + '/apply',
      'POST',
      { document: draft.body.document, expectedRevision: draft.body.revision },
      { 'Idempotency-Key': 'prepare-1' },
    )
    expect(prepared.response.status).toBe(202)
    const preparation = await completed(env.storage, prepared.body.id)
    expect(preparation.status, JSON.stringify(preparation)).toBe('succeeded')
    const version = preparation.result as { installationId: string; environmentId: string }
    expect(JSON.stringify(preparation.result)).not.toContain(source.directory)
    expect(env.app.environments.list()).toHaveLength(0)
    const created = await env.request('/servers/managed-test/bindings', 'POST', {
      environmentId: 'community',
      installationId: version.installationId,
      enabled: true,
      visibility: 'public',
      matchmakingEnabled: true,
    })
    expect(created.response.status).toBe(201)
    const path = `/servers/managed-test/bindings/${created.body.id}`
    const publication = await env.request(
      path + '/reload',
      'POST',
      { installationId: version.installationId },
      { 'If-Match': String(created.body.revision), 'Idempotency-Key': 'publish-1' },
    )
    expect(publication.response.status).toBe(202)
    expect((await completed(env.storage, publication.body.id)).status).toBe('succeeded')
    await expect.poll(() => env.app.environments.list().length).toBe(1)
    const replay = await env.request(
      path + '/reload',
      'POST',
      { installationId: version.installationId },
      { 'If-Match': String(created.body.revision), 'Idempotency-Key': 'publish-1' },
    )
    expect(replay.response.status).toBe(202)
    expect(replay.body.id).toBe(publication.body.id)
    const previousRuntime = env.app.environments.list()[0].id
    const lease = env.app.environments.acquire(previousRuntime)
    const binding = (await env.storage.get<Binding>('bindings', created.body.id))!
    expect((await env.request(path, 'PATCH', { visibility: 'private' }, { 'If-Match': '1' })).response.status).toBe(412)
    expect(
      (await env.request(path, 'PATCH', { visibility: 'private' }, { 'If-Match': String(binding.revision) })).response
        .status,
    ).toBe(200)
    expect(env.app.environments.list()).toHaveLength(0)
    expect(lease.descriptor.id).toBe(previousRuntime)
    await expect(env.workspace.clearInstallation(version.installationId)).rejects.toMatchObject({
      code: 'ENVIRONMENT_IN_USE',
    })
    await lease.release()
    await env.restart()
    const restored = (await env.request('/servers/managed-test/bindings')).body.bindings[0]
    expect(restored.environmentId).toBe(version.environmentId)
    expect(restored.condition).toBe('available')
    expect(restored.observedBootId).toBe(env.app.management!.bootId)
  }, 30000)

  it('exports and imports actual environment bundles through authenticated HTTP without exposing host paths', async () => {
    const root = await mkdtemp(join(tmpdir(), 'arcadia-management-project-'))
    cleanups.push(() => rm(root, { recursive: true, force: true }))
    const project = await stageShippedCatalog(root)
    const env = await setup(project)
    const base = `/workspaces/${env.workspace.workspaceId}`
    const draft = {
      body: await env.workspace.saveDraft({
        document: { schemaVersion: 1, id: 'exported', name: 'Exported', packages: shippedCatalogMembers, sources: [] },
        expectedRevision: null,
      }),
    }
    const prepared = await env.request(
      base + '/environments/apply',
      'POST',
      { document: draft.body.document, expectedRevision: draft.body.revision },
      { 'Idempotency-Key': 'export-prepare' },
    )
    const preparation = await completed(env.storage, prepared.body.id)
    expect(preparation.status).toBe('succeeded')
    const installationId = (preparation.result as { installationId: string }).installationId
    const preview = await env.request(`${base}/installations/${installationId}/export-preview`)
    expect(preview.body).toEqual({ revision: expect.any(String), dependencies: [] })
    const exported = await env.request(
      `${base}/installations/${installationId}/export`,
      'POST',
      { mode: { revision: preview.body.revision, locations: [] } },
      { 'Idempotency-Key': 'export-file' },
    )
    expect(exported.response.status).toBe(202)
    expect(exported.body).not.toHaveProperty('actor')
    const exportOperation = await completed(env.storage, exported.body.id)
    expect(exportOperation.status).toBe('succeeded')
    const path = (exportOperation.result as { downloadPath: string }).downloadPath.replace('/api/management/v1', '')
    const downloaded = await env.request(path)
    expect(downloaded.response.status).toBe(200)
    expect(downloaded.response.headers.get('content-disposition')).toContain('attachment')
    expect(JSON.stringify(downloaded.body)).not.toContain(project)
    const missing = await env.request(base + '/import-preview', 'POST', {
      probe: {
        lock: downloaded.body.files.find((file: { path: string }) => file.path === 'package-lock.json'),
        archives: [],
      },
    })
    expect(missing.response.status).toBe(200)
    expect(missing.body).toEqual([])
    const imported = await env.request(
      base + '/import',
      'POST',
      { bundle: downloaded.body, environmentId: 'copied' },
      { 'Idempotency-Key': 'import-file' },
    )
    expect(imported.response.status).toBe(202)
    const importOperation = await completed(env.storage, imported.body.id)
    expect(importOperation.status, JSON.stringify(importOperation)).toBe('succeeded')
    expect((importOperation.result as { environmentId: string }).environmentId).toBe('copied')
    expect((await env.request(`${base}/installations/${installationId}/references`)).response.status).toBe(404)
  }, 30000)

  it('keeps unauthorized tokens out of mutation and refuses content publication on an official-policy host', async () => {
    const source = await portableFixture(true)
    cleanups.push(() => source.dispose())
    const env = await setup(source.directory, false)
    const local = env.app.management!
    const issued = await local.auth.issueBootstrapCode()
    await local.auth.exchangeBootstrap(issued.code)
    const limited = await nonAdministratorSession(local.auth)
    const response = await fetch(env.url + '/servers/managed-test/drain', {
      method: 'POST',
      headers: { Authorization: `Bearer ${limited.token}`, 'Content-Type': 'application/json' },
      body: '{}',
    })
    expect(response.status).toBe(403)
    const draft = await env.workspace.saveDraft({
      document: { schemaVersion: 1, id: 'private', name: 'Private', packages: {}, sources: [] },
      expectedRevision: null,
    })
    const prepared = await local.localRequest({
      method: 'POST',
      path: `/workspaces/${env.workspace.workspaceId}/environments/apply`,
      body: { document: draft.document, expectedRevision: draft.revision },
      headers: { 'idempotency-key': 'p' },
    })
    const task = await completed(env.storage, (prepared.body as { id: string }).id)
    expect(task.status).toBe('succeeded')
    const version = task.result as { installationId: string }
    const created = await env.request('/servers/managed-test/bindings', 'POST', {
      environmentId: 'private',
      installationId: version.installationId,
      enabled: true,
      visibility: 'public',
    })
    const publication = await env.request(
      `/servers/managed-test/bindings/${created.body.id}/reload`,
      'POST',
      { installationId: version.installationId },
      { 'If-Match': String(created.body.revision), 'Idempotency-Key': 'official-deny' },
    )
    expect((await completed(env.storage, publication.body.id)).status).toBe('failed')
    expect(env.app.environments.list()).toHaveLength(0)
  }, 30000)
})

it('adds explicit package requirements through the owner and preserves the environment when installation fails', async () => {
  const env = await setup()
  const base = `/workspaces/${env.workspace.workspaceId}/environments`
  const created = {
    body: await env.workspace.saveDraft({
      expectedRevision: null,
      document: {
        schemaVersion: 2,
        id: 'toggle',
        name: 'Toggle',
        packages: {},
        sources: [],
        disabled: { packages: { '@test/shared': '^1.5.0' }, sources: [] },
        rules: { schemaVersion: 1 },
        requires: {},
      },
    }),
  }
  const input = { expectedRevision: created.body.revision, name: '@test/shared', version: '^1.5.0' }
  const enabled = await env.request(base + '/toggle/packages/add', 'POST', input, {
    'Idempotency-Key': 'toggle-apply',
  })
  expect(enabled.response.status).toBe(202)
  expect((await completed(env.storage, enabled.body.id)).status).toBe('failed')
  expect((await env.workspace.getDraft('toggle')).document.packages).toEqual({})
  const stale = await env.request(
    base + '/toggle/packages/add',
    'POST',
    { ...input, expectedRevision: 'stale' },
    { 'Idempotency-Key': 'toggle-stale' },
  )
  expect(stale.response.status).toBe(412)
  expect(await env.workspace.listInstallations()).toEqual([])
  expect(env.app.environments.list().filter(item => item.id !== 'official')).toEqual([])
})

it('adds a new package through the API and rejects obsolete or conflicting requests', async () => {
  const fixture = await portableFixture()
  cleanups.push(fixture.dispose)
  const env = await setup(fixture.directory)
  const draft = await env.workspace.saveDraft({
    expectedRevision: null,
    document: {
      schemaVersion: 2,
      id: 'membership',
      name: 'Membership',
      packages: {},
      sources: [],
      rules: { schemaVersion: 1 },
      requires: {},
    },
  })
  const manifest = JSON.parse(await readFile(join(fixture.directory, 'package.json'), 'utf8'))
  const name = Object.keys(manifest.dependencies)[0]
  const pkg = JSON.parse(await readFile(join(fixture.directory, 'node_modules', name, 'package.json'), 'utf8'))
  const path = `/workspaces/${env.workspace.workspaceId}/environments/membership`
  const body = { expectedRevision: draft.revision, name, version: pkg.version }
  expect((await env.request(path + '/package-state', 'POST', { ...body, enabled: true })).response.status).toBe(404)
  expect(
    (await env.request(path + '/packages/add', 'POST', { ...body, source: true })).response.status,
  ).toBeGreaterThanOrEqual(400)
  expect((await env.request(path + '/packages/remove', 'POST', { ...body, enabled: false })).response.status).toBe(422)
  const added = await env.request(path + '/packages/add', 'POST', body, { 'Idempotency-Key': 'add-new' })
  expect(added.response.status).toBe(202)
  const result = await completed(env.storage, added.body.id)
  expect(result.status, JSON.stringify(result.error)).toBe('succeeded')
  const current = await env.workspace.getDraft('membership')
  expect(current.document.packages[name]).toBe(body.version)
  const installation = await env.workspace.getInstallation('membership')
  expect(installation.members?.find(member => member.name === name)?.version).toBe(pkg.version)
  const stale = await env.request(path + '/packages/remove', 'POST', { expectedRevision: draft.revision, name })
  expect(stale.response.status).toBe(412)
  expect((await env.workspace.getDraft('membership')).revision).toBe(current.revision)
}, 30000)

describe('workshop registry checks', () => {
  async function apply(mode: 'required' | 'available', change: 'revoked' | 'listed', online = true) {
    const fixture = await portableFixture()
    cleanups.push(fixture.dispose)
    const manifest = JSON.parse(await readFile(join(fixture.directory, 'package.json'), 'utf8'))
    const lock = JSON.parse(await readFile(join(fixture.directory, 'package-lock.json'), 'utf8'))
    const name = Object.keys(manifest.dependencies)[0]
    const locked = lock.packages[`node_modules/${name}`]
    const registry = await createWorkshopFixture(
      [{ name }],
      change === 'revoked' ? [{ name, version: locked.version, reason: 'malicious' }] : [],
    )
    registry.setOnline(online)
    const state = await mkdtemp(join(tmpdir(), 'arcadia-workshop-state-'))
    cleanups.push(() => rm(state, { recursive: true, force: true }))
    const check = createWorkshopGraphCheck({
      mode,
      directory: state,
      officialSites: registry.sites,
      fetch: registry.fetch,
    })
    const env = await setup(fixture.directory, true, check)
    const document = {
      schemaVersion: 2,
      id: 'checked',
      name: 'Checked',
      packages: { [name]: manifest.dependencies[name] },
      sources: [],
      rules: { schemaVersion: 1 },
      requires: {},
    }
    const started = await env.request(
      `/workspaces/${env.workspace.workspaceId}/environments/apply`,
      'POST',
      { document, expectedRevision: null },
      { 'Idempotency-Key': `workshop-${mode}-${change}-${online}` },
    )
    expect(started.response.status).toBe(202)
    return { env, result: await completed(env.storage, started.body.id) }
  }

  it('commits a graph without revoked versions', async () => {
    const { env, result } = await apply('required', 'listed')
    expect(result.status, JSON.stringify(result.error)).toBe('succeeded')
    expect((await env.workspace.getInstallation('checked')).status).toBe('ready')
  }, 60000)

  it('rejects revoked versions before committing the environment', async () => {
    const { env, result } = await apply('required', 'revoked')
    expect(result.status).toBe('failed')
    expect((result.error as { code?: string }).code).toBe('WORKSHOP_RELEASE_REVOKED')
    expect(await env.workspace.listInstallations()).toEqual([])
  }, 120000)

  it('required mode refuses installs while the registry is unreachable; available mode proceeds', async () => {
    const required = await apply('required', 'revoked', false)
    expect(required.result.status).toBe('failed')
    expect((required.result.error as { code?: string }).code).toBe('WORKSHOP_SITES_FAILED')
    const available = await apply('available', 'listed', false)
    expect(available.result.status, JSON.stringify(available.result.error)).toBe('succeeded')
  }, 120000)
})

describe('workshop installs through management', () => {
  async function prepare(
    options: {
      revoked?: boolean
      community?: boolean
      thirdParty?: boolean
      unlisted?: boolean
      install?: boolean
      foreignSource?: boolean
    } = {},
  ) {
    const fixture = await portableFixture()
    cleanups.push(fixture.dispose)
    const manifest = JSON.parse(await readFile(join(fixture.directory, 'package.json'), 'utf8'))
    const lock = JSON.parse(await readFile(join(fixture.directory, 'package-lock.json'), 'utf8'))
    const name = Object.keys(manifest.dependencies)[0]
    const locked = lock.packages[`node_modules/${name}`]
    // The fixture installs from a captured archive; a listed npm project locks its registry tarball instead.
    const lockedSource = options.foreignSource
      ? 'git+ssh://git@github.com/elsewhere/project.git#' + 'c'.repeat(40)
      : `https://registry.npmjs.org/${name}/-/${name.split('/').pop()}-${locked.version}.tgz`
    manifest.dependencies[name] = locked.version
    await writeFile(join(fixture.directory, 'package.json'), JSON.stringify(manifest))
    for (const file of ['package-lock.json', 'node_modules/.package-lock.json']) {
      const path = join(fixture.directory, file)
      const current = JSON.parse(await readFile(path, 'utf8'))
      current.packages[`node_modules/${name}`].resolved = lockedSource
      if (current.packages['']?.dependencies) current.packages[''].dependencies[name] = locked.version
      await writeFile(path, JSON.stringify(current))
    }
    const recipe = { name: '@test/recipe', version: '1.0.0' }
    let latestRecipe = recipe.version
    const listed = [...(options.unlisted ? [] : [{ name }]), { name: recipe.name, kind: 'environment' as const }]
    const revocations = options.revoked ? [{ name, version: locked.version, reason: 'malicious' }] : []
    const official = await createWorkshopFixture(options.community ? [] : listed, options.community ? [] : revocations)
    const community = await createWorkshopFixture(listed, revocations, 'community')
    const state = await mkdtemp(join(tmpdir(), 'arcadia-workshop-install-'))
    cleanups.push(() => rm(state, { recursive: true, force: true }))
    const recipeDocument = {
      schemaVersion: 2,
      id: 'recipe-env',
      name: 'Recipe',
      packages: { [name]: manifest.dependencies[name] },
      sources: [],
      rules: { schemaVersion: 1 },
      requires: {},
    }
    const workshop = new ServerWorkshop({
      mode: 'available',
      install: options.install,
      directory: state,
      versions: async () => [{ version: latestRecipe }],
      allowThirdPartyContent: options.thirdParty ?? true,
      officialSites: official.sites,
      registries: options.community ? parseHostRegistries([{ id: 'community', site: community.site }]) : [],
      fetch: async url => (new URL(url).host.startsWith('community.') ? community : official).fetch(url),
      acquire: async (target, destination) => {
        await cp(fixture.directory, destination, { recursive: true })
        return {
          document: recipeDocument as never,
          directory: destination,
          name: target.project.name,
          version: target.version,
        }
      },
    })
    const env = await setup(fixture.directory, true, workshop)
    const base = `/workspaces/${env.workspace.workspaceId}/workshop`
    let sequence = 0
    const install = async (body: Record<string, unknown>) => {
      const started = await env.request(base + '/install', 'POST', body, { 'Idempotency-Key': `ws-${++sequence}` })
      expect(started.response.status, JSON.stringify(started.body)).toBe(202)
      return completed(env.storage, started.body.id)
    }
    return {
      env,
      base,
      name,
      version: locked.version,
      recipe,
      install,
      official,
      community,
      publishRecipe: (version: string) => (latestRecipe = version),
    }
  }
  const emptyDraft = (env: Awaited<ReturnType<typeof setup>>) =>
    env.workspace.saveDraft({
      expectedRevision: null,
      document: {
        schemaVersion: 2,
        id: 'target',
        name: 'Target',
        packages: {},
        sources: [],
        rules: { schemaVersion: 1 },
        requires: {},
      },
    })

  it('lists registries and serves the index', async () => {
    const { env, base, name } = await prepare()
    const registries = await env.request(base + '/registries')
    expect(registries.body.registries.map((item: { id: string }) => item.id)).toEqual(['official'])
    const view = await env.request(base + '/registries/official?refresh=1')
    expect(view.response.status).toBe(200)
    expect(view.body.freshness).toBe('fresh')
    expect(view.body.projects.map((item: { name: string }) => item.name)).toContain(name)
    expect((await env.request(base + '/registries/elsewhere')).response.status).toBe(404)
    expect((await env.request('/capabilities')).body.supportedFeatures).toEqual(
      expect.arrayContaining(['workspace.workshop', 'workspace.workshop.create-environment']),
    )
  }, 60000)

  it('adds an exact package version to an existing environment', async () => {
    const { env, name, version, install } = await prepare()
    const draft = await emptyDraft(env)
    const result = await install({ name, version, environmentId: 'target', expectedRevision: draft.revision })
    expect(result.status, JSON.stringify(result.error)).toBe('succeeded')
    const installation = await env.workspace.getInstallation('target')
    expect(installation.members?.find(member => member.name === name)?.version).toBe(version)
  }, 60000)

  it.each([false, true])(
    'checks a custom registry tarball with a query (foreign origin %s)',
    async foreign => {
      const fixture = await portableFixture()
      cleanups.push(fixture.dispose)
      const directory = await mkdtemp(join(tmpdir(), 'arcadia-workshop-registry-'))
      cleanups.push(() => rm(directory, { recursive: true, force: true }))
      const key = join(directory, 'key.pem')
      const cert = join(directory, 'cert.pem')
      await promisify(execFile)('openssl', [
        'req',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-days',
        '1',
        '-subj',
        '/CN=localhost',
        '-addext',
        'subjectAltName=DNS:localhost',
        '-keyout',
        key,
        '-out',
        cert,
      ])
      const manifest = JSON.parse(await readFile(join(fixture.directory, 'package.json'), 'utf8'))
      const name = Object.keys(manifest.dependencies)[0]
      const { version } = JSON.parse(await readFile(join(fixture.installedDirectory, 'package.json'), 'utf8'))
      const archive = await readFile(join(fixture.directory, 'candidates/content.tgz'))
      const integrity = 'sha512-' + createHash('sha512').update(archive).digest('base64')
      const archivePath = '/npm/download/content.tgz?revision=2'
      const requests: string[] = []
      const server = createServer({ key: await readFile(key), cert: await readFile(cert) }, (request, response) => {
        requests.push(request.url!)
        if (decodeURIComponent(request.url!) === `/npm/${name}`) {
          response.setHeader('content-type', 'application/json')
          response.end(
            JSON.stringify({
              name,
              versions: { [version]: { name, version, dist: { tarball, integrity } } },
              'dist-tags': { latest: version },
            }),
          )
        } else if (request.url === archivePath) {
          response.end(archive)
        } else {
          response.writeHead(404).end()
        }
      })
      await new Promise<void>((resolve, reject) => server.once('error', reject).listen(0, resolve))
      cleanups.push(async () => {
        server.closeAllConnections()
        await new Promise<void>(resolve => server.close(() => resolve()))
      })
      const port = (server.address() as { port: number }).port
      const registry = `https://localhost:${port}/npm/`
      const tarball = `https://${foreign ? '127.0.0.1' : 'localhost'}:${port}${archivePath}`
      const npmUserConfig = join(directory, 'test.npmrc')
      await writeFile(npmUserConfig, `cafile=${cert}\nfetch-retries=0\n`)
      const projects = new ManagedProjects(join(directory, 'projects'), {
        registry,
        bundledPackageRoot: shippedCatalogRoot,
        npmUserConfig,
        allowThirdPartyContent: true,
      })
      cleanups.push(() => projects.close())
      const index = await createWorkshopFixture([{ name }])
      const workshop = new ServerWorkshop({
        mode: 'available',
        directory,
        npm: { registry },
        allowThirdPartyContent: true,
        officialSites: index.sites,
        fetch: index.fetch,
      })
      const env = await setup(undefined, true, workshop, projects)
      const started = await env.request(
        `/workspaces/${env.workspace.workspaceId}/workshop/install`,
        'POST',
        {
          name,
          version,
          environmentId: 'target',
          expectedRevision: null,
          newEnvironmentName: '好友对战',
        },
        { 'Idempotency-Key': 'custom-registry' },
      )
      expect(started.response.status, JSON.stringify(started.body)).toBe(202)
      const result = await completed(env.storage, started.body.id)
      if (foreign) {
        expect(result.error).toMatchObject({ code: 'INSTALL_DEPENDENCY_SOURCE_MISMATCH' })
        expect(await env.workspace.listInstallations()).toEqual([])
        expect(await env.workspace.listDrafts()).toEqual([])
        expect(requests).not.toContain(archivePath)
      } else {
        expect(result.status, JSON.stringify(result.error)).toBe('succeeded')
        expect((await env.workspace.getInstallation('target')).members).toEqual(
          expect.arrayContaining([expect.objectContaining({ name, resolved: tarball, integrity })]),
        )
        const created = await env.workspace.getDraft('target')
        expect(created.document.name).toBe('好友对战')
        const duplicate = await env.request(
          `/workspaces/${env.workspace.workspaceId}/workshop/install`,
          'POST',
          { name, version, environmentId: 'target', newEnvironmentName: '另一个环境', expectedRevision: null },
          { 'Idempotency-Key': 'duplicate-create' },
        )
        expect((await completed(env.storage, duplicate.body.id)).error).toMatchObject({ code: 'REVISION_CONFLICT' })
        expect((await env.workspace.getDraft('target')).revision).toBe(created.revision)
        expect(requests).toContain(archivePath)
      }
    },
    60000,
  )

  it('creates an environment from a recipe and rejects a version range', async () => {
    const { env, recipe, install, name, publishRecipe } = await prepare()
    const result = await install({ name: recipe.name, version: recipe.version })
    expect(result.status, JSON.stringify(result.error)).toBe('succeeded')
    expect((await env.workspace.getInstallation('recipe-env')).members?.some(m => m.name === name)).toBe(true)
    const draft = await env.workspace.getDraft('recipe-env')
    const path = `/workspaces/${env.workspace.workspaceId}/environments`
    expect((await env.request(path)).body.environments).toContainEqual(
      expect.objectContaining({ document: draft.document, readOnly: true }),
    )
    const edit = await env.request(path + '/recipe-env/packages/add', 'POST', {
      expectedRevision: draft.revision,
      name,
      version: '1.0.0',
    })
    expect(edit.response.status).toBe(409)
    expect(await env.workspace.getDraft('recipe-env')).toEqual(draft)
    publishRecipe('1.1.0')
    const preview = await install({
      name: recipe.name,
      version: '1.1.0',
      environmentId: 'recipe-env',
      expectedRevision: draft.revision,
      releaseUpdate: 'preview',
    })
    expect(preview.status, JSON.stringify(preview.error)).toBe('succeeded')
    expect(preview).toMatchObject({ committed: false })
    expect(preview.result).toMatchObject({ token: expect.any(String), changes: expect.any(Array) })
    expect((await env.request(path)).body.environments).toContainEqual(
      expect.objectContaining({ environmentPackage: expect.objectContaining({ version: '1.0.0' }) }),
    )
    const updated = await install({
      name: recipe.name,
      version: '1.1.0',
      environmentId: 'recipe-env',
      expectedRevision: draft.revision,
      releaseUpdate: { token: (preview.result as { token: string }).token },
    })
    expect(updated.status, JSON.stringify(updated.error)).toBe('succeeded')
    expect(updated).toMatchObject({ committed: true })
    expect((await env.request(path)).body.environments).toContainEqual(
      expect.objectContaining({
        document: draft.document,
        readOnly: true,
        environmentPackage: expect.objectContaining({ name: recipe.name, version: '1.1.0' }),
      }),
    )
    const range = await install({ name: recipe.name, version: '^1.0.0', environmentId: 'other' })
    expect((range.error as { code?: string }).code).toBe('WORKSHOP_VERSION_INVALID')
  }, 60000)

  it('refuses revoked versions and leaves the environment unchanged', async () => {
    const { env, name, version, install, recipe } = await prepare({ revoked: true })
    const draft = await emptyDraft(env)
    const direct = await install({ name, version, environmentId: 'target', expectedRevision: draft.revision })
    expect((direct.error as { code?: string }).code).toBe('WORKSHOP_RELEASE_REVOKED')
    // The recipe itself is listed, but its pinned graph contains the revoked package.
    const viaRecipe = await install({ name: recipe.name, version: recipe.version })
    expect((viaRecipe.error as { code?: string }).code).toBe('WORKSHOP_RELEASE_REVOKED')
    expect(await env.workspace.listInstallations()).toEqual([])
    expect((await env.workspace.getDraft('target')).revision).toBe(draft.revision)
    const view = await env.request(`/workspaces/${env.workspace.workspaceId}/workshop/registries/official`)
    expect(view.body.revocations).toHaveLength(1)
  }, 60000)

  it('installs from a host-configured third-party index without marking its projects official', async () => {
    const { env, base, name, version, install } = await prepare({ community: true })
    const registries = await env.request(base + '/registries')
    expect(registries.body.registries.map((item: { id: string }) => item.id)).toEqual(['official', 'community'])
    const view = await env.request(base + '/registries/community?refresh=1')
    expect(view.body.projects.every((item: { official: boolean }) => !item.official)).toBe(true)
    const draft = await emptyDraft(env)
    const fromOfficial = await install({
      name,
      version,
      environmentId: 'target',
      expectedRevision: draft.revision,
    })
    expect((fromOfficial.error as { code?: string }).code).toBe('WORKSHOP_PROJECT_UNKNOWN')
    const result = await install({
      registry: 'community',
      name,
      version,
      environmentId: 'target',
      expectedRevision: draft.revision,
    })
    expect(result.status, JSON.stringify(result.error)).toBe('succeeded')
    expect(parseHostRegistries([])).toEqual([])
    for (const value of [
      [{ id: 'official', site: 'https://x.test/' }],
      [{ id: 'community', site: 'http://x.test/' }],
      [{ id: 'community', site: 'https://x.test/', key: 'x' }],
    ])
      expect(() => parseHostRegistries(value)).toThrow()
  }, 60000)

  it('refuses non-official releases before downloading when the host forbids third-party content', async () => {
    const { recipe, install } = await prepare({ thirdParty: false })
    const result = await install({ name: recipe.name, version: recipe.version })
    expect((result.error as { code?: string }).code).toBe('THIRD_PARTY_CONTENT_NOT_AUTHORIZED')
  }, 60000)

  it('refuses recipes whose pinned graph contains packages no index lists', async () => {
    const { env, recipe, install } = await prepare({ unlisted: true })
    const result = await install({ name: recipe.name, version: recipe.version })
    expect((result.error as { code?: string }).code).toBe('WORKSHOP_DEPENDENCY_UNLISTED')
    expect(await env.workspace.listInstallations()).toEqual([])
  }, 60000)

  it('keeps browsing when the host disables installs', async () => {
    const { env, base, name, version } = await prepare({ install: false })
    expect((await env.request(base + '/registries/official?refresh=1')).body.freshness).toBe('fresh')
    const features = (await env.request('/capabilities')).body.supportedFeatures
    expect(features).toContain('workspace.workshop')
    expect(features).not.toContain('workspace.workshop.install')
    const started = await env.request(base + '/install', 'POST', { name, version }, { 'Idempotency-Key': 'disabled' })
    expect(started.response.status).toBe(403)
    expect(started.body.error.code).toBe('WORKSHOP_INSTALL_DISABLED')
  }, 60000)

  it('refuses to install into a published environment', async () => {
    const { env, base, name, version } = await prepare()
    const draft = await emptyDraft(env)
    await env.storage.create('bindings', {
      id: 'published-target',
      scope: 'server:managed-test',
      value: {
        serverId: 'managed-test',
        workspaceId: env.workspace.workspaceId,
        environmentId: 'target',
        executionPolicy: 'server',
        enabled: true,
        visibility: 'public',
        matchmakingEnabled: true,
        condition: 'available',
        observedBootId: 'test',
      },
    })
    const started = await env.request(
      base + '/install',
      'POST',
      { name, version, environmentId: 'target', expectedRevision: draft.revision },
      { 'Idempotency-Key': 'published' },
    )
    expect(started.response.status).toBe(202)
    const result = await completed(env.storage, started.body.id)
    expect(result).toMatchObject({
      status: 'failed',
      error: { code: 'WORKSHOP_ENVIRONMENT_PUBLISHED' },
    })
    expect((await env.workspace.getDraft('target')).revision).toBe(draft.revision)
  }, 60000)

  it('refuses a listed package installed from a source other than its declaration', async () => {
    const { env, name, version, install } = await prepare({ foreignSource: true })
    const draft = await emptyDraft(env)
    const result = await install({ name, version, environmentId: 'target', expectedRevision: draft.revision })
    expect((result.error as { code?: string }).code).toBe('WORKSHOP_SOURCE_MISMATCH')
    expect((await env.workspace.getDraft('target')).revision).toBe(draft.revision)
  }, 60000)
})
