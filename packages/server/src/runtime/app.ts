import {
  environmentPaths,
  environmentSummaryMediaType,
  PROTOCOL_VERSION,
  type ServerEnvironmentCatalog,
  type ServerEnvironmentListing,
  type ServerEnvironmentResources,
} from '@arcadia-eternity/protocol'
import { sha256Hex } from '@arcadia-eternity/const'
import { ManagementAuthError } from './management/auth'
import { SQLAccountDirectory } from '@arcadia-eternity/database'
import { expeditionSavePath, mountExpeditionSaves } from './accounts/expedition-saves'
import { admissionSource, AdmissionWindow } from './admission'
import { AccountLoginSessions } from './accounts/login-sessions'
import { createServer, type Server as HttpServer, type IncomingMessage } from 'node:http'
import type { AddressInfo, Socket } from 'node:net'
import express, { type Request, type Response, type NextFunction, type Express } from 'express'
import cors from 'cors'
import { mountPairedWebsite } from './website'
import { ManagementService, mountManagementApi, normalizeServerSettings, type ManagementOptions } from './management'
import type { ManagementHttpPolicy } from './management/http'
import { resolveBattleCapacity } from './battle-capacity'
import { Server } from 'socket.io'
import { SessionRegistry, SessionError, readProfile, type AccountProvider } from './session'
import { RoomRegistry, RoomError, object, type RoomOptions } from './rooms'
import { ServerEnvironmentRegistry, EnvironmentError, compatibleDescriptor } from './environments'
import { environmentResponses } from './environmentResponses'
import { DevelopmentWorkspace, DevelopmentError } from './dev-workspace'
import { AccountDirectoryError, type AccountDirectory, type VerifiedIdentity } from './accounts/directory'
import { ProviderError, type AuthIntent, type EmailCodeVerifier, type GithubAppVerifier } from './providers'
import { createRuntimeMetrics, type GrafanaCloudMetricsOptions } from './metrics'
import { ServerShutdown } from './shutdown'

export interface G3AccountServices {
  directory: AccountDirectory
  email: Pick<EmailCodeVerifier, 'providerId' | 'begin' | 'verify'>
  github: Pick<GithubAppVerifier, 'providerId' | 'begin' | 'verify' | 'callbackOrigins'>
  /** Check database/schema before opening the listener. */
  ready?: () => Promise<void>
}

export interface SingleProcessAppOptions extends RoomOptions {
  matchmakingOrder?: readonly string[]
  /** Optional direct OTLP/HTTP export to Grafana Cloud. */
  grafanaCloudMetrics?: GrafanaCloudMetricsOptions
  /** Trusted, immutable official catalog prepared by the host before startup. */
  officialBase?: ConstructorParameters<typeof ServerEnvironmentRegistry>[0]
  knowsOfficialMaterial?: ConstructorParameters<typeof ServerEnvironmentRegistry>[1]
  /** Explicit administrator-only source editing; this must never be enabled on a public listener. */
  development?: { directory: string; token: string }
  /** Internal IPC-authorized desktop host; never set on a public listener. */
  desktopLocal?: boolean
  /** Trusted owner-managed desktop server may persist network settings for its next launch. */
  desktopManaged?: boolean
  /** Trusted desktop launcher origin that must remain authorized after a settings restart. */
  desktopRendererOrigin?: string
  /** Omit for a headless host. Missing or incompatible website fails startup. */
  webRoot?: string
  /** Default for visitors without a saved client preference. */
  webAutoConnect?: boolean
  publicOrigin?: string
  port?: number
  host?: string
  serverId?: string
  corsOrigins?: string[]
  sessionTtlMs?: number
  maxSessions?: number
  /** Peers configured to overwrite X-Forwarded-For with exactly one client IP. */
  admissionTrustedProxyAddresses?: string[]
  accountProvider?: AccountProvider
  accounts?: G3AccountServices
  management?: Pick<
    ManagementOptions,
    | 'storage'
    | 'workspace'
    | 'resolveProject'
    | 'prepareEnvironment'
    | 'builtinEnvironmentId'
    | 'clientEnvironments'
    | 'allowThirdPartyExecution'
    | 'workshop'
    | 'transferDirectory'
    | 'createServerBackup'
    | 'initialization'
  > &
    ManagementHttpPolicy & { name?: string }
}

