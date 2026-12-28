import { assertServerProtocol } from './serverProtocol'
import type {
  AccountChallengeResponse,
  AccountIdentity,
  AccountIdentityListResponse,
  AccountIntent,
  AccountSessionResponse,
  LocalProfile,
  OAuthAuthorizationResponse,
  ServerInfo,
  ServerSession,
} from '@arcadia-eternity/protocol'

export interface SessionStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
  readonly length?: number
  key?(index: number): string | null
}

export function normalizeServerUrl(value: string): string {
  const url = new URL(value)
  if (url.protocol === 'ws:') url.protocol = 'http:'
  if (url.protocol === 'wss:') url.protocol = 'https:'
  url.search = ''
  url.hash = ''
  url.pathname = url.pathname.replace(/\/+$/, '')
  return url.toString().replace(/\/$/, '')
}

/** A user-selected server is a bare HTTP(S) origin; the app supplies the API and socket paths. */
export function normalizeSelectedServer(value: string): string {
  let url: URL
  try {
    url = new URL(value.trim())
  } catch {
    throw new Error('请输入完整的服务器地址')
  }
  if (url.protocol === 'ws:') url.protocol = 'http:'
  if (url.protocol === 'wss:') url.protocol = 'https:'
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  )
    throw new Error('服务器地址必须是 HTTP 或 HTTPS 的主机地址')
  return url.origin
}

/** Credentials and pending authorization are scoped to one exact API endpoint. */
export function clearServerCredentials(storage: SessionStorage, apiBaseUrl: string): void {
  if (typeof storage.length !== 'number' || typeof storage.key !== 'function') return
  const encoded = encodeURIComponent(normalizeServerUrl(apiBaseUrl))
  const prefixes = [`server-session:${encoded}:`, `server-github:${encoded}:`]
  const keys: string[] = []
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index)
    if (key && prefixes.some(prefix => key.startsWith(prefix))) keys.push(key)
  }
  for (const key of keys) storage.removeItem(key)
}

export class SessionRequestError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code?: string,
  ) {
    super(message)
  }
}

interface PendingGitHubAuthorization {
  state: string
  browserSecret: string
  intent: AccountIntent
  expiresAt: number
}

function isServerSession(value: unknown): value is ServerSession {
  const record = (part: unknown): part is Record<string, unknown> => typeof part === 'object' && part !== null
  const text = (part: unknown) => typeof part === 'string' && part.trim().length > 0 && !/\p{Cc}/u.test(part)
  if (!record(value) || !record(value.profile) || !record(value.principal)) return false
  const { principal, profile } = value
  return (
    [value.serverId, value.bootId, value.sessionId, value.seatId, value.token, profile.id, profile.name].every(text) &&
    Number.isFinite(value.expiresAt) &&
    ((principal.kind === 'account' && text(principal.accountId)) ||
      (principal.kind === 'guest' && text(principal.guestId)))
  )
}

function sameAccount(a: ServerSession | null, b: ServerSession | null): boolean {
  return (
    a?.principal.kind === 'account' &&
    b?.principal.kind === 'account' &&
    a.serverId === b.serverId &&
    a.principal.accountId === b.principal.accountId
  )
}

/** Remove one-time authorization values synchronously before any network call or telemetry. */
export function consumeOAuthCallback(
  location: Pick<Location, 'href'>,
  history: Pick<History, 'state' | 'replaceState'>,
) {
  const url = new URL(location.href)
  const code = url.searchParams.get('code')
  const state = url.searchParams.get('state')
  const error = url.searchParams.get('error')
  if (code !== null || state !== null || error !== null) {
    // Providers may append error_description, iss, session_state or custom values.
    // The account route does not need query parameters after consuming a callback.
    url.search = ''
    history.replaceState(history.state, '', `${url.pathname}${url.hash}`)
  }
  return { code, state, error }
}

let bootOAuthCallback: ReturnType<typeof consumeOAuthCallback> | null = null

