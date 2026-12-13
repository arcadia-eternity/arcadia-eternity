import { once } from 'node:events'
import { request } from 'node:http'
import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import {
  administrator,
  catalog,
  command,
  directories,
  getBindings,
  start,
  stop,
  type Binding,
  type Server,
} from './server-cli-fixture'

it.skipIf(process.platform === 'win32')(
  'releases the workspace after repeated SIGTERM mid-upload',
  async () => {
    const directory = await mkdtemp(join(tmpdir(), 'server-shutdown-'))
    directories.push(directory)
    const { child, origin } = await start(directory, ['--offline-content'])
    const owner = join(directory, 'workspace', 'workspace-owner.json')
    expect(JSON.parse(await readFile(owner, 'utf8')).pid).toBe(child.pid)
    const upload = request(origin + '/api/v1/sessions', {
      method: 'POST',
      headers: { Expect: '100-continue', 'Content-Type': 'application/json', 'Content-Length': 100 },
    })
    upload.on('error', () => {})
    try {
      const accepted = once(upload, 'continue')
      upload.write('{')
      await accepted
      let repeated = false
      child.stdout!.on('data', chunk => {
        if (chunk.toString().includes('Stopping server')) repeated = child.kill('SIGTERM')
      })
      await stop(child)
      expect(repeated).toBe(true)
      expect(child.signalCode).toBeNull()
      expect(child.exitCode).toBe(0)
      await expect(readFile(owner)).rejects.toMatchObject({ code: 'ENOENT' })
    } finally {
      upload.destroy()
    }
  },
  90_000,
)

it('runs guest management with SQLite, one-use owner login, restart identity, and offline backup/clone', async () => {
  const root = await mkdtemp(join(tmpdir(), 'arcadia-management-cli-'))
  directories.push(root)
  const directory = join(root, 'server')
  const first = await start(directory, ['--offline-content'])
  const identity = JSON.parse(await readFile(join(directory, 'identity.json'), 'utf8')).serverId
  expect((await (await fetch(first.origin + '/api/v1/server-info')).json()).serverId).toBe(identity)
  expect((await fetch(first.origin + '/api/management/v1/servers')).status).toBe(401)
  const login = await command(['admin', 'login-code', '--data-dir', directory])
  expect(login.serverId).toBe(identity)
  const exchange = () =>
    fetch(first.origin + '/api/management/v1/session/bootstrap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: login.code }),
    })
  const response = await exchange()
  expect(response.status).toBe(200)
  expect(response.headers.get('set-cookie')).toContain('HttpOnly')
  expect((await exchange()).status).toBe(401)
  await stop(first.child)
  const second = await start(directory, ['--offline-content', '--matchmaking-order', 'training-120,builtin-server'])
  const published = await catalog(second.origin)
  expect(published.find(item => item.environmentId === 'training-120')?.matchmakingPriority).toBe(2)
  expect(published.find(item => item.isDefault)).toMatchObject({
    environmentId: 'builtin-server',
    matchmakingPriority: 1,
  })
  expect(published.find(item => item.environmentId === 'random-battle')?.matchmakingPriority).toBeUndefined()
  expect((await (await fetch(second.origin + '/api/v1/server-info')).json()).serverId).toBe(identity)
  const originalRequest = await administrator(second.origin, directory)
  const originalServer = (await originalRequest<{ servers: Server[] }>('/servers')).servers[0]
  const originalBinding = (await getBindings(originalRequest, originalServer)).find(
    item => item.id === originalServer.defaultBindingId,
  )!
  const getBuiltins = async (request: typeof originalRequest, workspaceId: string) => {
    const { environments } = await request<{ environments: { builtin?: boolean; document: { id: string } }[] }>(
      `/workspaces/${workspaceId}/environments`,
    )
    return environments
      .filter(item => item.builtin)
      .map(item => item.document.id)
      .sort()
  }
  const originalBuiltinIds = await getBuiltins(originalRequest, originalServer.workspaceId)
  expect(originalBuiltinIds).toHaveLength(3)
  await stop(second.child)
  const backup = join(root, 'backup.json')
  await command(['backup', 'create', '--data-dir', directory, '--file', backup])
  const clone = await command(['backup', 'clone', '--file', backup, '--target', join(root, 'clone')])
  expect(clone.serverId).not.toBe(identity)
  const restored = await command(['backup', 'restore', '--file', backup, '--target', join(root, 'restored')])
  expect(restored.serverId).toBe(identity)
  for (const [mode, result] of [
    ['clone', clone],
    ['restored', restored],
  ] as const) {
    const target = join(root, mode)
    const running = await start(target, ['--offline-content'])
    const request = await administrator(running.origin, target)
    const server = (await request<{ servers: Server[] }>('/servers')).servers[0]
    const bindings = (await request<{ bindings: Binding[] }>(`/servers/${server.id}/bindings`)).bindings
    expect(await getBuiltins(request, server.workspaceId)).toEqual(originalBuiltinIds)
    expect(server.id).toBe(result.serverId)
    expect(bindings.map(item => item.environmentId).sort()).toEqual(originalBuiltinIds)
    const defaultBinding = bindings.find(item => item.id === server.defaultBindingId)!
    expect(defaultBinding).toMatchObject({
      enabled: true,
      visibility: 'public',
      matchmakingEnabled: true,
      condition: 'available',
    })
    if (mode === 'clone') {
      expect(server.workspaceId).not.toBe(originalServer.workspaceId)
      expect(defaultBinding.id).not.toBe(originalBinding.id)
      expect(defaultBinding.environmentId).toBe(originalBinding.environmentId)
    } else {
      expect(server.workspaceId).toBe(originalServer.workspaceId)
      expect(defaultBinding.id).toBe(originalBinding.id)
      expect(defaultBinding.environmentId).toBe(originalBinding.environmentId)
    }
    expect(await catalog(running.origin)).toHaveLength(3)
    await stop(running.child)
  }
}, 150_000)