export interface SingleProcessApp {
  app: Express
  httpServer: HttpServer
  io: Server
  sessions: SessionRegistry
  rooms: RoomRegistry
  environments: ServerEnvironmentRegistry
  management?: ManagementService
  readonly address: AddressInfo | null
  start(): Promise<void>
  stop(): Promise<void>
}

/** Rooms and seats are ephemeral; verified SQL account logins can survive a restart. */
export function createSingleProcessApp(options: SingleProcessAppOptions = {}): SingleProcessApp {
  const battleCapacity = resolveBattleCapacity(options)
  if (
    options.effectRuntime === 'native' &&
    (options.management?.allowThirdPartyExecution ||
      options.desktopLocal ||
      options.desktopManaged ||
      options.development)
  )
    throw new Error('Native effects require an official server without third-party execution')
  if (
    options.development &&
    (options.host !== '127.0.0.1' || !options.corsOrigins?.length || options.corsOrigins.includes('*'))
  )
    throw new Error('Development workspace requires loopback and explicitly allowed browser origins')
  const development =
    options.development && new DevelopmentWorkspace(options.development.directory, options.development.token)
  if (options.accounts && (!options.serverId || options.accountProvider))
    throw new Error('G3 accounts require an explicit stable serverId and cannot use the legacy accountProvider')
  if (
    options.accounts &&
    (options.accounts.email.providerId !== 'email' || options.accounts.github.providerId !== 'github')
  )
    throw new Error('G3 accounts require email and GitHub App verifiers')
  if (options.accounts && (!options.corsOrigins?.length || options.corsOrigins.includes('*')))
    throw new Error('G3 accounts require explicit non-wildcard CORS origins')
  if (
    options.accounts &&
    options.corsOrigins &&
    (new Set(options.corsOrigins).size !== options.corsOrigins.length ||
      options.accounts.github.callbackOrigins.length !==
        options.corsOrigins.filter(origin => origin !== 'arcadia-client://app').length ||
      options.corsOrigins.some(
        origin => origin !== 'arcadia-client://app' && !options.accounts!.github.callbackOrigins.includes(origin),
      ))
  )
    throw new Error('G3 GitHub App callbacks must exactly match CORS origins')
  const source = admissionSource(options.admissionTrustedProxyAddresses)
  const port = options.port ?? 8102
  const host = options.host ?? '0.0.0.0'
  const sessions = new SessionRegistry({
    serverId: options.serverId ?? `node:${host}:${port}`,
    ttlMs: options.sessionTtlMs,
    maxSessions: options.maxSessions,
    isSessionInUse: (session): boolean => rooms.isSessionInUse(session),
    accountProvider: options.accountProvider,
    accountEnabled: !!options.accounts,
  })
  const accountLogins =
    options.accounts?.directory instanceof SQLAccountDirectory
      ? new AccountLoginSessions(options.accounts.directory.storage, sessions)
      : undefined
  const authenticatePlayer = async (credential?: string, currentBootOnly = true) => {
    const current = sessions.authenticate(credential)
    if (current || !credential || (currentBootOnly && !sessions.hasEvictedSessions)) return current
    return accountLogins?.resume(credential, currentBootOnly)
  }
  const browserLoginOrigin =
    accountLogins && options.publicOrigin?.startsWith('https://') ? options.publicOrigin : undefined
  const browserCookie = `__Host-arcadia-player-${sha256Hex(sessions.serverId, '|', browserLoginOrigin ?? '')}`
  const browserRequest = (req: Request) => !!browserLoginOrigin && req.get('origin') === browserLoginOrigin
  const readBrowserCookie = (req: Request) => {
    const value = req.headers.cookie
      ?.split(';')
      .map(part => part.trim())
      .find(part => part.startsWith(browserCookie + '='))
      ?.slice(browserCookie.length + 1)
    return value && /^[A-Za-z0-9_-]{43}$/.test(value) ? value : undefined
  }
  const setBrowserCookie = (res: Response, token: string, expiresAt: number) => {
    const crossSite = res.req.get('sec-fetch-site') === 'cross-site'
    res.cookie(browserCookie, token, {
      secure: true,
      httpOnly: true,
      sameSite: crossSite ? 'none' : 'strict',
      partitioned: crossSite,
      path: '/',
      expires: new Date(expiresAt),
    })
  }
  const app = express()
  app.disable('x-powered-by')
  app.disable('etag')
  if (options.desktopLocal && (host !== '127.0.0.1' || options.accounts || options.webRoot))
    throw new Error('Desktop origin exception requires an isolated loopback host')
  const allowed = [...(options.corsOrigins ?? ['arcadia-client://app'])]
  if (options.publicOrigin && !allowed.includes(options.publicOrigin)) allowed.push(options.publicOrigin)
  for (const value of allowed) {
    if (value === 'arcadia-client://app' || (value === 'null' && options.desktopLocal)) continue
    const parsed = new URL(value)
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.origin !== value)
      throw new Error('CORS origins must be exact HTTP(S) origins or arcadia-client://app')
  }
  const acceptsOrigin = (req: Pick<IncomingMessage, 'headers'>): boolean => {
    const value = req.headers.origin
    if (!value) return true
    if (allowed.includes(value)) return true
    // A bundled website can call its own listener without an extra origin setting.
    // Reverse proxies terminating TLS must configure PUBLIC_ORIGIN explicitly.
    return !!options.webRoot && value === `http://${req.headers.host}`
  }
  const corsOptions = (
    req: Pick<IncomingMessage, 'headers'>,
    callback: (error: Error | null, options?: cors.CorsOptions) => void,
  ) => {
    callback(null, {
      origin: acceptsOrigin(req),
      allowedHeaders: ['Authorization', 'Content-Type', 'If-Match', 'Idempotency-Key', 'X-CSRF-Token'],
      credentials: true,
      exposedHeaders: ['ETag', 'Location'],
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    })
  }
  app.use(cors(corsOptions))
  if (development) app.use('/api/v1/development', express.json({ limit: '2mb', strict: true }))
  const parsePublicJson = express.json({ limit: '32kb', strict: true })
  app.use((req, res, next) =>
    req.path.startsWith('/api/management/v1/') || (req.method === 'PUT' && req.path === expeditionSavePath)
      ? next()
      : parsePublicJson(req, res, next),
  )
  app.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store')
    next()
  })
  const httpServer = createServer(app)
  const connections = new Set<Socket>()
  httpServer.on('connection', socket => {
    connections.add(socket)
    socket.once('close', () => connections.delete(socket))
  })
  const io = new Server(httpServer, {
    cors: corsOptions,
    maxHttpBufferSize: 128 * 1024,
    perMessageDeflate: {
      threshold: 16 * 1024,
      serverNoContextTakeover: true,
      clientNoContextTakeover: true,
      concurrencyLimit: 4,
      zlibDeflateOptions: { level: 3 },
    },
    pingInterval: 10_000,
    pingTimeout: 20_000,
    allowRequest: (req, callback) => callback(null, acceptsOrigin(req)),
  })
  const environments = new ServerEnvironmentRegistry(
    options.officialBase,
    options.knowsOfficialMaterial,
    options.matchmakingOrder,
  )
  const rooms = new RoomRegistry(io, sessions, { ...options, ...battleCapacity }, environments, (phase, seconds) => {
    metrics?.observeMatchmaking(phase, seconds)
  })
  const management =
    options.management &&
    new ManagementService({
      ...options.management,
      desktopWorkspace: !!(options.desktopLocal || options.desktopManaged),
      serverId: sessions.getServerInfo().serverId,
      environments,
      rooms,
      sessions,
      accountDirectory: options.accounts?.directory,
      listenAddress: () => {
        const address = httpServer.address()
        return address && typeof address !== 'string' ? { host: address.address, port: address.port } : undefined
      },
      runtimeSettings: normalizeServerSettings({
        host,
        port,
        publicOrigin: options.publicOrigin,
        corsOrigins: allowed,
        battleCapacity,
      }),
      settingsConstraints: {
        desktopLocal: options.desktopLocal && !options.desktopManaged,
        requiredCorsOrigins: options.desktopRendererOrigin ? [options.desktopRendererOrigin] : undefined,
        accountCallbackOrigins: options.accounts?.github.callbackOrigins,
      },
    })
  const metrics: ReturnType<typeof createRuntimeMetrics> | undefined = options.grafanaCloudMetrics
    ? createRuntimeMetrics(options.grafanaCloudMetrics, () => {
        const status = rooms.managementStatus
        return {
          rooms: status.rooms,
          onlinePlayers: rooms.onlinePlayers,
          sessions: sessions.capacity,
          activeBattles: status.activeBattles,
          queuedBattles: status.queued,
          matchmakingPlayers: status.matchmakingQueue,
        }
      })
    : undefined
  if (metrics) {
    app.use((req, res, next) => {
      const startedAt = process.hrtime.bigint()
      res.once('finish', () => {
        const routeName =
          res.locals.managementLoginRoute ?? (req.route ? `${req.baseUrl}${req.route.path}` : 'unmatched')
        metrics.observeHttpRequest(
          req.method,
          routeName,
          res.statusCode,
          Number(process.hrtime.bigint() - startedAt) / 1_000_000_000,
        )
      })
      next()
    })
  }
  if (management)
    mountManagementApi(app, management, {
      secureCookies: options.management?.secureCookies,
      cookieSameSite: options.management?.cookieSameSite,
      requireTls: options.management?.requireTls ?? (options.desktopManaged ? true : undefined),
      acceptsOrigin,
      source,
      sessions,
      authenticatePlayer,
      trustedProxyAddresses: options.management?.trustedProxyAddresses,
      publicOrigin: options.publicOrigin,
    })
  let stopped = false,
    started = false
  let stopping: Promise<void> | undefined
  const token = (req: Request) => {
    const header = req.headers.authorization
    return typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7) : undefined
  }
  if (development) {
    const requireDeveloper = (req: Request) => {
      if (req.socket.remoteAddress !== '127.0.0.1' && req.socket.remoteAddress !== '::ffff:127.0.0.1')
        throw new DevelopmentError('DEVELOPMENT_UNAUTHORIZED', 401)
      if (!/^(?:127\.0\.0\.1|localhost)(?::[0-9]{1,5})?$/i.test(req.headers.host ?? ''))
        throw new DevelopmentError('DEVELOPMENT_UNAUTHORIZED', 401)
      const originHeader = req.headers.origin
      if (originHeader && !allowed.includes(originHeader)) throw new DevelopmentError('DEVELOPMENT_UNAUTHORIZED', 401)
      development.authorize(token(req))
    }
    app.get('/api/v1/development/content', async (req, res) => {
      requireDeveloper(req)
      res.json(await development.read())
    })
    app.put('/api/v1/development/content', async (req, res) => {
      requireDeveloper(req)
      const input = object(req.body)
      res.json(await development.write(input.revision, input.content))
    })
  }
  app.get('/health', (_req, res) => {
    res.status(stopped ? 503 : 200).json({ status: stopped ? 'stopped' : 'ok' })
  })
  app.get('/api/v1/server-info', async (_req, res) => {
    await environments.ready()
    res.json({
      ...sessions.getServerInfo(),
      ...(browserLoginOrigin && { browserLoginOrigin }),
      ...(options.accounts ? { accountProviders: ['email', 'github'] as const } : {}),
      runtime: environments.defaultRuntime(),
    })
  })
  const sendDocument = environmentResponses(environments)
  app.get(environmentPaths.catalog, async (req, res) => {
    await environments.ready()
    res.vary('Accept')
    // Older clients reject the entire catalog on an unknown mechanics field.
    const doubles = req.query.doubles === '1'
    function visible<T extends ServerEnvironmentListing>(entries: T[]) {
      if (doubles) return entries
      return entries.filter(entry => entry.rules?.mechanics?.format !== 'doubles').map(compatibleDescriptor)
    }
    if (req.get('Accept') === environmentSummaryMediaType) {
      await sendDocument(
        req,
        res,
        doubles ? 'summary+doubles' : 'summary',
        () => JSON.stringify({ protocolVersion: PROTOCOL_VERSION, environments: visible(environments.summaries()) }),
        true,
      )
      return
    }
    await sendDocument(req, res, doubles ? 'catalog+doubles' : 'catalog', () =>
      JSON.stringify({
        protocolVersion: PROTOCOL_VERSION,
        environments: visible(environments.list()),
      } satisfies ServerEnvironmentCatalog),
    )
  })
  app.get(environmentPaths.versions, async (req, res) => {
    await environments.ready()
    await sendDocument(req, res, 'versions', () => JSON.stringify(environments.listVersions()))
  })
  app.get(environmentPaths.descriptor(':id'), async (req, res) => {
    await sendDocument(req, res, `descriptor/${req.params.id}`, () =>
      JSON.stringify(compatibleDescriptor(environments.descriptor(req.params.id))),
    )
  })
  app.get(environmentPaths.peerMaterials(':id'), (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.json(environments.peerMaterials(req.params.id))
  })
  app.get(environmentPaths.content(':id'), async (req, res) => {
    await sendDocument(req, res, `content/${req.params.id}`, () => environments.contentJson(req.params.id), true)
  })
  app.get(environmentPaths.resources(':id'), async (req, res) => {
    res.vary('Accept')
    await sendDocument(
      req,
      res,
      `resources/${req.params.id}`,
      () => {
        const descriptor = environments.descriptor(req.params.id)
        return JSON.stringify({
          files: descriptor.resources,
          remote: descriptor.remoteResources ?? [],
        } satisfies ServerEnvironmentResources)
      },
      req.get('Accept') === environmentSummaryMediaType,
    )
  })
  app.get(environmentPaths.asset(':id', ':hash'), (req, res, next) => {
    const asset = environments.asset(req.params.id, req.params.hash)
    res.once('close', () => {
      void asset.release().catch(next)
    })
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res
      .type(asset.mime)
      .sendFile(asset.file, { acceptRanges: true, cacheControl: false, lastModified: false }, error => {
        if (error && 'status' in error && error.status === 416 && !res.headersSent) {
          res.status(416).end()
          return
        }
        if (error) next(error)
      })
  })
  // Guest sessions and proof endpoints share one budget and concurrency bound.
  const admissions = new AdmissionWindow(1024)
  let pendingAdmissions = 0
  const limited = (handler: (req: Request, res: Response) => Promise<void>) => async (req: Request, res: Response) => {
    if (!admissions.take(source(req), 60) || pendingAdmissions >= 32) {
      res.status(429).json({ code: 'RATE_LIMITED' })
      return
    }
    if (stopped) {
      res.status(503).json({ code: 'SERVER_STOPPED' })
      return
    }
    pendingAdmissions++
    try {
      await handler(req, res)
    } finally {
      pendingAdmissions--
    }
  }
  app.post(
    '/api/v1/sessions',
    limited(async (req, res) => {
      const input = object(req.body)
      const session = await sessions.create(input.profile, input.accountProof)
      res.status(201).json(session)
    }),
  )
  app.get('/api/v1/session', async (req, res) => {
    const session = await authenticatePlayer(token(req), false)
    if (!session) {
      res.status(401).json({ code: 'INVALID_SESSION' })
      return
    }
    const browserLoginAvailable =
      session.principal.kind === 'guest' &&
      browserLoginOrigin &&
      (browserRequest(req) || req.get('sec-fetch-site') === 'same-origin') &&
      readBrowserCookie(req) &&
      !rooms.isSessionInUse(session)
    res.json(browserLoginAvailable ? { ...session, browserLoginAvailable: true } : session)
  })
  app.delete('/api/v1/session', async (req, res) => {
    const credential = token(req),
      session = sessions.authenticate(credential)
    const forgetBrowser = browserRequest(req) && req.body?.forgetBrowser === true
    const result = credential
      ? await accountLogins?.revoke(credential, forgetBrowser ? readBrowserCookie(req) : undefined)
      : undefined
    if (result?.forgetBrowser) setBrowserCookie(res, '', 0)
    if (!session && !result?.revoked) {
      res.status(401).json({ code: 'INVALID_SESSION' })
      return
    }
    sessions.revoke(credential)
    const previous = result?.session ?? session
    if (previous) await rooms.revoke(previous)
    res.sendStatus(204)
  })
  app.post('/api/v1/session/profile', async (req, res) => {
    const session = await authenticatePlayer(token(req), false)
    if (!session) throw new SessionError('INVALID_SESSION', 401)
    const profile = readProfile(object(req.body).profile)
    const release = rooms.beginProfileChange(session)
    try {
      let revision: number | undefined
      if (session.principal.kind === 'account') {
        if (!accountLogins) throw new SessionError('ACCOUNT_AUTH_UNAVAILABLE', 503)
        revision = await accountLogins.replaceProfile(session.token, profile)
      }
      res.json(sessions.replaceProfile(session.token, profile, revision))
    } finally {
      release()
    }
  })
  if (options.accounts) {
    const accounts = options.accounts
    const accountSession = async (req: Request) => {
      const session = await authenticatePlayer(token(req))
      if (!session) throw new SessionError('INVALID_SESSION', 401)
      if (session.principal.kind !== 'account') throw new SessionError('ACCOUNT_REQUIRED', 403)
      return session as typeof session & { principal: { kind: 'account'; accountId: string } }
    }
    if (accounts.directory instanceof SQLAccountDirectory)
      mountExpeditionSaves(app, accounts.directory, async req => {
        if (stopped) throw new SessionError('SERVER_STOPPED', 503)
        return (await accountSession(req)).principal.accountId
      })
    const intent = async (req: Request, value: unknown): Promise<AuthIntent> => {
      if (value === 'login') return { kind: 'login' }
      if (value === 'link') {
        const current = await accountSession(req)
        return { kind: 'link', accountId: current.principal.accountId, sessionId: current.sessionId }
      }
      throw new SessionError('INVALID_AUTH_INTENT', 400)
    }
    const providerCall = async <T>(action: () => Promise<T>): Promise<T> => {
      try {
        return await action()
      } catch (error) {
        if (error instanceof ProviderError || error instanceof SessionError) throw error
        throw new SessionError('PROVIDER_UNAVAILABLE', 503)
      }
    }
    const accountStore = async <T>(action: () => Promise<T>): Promise<T> => {
      try {
        return await action()
      } catch (error) {
        if (error instanceof AccountDirectoryError || error instanceof SessionError) throw error
        if (error instanceof ManagementAuthError) throw new SessionError(error.code, error.status)
        throw new SessionError('ACCOUNT_STORE_UNAVAILABLE', 503)
      }
    }
    const verified = (providerId: string, identity: { issuer: string; subject: string; verifiedAt: number }) =>
      ({ providerId, ...identity }) satisfies VerifiedIdentity
    const complete = async (req: Request, res: Response, identity: VerifiedIdentity, authIntent: AuthIntent) => {
      if (stopped) throw new SessionError('SERVER_STOPPED', 503)
      if (authIntent.kind === 'link') {
        const current = await accountSession(req)
        if (current.principal.accountId !== authIntent.accountId || current.sessionId !== authIntent.sessionId)
          throw new SessionError('AUTH_PROOF_MISMATCH', 401)
        await accountStore(() => accounts.directory.link(authIntent.accountId, identity))
        const identities = await accountStore(() => accounts.directory.list(authIntent.accountId))
        res.json({ identities })
        return
      }
      const profile = readProfile(object(req.body).profile)
      const account = await accountStore(() => accounts.directory.resolveOrCreate(identity))
      let issued: ReturnType<SessionRegistry['issueVerifiedAccount']> | undefined
      try {
        await accountStore(() =>
          accounts.directory.withActiveIdentity(account.accountId, identity, () => {
            issued = sessions.issueVerifiedAccount(profile, account.accountId)
          }),
        )
      } catch (error) {
        // COMMIT can fail after the callback issued a token; never retain it.
        if (issued) sessions.revoke(issued.token)
        throw error
      }
      if (!issued) throw new SessionError('ACCOUNT_STORE_UNAVAILABLE', 503)
      try {
        const rememberBrowser = browserRequest(req) && object(req.body).rememberBrowser === true
        const device = await accountLogins?.remember(
          issued,
          rememberBrowser ? { previous: readBrowserCookie(req) } : undefined,
        )
        if (device) setBrowserCookie(res, device.token, device.expiresAt)
      } catch (error) {
        sessions.revoke(issued.token)
        throw error
      }
      res.status(201).json({ session: issued })
    }
    if (accountLogins && browserLoginOrigin) {
      const recoverBrowserSeat = limited(async (req, res) => {
        const session = await accountLogins.restoreBrowser(readBrowserCookie(req)!)
        res.json({ session: session ?? null })
      })
      app.post('/api/v1/auth/browser-session', async (req, res) => {
        if (!browserRequest(req) || !req.is('application/json')) throw new SessionError('INVALID_AUTH_ORIGIN', 403)
        if (stopped) throw new SessionError('SERVER_STOPPED', 503)
        const browser = readBrowserCookie(req)
        const credential = token(req)
        if (credential) {
          const session = await authenticatePlayer(credential, false)
          if (session?.principal.kind === 'guest' && rooms.isSessionInUse(session)) {
            res.json({ session: null })
            return
          }
          if (session?.principal.kind === 'account') {
            if (!browser) {
              const device = await accountLogins.enrollExisting(credential)
              if (device) setBrowserCookie(res, device.token, device.expiresAt)
            }
            res.json({ session })
            return
          }
        }
        if (browser) return recoverBrowserSeat(req, res)
        res.json({ session: null })
      })
    }
    app.post(
      '/api/v1/auth/email/challenges',
      limited(async (req, res) => {
        const input = object(req.body)
        const authIntent = await intent(req, input.intent)
        if (typeof input.email !== 'string') throw new SessionError('INVALID_EMAIL', 400)
        const challenge = await providerCall(() =>
          accounts.email.begin({ email: input.email as string, source: source(req), intent: authIntent }),
        )
        res.status(201).json(challenge)
      }),
    )
    app.post(
      '/api/v1/auth/email/complete',
      limited(async (req, res) => {
        const input = object(req.body)
        const authIntent = await intent(req, input.intent)
        if (authIntent.kind === 'login') readProfile(input.profile)
        if (typeof input.challengeId !== 'string' || typeof input.code !== 'string')
          throw new SessionError('INVALID_REQUEST', 400)
        const identity = await providerCall(() =>
          accounts.email.verify(
            { challengeId: input.challengeId as string, code: input.code as string, source: source(req) },
            authIntent,
          ),
        )
        await complete(req, res, verified(accounts.email.providerId, identity), authIntent)
      }),
    )
    app.post(
      '/api/v1/auth/github/authorizations',
      limited(async (req, res) => {
        const authIntent = await intent(req, object(req.body).intent)
        // A browser never supplies a callback URI. Its allowed Origin maps to
        // that web application's fixed /account callback.
        const requestOrigin = req.get('origin')
        if (!requestOrigin || !allowed.includes(requestOrigin)) throw new SessionError('INVALID_AUTH_ORIGIN', 400)
        const redirectUri = new URL('/account', requestOrigin).href
        const authorization = await providerCall(() => accounts.github.begin({ intent: authIntent, redirectUri }))
        res.status(201).json(authorization)
      }),
    )
    app.post(
      '/api/v1/auth/github/complete',
      limited(async (req, res) => {
        const input = object(req.body)
        const authIntent = await intent(req, input.intent)
        if (authIntent.kind === 'login') readProfile(input.profile)
        if (
          typeof input.state !== 'string' ||
          typeof input.code !== 'string' ||
          typeof input.browserSecret !== 'string'
        )
          throw new SessionError('INVALID_REQUEST', 400)
        const identity = await providerCall(() =>
          accounts.github.verify(
            {
              state: input.state as string,
              code: input.code as string,
              browserSecret: input.browserSecret as string,
            },
            authIntent,
          ),
        )
        await complete(req, res, verified(accounts.github.providerId, identity), authIntent)
      }),
    )
    app.get('/api/v1/account/identities', async (req, res) => {
      const current = await accountSession(req)
      const identities = await accountStore(() => accounts.directory.list(current.principal.accountId))
      res.json({ identities })
    })
    app.delete('/api/v1/account/identities', async (req, res) => {
      const current = await accountSession(req)
      const input = object(req.body)
      await accountStore(() =>
        accounts.directory.unlink(current.principal.accountId, {
          providerId: input.providerId as string,
          issuer: input.issuer as string,
          subject: input.subject as string,
        }),
      )
      res.sendStatus(204)
    })
    app.delete('/api/v1/account', async (req, res) => {
      const current = await accountSession(req)
      const accountId = current.principal.accountId
      const revokeLiveAccount = async () => {
        const revoked = sessions.blockAccount(accountId)
        const results = await Promise.allSettled(revoked.map(session => rooms.revoke(session)))
        if (results.some(result => result.status === 'rejected'))
          throw new SessionError('ACCOUNT_REVOCATION_FAILED', 503)
      }
      try {
        // The directory serializes this commit with in-flight account issuance.
        await accountStore(() =>
          management ? management.accounts.deactivateSelf(accountId) : accounts.directory.deactivate(accountId),
        )
      } catch (error) {
        let status: Awaited<ReturnType<AccountDirectory['getStatus']>> | undefined
        try {
          status = await accounts.directory.getStatus(accountId)
        } catch {
          // An ambiguous database outcome must not leave a possibly deactivated account authorized.
        }
        if (status === 'active') throw error
        if (status !== 'deactivated') {
          await revokeLiveAccount().catch(() => undefined)
          throw error
        }
        // COMMIT may have succeeded even if its acknowledgement was lost.
      }
      await revokeLiveAccount()
      res.sendStatus(204)
    })
  }
  if (options.webRoot) mountPairedWebsite(app, options.webRoot, options.webAutoConnect)
  app.use((_req, res) => {
    res.status(404).json({ code: 'NOT_FOUND' })
  })
  app.use((error: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(error)
      return
    }
    if (error instanceof DevelopmentError) {
      res.status(error.status).json({ code: error.code })
      return
    }
    if (error instanceof EnvironmentError) {
      res.status(error.code === 'SERVER_STOPPED' ? 503 : 404).json({ code: error.code })
      return
    }
    if (error instanceof ProviderError) {
      res.status(error.statusCode).json({ code: error.code })
      return
    }
    if (error instanceof AccountDirectoryError) {
      const status = {
        INVALID_IDENTITY: 400,
        ACCOUNT_NOT_FOUND: 404,
        ACCOUNT_DEACTIVATED: 403,
        IDENTITY_CONFLICT: 409,
        IDENTITY_NOT_FOUND: 404,
        LAST_RECOVERY_METHOD: 409,
      }[error.code]
      res.status(status).json({ code: error.code })
      return
    }
    if (error instanceof SessionError) {
      res.status(error.statusCode).json({ code: error.code })
      return
    }
    if (error instanceof RoomError && error.code === 'PROFILE_BUSY') {
      res.status(409).json({ code: 'PROFILE_BUSY' })
      return
    }
    if (error instanceof RoomError || error instanceof SyntaxError) {
      res.status(400).json({ code: 'INVALID_REQUEST' })
      return
    }
    if (error && typeof error === 'object' && 'status' in error && error.status === 413) {
      res.status(413).json({ code: 'PAYLOAD_TOO_LARGE' })
      return
    }
    res.status(500).json({ code: 'INTERNAL_ERROR' })
  })
  io.use(async (socket, next) => {
    const credential = socket.handshake.auth.token
    let session = !stopped && sessions.authenticate(credential)
    if (
      !session &&
      !stopped &&
      typeof credential === 'string' &&
      pendingAdmissions < 32 &&
      sessions.hasEvictedSessions
    ) {
      pendingAdmissions++
      try {
        session = await accountLogins?.resume(credential, true)
      } catch {
        // Fail closed. Existing clients recover by confirming the session over HTTP.
      } finally {
        pendingAdmissions--
      }
    }
    if (!session) {
      const error = new Error('INVALID_SESSION') as Error & { data: { code: string } }
      error.data = { code: 'INVALID_SESSION' }
      next(error)
      return
    }
    socket.data.session = session
    next()
  })
  io.on('connection', socket => {
    void rooms.connect(socket, socket.data.session).catch(() => socket.disconnect(true))
  })
  return {
    app,
    httpServer,
    io,
    sessions,
    rooms,
    environments,
    management,
    get address(): AddressInfo | null {
      return httpServer.address() as AddressInfo | null
    },
    async start(): Promise<void> {
      if (stopped) throw new Error('Stopped apps cannot restart; create a new instance')
      if (started) return
      if (options.accounts?.ready) await options.accounts.ready()
      await environments.ready()
      await management?.ready()
      await new Promise<void>((resolve, reject) => {
        const onError = (error: Error) => {
          httpServer.off('listening', onListen)
          reject(error)
        }
        const onListen = () => {
          httpServer.off('error', onError)
          started = true
          resolve()
        }
        httpServer.once('error', onError)
        httpServer.once('listening', onListen)
        httpServer.listen(port, host)
      })
    },
    stop(): Promise<void> {
      if (stopping) return stopping
      stopped = true
      sessions.clear()
      stopping = (async () => {
        const shutdown = new ServerShutdown()
        await shutdown.step('management operations', () => management?.beginShutdown())
        await shutdown.step('rooms', () => rooms.stop())
        await shutdown.step('environments', () => environments.stop())
        await shutdown.step('management', () => management?.close())
        const drain = setTimeout(() => {
          if (connections.size) console.warn(`Server shutdown closing ${connections.size} remaining connection(s)`)
          for (const socket of connections) socket.destroy()
        }, 3_000)
        try {
          await Promise.all([
            shutdown.step('HTTP and WebSocket connections', () => io.close()),
            shutdown.step('metrics', () => metrics?.shutdown()),
          ])
        } finally {
          clearTimeout(drain)
        }
        started = false
        shutdown.throwIfFailed()
      })()
      return stopping
    },
  }
}