/** Capture a redirect before bootstrap waits for unrelated game assets. */
export function captureOAuthCallbackAtBoot(
  location: Pick<Location, 'href'>,
  history: Pick<History, 'state' | 'replaceState'>,
): void {
  const path = new URL(location.href).pathname.replace(/\/+$/, '')
  if (!path.endsWith('/account')) return
  const callback = consumeOAuthCallback(location, history)
  if (callback.code !== null || callback.state !== null || callback.error !== null) bootOAuthCallback = callback
}

/** Return a one-time callback to the account page, then forget its authorization code. */
export function takeBootOAuthCallback(): ReturnType<typeof consumeOAuthCallback> | null {
  const callback = bootOAuthCallback
  bootOAuthCallback = null
  return callback
}

/** Credentials are scoped to the exact API endpoint and server ID, and stored per tab. */
export class ServerSessionClient {
  readonly baseUrl: string
  info: ServerInfo | null = null
  session: ServerSession | null = null
  identities: AccountIdentity[] = []
  private identityListRequest = 0
  private pending: Promise<ServerSession> | null = null
  private restoring?: { epoch: number; task: Promise<ServerSession | null> }
  private identityEpoch = 0
  private disposed = false
  private readonly aborter = new AbortController()
  constructor(
    baseUrl: string,
    private readonly storage: SessionStorage,
    private readonly request: typeof fetch = fetch,
    private readonly onInvalidated: (reason: string) => void = () => {},
    private readonly pairedBackendOrigin?: string,
  ) {
    this.baseUrl = normalizeServerUrl(baseUrl)
  }

  private key(serverId: string): string {
    return `server-session:${encodeURIComponent(this.baseUrl)}:${encodeURIComponent(serverId)}`
  }

  private githubKey(serverId: string): string {
    return `server-github:${encodeURIComponent(this.baseUrl)}:${encodeURIComponent(serverId)}`
  }

  private async call<T>(path: string, init?: RequestInit, expectedStatus?: number): Promise<T> {
    if (this.disposed) throw new Error('会话操作已取消')
    const signals = [this.aborter.signal, AbortSignal.timeout(15_000)]
    if (init?.signal) signals.push(init.signal)
    const controller = new AbortController()
    const abort = () => controller.abort()
    for (const signal of signals) {
      if (signal.aborted) abort()
      else signal.addEventListener('abort', abort, { once: true })
    }
    try {
      const response = await this.request.call(globalThis, `${this.baseUrl}${path}`, {
        ...init,
        cache: 'no-store',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json', ...init?.headers },
      })
      this.assertOpen()
      if (!response.ok || (expectedStatus !== undefined && response.status !== expectedStatus)) {
        const body: unknown = await response.json().catch(() => null)
        this.assertOpen()
        const code =
          body && typeof body === 'object' && 'code' in body && typeof body.code === 'string' ? body.code : undefined
        throw new SessionRequestError(
          response.status,
          code === 'PROFILE_BUSY'
            ? '当前身份仍在服务器上使用。请先退出房间、匹配并断开其他连接后重试。'
            : `服务器账号请求失败 (${response.status}${code ? `: ${code}` : ''})`,
          code,
        )
      }
      if (response.status === 204) return undefined as T
      const value = (await response.json()) as T
      this.assertOpen()
      return value
    } finally {
      for (const signal of signals) signal.removeEventListener('abort', abort)
    }
  }

  /** Retire this endpoint when switching servers, including any in-flight work. */
  dispose(options: { preserveCredentials?: boolean } = {}): void {
    if (this.disposed) return
    this.disposed = true
    this.identityEpoch++
    try {
      this.aborter.abort()
      if (!options.preserveCredentials) {
        if (this.session) this.storage.removeItem(this.key(this.session.serverId))
        if (this.info) this.storage.removeItem(this.githubKey(this.info.serverId))
        clearServerCredentials(this.storage, this.baseUrl)
      }
    } finally {
      this.replaceSession(null)
      this.info = null
    }
  }

  private assertOpen(): void {
    if (this.disposed) throw new Error('会话操作已取消')
  }

