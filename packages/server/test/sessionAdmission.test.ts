import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openStorage, SQLAccountDirectory } from '@arcadia-eternity/database'
import { ContentWorkspace } from '@arcadia-eternity/content-sdk/management-workspace'
import type { ServerSession } from '@arcadia-eternity/protocol'
import { io } from 'socket.io-client'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import { createSingleProcessApp } from '../src/runtime/app'
import { AccountLoginSessions } from '../src/runtime/accounts/login-sessions'
import { loadServerBase } from '../src/runtime/native'

const serverId = 'admission'
const origin = 'https://game.test'
const profile = { id: 'local', name: 'Player' }
const cleanups: (() => Promise<unknown> | void)[] = []
beforeAll(async () => {
  await loadServerBase()
}, 60_000)
afterEach(async () => {
  vi.restoreAllMocks()
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
})

async function fixture(options: { maxSessions?: number; proxy?: boolean; management?: boolean } = {}) {
  const storage = openStorage({ driver: 'sqlite', filename: ':memory:' })
  cleanups.push(() => storage.close())
  await storage.migrate()
  const directory = new SQLAccountDirectory(storage, serverId)
  const unused = async (): Promise<never> => {
    throw Error('Unexpected provider call')
  }
  let workspace: ContentWorkspace | undefined
  if (options.management) {
    const root = await mkdtemp(join(tmpdir(), 'management-admission-'))
    cleanups.push(() => rm(root, { recursive: true, force: true }))
    workspace = await ContentWorkspace.open(root, { retentions: { list: async () => [] } })
    cleanups.push(() => workspace!.close())
  }
  const begin = vi.fn(async () => ({ challengeId: 'challenge', expiresAt: Date.now() + 60_000 }))
  const app = createSingleProcessApp({
    port: 0,
    host: '127.0.0.1',
    cleanupIntervalMs: 300_000,
    serverId,
    publicOrigin: origin,
    corsOrigins: [origin],
    maxSessions: options.maxSessions,
    admissionTrustedProxyAddresses: options.proxy ? ['127.0.0.1'] : undefined,
    accounts: {
      directory,
      email: { providerId: 'email', begin, verify: unused },
      github: { providerId: 'github', callbackOrigins: [origin], begin: unused, verify: unused },
    },
    management: workspace ? { storage, workspace } : undefined,
  })
  cleanups.push(() => app.stop())
  await app.start()
  const base = `http://127.0.0.1:${app.address!.port}`
  const logins = new AccountLoginSessions(storage, app.sessions)
  async function player(id: number) {
    const { accountId } = await directory.resolveOrCreate({
      providerId: 'email',
      issuer: 'mailto',
      subject: `player${id}@example.test`,
      verifiedAt: Date.now(),
    })
    return { accountId, session: app.sessions.issueVerifiedAccount(profile, accountId) }
  }
  async function connect(session: ServerSession) {
    const socket = io(base, { auth: { token: session.token }, transports: ['websocket'], reconnection: false })
    cleanups.push(() => {
      socket.disconnect()
    })
    await new Promise<void>((resolve, reject) => socket.once('connect', resolve).once('connect_error', reject))
    return socket
  }
  function post(path: string, body: object, token?: string, forwarded?: string) {
    return fetch(base + path, {
      method: 'POST',
      headers: {
        Origin: origin,
        'Content-Type': 'application/json',
        ...(token && { Authorization: 'Bearer ' + token }),
        ...(forwarded && { 'X-Forwarded-For': forwarded }),
      },
      body: JSON.stringify(body),
    })
  }
  return { app, directory, logins, player, connect, post, base, begin }
}

it('isolates verified account discovery across players and keeps interactive login attempts bounded', async () => {
  const { app, player, post } = await fixture({ management: true })
  const auth = app.management!.auth
  const owner = await auth.exchangeBootstrap((await auth.issueBootstrapCode()).code)
  const exchange = (token: string, forwarded?: string) =>
    post('/api/management/v1/session/account', { accountId: 'forged' }, token, forwarded)
  for (let i = 0; i < 10; i++) expect((await exchange((await player(i)).session.token)).status).toBe(403)
  const admin = await player(10)
  const roster = await auth.listAdministrators(owner.actor)
  await auth.addAdministrator(owner.actor, { accountId: admin.accountId }, roster.revision)
  const login = await exchange(admin.session.token)
  expect(login.status).toBe(200)
  expect(login.headers.get('set-cookie')).toContain('HttpOnly')
  // A new tab and new (untrusted) forwarded IP share the original account's budget.
  for (let i = 1; i <= 10; i++)
    expect((await exchange((await player(0)).session.token, `192.0.2.${i}`)).status).toBe(i < 10 ? 403 : 429)
  const code = await auth.issueBootstrapCode()
  expect((await post('/api/management/v1/session/bootstrap', { code: code.code })).status).toBe(200)
  for (let i = 1; i <= 10; i++) expect((await exchange('invalid', `192.0.2.${i}`)).status).toBe(i < 10 ? 401 : 429)
  expect((await exchange(admin.session.token)).status).toBe(200)
})

