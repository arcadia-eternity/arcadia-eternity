import { PROTOCOL_VERSION } from '@arcadia-eternity/protocol'
import { describe, expect, it, vi } from 'vitest'
import {
  ServerSessionClient,
  captureOAuthCallbackAtBoot,
  consumeOAuthCallback,
  takeBootOAuthCallback,
  type SessionStorage,
  normalizeServerUrl,
} from '../serverSession'
import type { ServerInfo, ServerSession } from '@arcadia-eternity/protocol'

const profile = { id: 'shared-public-local-id', name: 'Player' }
const info: ServerInfo = {
  serverId: 'server-a',
  bootId: 'boot-1',
  authModes: ['guest', 'account'],
  accountProviders: ['email', 'github'],
  protocolVersion: PROTOCOL_VERSION,
}
const makeSession = (seatId: string, changes: Partial<ServerSession> = {}): ServerSession => ({
  ...info,
  sessionId: `session-${seatId}`,
  seatId,
  token: `secret-${seatId}`,
  principal: { kind: 'guest', guestId: `guest-${seatId}` },
  profile,
  expiresAt: Date.now() + 60_000,
  ...changes,
})
const storage = (): SessionStorage => {
  const entries = new Map<string, string>()
  return {
    getItem: k => entries.get(k) ?? null,
    setItem: (k, v) => {
      entries.set(k, v)
    },
    removeItem: k => {
      entries.delete(k)
    },
  }
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const requester = () => vi.fn<typeof fetch>()

describe('server session identity boundaries', () => {
  it('requests a client update only for a newer server protocol, before sending a profile', async () => {
    const request = requester().mockResolvedValueOnce(json({ ...info, protocolVersion: PROTOCOL_VERSION + 1 }))
    const client = new ServerSessionClient('https://game.example/api/v1', storage(), request)
    await expect(client.ensure(profile)).rejects.toThrow('请更新客户端')
    expect(request).toHaveBeenCalledTimes(1)
  })
  it('rejects a server with the previous protocol before opening a session', async () => {
    const request = requester().mockResolvedValueOnce(json({ ...info, protocolVersion: PROTOCOL_VERSION - 1 }))
    const client = new ServerSessionClient('https://game.example/api/v1', storage(), request)
    await expect(client.ensure(profile)).rejects.toThrow('服务器协议版本不兼容，请等待服务器更新')
    expect(request).toHaveBeenCalledTimes(1)
  })
  it('clears retired in-memory credentials even when storage removal fails', async () => {
    const data = storage()
    const request = requester()
      .mockResolvedValueOnce(json(info))
      .mockResolvedValueOnce(json(makeSession('old')))
    const client = new ServerSessionClient('https://game.example/api/v1', data, request)
    await client.ensure(profile)
    data.removeItem = () => {
      throw new Error('storage unavailable')
    }
    expect(() => client.dispose()).toThrow('storage unavailable')
    expect(client.session).toBeNull()
    expect(client.info).toBeNull()
    await expect(client.ensure(profile)).rejects.toThrow('会话操作已取消')
  })
  it('clears GitHub authorization code and state from the visible URL before another operation can run', () => {
    let visibleUrl = 'https://game.example/account?code=one-time-code&state=state-1&tab=account#profile'
    const replaceState = vi.fn((_state: unknown, _unused: string, url: string | URL | null | undefined) => {
      visibleUrl = `https://game.example${url}`
    })
    const callback = consumeOAuthCallback({ href: visibleUrl }, { state: { route: 'account' }, replaceState })
    expect(callback).toEqual({ code: 'one-time-code', state: 'state-1', error: null })
    expect(visibleUrl).toBe('https://game.example/account#profile')
    expect(replaceState).toHaveBeenCalledOnce()
  })

  it('also removes provider error details and opaque callback fields from browser history', () => {
    let visibleUrl =
      'https://game.example/account?error=access_denied&error_description=private-detail&iss=https%3A%2F%2Fissuer.example&session_state=opaque&tab=account'
    const replaceState = vi.fn((_state: unknown, _unused: string, url: string | URL | null | undefined) => {
      visibleUrl = `https://game.example${url}`
    })
    const callback = consumeOAuthCallback({ href: visibleUrl }, { state: null, replaceState })
    expect(callback).toEqual({ code: null, state: null, error: 'access_denied' })
    expect(visibleUrl).toBe('https://game.example/account')
  })

  it('captures an account callback before bootstrap and delivers it only once', () => {
    let visibleUrl = 'https://game.example/account?code=one-time-code&state=state-1'
    const replaceState = vi.fn((_state: unknown, _unused: string, url: string | URL | null | undefined) => {
      visibleUrl = `https://game.example${url}`
    })
    captureOAuthCallbackAtBoot({ href: visibleUrl }, { state: null, replaceState })
    expect(visibleUrl).toBe('https://game.example/account')
    expect(takeBootOAuthCallback()).toEqual({ code: 'one-time-code', state: 'state-1', error: null })
    expect(takeBootOAuthCallback()).toBeNull()
  })

  it('normalizes origins and strips query credentials without collapsing server base paths', () => {
    expect(normalizeServerUrl('wss://EXAMPLE.com:443/game/api/v1/?token=unsafe#id')).toBe(
      'https://example.com/game/api/v1',
    )
  })

  it('restores the authorized seat after page refresh without posting a public UID to claim it', async () => {
    const store = storage()
    const request = requester()
      .mockResolvedValueOnce(json(info))
      .mockResolvedValueOnce(json(makeSession('seat-1')))
    await new ServerSessionClient('https://game.example/api/v1', store, request).ensure(profile)
    request.mockResolvedValueOnce(json(info)).mockResolvedValueOnce(json(makeSession('seat-1')))
    const restored = await new ServerSessionClient('https://game.example/api/v1', store, request).ensure(profile)
    expect(restored.seatId).toBe('seat-1')
    const [url, init] = request.mock.calls[3]
    expect(url).toBe('https://game.example/api/v1/session')
    expect(init?.headers).toMatchObject({ Authorization: 'Bearer secret-seat-1' })
    expect(init?.body).toBeUndefined()
  })

  it('discards malformed tab sessions before retrying browser recovery without a bearer token', async () => {
    const origin = 'https://game.example'
    const base = origin + '/api/v1'
    const key = 'server-session:' + encodeURIComponent(base) + ':' + info.serverId
    const valid = makeSession('seat')
    const account = makeSession('new', { principal: { kind: 'account', accountId: 'a1' } })
    const malformed = [
      '{',
      ...['serverId', 'bootId', 'sessionId', 'seatId', 'token', 'principal', 'profile', 'expiresAt'].map(field =>
        JSON.stringify({ ...valid, [field]: undefined }),
      ),
      ...[
        { serverId: 'other' },
        { token: 1 },
        { seatId: '' },
        { expiresAt: 'never' },
        { principal: { kind: 'unknown' } },
        { principal: { kind: 'account', guestId: 'g1' } },
        { principal: { kind: 'guest', guestId: 1 } },
        { profile: { id: 'profile' } },
        { profile: { name: 'Player' } },
      ].map(changes => JSON.stringify({ ...valid, ...changes })),
    ]
    vi.stubGlobal('location', new URL(origin))
    try {
      const browserInfo = { ...info, browserLoginOrigin: origin }
      for (const broken of malformed) {
        const data = storage()
        data.setItem(key, broken)
        data.setItem('local-profile', JSON.stringify(profile))
        const request = requester()
          .mockResolvedValueOnce(json(browserInfo))
          .mockResolvedValueOnce(json({ session: null }))
          .mockResolvedValueOnce(json(browserInfo))
          .mockResolvedValueOnce(json({ session: account }))
        const client = new ServerSessionClient(base, data, request)
        expect((await client.refresh()).session).toBeNull()
        expect(data.getItem(key)).toBeNull()
        expect((await client.refresh()).session).toEqual(account)
        expect(data.getItem('local-profile')).toBe(JSON.stringify(profile))
        for (const index of [1, 3]) {
          expect(request.mock.calls[index][0]).toBe(base + '/auth/browser-session')
          expect(request.mock.calls[index][1]?.headers).not.toHaveProperty('Authorization')
        }
      }
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('lets the server verify an expired-looking account credential from a previous boot', async () => {
    const base = 'https://game.example/api/v1'
    const data = storage()
    const old = makeSession('old', { principal: { kind: 'account', accountId: 'a1' }, bootId: 'old', expiresAt: 1 })
    const renewed = makeSession('renewed', { principal: old.principal })
    data.setItem('server-session:' + encodeURIComponent(base) + ':' + info.serverId, JSON.stringify(old))
    const request = requester().mockResolvedValueOnce(json(info)).mockResolvedValueOnce(json(renewed))
    const client = new ServerSessionClient(base, data, request)
    expect((await client.refresh()).session).toEqual(renewed)
    expect(request.mock.calls[1][1]?.headers).toMatchObject({ Authorization: 'Bearer ' + old.token })
  })

  it('isolates two tabs even when they share the same local profile UID', async () => {
    const request = requester()
      .mockResolvedValueOnce(json(info))
      .mockResolvedValueOnce(json(makeSession('seat-1')))
      .mockResolvedValueOnce(json(info))
      .mockResolvedValueOnce(json(makeSession('seat-2')))
    const first = await new ServerSessionClient('https://game.example/api/v1', storage(), request).ensure(profile)
    const second = await new ServerSessionClient('https://game.example/api/v1', storage(), request).ensure(profile)
    expect(first.profile.id).toBe(second.profile.id)
    expect(first.seatId).not.toBe(second.seatId)
  })

  it('never sends credentials to another origin or API mount even if serverId is reused', async () => {
    const store = storage()
    const request = requester()
    for (const url of [
      'https://one.example/api/v1',
      'https://two.example/api/v1',
      'https://one.example/other/api/v1',
    ]) {
      request.mockResolvedValueOnce(json(info)).mockResolvedValueOnce(json(makeSession(url)))
      await new ServerSessionClient(url, store, request).ensure(profile)
    }
    expect(request.mock.calls.every(([, init]) => !(init?.headers as Record<string, string>).Authorization)).toBe(true)
  })

  it('restores GitHub login in a second tab on the paired HTTPS backend only', async () => {
    const site = 'https://game.example'
    const backend = 'https://api.other.test'
    const base = backend + '/api/v1'
    vi.stubGlobal('location', new URL(site))
    try {
      const browserInfo = { ...info, browserLoginOrigin: site }
      const principal = { kind: 'account', accountId: 'player' } as const
      const first = makeSession('first', { principal })
      const second = makeSession('second', { principal })
      let remembered = false
      const request = requester().mockImplementation(async (input, init) => {
        const path = String(input).slice(base.length)
        if (path === '/server-info') return json(browserInfo)
        if (path === '/auth/browser-session') return json({ session: remembered ? second : null })
        if (path === '/auth/github/authorizations')
          return json({ state: 'state', browserSecret: 'test', expiresAt: Date.now() + 60000 })
        if (path === '/auth/github/complete') {
          remembered = init?.credentials === 'include' && JSON.parse(init.body as string).rememberBrowser === true
          return json({ session: first })
        }
        if (path === '/sessions') return json(makeSession('guest'))
        if (path === '/session' && init?.method === 'DELETE') return new Response(null, { status: 204 })
        throw new Error(`Unexpected path ${path}`)
      })
      const original = new ServerSessionClient(base, storage(), request, undefined, backend)
      await original.startGitHub('login')
      expect(await original.completeGitHub('state', 'code', profile)).toEqual(first)
      const other = new ServerSessionClient(base, storage(), request, undefined, backend)
      expect(await other.ensure(profile)).toEqual(second)
      expect(original.session).toEqual(first)
      await other.logout()
      expect(request.mock.calls.filter(([, init]) => init?.credentials === 'include').map(([url]) => url)).toEqual([
        base + '/auth/browser-session',
        base + '/auth/github/complete',
        base + '/auth/browser-session',
        base + '/session',
      ])
      expect(JSON.parse(request.mock.calls[3][1]?.body as string)).toMatchObject({ rememberBrowser: true })
      expect(request.mock.calls[5][1]?.headers).not.toHaveProperty('Authorization')
      expect(JSON.parse(request.mock.calls[6][1]?.body as string)).toEqual({ forgetBrowser: true })
      for (const [url, origin] of [
        ['https://selected.example/api/v1', site],
        [base, 'https://another.example'],
      ]) {
        const otherRequest = requester().mockResolvedValueOnce(json({ ...browserInfo, browserLoginOrigin: origin }))
        const unpaired = new ServerSessionClient(url, storage(), otherRequest, undefined, backend)
        expect((await unpaired.refresh()).session).toBeNull()
        expect(otherRequest).toHaveBeenCalledTimes(1)
        expect(otherRequest.mock.calls[0][1]?.credentials).not.toBe('include')
      }
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('recovers a remembered web account in a fresh tab and retains it through a deployment interruption', async () => {
    const origin = 'https://game.example'
    vi.stubGlobal('location', new URL(origin))
    try {
      const browserInfo = { ...info, browserLoginOrigin: origin }
      const account = makeSession('first', { principal: { kind: 'account', accountId: 'a1' } })
      const request = requester()
        .mockResolvedValueOnce(json(browserInfo))
        .mockResolvedValueOnce(json({ session: account }))
      const store = storage()
      const client = new ServerSessionClient(origin + '/api/v1', store, request)
      await Promise.all([client.ensure(profile), client.refresh()])
      expect(request.mock.calls.map(([url]) => url)).toEqual([
        origin + '/api/v1/server-info',
        origin + '/api/v1/auth/browser-session',
      ])
      expect(request.mock.calls[1][1]?.headers).not.toHaveProperty('Authorization')
      const rebooted = { ...browserInfo, bootId: 'second-boot' }
      const newSeat = { ...account, bootId: rebooted.bootId, seatId: 'second' }
      request.mockResolvedValueOnce(json(rebooted)).mockResolvedValueOnce(json({}, 503))
      await expect(client.ensure(profile)).rejects.toThrow('503')
      expect(client.session).toEqual(account)
      request.mockResolvedValueOnce(json(rebooted)).mockResolvedValueOnce(json({ session: newSeat }))
      const reloaded = new ServerSessionClient(origin + '/api/v1', store, request)
      expect((await reloaded.ensure(profile)).seatId).toBe('second')
      expect(request.mock.calls.at(-1)?.[1]?.headers).toMatchObject({ Authorization: 'Bearer ' + account.token })
      request.mockResolvedValueOnce(new Response(null, { status: 204 }))
      await reloaded.logout()
      expect(JSON.parse(request.mock.calls.at(-1)?.[1]?.body as string)).toEqual({ forgetBrowser: true })
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it.each(['browser', 'bearer'])(
    'confirms a restart between discovery and %s recovery before replacing the seat',
    async mode => {
      const origin = 'https://game.example'
      const base = origin + '/api/v1'
      const browser = mode === 'browser'
      const first = browser ? { ...info, browserLoginOrigin: origin } : info
      const old = makeSession('old', { principal: { kind: 'account', accountId: 'a1' } })
      const next = { ...old, bootId: 'boot-2', seatId: 'new', sessionId: 'new-session' }
      const recovered = (session: ServerSession) => json(browser ? { session } : session)
      const store = storage()
      const invalidated = vi.fn()
      const request = requester()
        .mockResolvedValueOnce(json(first))
        .mockResolvedValueOnce(recovered(old))
        .mockResolvedValueOnce(json(first))
        .mockResolvedValueOnce(recovered(next))
        .mockResolvedValueOnce(json({ ...first, bootId: next.bootId }))
      vi.stubGlobal('location', new URL(origin))
      try {
        const client = new ServerSessionClient(base, store, request, invalidated)
        await client.ensure(profile)
        await expect(client.ensure(profile)).resolves.toEqual(next)
        expect(client.info?.bootId).toBe(next.bootId)
        expect(invalidated).toHaveBeenCalledOnce()
        expect(request.mock.calls.slice(2).map(([url]) => url)).toEqual([
          base + '/server-info',
          base + (browser ? '/auth/browser-session' : '/session'),
          base + '/server-info',
        ])
        expect(request.mock.calls[3][1]?.headers).toMatchObject({ Authorization: 'Bearer ' + old.token })
        expect(JSON.parse(store.getItem('server-session:' + encodeURIComponent(base) + ':server-a')!)).toEqual(next)
      } finally {
        vi.unstubAllGlobals()
      }
    },
  )

  it('keeps the saved account if the new boot cannot be confirmed, including across a page reload', async () => {
    const base = 'https://game.example/api/v1'
    const old = makeSession('old', { principal: { kind: 'account', accountId: 'a1' } })
    const next = { ...old, bootId: 'boot-2', seatId: 'new' }
    const store = storage()
    const invalidated = vi.fn()
    const request = requester()
      .mockResolvedValueOnce(json(info))
      .mockResolvedValueOnce(json(old))
      .mockResolvedValueOnce(json(info))
      .mockResolvedValueOnce(json(next))
      .mockResolvedValueOnce(json({}, 503))
      .mockResolvedValueOnce(json({ ...info, bootId: next.bootId }))
      .mockResolvedValueOnce(json(next))
    const client = new ServerSessionClient(base, store, request, invalidated)
    await client.ensure(profile)
    await expect(client.refresh()).rejects.toMatchObject({ status: 503 })
    expect(client.session).toEqual(old)
    expect(invalidated).not.toHaveBeenCalled()
    await expect(new ServerSessionClient(base, store, request).ensure(profile)).resolves.toEqual(next)
    expect(request.mock.calls.at(-1)?.[1]?.headers).toMatchObject({ Authorization: 'Bearer ' + old.token })
  })

  it('invalidates rooms on boot change before acquiring an unrelated guest seat', async () => {
    const request = requester()
      .mockResolvedValueOnce(json(info))
      .mockResolvedValueOnce(json(makeSession('old')))
    const invalidated = vi.fn()
    const client = new ServerSessionClient('https://game.example/api/v1', storage(), request, invalidated)
    await client.ensure(profile)
    request.mockResolvedValueOnce(json({ ...info, bootId: 'boot-2' })).mockImplementationOnce(async () => {
      expect(invalidated).toHaveBeenCalledOnce()
      expect(client.session).toBeNull()
      return json(makeSession('new', { bootId: 'boot-2' }))
    })
    const current = await client.ensure(profile)
    expect(current.seatId).toBe('new')
    expect(profile.id).toBe('shared-public-local-id')
    expect(request.mock.calls[3][1]?.headers).not.toHaveProperty('Authorization')
  })

  it('invalid token cannot recover the old seat using a matching UID', async () => {
    const request = requester()
      .mockResolvedValueOnce(json(info))
      .mockResolvedValueOnce(json(makeSession('old')))
    const invalidated = vi.fn()
    const client = new ServerSessionClient('https://game.example/api/v1', storage(), request, invalidated)
    await client.ensure(profile)
    request
      .mockResolvedValueOnce(json(info))
      .mockResolvedValueOnce(json({}, 401))
      .mockResolvedValueOnce(json(makeSession('new')))
    expect((await client.ensure(profile)).seatId).toBe('new')
    expect(invalidated).toHaveBeenCalledOnce()
    expect(JSON.parse(request.mock.calls[4][1]?.body as string)).toEqual({ profile })
  })

  it('preserves an account session through network errors and server failures', async () => {
    const account = makeSession('account-seat', { principal: { kind: 'account', accountId: 'account-1' } })
    const request = requester().mockResolvedValueOnce(json(info)).mockResolvedValueOnce(json(account))
    const invalidated = vi.fn()
    const client = new ServerSessionClient('https://game.example/api/v1', storage(), request, invalidated)
    await client.ensure(profile)
    request.mockRejectedValueOnce(new TypeError('network offline'))
    await expect(client.ensure(profile)).rejects.toThrow('network offline')
    request.mockResolvedValueOnce(json(info)).mockResolvedValueOnce(json({}, 503))
    await expect(client.ensure(profile)).rejects.toThrow('503')
    expect(client.session).toEqual(account)
    expect(invalidated).not.toHaveBeenCalled()
  })

  it('preserves a saved account on a proxy denial but honors an explicit invalid session', async () => {
    const account = makeSession('old', { principal: { kind: 'account', accountId: 'a1' } })
    const request = requester()
      .mockResolvedValueOnce(json(info))
      .mockResolvedValueOnce(json(account))
      .mockResolvedValueOnce(json(info))
      .mockResolvedValueOnce(new Response('Forbidden', { status: 403 }))
      .mockResolvedValueOnce(json(info))
      .mockResolvedValueOnce(json({ code: 'INVALID_SESSION' }, 401))
    const client = new ServerSessionClient('https://game.example/api/v1', storage(), request)
    await client.ensure(profile)
    await expect(client.ensure(profile)).rejects.toMatchObject({ status: 403 })
    expect(client.session).toEqual(account)
    expect((await client.refresh()).session).toBeNull()
    expect(client.session).toBeNull()
  })

  it('rechecks an idle guest after another tab signs in without dropping the guest on a stale cookie', async () => {
    const site = 'https://game.example'
    const backend = 'https://api.other.test'
    const browserInfo = { ...info, browserLoginOrigin: site }
    const guest = makeSession('guest')
    const account = makeSession('restored', { principal: { kind: 'account', accountId: 'a1' } })
    const request = requester()
      .mockResolvedValueOnce(json(browserInfo))
      .mockResolvedValueOnce(json({ session: null }))
      .mockResolvedValueOnce(json(guest))
      .mockResolvedValueOnce(json(browserInfo))
      .mockResolvedValueOnce(json({ ...guest, browserLoginAvailable: true }))
      .mockResolvedValueOnce(json({ session: null }))
      .mockResolvedValueOnce(json(browserInfo))
      .mockResolvedValueOnce(json({ ...guest, browserLoginAvailable: true }))
      .mockResolvedValueOnce(json({ session: account }))
    vi.stubGlobal('location', new URL(site))
    try {
      const client = new ServerSessionClient(backend + '/api/v1', storage(), request, undefined, backend)
      expect(await client.ensure(profile)).toEqual(guest)
      expect((await client.refresh()).session).toEqual(guest)
      expect((await client.refresh()).session).toEqual(account)
      expect(request.mock.calls[4][1]?.credentials).toBe('include')
      expect(request.mock.calls[8][1]?.headers).toMatchObject({ Authorization: `Bearer ${guest.token}` })
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('checks the browser login before replacing an expired guest with another guest', async () => {
    const origin = 'https://game.example'
    const browserInfo = { ...info, browserLoginOrigin: origin }
    const account = makeSession('account', { principal: { kind: 'account', accountId: 'a1' } })
    const request = requester()
      .mockResolvedValueOnce(json(browserInfo))
      .mockResolvedValueOnce(json({ session: null }))
      .mockResolvedValueOnce(json(makeSession('guest')))
      .mockResolvedValueOnce(json(browserInfo))
      .mockResolvedValueOnce(json({ code: 'INVALID_SESSION' }, 401))
      .mockResolvedValueOnce(json({ session: account }))
    vi.stubGlobal('location', new URL(origin))
    try {
      const client = new ServerSessionClient(origin + '/api/v1', storage(), request)
      await client.ensure(profile)
      await expect(client.ensure(profile)).resolves.toEqual(account)
      expect(request.mock.calls.at(-1)?.[0]).toBe(origin + '/api/v1/auth/browser-session')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('recovers once if the server restarts just before the identity list is read', async () => {
    const old = makeSession('old', { principal: { kind: 'account', accountId: 'a1' } })
    const next = { ...old, bootId: 'boot-2', seatId: 'new' }
    const identities = [{ providerId: 'github', issuer: 'https://github.com', subject: '123' }]
    const request = requester()
      .mockResolvedValueOnce(json(info))
      .mockResolvedValueOnce(json(old))
      .mockResolvedValueOnce(json({ code: 'INVALID_SESSION' }, 401))
      .mockResolvedValueOnce(json({ ...info, bootId: next.bootId }))
      .mockResolvedValueOnce(json(next))
      .mockResolvedValueOnce(json({ identities }))
    const client = new ServerSessionClient('https://game.example/api/v1', storage(), request)
    await client.ensure(profile)
    expect(await client.listIdentities()).toEqual(identities)
    expect(client.session).toEqual(next)
    expect(request.mock.calls.slice(2).map(([url]) => String(url).split('/v1').at(-1))).toEqual([
      '/account/identities',
      '/server-info',
      '/session',
      '/account/identities',
    ])
  })

  it('requires confirmed server revocation before forgetting a credential', async () => {
    const request = requester()
      .mockResolvedValueOnce(json(info))
      .mockResolvedValueOnce(json(makeSession('old')))
    const client = new ServerSessionClient('https://game.example/api/v1', storage(), request)
    await client.ensure(profile)
    request.mockRejectedValueOnce(new TypeError('offline'))
    await expect(client.logout()).rejects.toThrow('offline')
    expect(client.session?.seatId).toBe('old')
    request.mockResolvedValueOnce(new Response(null, { status: 204 }))
    await client.logout()
    expect(client.session).toBeNull()
  })

  it.each([204, 401])('keeps browser logout retryable until confirmed by a %i response', async status => {
    const origin = 'https://game.example'
    const base = origin + '/api/v1'
    const account = makeSession('current', { principal: { kind: 'account', accountId: 'a1' } })
    const browserInfo = { ...info, browserLoginOrigin: origin }
    const data = storage()
    const key = 'server-session:' + encodeURIComponent(base) + ':' + info.serverId
    const invalidated = vi.fn()
    const request = requester()
      .mockResolvedValueOnce(json(browserInfo))
      .mockResolvedValueOnce(json({ session: account }))
    vi.stubGlobal('location', new URL(origin))
    try {
      const client = new ServerSessionClient(base, data, request, invalidated)
      await client.refresh()
      for (const denial of [
        new Response('Sign in', { status: 401 }),
        new Response('Forbidden', { status: 403 }),
        json({ code: 'INVALID_AUTH_ORIGIN' }, 403),
        json({ code: 'OTHER' }, 410),
        json({ pending: true }, 202),
      ]) {
        request.mockResolvedValueOnce(denial)
        await expect(client.logout()).rejects.toThrow()
        expect(client.session).toEqual(account)
        expect(JSON.parse(data.getItem(key)!)).toEqual(account)
        expect(invalidated).not.toHaveBeenCalled()
      }
      request.mockResolvedValueOnce(
        status === 204 ? new Response(null, { status }) : json({ code: 'INVALID_SESSION' }, status),
      )
      await client.logout()
      expect(request.mock.calls.at(-1)?.[1]).toMatchObject({
        method: 'DELETE',
        credentials: 'include',
        body: JSON.stringify({ forgetBrowser: true }),
        headers: { Authorization: 'Bearer ' + account.token },
      })
      expect(client.session).toBeNull()
      expect(data.getItem(key)).toBeNull()
      expect(invalidated).toHaveBeenCalledOnce()
      request.mockResolvedValueOnce(json(browserInfo)).mockResolvedValueOnce(json({ session: null }))
      const reloaded = new ServerSessionClient(base, data, request)
      expect((await reloaded.refresh()).session).toBeNull()
      expect(request.mock.calls.at(-1)?.[1]?.headers).not.toHaveProperty('Authorization')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('does not resurrect a session when logout races an in-flight resume', async () => {
    const request = requester()
      .mockResolvedValueOnce(json(info))
      .mockResolvedValueOnce(json(makeSession('old')))
    const client = new ServerSessionClient('https://game.example/api/v1', storage(), request)
    await client.ensure(profile)
    let release!: (response: Response) => void
    let started!: () => void
    const resumed = new Promise<void>(resolve => {
      started = resolve
    })
    request
      .mockResolvedValueOnce(json(info))
      .mockImplementationOnce(() => {
        started()
        return new Promise<Response>(resolve => {
          release = resolve
        })
      })
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
    const pending = client.ensure(profile)
    await resumed
    await client.logout()
    release(json(makeSession('old')))
    await expect(pending).rejects.toThrow('会话操作已取消')
    expect(client.session).toBeNull()
  })

  it('discovers account-only servers without silently creating a guest', async () => {
    const request = requester().mockResolvedValueOnce(json({ ...info, authModes: ['account'] }))
    const client = new ServerSessionClient('https://game.example/api/v1', storage(), request)
    expect((await client.refresh()).session).toBeNull()
    expect(request).toHaveBeenCalledTimes(1)
    expect(client.info?.accountProviders).toEqual(['email', 'github'])
  })

  it('does not expose unavailable account providers on a guest-only server', async () => {
    const request = requester()
      .mockResolvedValueOnce(json({ ...info, authModes: ['guest'], accountProviders: undefined }))
      .mockResolvedValueOnce(json({ ...info, authModes: ['guest'], accountProviders: undefined }))
    const client = new ServerSessionClient('https://game.example/api/v1', storage(), request)
    await client.refresh()
    await expect(client.requestEmailCode('player@example.com', 'login')).rejects.toThrow('未启用邮箱登录')
    await expect(client.startGitHub('login')).rejects.toThrow('未启用 GitHub 登录')
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('logs in with a verified email code and revokes the former guest seat', async () => {
    const request = requester()
      .mockResolvedValueOnce(json(info))
      .mockResolvedValueOnce(json(makeSession('guest')))
    const client = new ServerSessionClient('https://game.example/api/v1', storage(), request)
    await client.ensure(profile)
    request
      .mockResolvedValueOnce(json(info))
      .mockResolvedValueOnce(json(makeSession('guest')))
      .mockResolvedValueOnce(json({ challengeId: 'challenge-1', expiresAt: Date.now() + 60_000 }))
    await client.requestEmailCode('player@example.com', 'login')
    const challengeCall = request.mock.calls.find(([url]) => String(url).endsWith('/auth/email/challenges'))!
    expect(JSON.parse(challengeCall[1]?.body as string)).toEqual({
      email: 'player@example.com',
      intent: 'login',
    })
    expect(challengeCall[1]?.headers).not.toHaveProperty('Authorization')

    const account = makeSession('account', { principal: { kind: 'account', accountId: 'account-1' } })
    request
      .mockResolvedValueOnce(json(info))
      .mockResolvedValueOnce(json(makeSession('guest')))
      .mockResolvedValueOnce(json({ session: account }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
    const result = await client.completeEmailCode('challenge-1', '123456', 'login', profile)
    expect(result).toEqual(account)
    expect(client.session?.seatId).toBe('account')
    expect(client.session?.profile.id).toBe(profile.id)
    const completeCall = request.mock.calls.find(([url]) => String(url).endsWith('/auth/email/complete'))!
    expect(JSON.parse(completeCall[1]?.body as string)).toEqual({
      challengeId: 'challenge-1',
      code: '123456',
      intent: 'login',
      profile,
    })
    const revocationCall = request.mock.calls.find(
      ([url, init]) => String(url).endsWith('/session') && init?.method === 'DELETE',
    )!
    expect(revocationCall[1]?.headers).toMatchObject({ Authorization: 'Bearer secret-guest' })
  })

  it('refreshes the server boot before issuing an email challenge so its completed account session can be adopted', async () => {
    let bootId = 'boot-1'
    const request = requester().mockImplementation(async input => {
      const url = String(input)
      if (url.endsWith('/server-info')) return json({ ...info, bootId })
      if (url.endsWith('/auth/email/challenges'))
        return json({ challengeId: 'challenge-after-restart', expiresAt: Date.now() + 60_000 })
      if (url.endsWith('/auth/email/complete')) {
        return json({
          session: makeSession('account', {
            bootId,
            principal: { kind: 'account', accountId: 'account-1' },
          }),
        })
      }
      throw new Error(`unexpected request: ${url}`)
    })
    const client = new ServerSessionClient('https://game.example/api/v1', storage(), request)

    await client.refresh()
    bootId = 'boot-2'

    await client.requestEmailCode('player@example.com', 'login')
    expect(request.mock.calls.map(([url]) => String(url)).slice(-2)).toEqual([
      'https://game.example/api/v1/server-info',
      'https://game.example/api/v1/auth/email/challenges',
    ])

    bootId = 'boot-3'
    await expect(
      client.completeEmailCode('challenge-after-restart', '123456', 'login', profile),
    ).resolves.toMatchObject({
      bootId: 'boot-3',
    })
    expect(client.info?.bootId).toBe('boot-3')
    expect(request.mock.calls.map(([url]) => String(url)).slice(-2)).toEqual([
      'https://game.example/api/v1/server-info',
      'https://game.example/api/v1/auth/email/complete',
    ])
  })

  it('refreshes once more when the server restarts while completing an email code', async () => {
    let bootId = 'boot-1'
    const request = requester().mockImplementation(async input => {
      const url = String(input)
      if (url.endsWith('/server-info')) return json({ ...info, bootId })
      if (url.endsWith('/auth/email/challenges'))
        return json({ challengeId: 'challenge-race', expiresAt: Date.now() + 60_000 })
      if (url.endsWith('/auth/email/complete')) {
        bootId = 'boot-4'
        return json({
          session: makeSession('account', {
            bootId,
            principal: { kind: 'account', accountId: 'account-1' },
          }),
        })
      }
      throw new Error(`unexpected request: ${url}`)
    })
    const client = new ServerSessionClient('https://game.example/api/v1', storage(), request)

    await client.refresh()
    bootId = 'boot-2'
    await client.requestEmailCode('player@example.com', 'login')
    bootId = 'boot-3'

    await expect(client.completeEmailCode('challenge-race', '123456', 'login', profile)).resolves.toMatchObject({
      bootId: 'boot-4',
    })
    expect(client.info?.bootId).toBe('boot-4')
    expect(request.mock.calls.map(([url]) => String(url)).slice(-3)).toEqual([
      'https://game.example/api/v1/server-info',
      'https://game.example/api/v1/auth/email/complete',
      'https://game.example/api/v1/server-info',
    ])
  })

  it('links a second verified identity only to the authenticated account', async () => {
    const account = makeSession('account', { principal: { kind: 'account', accountId: 'account-1' } })
    const request = requester().mockResolvedValueOnce(json(info)).mockResolvedValueOnce(json(account))
    const client = new ServerSessionClient('https://game.example/api/v1', storage(), request)
    await client.ensure(profile)
    request
      .mockResolvedValueOnce(json(info))
      .mockResolvedValueOnce(json(account))
      .mockResolvedValueOnce(json({ challengeId: 'link-1', expiresAt: Date.now() + 60_000 }))
    await client.requestEmailCode('second@example.com', 'link')
    const challengeCall = request.mock.calls.find(([url]) => String(url).endsWith('/auth/email/challenges'))!
    expect(challengeCall[1]?.headers).toMatchObject({ Authorization: 'Bearer secret-account' })
    const identities = [{ providerId: 'email', issuer: 'email', subject: 'second@example.com' }]
    request
      .mockResolvedValueOnce(json(info))
      .mockResolvedValueOnce(json(account))
      .mockResolvedValueOnce(json({ identities }))
    expect(await client.completeEmailCode('link-1', '654321', 'link', profile)).toEqual(identities)
    const completeCall = request.mock.calls.find(([url]) => String(url).endsWith('/auth/email/complete'))!
    expect(JSON.parse(completeCall[1]?.body as string)).toEqual({
      challengeId: 'link-1',
      code: '654321',
      intent: 'link',
    })
    expect(completeCall[1]?.headers).toMatchObject({ Authorization: 'Bearer secret-account' })
    expect(client.session).toEqual(account)
  })

  it('keeps GitHub state and browser secret in the initiating tab and rejects an unsolicited callback', async () => {
    const store = storage()
    const request = requester().mockResolvedValueOnce(json(info))
    const client = new ServerSessionClient('https://game.example/api/v1', store, request)
    await client.refresh()
    const authorizationUrl = 'https://github.com/login/oauth/authorize?state=state-1'
    request.mockResolvedValueOnce(
      json({ authorizationUrl, state: 'state-1', browserSecret: 'browser-only', expiresAt: Date.now() + 60_000 }),
    )
    expect(await client.startGitHub('login')).toBe(authorizationUrl)
    expect(request.mock.calls[1][0]).toBe('https://game.example/api/v1/auth/github/authorizations')
    expect(request.mock.calls[1][1]?.headers).not.toHaveProperty('Authorization')
    await expect(client.completeGitHub('attacker-state', 'code', profile)).rejects.toThrow('已失效')
    expect(request).toHaveBeenCalledTimes(2)

    const account = makeSession('github', { principal: { kind: 'account', accountId: 'account-2' } })
    request.mockResolvedValueOnce(json({ session: account }))
    expect(await client.completeGitHub('state-1', 'authorization-code', profile)).toEqual(account)
    expect(request.mock.calls[2][0]).toBe('https://game.example/api/v1/auth/github/complete')
    expect(JSON.parse(request.mock.calls[2][1]?.body as string)).toEqual({
      state: 'state-1',
      code: 'authorization-code',
      browserSecret: 'browser-only',
      intent: 'login',
      profile,
    })
    expect(authorizationUrl).not.toContain('browser-only')
    expect(store.getItem('server-github:https%3A%2F%2Fgame.example%2Fapi%2Fv1:server-a')).toBeNull()
  })

  it('binds GitHub only with the current account session and never sends the local UID for linking', async () => {
    const account = makeSession('account', { principal: { kind: 'account', accountId: 'account-1' } })
    const request = requester().mockResolvedValueOnce(json(info)).mockResolvedValueOnce(json(account))
    const client = new ServerSessionClient('https://game.example/api/v1', storage(), request)
    await client.ensure(profile)
    request.mockResolvedValueOnce(
      json({
        authorizationUrl: 'https://github.com/login/oauth/authorize?state=link-state',
        state: 'link-state',
        browserSecret: 'tab-only',
        expiresAt: Date.now() + 60_000,
      }),
    )
    await client.startGitHub('link')
    expect(request.mock.calls[2][1]?.headers).toMatchObject({ Authorization: 'Bearer secret-account' })
    const identities = [{ providerId: 'github', issuer: 'https://github.com', subject: '123456' }]
    request.mockResolvedValueOnce(json({ identities }))
    expect(await client.completeGitHub('link-state', 'code-2', profile)).toEqual(identities)
    expect(request.mock.calls[3][1]?.headers).toMatchObject({ Authorization: 'Bearer secret-account' })
    expect(JSON.parse(request.mock.calls[3][1]?.body as string)).toEqual({
      state: 'link-state',
      code: 'code-2',
      browserSecret: 'tab-only',
      intent: 'link',
    })
    expect(client.session).toEqual(account)
  })

  it('keeps the last recovery path and session when unlink is refused, then revokes it on deactivation', async () => {
    const account = makeSession('account', { principal: { kind: 'account', accountId: 'account-1' } })
    const request = requester().mockResolvedValueOnce(json(info)).mockResolvedValueOnce(json(account))
    const invalidated = vi.fn()
    const client = new ServerSessionClient('https://game.example/api/v1', storage(), request, invalidated)
    await client.ensure(profile)
    request.mockResolvedValueOnce(json({ code: 'LAST_RECOVERY_PATH' }, 409))
    await expect(
      client.unlinkIdentity({ providerId: 'email', issuer: 'email', subject: 'player@example.com' }),
    ).rejects.toMatchObject({ status: 409, code: 'LAST_RECOVERY_PATH' })
    expect(client.session).toEqual(account)
    request.mockResolvedValueOnce(new Response(null, { status: 204 }))
    await client.deactivateAccount()
    expect(client.session).toBeNull()
    expect(invalidated).toHaveBeenCalledWith(expect.stringContaining('账号已停用'))
    expect(request.mock.calls[3][1]?.headers).toMatchObject({ Authorization: 'Bearer secret-account' })
  })

  it('does not adopt a new account if the former seat could not be revoked', async () => {
    const request = requester()
      .mockResolvedValueOnce(json(info))
      .mockResolvedValueOnce(json(makeSession('guest')))
    const client = new ServerSessionClient('https://game.example/api/v1', storage(), request)
    await client.ensure(profile)
    const account = makeSession('account', { principal: { kind: 'account', accountId: 'account-1' } })
    request
      .mockResolvedValueOnce(json(info))
      .mockResolvedValueOnce(json(makeSession('guest')))
      .mockResolvedValueOnce(json({ session: account }))
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
    await expect(client.completeEmailCode('challenge', '123456', 'login', profile)).rejects.toThrow('offline')
    expect(client.session?.seatId).toBe('guest')
    const accountCleanupCall = request.mock.calls.find(
      ([url, init]) =>
        String(url).endsWith('/session') &&
        init?.method === 'DELETE' &&
        (init.headers as Record<string, string> | undefined)?.Authorization === 'Bearer secret-account',
    )!
    expect(accountCleanupCall[1]?.headers).toMatchObject({ Authorization: 'Bearer secret-account' })
  })
})

it('rebinds a restored UID using the verified account token and persists the new seat', async () => {
  const data = storage()
  const old = makeSession('old', { principal: { kind: 'account', accountId: 'account-a' } })
  const nextProfile = { id: 'restored-uid', name: 'Restored' }
  const next = { ...old, profile: nextProfile, seatId: 'new-seat', sessionId: 'new-session' }
  const request = requester()
    .mockResolvedValueOnce(json(info))
    .mockResolvedValueOnce(json(old))
    .mockResolvedValueOnce(json(info))
    .mockResolvedValueOnce(json(old))
    .mockResolvedValueOnce(json(next))
  const client = new ServerSessionClient('https://game.example/api/v1', data, request)
  await client.ensure(profile)
  expect(await client.ensure(nextProfile)).toEqual(next)
  const [url, init] = request.mock.calls[4]
  expect(url).toBe('https://game.example/api/v1/session/profile')
  expect(JSON.parse(String(init?.body))).toEqual({ profile: nextProfile })
  expect(new Headers(init?.headers).get('Authorization')).toBe(`Bearer ${old.token}`)
  expect(client.session?.principal).toEqual(old.principal)
})

it('does not silently continue with the old UID when the server rejects rebind', async () => {
  const old = makeSession('old')
  const request = requester()
    .mockResolvedValueOnce(json(info))
    .mockResolvedValueOnce(json(old))
    .mockResolvedValueOnce(json(info))
    .mockResolvedValueOnce(json(old))
    .mockResolvedValueOnce(json({ code: 'PROFILE_BUSY' }, 409))
  const client = new ServerSessionClient('https://game.example/api/v1', storage(), request)
  await client.ensure(profile)
  await expect(client.ensure({ id: 'new', name: 'New' })).rejects.toMatchObject({
    code: 'PROFILE_BUSY',
    message: expect.stringContaining('当前身份仍在服务器上使用'),
  })
  expect(client.session).toEqual(old)
})
