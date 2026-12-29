import { randomBytes } from 'node:crypto'
import { sha256Hex } from '@arcadia-eternity/const'
import type { DurableStorage, StorageTransaction } from '@arcadia-eternity/database'
import type { LocalProfile, ServerSession } from '@arcadia-eternity/protocol'
import { SessionRegistry, SessionError } from '../session'

interface AccountLogin {
  kind: 'player-account-login'
  accountId: string
  profile: LocalProfile
  expiresAt: number
  browserKey?: string
  profileRevision?: number
  /** Old boots must first refresh through HTTP and receive fresh public identifiers. */
  bootId?: string
}

type BrowserLogin = Pick<AccountLogin, 'accountId' | 'profile' | 'expiresAt'> & { kind: 'player-browser-login' }
const browserLoginLifetime = 30 * 24 * 60 * 60 * 1000

/** Durable account authority only: room membership and seats are never persisted. */
export class AccountLoginSessions {
  private nextCleanup = 0
  private readonly pending = new Map<string, Promise<void>>()

  constructor(
    private readonly storage: DurableStorage,
    private readonly sessions: SessionRegistry,
  ) {}

  private key(token: string) {
    return `player-login:${this.sessions.serverId}:${sha256Hex(token)}`
  }

  private browserKey(token: string) {
    return `player-browser:${this.sessions.serverId}:${sha256Hex(token)}`
  }

  // A cold reconnect and logout can overlap. Serialize the SQL snapshot and
  // publication of the matching in-process capability for this credential.
  private async withLogin<T>(token: string, action: (tx: StorageTransaction) => Promise<T>) {
    const previous = this.pending.get(token) ?? Promise.resolve()
    const operation = previous.then(() => this.storage.transaction(action))
    const done = operation.then(
      () => undefined,
      () => undefined,
    )
    this.pending.set(token, done)
    try {
      return await operation
    } finally {
      if (this.pending.get(token) === done) this.pending.delete(token)
    }
  }

  private async storeLogin(tx: StorageTransaction, session: ServerSession, browserKey?: string) {
    if (session.principal.kind !== 'account') throw new SessionError('ACCOUNT_REQUIRED', 403)
    const now = Date.now()
    if (now >= this.nextCleanup) {
      // Expiry is checked on every read. Amortize physical cleanup across
      // both interactive logins and tabs restored from a browser cookie.
      for (const row of await tx.list<AccountLogin | BrowserLogin>(
        'sessions',
        `player-login:${this.sessions.serverId}`,
      )) {
        if (row.value.expiresAt <= now) await tx.delete('sessions', row.id, row.revision)
      }
      this.nextCleanup = now + 60 * 60_000
    }
    await tx.create<AccountLogin>('sessions', {
      id: this.key(session.token),
      scope: `player-login:${this.sessions.serverId}`,
      value: {
        kind: 'player-account-login',
        accountId: session.principal.accountId,
        bootId: session.bootId,
        profile: session.profile,
        expiresAt: session.expiresAt,
        ...(browserKey && { browserKey }),
      },
    })
  }

  private async storeBrowser(tx: StorageTransaction, login: Omit<BrowserLogin, 'kind'>) {
    const token = randomBytes(32).toString('base64url')
    await tx.create<BrowserLogin>('sessions', {
      id: this.browserKey(token),
      scope: `player-login:${this.sessions.serverId}`,
      value: { ...login, kind: 'player-browser-login' },
    })
    return { token, expiresAt: login.expiresAt }
  }

  async remember(session: ServerSession, browser?: { previous?: string }) {
    if (session.principal.kind !== 'account') return
    const accountId = session.principal.accountId
    const result = await this.storage.transaction(async tx => {
      if ((await tx.accountStatus(this.sessions.serverId, accountId)) !== 'active')
        throw new SessionError('ACCOUNT_DEACTIVATED', 403)
      if (browser?.previous) {
        const previous = await tx.get<BrowserLogin>('sessions', this.browserKey(browser.previous))
        if (previous) await tx.delete('sessions', previous.id, previous.revision)
      }
      const device = browser
        ? await this.storeBrowser(tx, {
            accountId,
            profile: session.profile,
            expiresAt: Date.now() + browserLoginLifetime,
          })
        : undefined
      await this.storeLogin(tx, session, device && this.browserKey(device.token))
      return device
    })
    this.sessions.markRecoverable(session.token)
    return result
  }