  private replaceSession(next: ServerSession | null): void {
    // A restored seat may belong to the same account even after a server restart.
    if (!sameAccount(this.session, next)) {
      this.identityListRequest++
      this.identities = []
    }
    this.session = next
  }

  /** Bind reads and link responses to the account that issued the request. */
  private beginIdentityListRequest() {
    const owner = this.session
    const request = ++this.identityListRequest
    return (identities: AccountIdentity[]) => {
      if (request !== this.identityListRequest || !sameAccount(owner, this.session)) return []
      this.identities = identities
      return identities
    }
  }

  private readSavedSession(serverId: string): ServerSession | null {
    const key = this.key(serverId)
    const raw = this.storage.getItem(key)
    if (raw === null) return null
    try {
      const saved: unknown = JSON.parse(raw)
      if (isServerSession(saved) && saved.serverId === serverId) return saved
    } catch {
      // Invalid JSON and incomplete records both fall through to browser recovery.
    }
    this.storage.removeItem(key)
    return null
  }

  private save(session: ServerSession): ServerSession {
    this.assertOpen()
    if (
      !this.info ||
      !isServerSession(session) ||
      session.serverId !== this.info.serverId ||
      session.bootId !== this.info.bootId
    ) {
      throw new Error('服务器返回了不匹配的会话')
    }
    this.replaceSession(session)
    this.storage.setItem(this.key(session.serverId), JSON.stringify(session))
    return session
  }

  private invalidate(reason: string): void {
    this.assertOpen()
    if (this.session) this.storage.removeItem(this.key(this.session.serverId))
    this.replaceSession(null)
    this.onInvalidated(reason)
  }

  ensure(profile: LocalProfile): Promise<ServerSession> {
    if (this.pending)
      return this.pending.then(session => (session.profile.id === profile.id ? session : this.ensure(profile)))
    this.pending = this.resumeOrCreate(profile, this.identityEpoch).finally(() => {
      this.pending = null
    })
    return this.pending
  }

  /** Fetch capabilities and restore an existing credential without creating a guest seat. */
  async refresh(): Promise<{ info: ServerInfo; session: ServerSession | null }> {
    const epoch = this.identityEpoch
    const session = await this.resumeIfPresent(epoch)
    return { info: this.info!, session }
  }

  private get browserLogin() {
    return (
      typeof location !== 'undefined' &&
      location.protocol === 'https:' &&
      this.info?.browserLoginOrigin === location.origin &&
      (new URL(this.baseUrl).origin === location.origin ||
        (this.pairedBackendOrigin?.startsWith('https://') && this.baseUrl === `${this.pairedBackendOrigin}/api/v1`))
    )
  }

  private get browserRequest(): RequestInit {
    return this.browserLogin ? { credentials: 'include', redirect: 'error' } : {}
  }

  private resumeIfPresent(epoch: number): Promise<ServerSession | null> {
    if (this.restoring?.epoch === epoch) return this.restoring.task
    const task = this.restore(epoch).finally(() => {
      if (this.restoring?.task === task) this.restoring = undefined
    })
    this.restoring = { epoch, task }
    return task
  }

  private assertCurrent(epoch: number): void {
    if (epoch !== this.identityEpoch) throw new Error('会话操作已取消')
  }

  private async fetchInfo(epoch: number): Promise<ServerInfo> {
    const info = await this.call<ServerInfo>('/server-info')
    this.assertCurrent(epoch)
    assertServerProtocol(info.protocolVersion)
    return info
  }

  /** Discovery and the credential exchange can straddle a restart. Never replay the exchange. */
  private async confirmBoot(session: ServerSession, epoch: number): Promise<void> {
    if (!this.info || session.serverId !== this.info.serverId) throw new Error('服务器返回了不匹配的会话')
    if (session.bootId === this.info.bootId) return
    const info = await this.fetchInfo(epoch)
    if (session.serverId !== info.serverId || session.bootId !== info.bootId)
      throw new Error('服务器返回了不匹配的会话')
    this.info = info
  }