it('uses one rewritten IP only from an explicitly trusted peer for guest and proof admission', async () => {
  const { post, begin } = await fixture({ proxy: true })
  const guest = (ip?: string) => post('/api/v1/sessions', { profile }, undefined, ip)
  const proof = (ip: string) =>
    post('/api/v1/auth/email/challenges', { email: 'player@example.test', intent: 'login' }, undefined, ip)
  for (let i = 0; i < 60; i++) expect((await guest('192.0.2.1')).status).toBe(201)
  expect((await proof('192.0.2.1')).status).toBe(429)
  expect((await proof('192.0.2.2')).status).toBe(201)
  expect(begin).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ source: '192.0.2.2' }))
  for (let i = 0; i < 60; i++) expect((await guest()).status).toBe(201)
  for (const ip of ['192.0.2.2, 127.0.0.1', 'invalid', '192.0.2.2:80', 'fe80::1%abc'])
    expect((await guest(ip)).status).toBe(429)
})

it('recovers evicted tabs without sharing seats, renewing expiry or revoking a different account', async () => {
  const { app, player, logins, base, post } = await fixture({ maxSessions: 2 })
  const first = (await player(1)).session
  const device = (await logins.remember(first, {}))!
  const second = (await logins.restoreBrowser(device.token))!
  const third = (await logins.restoreBrowser(device.token))!
  expect(new Set([first.seatId, second.seatId, third.seatId]).size).toBe(3)
  expect(app.sessions.authenticate(first.token)).toBeUndefined()
  expect(app.sessions.capacity).toEqual({ used: 2, limit: 2, rejections: 0, evictions: 1 })
  const request = (session: ServerSession, method = 'GET') =>
    fetch(base + '/api/v1/session', { method, headers: { Authorization: 'Bearer ' + session.token } })
  expect(await (await request(first)).json()).toEqual(first)
  const profileChange = await post('/api/v1/session/profile', { profile: { id: 'new', name: 'New' } }, first.token)
  const updated = (await profileChange.json()) as ServerSession
  expect(updated.seatId).not.toBe(first.seatId)
  expect(await logins.resume(second.token)).toEqual(second)
  expect(await logins.resume(third.token)).toEqual(third)
  expect(app.sessions.authenticate(first.token)).toBeUndefined()
  expect(await (await request(first)).json()).toEqual(updated)
  const other = (await player(2)).session
  const otherDevice = (await logins.remember(other, {}))!
  expect((await request(second, 'DELETE')).status).toBe(204)
  expect((await request(second)).status).toBe(401)
  await logins.revoke(first.token, otherDevice.token)
  expect((await logins.restoreBrowser(otherDevice.token))?.principal).toEqual(other.principal)
  expect((await logins.restoreBrowser(device.token))?.principal).toEqual(first.principal)
  expect(await logins.resume(first.token)).toBeUndefined()
})

it('protects connected and briefly disconnected sessions, then releases only the idle seat', async () => {
  const { app, player, connect, logins } = await fixture({ maxSessions: 2 })
  const owner = (await player(1)).session
  const device = (await logins.remember(owner, {}))!
  const idle = (await logins.restoreBrowser(device.token))!
  const host = await connect(owner)
  const visitor = await connect(idle)
  const created = await host.timeout(3000).emitWithAck('createPrivateRoom', { config: {} })
  expect(created.status).toBe('SUCCESS')
  const restore = () => logins.restoreBrowser(device.token)
  await expect(restore()).rejects.toMatchObject({ code: 'SESSION_CAPACITY' })
  visitor.disconnect()
  host.disconnect()
  await expect.poll(() => app.rooms.onlinePlayers).toBe(0)
  await expect(restore()).rejects.toMatchObject({ code: 'SESSION_CAPACITY' })
  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 60_001)
  await expect(restore()).resolves.toMatchObject({ principal: owner.principal })
  clock.mockRestore()
  expect(app.sessions.capacity).toEqual({ used: 2, limit: 2, rejections: 2, evictions: 1 })
  expect(app.sessions.authenticate(idle.token)).toBeUndefined()
  const reconnected = await connect(owner)
  expect(await reconnected.timeout(3000).emitWithAck('getCurrentPrivateRoom')).toMatchObject({
    status: 'SUCCESS',
    data: { config: { hostPlayerId: owner.seatId, roomCode: created.data.roomCode } },
  })
  const recovered = await connect(idle)
  expect(app.sessions.authenticate(idle.token)).toEqual(idle)
  expect(await recovered.timeout(3000).emitWithAck('getCurrentPrivateRoom')).toEqual({ status: 'SUCCESS', data: null })
})