  /** Enroll a still-valid pre-upgrade tab once, within its original login lifetime. */
  async enrollExisting(token: string) {
    return this.withLogin(token, async tx => {
      const row = await tx.get<AccountLogin>('sessions', this.key(token))
      if (!row || row.value.browserKey || row.value.expiresAt <= Date.now()) return
      const { accountId, profile, expiresAt } = row.value
      if ((await tx.accountStatus(this.sessions.serverId, accountId)) !== 'active') return
      const device = await this.storeBrowser(tx, { accountId, profile, expiresAt })
      await tx.replace('sessions', row.id, row.revision, { ...row.value, browserKey: this.browserKey(device.token) })
      return device
    })
  }

  /** Every browser restore creates a separate tab credential and a separate room seat. */
  async restoreBrowser(token: string) {
    let issued: ServerSession | undefined
    try {
      const result = await this.storage.transaction(async tx => {
        const row = await tx.get<BrowserLogin>('sessions', this.browserKey(token))
        if (!row || row.value.kind !== 'player-browser-login' || row.value.expiresAt <= Date.now()) return
        if ((await tx.accountStatus(this.sessions.serverId, row.value.accountId)) !== 'active') return
        issued = this.sessions.issueVerifiedAccount(row.value.profile, row.value.accountId, row.value.expiresAt)
        await this.storeLogin(tx, issued, row.id)
        return issued
      })
      if (result) this.sessions.markRecoverable(result.token)
      return result
    } catch (error) {
      if (issued) this.sessions.revoke(issued.token)
      throw error
    }
  }

  async resume(token: string, currentBootOnly = false): Promise<ServerSession | undefined> {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return undefined
    let issued: ServerSession | undefined
    try {
      const result = await this.withLogin(token, async tx => {
        const row = await tx.get<AccountLogin>('sessions', this.key(token))
        if (!row || row.value.kind !== 'player-account-login') return undefined
        const login = row.value
        if (currentBootOnly && login.bootId !== this.sessions.bootId) return
        if (
          login.expiresAt <= Date.now() ||
          (await tx.accountStatus(this.sessions.serverId, login.accountId)) !== 'active'
        ) {
          await tx.delete('sessions', row.id, row.revision)
          return undefined
        }
        // Concurrent reconnects reuse the current seat; a new process allocates a fresh one.
        const current = this.sessions.authenticate(token)
        if (current) return current
        if (login.bootId !== this.sessions.bootId)
          await tx.replace('sessions', row.id, row.revision, { ...login, bootId: this.sessions.bootId })
        issued = this.sessions.restoreVerifiedAccount(
          login.profile,
          login.accountId,
          token,
          login.expiresAt,
          login.profileRevision,
        )
        return issued
      })
      if (result) this.sessions.markRecoverable(token)
      return result
    } catch (error) {
      if (issued) this.sessions.revoke(issued.token)
      throw error
    }
  }

  async revoke(token: string, browserToken?: string) {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return
    return this.withLogin(token, async tx => {
      const row = await tx.get<AccountLogin>('sessions', this.key(token))
      // A tab for an earlier account may sign out after another tab has switched accounts.
      const browserKey = browserToken && this.browserKey(browserToken)
      const forgetBrowser = !!browserKey && row?.value.browserKey === browserKey
      if (forgetBrowser) {
        const browser = await tx.get<BrowserLogin>('sessions', browserKey)
        if (browser) await tx.delete('sessions', browser.id, browser.revision)
      }
      if (row) await tx.delete('sessions', row.id, row.revision)
      const session = this.sessions.authenticate(token)
      this.sessions.revoke(token)
      return { forgetBrowser, revoked: !!row, session }
    })
  }

  async replaceProfile(token: string, profile: LocalProfile) {
    return this.withLogin(token, async tx => {
      const row = await tx.get<AccountLogin>('sessions', this.key(token))
      if (
        !row ||
        row.value.expiresAt <= Date.now() ||
        (await tx.accountStatus(this.sessions.serverId, row.value.accountId)) !== 'active'
      )
        throw new SessionError('INVALID_SESSION', 401)
      const profileRevision = (row.value.profileRevision ?? 0) + 1
      await tx.replace('sessions', row.id, row.revision, { ...row.value, profile, profileRevision })
      return profileRevision
    })
  }
}
