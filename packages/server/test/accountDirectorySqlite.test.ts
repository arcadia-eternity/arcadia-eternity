import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openStorage } from '@arcadia-eternity/database'
import { AccountLoginSessions } from '../src/runtime/accounts/login-sessions'
import { SessionRegistry } from '../src/runtime/session'
import { SQLAccountDirectory } from '../src/runtime/accounts/directory'

const email = (subject: string) => ({ providerId: 'email', issuer: 'mailto', subject, verifiedAt: 1_793_808_123_000 })
const github = (subject: string) => ({
  providerId: 'github',
  issuer: 'https://github.com',
  subject,
  verifiedAt: 1_793_808_123_000,
})

describe('SQLite account directory contract', () => {
  let directory: string
  let filename: string
  let storage: Awaited<ReturnType<typeof openStorage>>
  let accounts: SQLAccountDirectory

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'arcadia-accounts-sqlite-'))
    filename = join(directory, 'accounts.sqlite')
    storage = await openStorage({ driver: 'sqlite', filename })
    await storage.migrate()
    accounts = new SQLAccountDirectory(storage, 'stable-server')
  })

  afterEach(async () => {
    await storage?.close()
    if (directory) await rm(directory, { recursive: true, force: true })
  })

  it('resolves concurrent first logins to one persistent account', async () => {
    const identity = email('first@example.com')
    const results = await Promise.all(Array.from({ length: 24 }, () => accounts.resolveOrCreate(identity)))
    expect(new Set(results.map(account => account.accountId)).size).toBe(1)
    expect(results.every(account => account.status === 'active')).toBe(true)
    expect(await accounts.list(results[0].accountId)).toEqual([identity])

    await storage.close()
    storage = await openStorage({ driver: 'sqlite', filename })
    await storage.checkSchema()
    accounts = new SQLAccountDirectory(storage, 'stable-server')
    expect(await accounts.resolveOrCreate(identity)).toEqual(results[0])
  })

  it('restores independent browser seats after restarting, and revokes the remembered login at logout', async () => {
    const { accountId } = await accounts.resolveOrCreate(github('12345'))
    const registry = () => new SessionRegistry({ serverId: 'stable-server', accountEnabled: true })
    const original = registry()
    const session = original.issueVerifiedAccount({ id: 'local', name: 'Player' }, accountId)
    const device = await new AccountLoginSessions(storage, original).remember(session, {})
    expect(device!.expiresAt).toBeGreaterThan(session.expiresAt)
    original.clear()
    await storage.close()
    storage = openStorage({ driver: 'sqlite', filename })
    const logins = new AccountLoginSessions(storage, registry())
    expect(await logins.resume(session.token, true)).toBeUndefined()
    const sameTab = await logins.resume(session.token)
    expect(sameTab!.seatId).not.toBe(session.seatId)
    expect(sameTab!.expiresAt).toBe(session.expiresAt)
    expect(await logins.resume(session.token, true)).toEqual(sameTab)
    const newTab = await logins.restoreBrowser(device!.token)
    expect(newTab?.principal).toEqual(session.principal)
    expect(newTab!.token).not.toBe(sameTab!.token)
    expect(newTab!.seatId).not.toBe(sameTab!.seatId)
    expect(await logins.resume(device!.token)).toBeUndefined()
    expect(await logins.restoreBrowser(session.token)).toBeUndefined()
    await logins.revoke(newTab!.token, device!.token)
    expect(await logins.resume(newTab!.token)).toBeUndefined()
    expect(await logins.restoreBrowser(device!.token)).toBeUndefined()
    expect(await logins.enrollExisting(sameTab!.token)).toBeUndefined()
  })

  it('migrates a legacy login once within its original expiry and checks account status on recovery', async () => {
    const { accountId } = await accounts.resolveOrCreate(email('legacy@example.test'))
    const registry = new SessionRegistry({ serverId: 'stable-server', accountEnabled: true })
    const logins = new AccountLoginSessions(storage, registry)
    const session = registry.issueVerifiedAccount({ id: 'old', name: 'Player' }, accountId)
    await logins.remember(session)
    const device = await logins.enrollExisting(session.token)
    expect(device?.expiresAt).toBe(session.expiresAt)
    expect(await logins.enrollExisting(session.token)).toBeUndefined()
    expect((await logins.restoreBrowser(device!.token))?.expiresAt).toBeLessThanOrEqual(session.expiresAt)
    await accounts.deactivate(accountId)
    expect(await logins.restoreBrowser(device!.token)).toBeUndefined()
  })

  it('orders a cold reconnect with logout and never evicts an uncommitted or guest credential', async () => {
    const { accountId } = await accounts.resolveOrCreate(email('idle@example.test'))
    const registry = new SessionRegistry({ serverId: 'stable-server', accountEnabled: true, maxSessions: 1 })
    const logins = new AccountLoginSessions(storage, registry)
    const profile = { id: 'same-local-id', name: 'Player' }
    const tab = registry.issueVerifiedAccount(profile, accountId)
    await expect(registry.create(profile)).rejects.toMatchObject({ code: 'SESSION_CAPACITY' })
    await logins.remember(tab)
    const guest = await registry.create(profile)
    await expect(logins.resume(tab.token)).rejects.toMatchObject({ code: 'SESSION_CAPACITY' })
    expect(registry.authenticate(guest.token)).toEqual(guest)
    registry.revoke(guest.token)
    const [resumed, revoked, late] = await Promise.all([
      logins.resume(tab.token),
      logins.revoke(tab.token),
      logins.resume(tab.token),
    ])
    expect(resumed).toEqual(tab)
    expect(revoked).toMatchObject({ revoked: true })
    expect(late).toBeUndefined()
    expect(registry.authenticate(tab.token)).toBeUndefined()
  })

  it('keeps the same external identity in different server account spaces', async () => {
    const identity = github('same-subject')
    const otherServer = new SQLAccountDirectory(storage, 'other-server')
    const local = await accounts.resolveOrCreate(identity)
    const other = await otherServer.resolveOrCreate(identity)
    expect(local.accountId).not.toBe(other.accountId)
    expect(await accounts.getStatus(other.accountId)).toBeNull()
    await expect(accounts.link(other.accountId, email('cross-server@example.com'))).rejects.toMatchObject({
      code: 'ACCOUNT_NOT_FOUND',
    })
  })

  it('preserves accounts, verified identities and deactivation through a portable snapshot', async () => {
    const activeIdentity = email('export-active@example.com')
    const active = await accounts.resolveOrCreate(activeIdentity)
    const linked = github('export-active')
    await accounts.link(active.accountId, linked)
    const inactiveIdentity = email('export-disabled@example.com')
    const inactive = await accounts.resolveOrCreate(inactiveIdentity)
    await accounts.deactivate(inactive.accountId)
    const destination = await openStorage({ driver: 'sqlite', filename: join(directory, 'restored.sqlite') })
    try {
      await destination.migrate()
      await destination.importSnapshot(await storage.exportSnapshot())
      const restored = new SQLAccountDirectory(destination, 'stable-server')
      expect(await restored.resolveOrCreate(activeIdentity)).toEqual(active)
      expect(await restored.list(active.accountId)).toEqual([activeIdentity, linked])
      expect(await restored.getStatus(inactive.accountId)).toBe('deactivated')
      await expect(restored.resolveOrCreate(inactiveIdentity)).rejects.toMatchObject({ code: 'ACCOUNT_DEACTIVATED' })
    } finally {
      await destination.close()
    }
  })

  it('requires explicit linking, rejects another owner, and protects the last recovery method', async () => {
    const identity = email('owner@example.com')
    const owner = await accounts.resolveOrCreate(identity)
    const other = await accounts.resolveOrCreate(email('other@example.com'))
    const second = github('owner')
    await accounts.link(owner.accountId, second)
    await accounts.link(owner.accountId, second)
    await expect(accounts.link(other.accountId, second)).rejects.toMatchObject({ code: 'IDENTITY_CONFLICT' })
    expect(await accounts.list(owner.accountId)).toEqual([identity, second])
    await accounts.unlink(owner.accountId, identity)
    await expect(accounts.unlink(owner.accountId, second)).rejects.toMatchObject({ code: 'LAST_RECOVERY_METHOD' })
    expect(await accounts.resolveOrCreate(second)).toEqual(owner)
  })

  it('serializes competing unlinks so an account remains recoverable', async () => {
    const first = email('recoverable@example.com')
    const second = github('recoverable')
    const account = await accounts.resolveOrCreate(first)
    await accounts.link(account.accountId, second)
    const results = await Promise.allSettled([
      accounts.unlink(account.accountId, first),
      accounts.unlink(account.accountId, second),
    ])
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
    expect(results.filter(result => result.status === 'rejected')).toMatchObject([
      { reason: { code: 'LAST_RECOVERY_METHOD' } },
    ])
    expect(await accounts.list(account.accountId)).toHaveLength(1)
  })

  it('does not issue a session for an identity unlinked or reassigned after login resolution', async () => {
    const identity = email('stale@example.com')
    const original = await accounts.resolveOrCreate(identity)
    await accounts.link(original.accountId, github('original'))
    await accounts.unlink(original.accountId, identity)
    const issue = vi.fn(() => 'session')
    await expect(accounts.withActiveIdentity(original.accountId, identity, issue)).rejects.toMatchObject({
      code: 'IDENTITY_NOT_FOUND',
    })
    const other = await accounts.resolveOrCreate(github('other'))
    await accounts.link(other.accountId, identity)
    await expect(accounts.withActiveIdentity(original.accountId, identity, issue)).rejects.toMatchObject({
      code: 'IDENTITY_NOT_FOUND',
    })
    expect(issue).not.toHaveBeenCalled()
    expect(await accounts.withActiveIdentity(other.accountId, identity, issue)).toBe('session')
  })

  it('serializes session issuance and deactivation while retaining identity ownership', async () => {
    const identity = email('deactivate@example.com')
    const account = await accounts.resolveOrCreate(identity)
    let entered!: () => void
    let release!: () => void
    const started = new Promise<void>(resolve => {
      entered = resolve
    })
    const released = new Promise<void>(resolve => {
      release = resolve
    })
    const session = accounts.withActiveAccount(account.accountId, async () => {
      entered()
      await released
      return 'issued'
    })
    await started
    const deactivation = accounts.deactivate(account.accountId)
    release()
    expect(await session).toBe('issued')
    await deactivation
    await accounts.deactivate(account.accountId)
    expect(await accounts.getStatus(account.accountId)).toBe('deactivated')
    await expect(accounts.resolveOrCreate(identity)).rejects.toMatchObject({ code: 'ACCOUNT_DEACTIVATED' })
    const late = vi.fn(() => 'late')
    await expect(accounts.withActiveAccount(account.accountId, late)).rejects.toMatchObject({
      code: 'ACCOUNT_DEACTIVATED',
    })
    expect(late).not.toHaveBeenCalled()
  })

  it('rejects malformed identity proofs before writing account state', async () => {
    await expect(accounts.resolveOrCreate(email('invalid\n@example.com'))).rejects.toMatchObject({
      code: 'INVALID_IDENTITY',
    })
    await expect(accounts.resolveOrCreate({ ...email('valid@example.com'), verifiedAt: -1 })).rejects.toMatchObject({
      code: 'INVALID_IDENTITY',
    })
    await expect(accounts.getStatus('local-profile-id')).rejects.toMatchObject({ code: 'ACCOUNT_NOT_FOUND' })
  })
})