  private async saveRestored(session: ServerSession, epoch: number): Promise<ServerSession> {
    await this.confirmBoot(session, epoch)
    this.assertCurrent(epoch)
    const previous = this.session
    // Replace the credential before notifying room listeners. A failed restore must leave it retryable.
    this.save(session)
    if (previous && previous.bootId !== session.bootId) {
      this.onInvalidated('服务器已重启，账号已恢复，原房间已失效')
    } else if (previous && previous.seatId !== session.seatId) {
      this.onInvalidated('账号已恢复，请重新加入房间')
    }
    return session
  }

  private async restore(epoch: number): Promise<ServerSession | null> {
    const info = await this.fetchInfo(epoch)
    this.assertCurrent(epoch)
    if (this.info && this.info.serverId !== info.serverId) this.invalidate('服务器身份已更换，原房间已失效')
    this.info = info
    if (!this.session) this.replaceSession(this.readSavedSession(info.serverId))
    if (this.session?.bootId !== info.bootId && this.session && this.session.principal.kind !== 'account') {
      this.invalidate('服务器已重启，原房间已失效，请重新创建或加入房间')
    }
    let resumedGuest: ServerSession | undefined
    if (this.session && (!this.browserLogin || this.session.principal.kind === 'guest')) {
      try {
        const { browserLoginAvailable, ...resumed } = await this.call<
          ServerSession & { browserLoginAvailable?: boolean }
        >('/session', {
          ...this.browserRequest,
          headers: { Authorization: `Bearer ${this.session.token}` },
        })
        this.assertCurrent(epoch)
        if (!this.browserLogin || !browserLoginAvailable || resumed.principal.kind !== 'guest')
          return this.saveRestored(resumed, epoch)
        resumedGuest = resumed
      } catch (error) {
        this.assertCurrent(epoch)
        if (!(error instanceof SessionRequestError) || ![401, 403, 410].includes(error.status)) throw error
        // A proxy denial or maintenance page is not evidence that the player logged out.
        if (
          this.session?.principal.kind === 'account' &&
          !['INVALID_SESSION', 'SESSION_EXPIRED', 'ACCOUNT_DEACTIVATED'].includes(error.code ?? '')
        )
          throw error
        this.invalidate('原会话已失效，无法继续原席位，请重新创建或加入房间')
      }
    }
    if (!this.browserLogin) return null
    const previous = this.session
    const { session } = await this.call<{ session: ServerSession | null }>('/auth/browser-session', {
      ...this.browserRequest,
      method: 'POST',
      headers: previous ? { Authorization: `Bearer ${previous.token}` } : undefined,
      body: '{}',
    })
    this.assertCurrent(epoch)
    if (session === null) {
      if (resumedGuest) return this.saveRestored(resumedGuest, epoch)
      if (previous) this.invalidate('账号登录已过期，请重新登录')
      return null
    }
    if (session?.principal?.kind !== 'account') throw new Error('服务器未返回账号会话')
    return this.saveRestored(session, epoch)
  }

  private async resumeOrCreate(profile: LocalProfile, epoch: number): Promise<ServerSession> {
    const resumed = await this.resumeIfPresent(epoch)
    if (resumed) {
      if (resumed.profile.id !== profile.id) {
        const changed = await this.call<ServerSession>('/session/profile', {
          method: 'POST',
          headers: { Authorization: `Bearer ${resumed.token}` },
          body: JSON.stringify({ profile }),
        })
        if (epoch !== this.identityEpoch) throw new Error('会话操作已取消')
        return this.save(changed)
      }
      return resumed
    }
    const info = this.info!
    if (!info.authModes.includes('guest')) throw new Error('此服务器需要登录账号')
    const created = await this.call<ServerSession>('/sessions', { method: 'POST', body: JSON.stringify({ profile }) })
    if (epoch !== this.identityEpoch) throw new Error('会话操作已取消')
    return this.save(created)
  }

