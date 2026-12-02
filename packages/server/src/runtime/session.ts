import { PROTOCOL_VERSION } from '@arcadia-eternity/protocol'
import { randomBytes } from 'node:crypto'
import { nanoid } from 'nanoid'
import type { LocalProfile, ServerInfo, ServerPrincipal, ServerSession } from '@arcadia-eternity/protocol'

export interface VerifiedAccount {
  accountId: string
  displayName?: string
}

/** The optional provider verifies proof and resolves a server-scoped account. */
export interface AccountProvider {
  verify(proof: unknown): VerifiedAccount | null | undefined | Promise<VerifiedAccount | null | undefined>
}

export interface SessionRegistryOptions {
  serverId: string
  bootId?: string
  accountProvider?: AccountProvider
  /** Account sessions are issued by a separately verified identity flow. */
  accountEnabled?: boolean
  ttlMs?: number
  maxSessions?: number
}

export class SessionError extends Error {
  constructor(
    public readonly code: string,
    public readonly statusCode: number,
  ) {
    super(code)
    this.name = 'SessionError'
  }
}

function boundedString(value: unknown, maxLength: number): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= maxLength &&
    value.trim().length > 0 &&
    !/\p{Cc}/u.test(value)
  )
}

export function readProfile(value: unknown): LocalProfile {
  if (typeof value !== 'object' || value === null) throw new SessionError('INVALID_PROFILE', 400)
  const profile = value as Record<string, unknown>
  if (!boundedString(profile.id, 128) || !boundedString(profile.name, 64))
    throw new SessionError('INVALID_PROFILE', 400)
  return { id: profile.id, name: profile.name.trim() }
}

/** In-memory capabilities. A profile ID, session ID or seat ID can never authenticate. */
export class SessionRegistry {
  readonly serverId: string
  readonly bootId: string
  private readonly sessions = new Map<string, ServerSession>()
  private readonly accountProvider?: AccountProvider
  private readonly accountEnabled: boolean
  private readonly blockedAccounts = new Set<string>()
  private readonly accountTtlMs: number
  private readonly ttlMs: number
  private readonly maxSessions: number
  private generation = 0
  private closed = false

  constructor(options: SessionRegistryOptions) {
    if (!boundedString(options.serverId, 128))
      throw new Error('serverId must be a nonempty string of at most 128 characters')
    if (options.bootId !== undefined && !boundedString(options.bootId, 128))
      throw new Error('bootId must be a nonempty string of at most 128 characters')
    this.serverId = options.serverId
    this.bootId = options.bootId ?? nanoid()
    this.accountProvider = options.accountProvider
    this.accountEnabled = options.accountEnabled ?? false
    this.accountTtlMs = options.ttlMs ?? 7 * 24 * 60 * 60 * 1000
    this.ttlMs = options.ttlMs ?? 24 * 60 * 60 * 1000
    this.maxSessions = options.maxSessions ?? 10_000
    if (!Number.isSafeInteger(this.ttlMs) || this.ttlMs <= 0) throw new Error('ttlMs must be a positive safe integer')
    if (!Number.isSafeInteger(this.maxSessions) || this.maxSessions <= 0)
      throw new Error('maxSessions must be a positive safe integer')
  }

  getServerInfo(): ServerInfo {
    return {
      serverId: this.serverId,
      bootId: this.bootId,
      authModes: this.accountProvider || this.accountEnabled ? ['guest', 'account'] : ['guest'],
      protocolVersion: PROTOCOL_VERSION,
    }
  }

  async create(value: unknown, accountProof?: unknown): Promise<ServerSession> {
    if (this.closed) throw new SessionError('SESSION_REGISTRY_RESET', 503)
    const profile = readProfile(value)
    const generation = this.generation
    if (this.size >= this.maxSessions) throw new SessionError('SESSION_CAPACITY', 503)

    let principal: ServerPrincipal
    if (accountProof === undefined) {
      principal = { kind: 'guest', guestId: nanoid() }
    } else {
      if (!this.accountProvider) throw new SessionError('ACCOUNT_AUTH_UNAVAILABLE', 400)
      let account: VerifiedAccount | null | undefined
      try {
        account = await this.accountProvider.verify(accountProof)
      } catch {
        // Provider failures must not downgrade an unverified account request to a guest.
        throw new SessionError('ACCOUNT_AUTH_FAILED', 401)
      }
      if (!account || !boundedString(account.accountId, 256)) throw new SessionError('ACCOUNT_AUTH_FAILED', 401)
      if (account.displayName !== undefined) {
        if (!boundedString(account.displayName, 64)) throw new SessionError('ACCOUNT_AUTH_FAILED', 401)
        profile.name = account.displayName.trim()
      }
      principal = { kind: 'account', accountId: account.accountId }
    }

    // Account verification can suspend; shutdown and capacity may change while it runs.
    return this.issue(profile, principal, generation)
  }