  private accountHeaders(): HeadersInit {
    if (this.session?.principal.kind !== 'account') throw new Error('请先登录服务器账号')
    return { Authorization: `Bearer ${this.session.token}` }
  }

  private async revokeSession(token: string, forgetBrowser = false): Promise<void> {
    try {
      await this.call<void>(
        '/session',
        {
          method: 'DELETE',
          ...(forgetBrowser && this.browserRequest),
          ...(forgetBrowser && this.browserLogin && { body: JSON.stringify({ forgetBrowser: true }) }),
          headers: { Authorization: `Bearer ${token}` },
        },
        204,
      )
    } catch (error) {
      // DELETE checks the persisted login before reporting an already invalid seat.
      if (!(error instanceof SessionRequestError && error.status === 401 && error.code === 'INVALID_SESSION'))
        throw error
    }
  }

  private async adoptAccountSession(next: ServerSession): Promise<ServerSession> {
    if (!isServerSession(next) || next.principal.kind !== 'account') throw new Error('服务器未返回账号会话')
    const epoch = this.identityEpoch
    await this.confirmBoot(next, epoch)
    this.assertCurrent(epoch)
    this.identityEpoch += 1
    const previous = this.session
    if (previous) {
      try {
        await this.revokeSession(previous.token)
      } catch (error) {
        // Do not silently leave a new credential behind when the old seat cannot be revoked.
        await this.revokeSession(next.token).catch(() => {})
        throw error
      }
      this.invalidate('已切换服务器身份，原房间席位已撤销')
    }
    return this.save(next)
  }

  async login(profile: LocalProfile, accountProof: unknown): Promise<ServerSession> {
    const { info } = await this.refresh()
    if (!info.authModes.includes('account')) throw new Error('此服务器未启用账号登录')
    const session = await this.call<ServerSession>('/sessions', {
      method: 'POST',
      body: JSON.stringify({ profile, accountProof }),
    })
    return this.adoptAccountSession(session)
  }

  async requestEmailCode(email: string, intent: AccountIntent): Promise<AccountChallengeResponse> {
    // The account page can remain open while the server restarts. Refresh before asking the
    // server to issue a one-time challenge so a subsequent account session is checked against
    // the current boot, not the boot that originally loaded the page.
    const { info } = await this.refresh()
    if (!info.accountProviders?.includes('email')) throw new Error('此服务器未启用邮箱登录')
    return this.call<AccountChallengeResponse>('/auth/email/challenges', {
      method: 'POST',
      headers: intent === 'link' ? this.accountHeaders() : undefined,
      body: JSON.stringify({ email, intent }),
    })
  }

  async completeEmailCode(
    challengeId: string,
    code: string,
    intent: AccountIntent,
    profile: LocalProfile,
  ): Promise<AccountIdentity[] | ServerSession> {
    // Keep the code unconsumed until the current boot has been observed. This also prevents a
    // stale account session from being used for identity linking after a server restart.
    await this.refresh()
    const commit = intent === 'link' ? this.beginIdentityListRequest() : undefined
    const result = await this.call<AccountIdentityListResponse | AccountSessionResponse>('/auth/email/complete', {
      ...(intent === 'login' && this.browserRequest),
      method: 'POST',
      headers: intent === 'link' ? this.accountHeaders() : undefined,
      body: JSON.stringify(
        intent === 'login'
          ? { challengeId, code, intent, profile, ...(this.browserLogin && { rememberBrowser: true }) }
          : { challengeId, code, intent },
      ),
    })
    if (commit) return commit((result as AccountIdentityListResponse).identities)
    return this.adoptAccountSession((result as AccountSessionResponse).session)
  }

  async startGitHub(intent: AccountIntent, signal?: AbortSignal): Promise<string> {
    if (!this.info) await this.refresh()
    this.assertOpen()
    signal?.throwIfAborted()
    if (!this.info!.accountProviders?.includes('github')) throw new Error('此服务器未启用 GitHub 登录')
    const result = await this.call<OAuthAuthorizationResponse>('/auth/github/authorizations', {
      signal,
      method: 'POST',
      headers: intent === 'link' ? this.accountHeaders() : undefined,
      body: JSON.stringify({ intent }),
    })
    const pending: PendingGitHubAuthorization = {
      state: result.state,
      browserSecret: result.browserSecret,
      intent,
      expiresAt: result.expiresAt,
    }
    this.assertOpen()
    signal?.throwIfAborted()
    this.storage.setItem(this.githubKey(this.info!.serverId), JSON.stringify(pending))
    return result.authorizationUrl
  }

  async completeGitHub(state: string, code: string, profile: LocalProfile): Promise<AccountIdentity[] | ServerSession> {
    if (!this.info) await this.refresh()
    this.assertOpen()
    const key = this.githubKey(this.info!.serverId)
    let pending: PendingGitHubAuthorization | null = null
    try {
      pending = JSON.parse(this.storage.getItem(key) || 'null') as PendingGitHubAuthorization | null
    } catch {
      this.storage.removeItem(key)
    }
    if (!pending || pending.state !== state || !pending.browserSecret || pending.expiresAt <= Date.now()) {
      throw new Error('登录请求已失效，请从本页重新发起')
    }
    const { intent, browserSecret } = pending
    const commit = intent === 'link' ? this.beginIdentityListRequest() : undefined
    let result: AccountIdentityListResponse | AccountSessionResponse
    try {
      result = await this.call<AccountIdentityListResponse | AccountSessionResponse>('/auth/github/complete', {
        ...(intent === 'login' && this.browserRequest),
        method: 'POST',
        headers: intent === 'link' ? this.accountHeaders() : undefined,
        body: JSON.stringify(
          intent === 'login'
            ? { state, code, browserSecret, intent, profile, ...(this.browserLogin && { rememberBrowser: true }) }
            : { state, code, browserSecret, intent },
        ),
      })
    } catch (error) {
      this.assertOpen()
      // A rejected or consumed authorization is not reusable. Preserve only transient retries.
      if (error instanceof SessionRequestError && error.status >= 400 && error.status < 500 && error.status !== 429) {
        this.storage.removeItem(key)
      }
      throw error
    }
    this.assertOpen()
    this.storage.removeItem(key)
    if (commit) return commit((result as AccountIdentityListResponse).identities)
    return this.adoptAccountSession((result as AccountSessionResponse).session)
  }

  async listIdentities(): Promise<AccountIdentity[]> {
    const previous = this.session
    const commit = this.beginIdentityListRequest()
    const read = async () => {
      const response = await this.call<AccountIdentityListResponse>('/account/identities', {
        headers: this.accountHeaders(),
      })
      return commit(response.identities)
    }
    try {
      return await read()
    } catch (error) {
      // A restart after recovery can empty the in-memory registry before the account page reads its identities.
      if (
        !(error instanceof SessionRequestError) ||
        error.status !== 401 ||
        error.code !== 'INVALID_SESSION' ||
        previous?.principal.kind !== 'account' ||
        this.session !== previous
      )
        throw error
      const { session } = await this.refresh()
      if (!sameAccount(previous, session)) throw error
      return read()
    }
  }

  async unlinkIdentity(identity: AccountIdentity): Promise<void> {
    await this.call<void>('/account/identities', {
      method: 'DELETE',
      headers: this.accountHeaders(),
      body: JSON.stringify({ providerId: identity.providerId, issuer: identity.issuer, subject: identity.subject }),
    })
  }

  async deactivateAccount(): Promise<void> {
    await this.call<void>('/account', { method: 'DELETE', headers: this.accountHeaders() })
    this.identityEpoch += 1
    this.invalidate('账号已停用，所有服务器会话和房间席位已撤销')
  }

  async logout(): Promise<void> {
    this.identityEpoch += 1
    if (!this.session) return
    // Only drop local credentials after the server confirms revocation (or they are already invalid).
    await this.revokeSession(this.session.token, true)
    this.invalidate('已退出服务器会话，原席位权限已撤销')
  }
}