  /** Called only after account authority has been checked against the durable directory. */
  issueVerifiedAccount(value: unknown, accountId: string, expiresBy?: number): ServerSession {
    if (!this.accountEnabled || !boundedString(accountId, 256)) throw new SessionError('ACCOUNT_AUTH_UNAVAILABLE', 503)
    return this.issue(readProfile(value), { kind: 'account', accountId }, this.generation, expiresBy)
  }

  /** Only called after the durable account credential and account status were verified. */
  restoreVerifiedAccount(profile: LocalProfile, accountId: string, token: string, expiresAt: number): ServerSession {
    const session = this.issueVerifiedAccount(profile, accountId)
    this.sessions.delete(session.token)
    session.token = token
    session.expiresAt = expiresAt
    this.sessions.set(token, session)
    return structuredClone(session)
  }

  private issue(
    profile: LocalProfile,
    principal: ServerPrincipal,
    generation: number,
    expiresBy = Infinity,
  ): ServerSession {
    if (this.closed || generation !== this.generation) throw new SessionError('SESSION_REGISTRY_RESET', 503)
    if (principal.kind === 'account' && this.blockedAccounts.has(principal.accountId))
      throw new SessionError('ACCOUNT_DEACTIVATED', 403)
    if (this.size >= this.maxSessions) throw new SessionError('SESSION_CAPACITY', 503)
    const session: ServerSession = {
      serverId: this.serverId,
      bootId: this.bootId,
      sessionId: nanoid(),
      seatId: nanoid(),
      token: randomBytes(32).toString('base64url'),
      principal,
      profile,
      expiresAt: Math.min(expiresBy, Date.now() + (principal.kind === 'account' ? this.accountTtlMs : this.ttlMs)),
    }
    this.sessions.set(session.token, session)
    return structuredClone(session)
  }

  authenticate(token: unknown): ServerSession | undefined {
    if (typeof token !== 'string') return undefined
    const session = this.sessions.get(token)
    if (!session) return undefined
    if (session.principal.kind === 'account' && this.blockedAccounts.has(session.principal.accountId)) {
      this.sessions.delete(token)
      return undefined
    }
    if (session.expiresAt <= Date.now()) {
      this.sessions.delete(token)
      return undefined
    }
    return structuredClone(session)
  }

  /** Called only after the host has excluded connections and active room membership. */
  replaceProfile(token: string, value: unknown): ServerSession {
    const previous = this.authenticate(token)
    if (!previous) throw new SessionError('INVALID_SESSION', 401)
    const profile = readProfile(value)
    const next = { ...previous, profile, sessionId: nanoid(), seatId: nanoid() }
    this.sessions.set(token, next)
    return structuredClone(next)
  }

  /** A bounded public view for administration; capabilities and profile IDs stay private. */
  managementPlayers() {
    void this.size
    return [...this.sessions.values()].map(session => ({
      seatId: session.seatId,
      name: session.profile.name,
      kind: session.principal.kind,
      ...(session.principal.kind === 'account' ? { accountId: session.principal.accountId } : {}),
    }))
  }

  revoke(token: unknown): boolean {
    return typeof token === 'string' && this.sessions.delete(token)
  }

  /** Immediately denies new account sessions and removes every live capability for it. */
  blockAccount(accountId: string): ServerSession[] {
    this.blockedAccounts.add(accountId)
    const removed: ServerSession[] = []
    for (const [token, session] of this.sessions) {
      if (session.principal.kind !== 'account' || session.principal.accountId !== accountId) continue
      this.sessions.delete(token)
      removed.push(structuredClone(session))
    }
    return removed
  }

  revokeAccount(accountId: string): ServerSession[] {
    const removed: ServerSession[] = []
    for (const [token, session] of this.sessions) {
      if (session.principal.kind !== 'account' || session.principal.accountId !== accountId) continue
      this.sessions.delete(token)
      removed.push(structuredClone(session))
    }
    return removed
  }

  clear(): void {
    this.closed = true
    this.generation++
    this.sessions.clear()
  }

  get size(): number {
    const now = Date.now()
    for (const [token, session] of this.sessions) {
      if (session.expiresAt <= now) this.sessions.delete(token)
    }
    return this.sessions.size
  }
}
