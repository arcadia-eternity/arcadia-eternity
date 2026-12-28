import { readElementCatalog } from '@arcadia-eternity/const'
import {
  resolveEnvironmentPackageChange,
  normalizeEnvironmentDocument,
} from '@arcadia-eternity/content-sdk/management-workspace'
import type {
  ManagementCapabilities,
  ManagementOperation,
  ManagedEnvironmentInstallation,
} from '@arcadia-eternity/protocol'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { assertEnvironmentRequirements } from '@arcadia-eternity/content-sdk/environment-rules'
import type {
  ContentWorkspace,
  EnvironmentImportProbe,
  EnvironmentInstallation,
  UnavailableInstallation,
  PrepareEnvironmentInput,
  StaticPreparer,
} from '@arcadia-eternity/content-sdk/management-workspace'
import type { DurableStorage, StoredRecord, StorageTransaction } from '@arcadia-eternity/database'
import {
  ManagementAuth,
  ManagementAuthError,
  managementScopeKey,
  type ManagementActor,
  type ManagementScope,
} from './auth'
import { ManagementTransfers } from './transfers'
import type { ServerWorkshop, WorkshopTarget } from './workshop'
import { ManagementBackups } from './backups'
import { ManagementAccounts } from './accounts'
import type { AccountDirectory } from '../accounts/directory'
import type { SessionRegistry } from '../session'
import { managementFailure } from './http'
import {
  normalizeServerSettings,
  patchServerSettings,
  compareServerSettings,
  type ServerSettings,
  type ServerSettingsConstraints,
} from './settings'
import { OperationService, type Operation, type OperationContext } from './operations'
import { ServerEnvironmentRegistry, type EnvironmentAdmissionRules, type EnvironmentPublication } from '../environments'
import type { RoomRegistry } from '../rooms'

export type WorkspaceInstallation = EnvironmentInstallation
export type ManagementWorkspace = Pick<
  ContentWorkspace,
  | 'workspaceId'
  | 'builtinEnvironmentIds'
  | 'builtinEnvironmentAliases'
  | 'listExternalEnvironmentIds'
  | 'isExternalEnvironment'
  | 'listDrafts'
  | 'saveDraft'
  | 'deleteDraft'
  | 'listInstallations'
  | 'getInstallation'
  | 'acquire'
  | 'retain'
  | 'releaseRetention'
  | 'prepareEnvironment'
  | 'clearInstallation'
  | 'previewEnvironmentExport'
  | 'missingEnvironmentArchives'
  | 'exportEnvironment'
  | 'importEnvironment'
  | 'recoverImport'
  | 'forgetImport'
> & { root?: string }
export interface Binding {
  serverId: string
  workspaceId: string
  environmentId: string
  executionPolicy: 'server' | 'peer'
  enabled: boolean
  visibility: 'public' | 'private'
  matchmakingEnabled: boolean
  condition: 'applying' | 'available' | 'unavailable' | 'degraded'
  reason?: string
  observedBootId: string
}
export interface ManagedServer {
  initializedBuiltinEnvironmentIds?: string[]
  name: string
  workspaceId: string
  defaultBindingId?: string
  settings?: ServerSettings
  /** Host-owned first-run state; never infer it from an empty binding list. */
  initialization?: {
    kind: 'builtin' | 'desktop' | 'npm'
    environmentId: string
    state: 'pending' | 'completed' | 'abandoned'
    bindingId?: string
  }
}
export interface ManagementRequest {
  method: string
  path: string
  /** Internal retry lineage; HTTP transports never deserialize this field. */
  retryOf?: string
  body?: unknown
  headers?: Record<string, string | undefined>
}
export interface ManagementResponse {
  status: number
  body: unknown
  headers?: Record<string, string>
}
export interface ManagementOptions {
  storage: DurableStorage
  workspace: ManagementWorkspace
  serverId: string
  environments: ServerEnvironmentRegistry
  rooms: RoomRegistry
  sessions: SessionRegistry
  accountDirectory?: AccountDirectory
  name?: string
  runtimeSettings?: ServerSettings
  listenAddress?: () => { host: string; port: number } | undefined
  settingsConstraints?: ServerSettingsConstraints
  builtinEnvironmentId?: string
  /** The trusted desktop bridge can resolve updates through its own package library. */
  desktopWorkspace?: boolean
  clientEnvironments?: {
    listClientEnvironmentIds(): Promise<string[]>
    acquireClientEnvironment: ContentWorkspace['acquire']
  }
  /** Host-registered environment sources. Never populated from remote request paths. */
  resolveProject?: (environmentId: string) => Promise<string>
  prepareEnvironment?: (input: PrepareEnvironmentInput, validator: StaticPreparer) => Promise<EnvironmentInstallation>
  /** Official hosts must reject third-party server execution. */
  allowThirdPartyExecution?: boolean
  /**
   * Signed registries: graph checks applied to every staged project before it is validated and committed, and
   * exact-release installs selected through the management API.
   */
  workshop?: ServerWorkshop
  transferDirectory?: string
  /** Host-owned consistent capture; API callers cannot choose database or filesystem sources. */
  createServerBackup?: (signal: AbortSignal) => Promise<unknown>
  /** Opt-in first-run initializer. Existing server records are deliberately never backfilled. */
  initialization?: { kind: 'builtin' | 'desktop' | 'npm'; environmentId: string }
}
export class ManagementError extends Error {
  constructor(
    readonly code: string,
    readonly status = 422,
  ) {
    super(code)
  }
}
const fail = (code: string, status = 422): never => {
  throw new ManagementError(code, status)
}
const object = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('INVALID_REQUEST')
  return value as Record<string, unknown>
}
const text = (value: unknown, max = 128): string => {
  if (typeof value !== 'string' || !value.length || value.length > max || /\p{Cc}/u.test(value)) fail('INVALID_REQUEST')
  return value as string
}
interface WorkshopInstallInput {
  releaseUpdate?: 'preview' | { token: string }
  target: WorkshopTarget
  newEnvironmentName?: string
  environmentId?: string
  expectedRevision?: string | null
}
const workshopInput = (value: Record<string, unknown>): WorkshopInstallInput => {
  const target = object(value.target)
  return {
    ...(value.releaseUpdate !== undefined && {
      releaseUpdate:
        value.releaseUpdate === 'preview' ? 'preview' : { token: text(object(value.releaseUpdate).token, 64) },
    }),
    target: {
      registry: text(target.registry, 64),
      name: text(target.name, 214),
      version: text(target.version, 256),
      ...(target.expectedSource !== undefined && { expectedSource: text(target.expectedSource, 2048) }),
    },
    ...(value.newEnvironmentName !== undefined && { newEnvironmentName: text(value.newEnvironmentName, 80) }),
    ...(value.environmentId !== undefined && { environmentId: text(value.environmentId, 80) }),
    ...(value.expectedRevision !== undefined && {
      expectedRevision: value.expectedRevision === null ? null : text(value.expectedRevision),
    }),
  }
}
const revision = (request: ManagementRequest) => {
  const raw = request.headers?.['if-match']
  if (!raw) fail('REVISION_REQUIRED', 428)
  const value = Number(raw?.replace(/^"|"$/g, ''))
  if (!Number.isSafeInteger(value) || value < 1) fail('INVALID_REVISION')
  return value
}
const flatten = <T extends object>(record: StoredRecord<T>) => {
  return { id: record.id, revision: record.revision, ...record.value }
}
const publicOperation = (op: Operation): ManagementOperation => {
  const { actor: _actor, input: _input, pendingCommit: _pending, ...view } = op
  return view
}
const safeInstallation = (version: WorkspaceInstallation | UnavailableInstallation): ManagedEnvironmentInstallation => {
  if (version.status !== 'ready') return version
  const {
    directory: _directory,
    installationOperationId: _operationId,
    materialDirectory: _materialDirectory,
    ...publicVersion
  } = version as WorkspaceInstallation & { materialDirectory?: string }
  return publicVersion
}

/** Static preparation only; metadata capture does not execute author module code. */
export async function validateWorkspaceProject(
  {
    directory,
    signal,
    draft,
  }: { directory: string; signal?: AbortSignal; draft?: PrepareEnvironmentInput['document'] },
  preparation: {
    effectPreparation?: 'compile' | 'prebuilt-only'
    additionalRules?: readonly Pick<NonNullable<PrepareEnvironmentInput['document']>, 'requires' | 'rules'>[]
  } = {},
) {
  signal?.throwIfAborted()
  assertEnvironmentRequirements(draft?.requires)
  for (const other of preparation.additionalRules ?? []) assertEnvironmentRequirements(other.requires)
  const temporary = new ServerEnvironmentRegistry()
  try {
    const descriptor = await temporary.prepareNpm(
      directory,
      { policy: { profile: 'self-hosted' } },
      {
        effectPreparation: preparation.effectPreparation,
      },
    )
    signal?.throwIfAborted()
    const catalog = temporary.content(descriptor.id)
    const ruleComposition = temporary.prepareRules(descriptor.id, draft?.rules)
    for (const other of preparation.additionalRules ?? []) {
      signal?.throwIfAborted()
      const composition = temporary.prepareRules(descriptor.id, other.rules)
      temporary.versionsForRules(descriptor.id, composition.rules)
    }
    const locale = catalog.locales?.bundles[catalog.locales.defaultLocale]
    const choices = (rows: { id: string; name?: string }[], namespaces: string[]) =>
      rows.map(({ id, name }) => {
        for (const ns of namespaces) {
          const entry = locale?.[ns]?.[id]
          if (entry && typeof entry === 'object' && 'name' in entry && typeof entry.name === 'string')
            return { id, name: entry.name }
        }
        return { id, name }
      })
    return {
      contentCatalog: {
        species: choices(catalog.species, ['species']),
        skills: choices(catalog.skills, ['skill']),
        marks: choices(catalog.marks, ['mark', 'mark_ability', 'mark_emblem', 'mark_global']),
        stages: choices(catalog.enhancements ?? [], ['enhancement']),
      },
      ruleComposition,
      contentRevision: descriptor.runtime.contentRevision,
      environmentVersion: temporary.versionsForRules(descriptor.id, ruleComposition.rules).environmentVersion,
      packages: descriptor.packages,
      elementCatalog: readElementCatalog(catalog),
      skillParameters: catalog.skillParameters,
    }
  } catch (error) {
    const code = (error as { diagnostics?: { code?: string }[] }).diagnostics?.[0]?.code
    if (code && /^[A-Z][A-Z0-9_]+$/.test(code)) throw new ManagementError(code)
    throw error
  } finally {
    await temporary.stop()
  }
}

/** The shared local/HTTP application layer. Only the transports decide how an actor is authenticated. */
export class ManagementService {
  readonly auth: ManagementAuth
  readonly operations: OperationService
  readonly accounts: ManagementAccounts
  readonly transfers?: ManagementTransfers
  readonly backups?: ManagementBackups
  private collector?: ReturnType<typeof setInterval>
  private lastTransferCleanup = 0
  readonly bootId = randomUUID()
  private readonly clientPublications: EnvironmentPublication[] = []
  private readonly activeRuntimes = new Map<string, string>()
  private readonly runtimes = new Map<
    string,
    {
      runtimeId: string
      installationKey: string
      environmentName: string
      rules: EnvironmentAdmissionRules
      executionPolicy: 'server' | 'peer'
    }
  >()
  private pending: Promise<unknown> = Promise.resolve()
  private localSession?: { actor: ManagementActor; expiresAt: number }
  private readyPromise?: Promise<void>
  private closed = false
  constructor(readonly options: ManagementOptions) {
    this.auth = new ManagementAuth(options.storage, {
      serverId: options.serverId,
      workspaceId: options.workspace.workspaceId,
    })
    this.operations = new OperationService(options.storage, {
      bootId: this.bootId,
      ownerId: `${options.workspace.workspaceId}:${options.serverId}`,
    })
    this.accounts = new ManagementAccounts(
      options.storage,
      {
        serverId: options.serverId,
        directory: options.accountDirectory,
        sessions: options.sessions,
        revokeSession: session => options.rooms.revoke(session),
      },
      this.auth,
    )
    if (options.transferDirectory)
      this.transfers = new ManagementTransfers({
        storage: options.storage,
        workspace: options.workspace,
        operations: this.operations,
        auth: this.auth,
        directory: options.transferDirectory,
        validate: this.validator,
        beforeImport: (actor, environmentId) => this.authorizeEnvironmentUpdate(actor, environmentId),
        beforeCommitImport: (actor, environmentId) => this.authorizeEnvironmentUpdate(actor, environmentId, false),
        onImported: () => this.reconcile(),
      })
    if (options.transferDirectory && options.createServerBackup)
      this.backups = new ManagementBackups({
        storage: options.storage,
        auth: this.auth,
        operations: this.operations,
        directory: options.transferDirectory,
        serverId: options.serverId,
        workspaceId: options.workspace.workspaceId,
        createServerBackup: options.createServerBackup,
      })
  }
  private readonly validator: StaticPreparer = async input => {
    await this.options.workshop?.check(input.directory, input.signal)
    return validateWorkspaceProject(input, {
      effectPreparation: this.options.allowThirdPartyExecution ? 'compile' : 'prebuilt-only',
    })
  }
  private async builtinEnvironmentIds() {
    const ids = new Set(Object.values(this.options.workspace.builtinEnvironmentIds ?? {}))
    for (const oldId of Object.keys(this.options.workspace.builtinEnvironmentAliases ?? {})) ids.add(oldId)
    if (this.options.builtinEnvironmentId) return ids.add(this.options.builtinEnvironmentId)
    const server = await this.options.storage.get<ManagedServer>('servers', this.options.serverId)
    const initialization = server?.value.initialization
    if (initialization?.kind === 'builtin') ids.add(initialization.environmentId)
    return ids
  }
  private async readOnlyEnvironmentIds() {
    return new Set([
      ...(await this.builtinEnvironmentIds()),
      ...(await this.options.workspace.listExternalEnvironmentIds()),
    ])
  }
  get serverScope(): ManagementScope {
    return { kind: 'server', id: this.options.serverId }
  }
  get workspaceScope(): ManagementScope {
    return { kind: 'workspace', id: this.options.workspace.workspaceId }
  }
  private exclusive<T>(action: () => Promise<T>): Promise<T> {
    const result = this.pending.catch(() => undefined).then(action)
    this.pending = result.catch(() => undefined)
    return result
  }
  ready(): Promise<void> {
    this.readyPromise ??= this.initialize()
    return this.readyPromise
  }
  private async initialize() {
    await this.options.environments.ready()
    await this.operations.ready()
    await this.recoverInstallations()
    await this.transfers?.ready()
    await this.transfers?.cleanup()
    await this.backups?.ready()
    await this.backups?.cleanup()
    this.lastTransferCleanup = Date.now()
    const existing = await this.options.storage.get<ManagedServer>('servers', this.options.serverId)
    if (!existing)
      await this.options.storage.create('servers', {
        id: this.options.serverId,
        scope: managementScopeKey(this.serverScope),
        value: {
          name: this.options.name ?? this.options.serverId,
          workspaceId: this.options.workspace.workspaceId,
          settings: this.options.runtimeSettings ?? normalizeServerSettings(),
          ...(this.options.initialization
            ? { initialization: { ...this.options.initialization, state: 'pending' as const } }
            : {}),
        },
      })
    else if (existing.value.workspaceId !== this.options.workspace.workspaceId) fail('SERVER_WORKSPACE_MISMATCH', 409)
    await this.auth.ready()
    await this.migrateBuiltinReferences()
    await this.publishNewBuiltinEnvironments()
    await this.loadClientEnvironments()
    await this.reconcile()
    this.collector = setInterval(() => {
      void this.exclusive(async () => {
        await this.operations.reconcile()
        await this.collectRuntimes()
        if (Date.now() - this.lastTransferCleanup >= 60_000) {
          await this.transfers?.cleanup()
          await this.backups?.cleanup()
          this.lastTransferCleanup = Date.now()
        }
      }).catch(() => undefined)
    }, 1000)
    this.collector.unref()
  }
  private async bindings() {
    return this.options.storage.list<Binding>('bindings', managementScopeKey(this.serverScope))
  }
  private async environmentPackage(environmentId: string) {
    if (!this.options.workspace.root) return undefined
    try {
      const directory = join(this.options.workspace.root, 'environments', environmentId)
      const manifest = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8')) as {
        name?: unknown
        version?: unknown
        arcadiaExternalEnvironment?: unknown
        arcadiaEnvironmentSource?: unknown
        arcadiaEnvironment?: { id?: unknown }
      }
      if (
        manifest.arcadiaEnvironment?.id !== environmentId ||
        manifest.arcadiaExternalEnvironment === false ||
        typeof manifest.name !== 'string' ||
        typeof manifest.version !== 'string'
      )
        return undefined
      const lock = JSON.parse(await readFile(join(directory, 'package-lock.json'), 'utf8')) as {
        packages?: Record<string, { name?: unknown; version?: unknown; resolved?: unknown }>
      }
      const root = lock.packages?.['']
      const matchesRoot = root?.name === manifest.name && root.version === manifest.version
      if (!matchesRoot && manifest.arcadiaExternalEnvironment !== true) return undefined
      return {
        name: manifest.name,
        version: manifest.version,
        ...(typeof manifest.arcadiaEnvironmentSource === 'string'
          ? { resolved: manifest.arcadiaEnvironmentSource }
          : matchesRoot && typeof root.resolved === 'string' && { resolved: root.resolved }),
      }
    } catch {
      return undefined
    }
  }
  private async authorizeEnvironmentUpdate(actor: ManagementActor, environmentId: string, checkExternal = true) {
    const readOnly = checkExternal ? await this.readOnlyEnvironmentIds() : await this.builtinEnvironmentIds()
    if (readOnly.has(environmentId)) fail('ENVIRONMENT_READ_ONLY', 409)
    const bindings = (await this.options.storage.list<Binding>('bindings')).filter(
      row => row.value.workspaceId === this.options.workspace.workspaceId && row.value.environmentId === environmentId,
    )
    for (const serverId of new Set(bindings.map(row => row.value.serverId)))
      await this.auth.authorize(actor, { kind: 'server', id: serverId })
  }
  /** Workshop installs only change drafts; a published environment changes through an explicit apply. */
  private async requireUnpublishedEnvironment(environmentId: string, checkExternal = true) {
    const readOnly = checkExternal ? await this.readOnlyEnvironmentIds() : await this.builtinEnvironmentIds()
    if (readOnly.has(environmentId)) fail('ENVIRONMENT_READ_ONLY', 409)
    const bindings = await this.options.storage.list<Binding>('bindings')
    if (
      bindings.some(
        row =>
          row.value.workspaceId === this.options.workspace.workspaceId && row.value.environmentId === environmentId,
      )
    )
      fail('WORKSHOP_ENVIRONMENT_PUBLISHED', 409)
  }
  private async binding(id: string) {
    const row = await this.options.storage.get<Binding>('bindings', id)
    if (
      !row ||
      row.value.serverId !== this.options.serverId ||
      row.value.workspaceId !== this.options.workspace.workspaceId
    )
      fail('BINDING_NOT_FOUND', 404)
    return row!
  }
  /** A marker is created only with a new server record, never reconstructed from current settings. */
  async pendingInitialization(kind: 'builtin' | 'desktop' | 'npm', environmentId: string): Promise<boolean> {
    await this.ready()
    const initialization = (await this.options.storage.get<ManagedServer>('servers', this.options.serverId))?.value
      .initialization
    return !!(
      initialization &&
      initialization.kind === kind &&
      initialization.environmentId === environmentId &&
      initialization.state === 'pending'
    )
  }
  async pendingInitializationInfo(): Promise<
    { kind: 'builtin' | 'desktop' | 'npm'; environmentId: string } | undefined
  > {
    await this.ready()
    const initialization = (await this.options.storage.get<ManagedServer>('servers', this.options.serverId))?.value
      .initialization
    if (!initialization || initialization.state !== 'pending') return undefined
    return { kind: initialization.kind, environmentId: initialization.environmentId }
  }
  /** Return only the binding durably claimed by this initializer, never a same-named draft. */
  async initializationBinding(
    kind: 'builtin' | 'desktop' | 'npm',
    environmentId: string,
  ): Promise<StoredRecord<Binding> | undefined> {
    await this.ready()
    const server = await this.options.storage.get<ManagedServer>('servers', this.options.serverId)
    const initialization = server?.value.initialization
    if (
      !initialization ||
      initialization.kind !== kind ||
      initialization.environmentId !== environmentId ||
      initialization.state === 'abandoned' ||
      !initialization.bindingId
    )
      return undefined
    const binding = await this.options.storage.get<Binding>('bindings', initialization.bindingId)
    if (
      !binding ||
      binding.value.serverId !== this.options.serverId ||
      binding.value.workspaceId !== this.options.workspace.workspaceId ||
      binding.value.environmentId !== environmentId
    ) {
      if (initialization.state === 'completed') return undefined
      fail('INITIALIZATION_BINDING_INVALID', 409)
    }
    return binding!
  }
  /** Persist the exact owned binding atomically with its creation for crash recovery. */
  async ensureInitializationBinding(
    kind: 'builtin' | 'desktop' | 'npm',
    environmentId: string,
  ): Promise<StoredRecord<Binding> | undefined> {
    await this.ready()
    const binding = await this.exclusive(() =>
      this.options.storage.transaction(async tx => {
        const server = await tx.get<ManagedServer>('servers', this.options.serverId)
        const initialization = server?.value.initialization
        if (
          !server ||
          !initialization ||
          initialization.kind !== kind ||
          initialization.environmentId !== environmentId ||
          initialization.state !== 'pending'
        )
          return undefined
        if (initialization.bindingId) {
          const binding = await tx.get<Binding>('bindings', initialization.bindingId)
          if (
            !binding ||
            binding.value.serverId !== this.options.serverId ||
            binding.value.workspaceId !== this.options.workspace.workspaceId ||
            binding.value.environmentId !== environmentId
          )
            fail('INITIALIZATION_BINDING_INVALID', 409)
          return binding!
        }
        const binding = await tx.create<Binding>('bindings', {
          id: randomUUID(),
          scope: managementScopeKey(this.serverScope),
          value: {
            serverId: this.options.serverId,
            workspaceId: this.options.workspace.workspaceId,
            environmentId,
            executionPolicy: 'server',
            enabled: false,
            visibility: 'private',
            matchmakingEnabled: false,
            condition: 'unavailable',
            observedBootId: this.bootId,
          },
        })
        await tx.replace('servers', server.id, server.revision, {
          ...server.value,
          initialization: { ...initialization, bindingId: binding.id },
        })
        return binding
      }),
    )
    if (binding) await this.options.workspace.retain(environmentId, `binding:${binding.id}`)
    return binding
  }
  async completeInitialization(
    kind: 'builtin' | 'desktop' | 'npm',
    environmentId: string,
    bindingId: string,
  ): Promise<void> {
    await this.ready()
    await this.exclusive(async () => {
      await this.options.storage.transaction(async tx => {
        const server = await tx.get<ManagedServer>('servers', this.options.serverId)
        const initialization = server?.value.initialization
        if (
          !server ||
          !initialization ||
          initialization.kind !== kind ||
          initialization.environmentId !== environmentId ||
          initialization.bindingId !== bindingId ||
          initialization.state !== 'pending'
        )
          return
        const binding = await tx.get<Binding>('bindings', bindingId)
        if (
          !binding ||
          binding.value.serverId !== this.options.serverId ||
          !binding.value.enabled ||
          binding.value.condition !== 'available' ||
          server.value.defaultBindingId !== bindingId
        )
          fail('INITIALIZATION_INCOMPLETE', 409)
        await tx.replace('servers', server.id, server.revision, {
          ...server.value,
          initialization: { ...initialization, state: 'completed' },
        })
      })
    })
  }
  /** Stop a pending host bootstrap when durable administrator configuration wins. */
  async abandonInitialization(kind: 'builtin' | 'desktop' | 'npm', environmentId: string): Promise<void> {
    await this.ready()
    await this.exclusive(async () => {
      const server = await this.options.storage.get<ManagedServer>('servers', this.options.serverId)
      const initialization = server?.value.initialization
      if (
        !server ||
        !initialization ||
        initialization.kind !== kind ||
        initialization.environmentId !== environmentId ||
        initialization.state !== 'pending'
      )
        return
      await this.options.storage.replace('servers', server.id, server.revision, {
        ...server.value,
        initialization: { ...initialization, state: 'abandoned' },
      })
    })
  }
  private async ensureRuntime(
    bindingId: string,
    installationId: string,
    executionPolicy: 'server' | 'peer' = 'server',
    force = false,
  ) {
    const version = await this.options.workspace.getInstallation(installationId)
    const instanceKey = (version: WorkspaceInstallation) =>
      JSON.stringify([
        bindingId,
        installationId,
        executionPolicy,
        version.createdAt,
        version.draftRevision,
        version.contentRevision,
        version.environmentVersion,
      ])
    const existing = this.runtimes.get(this.activeRuntimes.get(bindingId) ?? '')
    if (!force && existing?.installationKey === instanceKey(version)) return existing.runtimeId
    const lease = await this.options.workspace.acquire(installationId, `server:${this.options.serverId}:${this.bootId}`)
    try {
      if (lease.workspaceId !== this.options.workspace.workspaceId) fail('WORKSPACE_MISMATCH')
      const { runtimeId, rules } = await this.prepareRuntime(lease, executionPolicy)
      this.runtimes.set(runtimeId, {
        runtimeId,
        installationKey: instanceKey(lease),
        environmentName: lease.document.name,
        rules,
        executionPolicy,
      })
      this.activeRuntimes.set(bindingId, runtimeId)
      return runtimeId
    } finally {
      await lease.release()
    }
  }
  private async prepareRuntime(lease: EnvironmentInstallation, executionPolicy: 'server' | 'peer') {
    let candidateId: string | undefined
    try {
      assertEnvironmentRequirements(lease.document.requires)
      const descriptor = await this.options.environments.prepareNpm(
        lease.directory,
        {
          policy: {
            profile: executionPolicy === 'peer' || this.options.allowThirdPartyExecution ? 'self-hosted' : 'official',
          },
        },
        {
          effectPreparation: this.options.allowThirdPartyExecution ? 'compile' : 'prebuilt-only',
          document: lease.document,
        },
      )
      candidateId = descriptor.id
      if (
        executionPolicy === 'server' &&
        !this.options.allowThirdPartyExecution &&
        this.options.environments.hasThirdPartyPackages(descriptor.id)
      ) {
        fail('THIRD_PARTY_EXECUTION_FORBIDDEN', 403)
      }
      const { rules } = this.options.environments.prepareRules(descriptor.id, lease.document.rules)
      return { runtimeId: descriptor.id, rules }
    } catch (error) {
      if (candidateId) await this.options.environments.retire(candidateId)
      throw error
    }
  }
  private async migrateBuiltinReferences() {
    const aliases = this.options.workspace.builtinEnvironmentAliases
    if (!aliases || !Object.keys(aliases).length) return
    const canonical = (id: string) => (Object.hasOwn(aliases, id) ? aliases[id] : id)
    const workspaceId = this.options.workspace.workspaceId
    await this.options.storage.transaction(async tx => {
      for (const row of await tx.list<Binding>('bindings')) {
        if (row.value.workspaceId !== workspaceId) continue
        const environmentId = canonical(row.value.environmentId)
        if (environmentId !== row.value.environmentId)
          await tx.replace('bindings', row.id, row.revision, { ...row.value, environmentId })
      }
      for (const row of await tx.list<ManagedServer>('servers')) {
        if (row.value.workspaceId !== workspaceId) continue
        const { initialization, initializedBuiltinEnvironmentIds } = row.value
        const updateInitialization =
          initialization?.kind === 'builtin' && canonical(initialization.environmentId) !== initialization.environmentId
        if (!updateInitialization && !initializedBuiltinEnvironmentIds?.some(id => canonical(id) !== id)) continue
        await tx.replace('servers', row.id, row.revision, {
          ...row.value,
          ...(updateInitialization && {
            initialization: { ...initialization, environmentId: canonical(initialization.environmentId) },
          }),
          ...(initializedBuiltinEnvironmentIds && {
            initializedBuiltinEnvironmentIds: [...new Set(initializedBuiltinEnvironmentIds.map(canonical))],
          }),
        })
      }
      for (const row of await tx.list<{ installationId: string; retentionId: string }>(
        'retentions',
        managementScopeKey(this.workspaceScope),
      )) {
        const installationId = canonical(row.value.installationId)
        if (installationId !== row.value.installationId)
          await tx.replace('retentions', row.id, row.revision, { ...row.value, installationId })
      }
    })
  }
  /** Record first publication with the binding so removing or disabling it survives restart. */
  private async publishNewBuiltinEnvironments() {
    const ids = this.options.workspace.builtinEnvironmentIds
    if (!ids || !Object.keys(ids).length) return
    const bindings = await this.options.storage.transaction(async tx => {
      const server = await tx.get<ManagedServer>('servers', this.options.serverId)
      if (!server) fail('SERVER_NOT_FOUND', 404)
      const { initialization, initializedBuiltinEnvironmentIds = [], ...settings } = server!.value
      const seen = new Set(initializedBuiltinEnvironmentIds)
      // Desktop 4.8.0 had already made this first-publication decision, including opt-outs.
      const legacy = 'publishedClientBuiltin120' in settings
      if (legacy) {
        if (settings.publishedClientBuiltin120 && ids['training-120']) seen.add(ids['training-120'])
        delete settings.publishedClientBuiltin120
      }
      // The default's bootstrap owns its binding and tracks removal independently.
      if (initialization?.kind === 'builtin') seen.add(initialization.environmentId)
      const pending = Object.values(ids).filter(id => !seen.has(id))
      if (!legacy && !pending.length) return []
      const scope = managementScopeKey(this.serverScope)
      const existing = await tx.list<Binding>('bindings', scope)
      const created = []
      for (const environmentId of pending) {
        seen.add(environmentId)
        if (existing.some(row => row.value.environmentId === environmentId)) continue
        created.push(
          await tx.create<Binding>('bindings', {
            id: randomUUID(),
            scope,
            value: {
              serverId: server!.id,
              workspaceId: this.options.workspace.workspaceId,
              environmentId,
              executionPolicy: 'server',
              enabled: true,
              visibility: 'public',
              matchmakingEnabled: true,
              condition: 'unavailable',
              observedBootId: this.bootId,
            },
          }),
        )
      }
      await tx.replace('servers', server!.id, server!.revision, {
        ...settings,
        initialization,
        initializedBuiltinEnvironmentIds: [...seen],
      })
      return created
    })
    for (const binding of bindings)
      await this.options.workspace.retain(binding.value.environmentId, 'binding:' + binding.id)
  }
  private async loadClientEnvironments() {
    const library = this.options.clientEnvironments
    if (!library) return
    for (const id of await library.listClientEnvironmentIds()) {
      const lease = await library.acquireClientEnvironment(id, 'local-server')
      try {
        const { runtimeId, rules } = await this.prepareRuntime(lease, 'server')
        this.clientPublications.push({
          runtimeId,
          environmentId: lease.environmentId,
          environmentName: lease.document.name,
          rules,
          executionPolicy: 'server',
          enabled: true,
          public: true,
          matchmaking: true,
        })
      } finally {
        await lease.release()
      }
    }
  }
  private async applyPublication() {
    const rows = await this.bindings()
    const server = await this.options.storage.get<ManagedServer>('servers', this.options.serverId)
    const entries = [...this.clientPublications]
    let defaultRuntimeId: string | undefined
    for (const row of rows) {
      const binding = row.value
      if (binding.condition !== 'available' && binding.condition !== 'degraded') continue
      const runtime = this.runtimes.get(this.activeRuntimes.get(row.id) ?? '')
      if (!runtime || runtime.executionPolicy !== binding.executionPolicy) continue
      entries.push({
        runtimeId: runtime.runtimeId,
        environmentId: binding.environmentId,
        environmentName: runtime.environmentName,
        previousEnvironmentIds: Object.entries(this.options.workspace.builtinEnvironmentAliases ?? {})
          .filter(([, id]) => id === binding.environmentId)
          .map(([oldId]) => oldId),
        bindingId: row.id,
        executionPolicy: binding.executionPolicy,
        enabled: binding.enabled,
        public: binding.visibility === 'public',
        matchmaking: binding.matchmakingEnabled,
        rules: runtime.rules,
      })
      if (row.id === server?.value.defaultBindingId && binding.enabled) defaultRuntimeId = runtime.runtimeId
    }
    this.options.environments.setPublication(entries, defaultRuntimeId)
  }
  /** Publish the host's prepared official presets together. Existing rooms keep their leases. */
  async refreshBuiltinBindings(prepare?: () => Promise<void>) {
    return this.exclusive(async () => {
      await prepare?.()
      const ids = new Set(Object.values(this.options.workspace.builtinEnvironmentIds ?? {}))
      const previous = new Map(this.activeRuntimes)
      try {
        for (const row of await this.bindings()) {
          if (!row.value.enabled || !ids.has(row.value.environmentId)) continue
          const updated = await this.reloadBinding(row)
          if (updated.value.condition !== 'available')
            throw new Error(updated.value.reason ?? 'ENVIRONMENT_UNAVAILABLE')
        }
        await this.applyPublication()
      } catch (error) {
        // Keep the previously published instances alive until the workspace owner finishes rollback.
        this.activeRuntimes.clear()
        for (const [id, runtime] of previous) this.activeRuntimes.set(id, runtime)
        throw error
      }
    })
  }
  async reconcile(updatedEnvironmentId?: string) {
    return this.exclusive(async () => {
      let loadFailure: string | undefined
      for (const row of await this.bindings()) {
        const { value } = await this.reloadBinding(row)
        if (value.enabled && value.environmentId === updatedEnvironmentId && value.condition !== 'available')
          loadFailure = value.reason ?? 'ENVIRONMENT_UNAVAILABLE'
      }
      await this.applyPublication()
      if (loadFailure) fail(loadFailure, 409)
    })
  }
  private async reloadBinding(row: StoredRecord<Binding>, force = false): Promise<StoredRecord<Binding>> {
    let reason: string | undefined
    try {
      await this.ensureRuntime(row.id, row.value.environmentId, row.value.executionPolicy, force)
    } catch (error) {
      const failure = error as { code?: string; diagnostics?: { code?: string }[] }
      reason = failure?.code ?? failure?.diagnostics?.[0]?.code ?? 'ENVIRONMENT_UNAVAILABLE'
    }
    const previous = this.runtimes.get(this.activeRuntimes.get(row.id) ?? '')
    const canKeepServing = previous && previous.executionPolicy === row.value.executionPolicy
    return this.options.storage.replace<Binding>('bindings', row.id, row.revision, {
      ...row.value,
      condition: reason ? (canKeepServing ? 'degraded' : 'unavailable') : 'available',
      reason,
      observedBootId: this.bootId,
    })
  }
  private canPreviewDependencies(actor?: ManagementActor) {
    return !!(
      (this.options.prepareEnvironment && this.options.workshop?.installEnabled) ||
      (this.options.desktopWorkspace && actor && actor === this.localSession?.actor)
    )
  }
  async capabilities(actor?: ManagementActor): Promise<ManagementCapabilities> {
    return {
      serverId: this.options.serverId,
      workspaceId: this.options.workspace.workspaceId,
      supportedFeatures: [
        'workspace.environments',
        'workspace.environment-dependencies',
        ...(this.canPreviewDependencies(actor) ? ['workspace.dependency-preview'] : []),
        ...(this.options.prepareEnvironment && this.options.workshop?.installEnabled
          ? ['workspace.release-preview']
          : []),
        'server.bindings',
        'server.players',
        'server.battles',
        'audit',
        'server.drain',
        'operations',
        'administrators',
        'credentials',
        ...(this.accounts.enabled ? ['accounts'] : []),
        ...(this.transfers ? ['workspace.transfers'] : []),
        ...(this.backups ? ['server.backup'] : []),
        ...(this.options.workshop ? ['workspace.workshop'] : []),
        ...(this.options.workshop?.installEnabled
          ? ['workspace.workshop.install', 'workspace.workshop.create-environment']
          : []),
      ],
      isAdministrator: actor ? await this.auth.isAdministrator(actor) : false,
      resourceRestrictions: [],
    }
  }
  private async audit(tx: StorageTransaction, actor: ManagementActor, action: string, target: string) {
    await tx.create('audit', {
      id: randomUUID(),
      scope: managementScopeKey(this.serverScope),
      value: { actor: actor.principalId, action, target, createdAt: Date.now() },
    })
  }
  private async startOperation(
    actor: ManagementActor,
    request: ManagementRequest,
    kind: string,
    scope: ManagementScope,
    input: unknown,
    work: (ctx: OperationContext) => Promise<unknown>,
  ) {
    const idempotencyKey = text(request.headers?.['idempotency-key'], 200)
    const result = await this.operations.submit(
      {
        kind,
        scope: managementScopeKey(scope),
        actor,
        input,
        idempotencyKey,
        ...(request.retryOf ? { retryOf: request.retryOf } : {}),
      },
      work,
    )
    return {
      status: 202,
      body: publicOperation(result),
      headers: { Location: `/api/management/v1/operations/${result.id}` },
    }
  }
  private async authorizeOperation(actor: ManagementActor, id: string): Promise<Operation> {
    const op = await this.operations.get(id)
    const kind = op.scope.startsWith('workspace:') ? 'workspace' : 'server'
    const scope: ManagementScope = { kind, id: op.scope.slice(kind.length + 1) }
    await this.auth.authorize(actor, scope)
    return op
  }
  private async recoverInstallations() {
    for (const operation of await this.operations.list(managementScopeKey(this.workspaceScope))) {
      if (operation.status !== 'interrupted' || !operation.pendingCommit) continue
      const installation = await this.options.workspace.getInstallation(operation.pendingCommit).catch(error => {
        if (error?.code !== 'ENOENT') throw error
        return undefined
      })
      await this.operations.resolveExternalCommit(
        operation.id,
        installation?.installationOperationId === operation.id ? safeInstallation(installation) : undefined,
      )
    }
  }
  private async prepareInstallation(ctx: OperationContext, input: PrepareEnvironmentInput, validate: StaticPreparer) {
    const prepare =
      this.options.prepareEnvironment ?? this.options.workspace.prepareEnvironment.bind(this.options.workspace)
    if (
      (input.dependencyUpdate && 'versions' in input.dependencyUpdate) ||
      (input.releaseUpdate && 'preview' in input.releaseUpdate)
    ) {
      const preview = await prepare(input, validate)
      return preview.updatePreview ?? fail('UPDATE_PREVIEW_EXPIRED', 409)
    }
    const { environmentId } = input
    let reserved = false
    let installed = false
    const confirm: NonNullable<PrepareEnvironmentInput['onCommitted']> = async ({ draftRevision, contentRevision }) => {
      installed = true
      await ctx.confirmExternalCommit({ installationId: environmentId, environmentId, draftRevision, contentRevision })
    }
    let installation: EnvironmentInstallation
    try {
      installation = await prepare(
        {
          ...input,
          installationOperationId: ctx.operationId,
          beforeCommit: async () => {
            await input.beforeCommit?.()
            await ctx.beginExternalCommit(environmentId)
            reserved = true
          },
          onCommitted: confirm,
        },
        validate,
      )
    } catch (error) {
      // The desktop owner may have replaced the directory but lost the callback response.
      if (reserved && !installed && !ctx.signal.aborted) {
        const current = await this.options.workspace.getInstallation(environmentId).catch(() => undefined)
        if (current?.installationOperationId === ctx.operationId) await confirm(current)
      }
      throw error
    }
    if (!installed && installation.installationOperationId === ctx.operationId) await confirm(installation)
    await this.reconcile(environmentId)
    return safeInstallation(installation)
  }
  private async applyEnvironment(
    actor: ManagementActor,
    request: ManagementRequest,
    value: unknown,
    expectedRevision: string | null,
    copyFrom?: string,
    dependencyUpdate?: PrepareEnvironmentInput['dependencyUpdate'],
  ) {
    if (copyFrom && expectedRevision !== null) fail('INVALID_REQUEST')
    const document = normalizeEnvironmentDocument(value)
    await this.auth.authorize(actor)
    await this.authorizeEnvironmentUpdate(actor, document.id)
    return this.startOperation(
      actor,
      request,
      dependencyUpdate ? 'environment.update' : 'environment.apply',
      this.workspaceScope,
      { document, expectedRevision, ...(copyFrom && { copyFrom }), ...(dependencyUpdate && { dependencyUpdate }) },
      async ctx => {
        const authorize = async () => {
          await ctx.checkCurrent()
          await this.auth.authorize(actor)
          await this.authorizeEnvironmentUpdate(actor, document.id, false)
        }
        await authorize()
        const seed = copyFrom ? await this.options.workspace.acquire(copyFrom, 'copy-environment') : undefined
        try {
          return await this.prepareInstallation(
            ctx,
            {
              environmentId: document.id,
              document,
              expectedRevision,
              dependencyUpdate,
              projectDirectory: seed ? undefined : await this.options.resolveProject?.(document.id),
              seedDirectory: seed?.directory,
              signal: ctx.signal,
              onProgress: progress => ctx.progress(progress),
              beforeCommit: authorize,
            },
            this.validator,
          )
        } finally {
          await seed?.release()
        }
      },
    )
  }
  /**
   * Install an exact version of a listed project from its declared source. A package joins the chosen environment, optionally creating it.
   * An environment recipe creates its own environment. The host's acquisition and execution policies
   * still apply unchanged.
   */
  private async installWorkshop(actor: ManagementActor, request: ManagementRequest, input: WorkshopInstallInput) {
    const workshop = this.options.workshop ?? fail('WORKSHOP_UNAVAILABLE', 404)
    if (!workshop.installEnabled) fail('WORKSHOP_INSTALL_DISABLED', 403)
    const environmentId = input.environmentId
    await this.auth.authorize(actor)
    if (environmentId)
      await this.authorizeEnvironmentUpdate(actor, environmentId, typeof input.expectedRevision !== 'string')
    return this.startOperation(actor, request, 'workshop.install', this.workspaceScope, input, async ctx => {
      const authorize = async (id: string, updatingEnvironment = false) => {
        await ctx.checkCurrent()
        await this.auth.authorize(actor)
        if (updatingEnvironment) await this.authorizeEnvironmentUpdate(actor, id, false)
        else await this.requireUnpublishedEnvironment(id, false)
      }
      await ctx.progress({ stage: 'resolving' })
      const resolved = await workshop.resolve(input.target, ctx.signal)
      const updatingEnvironment =
        resolved.target.project.kind === 'environment' &&
        input.expectedRevision !== undefined &&
        input.expectedRevision !== null
      if (input.releaseUpdate && (!updatingEnvironment || !environmentId)) fail('INVALID_REQUEST')
      const verify: StaticPreparer = async materials => {
        await workshop.verifyInstalled(input.target, materials.directory, materials.signal)
        return this.validator(materials)
      }
      if (resolved.target.project.kind === 'package') {
        if (!environmentId) fail('WORKSHOP_ENVIRONMENT_REQUIRED')
        await authorize(environmentId!)
        if (await this.options.workspace.isExternalEnvironment(environmentId!)) fail('ENVIRONMENT_READ_ONLY', 409)
        const pkg = resolved.target.project.name
        const create = input.newEnvironmentName !== undefined
        if (create ? input.expectedRevision !== null : !input.expectedRevision) fail('WORKSHOP_ENVIRONMENT_REQUIRED')
        const seedId =
          this.options.workspace.builtinEnvironmentAliases?.default ??
          this.options.builtinEnvironmentId ??
          this.options.workspace.builtinEnvironmentIds?.default
        const seed = create && seedId ? await this.options.workspace.acquire(seedId, 'copy-environment') : undefined
        try {
          const base = seed?.document
          const document = create
            ? normalizeEnvironmentDocument({
                ...base,
                schemaVersion: 2,
                id: environmentId,
                name: input.newEnvironmentName,
                packages: { ...base?.packages, [pkg]: resolved.spec },
                sources: (base?.sources ?? ['@arcadia-eternity/data-pack-base']).filter(name => name !== pkg),
                rules: base?.rules ?? {
                  schemaVersion: 2,
                  mechanics: { timer: { enabled: false }, teamSelection: { enabled: false } },
                },
                requires: base?.requires ?? {},
              })
            : (
                await resolveEnvironmentPackageChange(this.options.workspace, {
                  environmentId: environmentId!,
                  expectedRevision: input.expectedRevision!,
                  name: pkg,
                  action: 'add-package',
                  version: resolved.spec,
                })
              ).document
          return await this.prepareInstallation(
            ctx,
            {
              environmentId: environmentId!,
              document,
              expectedRevision: create ? null : input.expectedRevision!,
              seedDirectory: seed?.directory,
              projectDirectory: create ? undefined : await this.options.resolveProject?.(environmentId!),
              signal: ctx.signal,
              onProgress: progress => ctx.progress(progress),
              beforeCommit: () => authorize(environmentId!),
            },
            verify,
          )
        } finally {
          await seed?.release()
        }
      }
      if (input.newEnvironmentName !== undefined || (updatingEnvironment && !environmentId)) fail('INVALID_REQUEST')
      if (input.releaseUpdate && input.releaseUpdate !== 'preview') {
        await authorize(environmentId!, true)
        return await this.prepareInstallation(
          ctx,
          {
            environmentId: environmentId!,
            expectedRevision: input.expectedRevision!,
            environmentPackage: {
              name: resolved.target.project.name,
              version: resolved.target.version,
              spec: resolved.spec,
            },
            releaseUpdate: input.releaseUpdate,
            signal: ctx.signal,
            onProgress: progress => ctx.progress(progress),
            beforeCommit: () => authorize(environmentId!, true),
          },
          verify,
        )
      }
      await ctx.progress({ stage: 'acquiring' })
      const recipe = await workshop.acquireEnvironment(resolved, ctx.signal)
      try {
        const updating = updatingEnvironment
        const existing = updating
          ? (await this.options.workspace.listDrafts()).find(draft => draft.document.id === environmentId)
          : undefined
        if (updating && (!existing || existing.revision !== input.expectedRevision)) fail('REVISION_CONFLICT', 409)
        if (updating) {
          const installedPackage = await this.environmentPackage(environmentId!)
          if (
            !installedPackage ||
            installedPackage.name !== resolved.target.project.name ||
            !(await this.options.workspace.isExternalEnvironment(environmentId!))
          )
            fail('WORKSHOP_ENVIRONMENT_MISMATCH', 409)
        }
        const document = normalizeEnvironmentDocument({
          ...recipe.document,
          id: environmentId ?? recipe.document.id,
          ...(existing && { name: existing.document.name }),
        })
        await authorize(document.id, updating)
        return await this.prepareInstallation(
          ctx,
          {
            environmentId: document.id,
            document,
            expectedRevision: existing?.revision ?? null,
            environmentPackage: {
              name: resolved.target.project.name,
              version: resolved.target.version,
              spec: resolved.spec,
            },
            ...(input.releaseUpdate === 'preview' && { releaseUpdate: { preview: true as const } }),
            seedDirectory: recipe.directory,
            signal: ctx.signal,
            onProgress: progress => ctx.progress(progress),
            beforeCommit: () => authorize(document.id, updating),
          },
          verify,
        )
      } finally {
        await recipe.release()
      }
    })
  }
  private async reload(actor: ManagementActor, request: ManagementRequest, id: string) {
    await this.auth.authorize(actor)
    const expectedRevision = revision(request)
    return this.startOperation(
      actor,
      request,
      'binding.reload',
      this.serverScope,
      { id, expectedRevision },
      async ctx =>
        this.exclusive(async () => {
          await ctx.checkCurrent()
          await this.auth.authorize(actor)
          const current = await this.binding(id)
          if (current.revision !== expectedRevision) fail('REVISION_CONFLICT', 412)
          const updated = await this.reloadBinding(current, true)
          await this.applyPublication()
          if (updated.value.condition !== 'available') fail(updated.value.reason ?? 'ENVIRONMENT_UNAVAILABLE', 409)
          return flatten(updated)
        }),
    )
  }
  /** Called only by trusted private IPC; remote requests cannot select this authentication path. */
  async localRequest(request: ManagementRequest): Promise<ManagementResponse> {
    if (this.localSession) {
      try {
        await this.auth.isAdministrator(this.localSession.actor)
      } catch (error) {
        if (!(error instanceof ManagementAuthError)) throw error
        this.localSession = undefined
      }
    }
    if (!this.localSession || this.localSession.expiresAt <= Date.now() + 60_000) {
      const issued = await this.auth.issueBootstrapCode(`local-owner:${this.options.serverId}`)
      this.localSession = await this.auth.exchangeBootstrap(issued.code)
    }
    try {
      return await this.request(this.localSession.actor, request)
    } catch (error) {
      return managementFailure(error)
    }
  }
  async request(actor: ManagementActor, request: ManagementRequest): Promise<ManagementResponse> {
    await this.ready()
    if (this.closed) fail('SERVER_STOPPED', 503)
    const path = request.path.replace(/^\/api\/management\/v1/, '').split('?')[0]
    const parts = path.split('/').filter(Boolean).map(decodeURIComponent)
    const method = request.method.toUpperCase()
    const input = request.body === undefined ? {} : object(request.body)
    const ok = (body: unknown, status = 200) => ({ status, body })
    const page = <T>(items: T[], key: (item: T) => string) => {
      const query = new URL(request.path, 'http://management.local').searchParams
      const limit = query.has('limit') ? Number(query.get('limit')) : 100
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 500) fail('INVALID_PAGE_LIMIT', 422)
      const cursor = query.get('cursor') ?? ''
      if (cursor.length > 200) fail('INVALID_CURSOR', 422)
      const ordered = items
        .filter(item => key(item) > cursor)
        .sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0))
      const rows = ordered.slice(0, limit)
      return {
        rows,
        ...(ordered.length > limit ? { nextCursor: key(rows[rows.length - 1]) } : {}),
        observedAt: Date.now(),
      }
    }
    if (method === 'GET' && path === '/capabilities') return ok(await this.capabilities(actor))
    if (method === 'GET' && path === '/servers') {
      await this.auth.authorize(actor)
      const row = (await this.options.storage.get<ManagedServer>('servers', this.options.serverId))!
      return ok({
        servers: [
          {
            ...flatten(row),
            ...this.options.rooms.managementStatus,
            status: 'running',
            runtimeSettings: this.options.runtimeSettings ?? normalizeServerSettings(),
            listenAddress: this.options.listenAddress?.(),
            ...compareServerSettings(
              row.value.settings ?? this.options.runtimeSettings ?? normalizeServerSettings(),
              this.options.runtimeSettings ?? normalizeServerSettings(),
            ),
          },
        ],
      })
    }
    if (method === 'GET' && path === '/audit') {
      await this.auth.authorize(actor)
      type AuditSource = {
        action: string
        reason?: string
        createdAt?: number
        at?: number
      } & (
        | { kind: 'operation'; principalId: string; operationId: string }
        | { kind?: undefined; actor: string; target?: string; principalId?: string; grantId?: string }
      )
      const entries = await this.options.storage.list<AuditSource>('audit', managementScopeKey(this.serverScope))
      return ok({
        entries: entries
          .map(row => ({
            id: row.id,
            actor: row.value.kind === 'operation' ? row.value.principalId : row.value.actor,
            action: row.value.action,
            target:
              row.value.kind === 'operation'
                ? row.value.operationId
                : (row.value.target ?? row.value.grantId ?? row.value.principalId ?? this.options.serverId),
            ...(row.value.reason ? { reason: row.value.reason } : {}),
            createdAt: row.value.createdAt ?? row.value.at ?? 0,
          }))
          .sort((a, b) => b.createdAt - a.createdAt)
          .slice(0, 200),
      })
    }
    if (method === 'GET' && path === '/workspaces') {
      await this.auth.authorize(actor)
      return ok({ workspaces: [{ id: this.options.workspace.workspaceId, name: this.options.workspace.workspaceId }] })
    }
    if (parts[0] === 'workspaces') {
      if (parts[1] !== this.options.workspace.workspaceId) fail('WORKSPACE_NOT_FOUND', 404)
      if (this.transfers && parts[2] === 'import-preview' && parts.length === 3 && method === 'POST') {
        await this.auth.authorize(actor)
        return ok(await this.options.workspace.missingEnvironmentArchives(input.probe as EnvironmentImportProbe))
      }
      if (this.transfers && parts[2] === 'import' && parts.length === 3 && method === 'POST')
        return ok(
          publicOperation(
            await this.transfers.import(actor, input.bundle, {
              ...(input.allowDownload !== undefined ? { allowDownload: input.allowDownload === true } : {}),
              ...(input.environmentId ? { environmentId: text(input.environmentId) } : {}),
              ...(input.expectedRevision !== undefined
                ? { expectedRevision: input.expectedRevision === null ? null : text(input.expectedRevision) }
                : {}),
              idempotencyKey: text(request.headers?.['idempotency-key']),
            }),
          ),
          202,
        )
      if (parts[2] === 'installations' && parts.length === 5) {
        if (this.transfers && parts[4] === 'export-preview' && method === 'GET') {
          await this.auth.authorize(actor)
          return ok(await this.options.workspace.previewEnvironmentExport(parts[3]))
        }
        if (this.transfers && parts[4] === 'export' && method === 'POST')
          return ok(
            publicOperation(
              await this.transfers.export(
                actor,
                parts[3],
                text(request.headers?.['idempotency-key']),
                undefined,
                input.mode,
              ),
            ),
            202,
          )
      }
      if (parts[2] === 'environments') {
        if (method === 'POST' && parts.length === 5 && parts[4] === 'dependency-update') {
          if (!this.canPreviewDependencies(actor)) fail('WORKSHOP_UNAVAILABLE', 404)
          await this.auth.authorize(actor)
          const draft =
            (await this.options.workspace.listDrafts()).find(item => item.document.id === parts[3]) ??
            fail('ENVIRONMENT_NOT_FOUND', 404)
          const expected = text(input.expectedRevision)
          if (draft.revision !== expected) fail('REVISION_CONFLICT', 409)
          const update =
            input.token !== undefined
              ? { token: text(input.token, 64) }
              : {
                  versions: Object.fromEntries(
                    Object.entries(object(input.versions)).map(([name, version]) => [name, text(version, 256)]),
                  ),
                  ...(input.sourceChanges !== undefined && {
                    sourceChanges: Object.fromEntries(
                      Object.entries(object(input.sourceChanges)).map(([name, source]) => [name, text(source, 1024)]),
                    ),
                  }),
                }
          return this.applyEnvironment(actor, request, draft.document, expected, undefined, update)
        }
        if (method === 'POST' && parts.length === 4 && parts[3] === 'apply')
          return this.applyEnvironment(
            actor,
            request,
            input.document,
            input.expectedRevision === null ? null : text(input.expectedRevision),
            input.copyFrom === undefined ? undefined : text(input.copyFrom),
          )
        if (method === 'GET' && parts.length === 3) {
          await this.auth.authorize(actor)
          const builtinIds = await this.builtinEnvironmentIds()
          const externalIds = new Set(await this.options.workspace.listExternalEnvironmentIds())
          return ok({
            environments: await Promise.all(
              (await this.options.workspace.listDrafts()).map(async draft => {
                const environmentPackage = await this.environmentPackage(draft.document.id)
                return {
                  ...draft,
                  ...(environmentPackage && { environmentPackage }),
                  ...(builtinIds.has(draft.document.id) && {
                    builtin: true,
                    requiredPackages: Object.keys(draft.document.packages),
                  }),
                  ...(externalIds.has(draft.document.id) && { readOnly: true }),
                }
              }),
            ),
            installations: (await this.options.workspace.listInstallations()).map(safeInstallation),
          })
        }
        if (method === 'DELETE' && parts.length === 4) {
          await this.auth.authorize(actor)
          if ((await this.readOnlyEnvironmentIds()).has(parts[3])) fail('ENVIRONMENT_READ_ONLY', 409)
          if ((await this.bindings()).some(row => row.value.environmentId === parts[3])) fail('ENVIRONMENT_IN_USE', 409)
          await this.options.workspace.deleteDraft({
            environmentId: parts[3],
            expectedRevision: text(request.headers?.['if-match']?.replace(/^"|"$/g, '')),
          })
          return ok({ deleted: true })
        }
        if (
          method === 'POST' &&
          parts[4] === 'packages' &&
          ['add', 'remove'].includes(parts[5]) &&
          parts.length === 6
        ) {
          await this.auth.authorize(actor)
          const adding = parts[5] === 'add'
          const allowed = adding
            ? ['expectedRevision', 'name', 'version', 'source']
            : ['expectedRevision', 'name', 'cascade']
          if (Object.keys(input).some(key => !allowed.includes(key))) fail('INVALID_REQUEST')
          if (
            adding &&
            ((input.version !== undefined && typeof input.version !== 'string') ||
              (input.source !== undefined && typeof input.source !== 'boolean'))
          )
            fail('INVALID_REQUEST')
          if (!adding && input.cascade !== undefined && typeof input.cascade !== 'boolean') fail('INVALID_REQUEST')
          await this.authorizeEnvironmentUpdate(actor, parts[3])
          const name = text(input.name, 214)
          const expectedRevision = text(input.expectedRevision)
          const change = await resolveEnvironmentPackageChange(this.options.workspace, {
            environmentId: parts[3],
            expectedRevision,
            name,
            ...(adding
              ? {
                  action: 'add-package',
                  version: input.version as string | undefined,
                  source: input.source as boolean | undefined,
                }
              : { action: 'remove-package', cascade: input.cascade as boolean | undefined }),
          })
          return this.applyEnvironment(actor, request, change.document, change.expectedRevision)
        }
      }
      if (this.options.workshop && parts[2] === 'workshop') {
        if (method === 'GET' && parts.length === 4 && parts[3] === 'registries') {
          await this.auth.authorize(actor)
          return ok({ registries: this.options.workshop.registries() })
        }
        if (method === 'GET' && parts.length === 6 && parts[3] === 'registries' && parts[5] === 'versions') {
          await this.auth.authorize(actor)
          const query = new URL(request.path, 'http://management.local').searchParams
          const versions = await this.options.workshop.versions(
            parts[4]!,
            text(query.get('name'), 214),
            query.has('expectedSource') ? text(query.get('expectedSource'), 2048) : undefined,
          )
          return ok({ versions })
        }
        if (method === 'GET' && parts.length === 5 && parts[3] === 'registries') {
          await this.auth.authorize(actor)
          const refresh = new URL(request.path, 'http://management.local').searchParams.get('refresh') === '1'
          const view = await this.options.workshop.view(parts[4], refresh)
          const installations = (await this.options.workspace.listInstallations()).filter(
            (item): item is EnvironmentInstallation => item.status === 'ready',
          )
          return ok({
            registry: view.registry,
            official: view.registry === 'official',
            freshness: view.freshness,
            checkedAt: view.checkedAt,
            ...(view.error && { error: view.error }),
            // Only the bundled official registry may mark projects as official.
            projects:
              view.registry === 'official'
                ? view.index.projects
                : view.index.projects.map(project => ({ ...project, official: false })),
            revocations: view.index.revocations,
            revokedInstalled: this.options.workshop.revokedMembers(view, installations),
          })
        }
        if (method === 'POST' && parts.length === 4 && parts[3] === 'install') {
          const allowed = [
            'registry',
            'name',
            'version',
            'environmentId',
            'expectedRevision',
            'newEnvironmentName',
            'expectedSource',
            'releaseUpdate',
          ]
          if (Object.keys(input).some(key => !allowed.includes(key))) fail('INVALID_REQUEST')
          return this.installWorkshop(actor, request, {
            ...(input.releaseUpdate !== undefined && {
              releaseUpdate:
                input.releaseUpdate === 'preview' ? 'preview' : { token: text(object(input.releaseUpdate).token, 64) },
            }),
            target: {
              registry: input.registry === undefined ? 'official' : text(input.registry, 64),
              name: text(input.name, 214),
              version: text(input.version, 256),
              ...(input.expectedSource !== undefined && {
                expectedSource: text(input.expectedSource, 2048),
              }),
            },
            ...(input.environmentId !== undefined && { environmentId: text(input.environmentId, 80) }),
            ...(input.newEnvironmentName !== undefined && { newEnvironmentName: text(input.newEnvironmentName, 80) }),
            ...(input.expectedRevision !== undefined && {
              expectedRevision: input.expectedRevision === null ? null : text(input.expectedRevision),
            }),
          })
        }
      }
      if (parts[2] === 'installations' && parts.length === 4 && method === 'DELETE') {
        await this.auth.authorize(actor)
        const installation = await this.options.workspace.getInstallation(parts[3])
        if ((await this.readOnlyEnvironmentIds()).has(installation.environmentId)) fail('ENVIRONMENT_READ_ONLY', 409)
        await this.options.workspace.clearInstallation(parts[3])
        return ok({ deleted: true })
      }
    }
    if (parts[0] === 'servers') {
      if (parts[1] !== this.options.serverId) fail('SERVER_NOT_FOUND', 404)
      if (this.backups && parts.length === 3 && parts[2] === 'backup' && method === 'POST') {
        const op = await this.backups.create(actor, text(request.headers?.['idempotency-key'], 200))
        return {
          status: 202,
          body: publicOperation(op),
          headers: { Location: `/api/management/v1/operations/${op.id}` },
        }
      }
      if (parts[2] === 'players' && parts.length === 3 && method === 'GET') {
        await this.auth.authorize(actor)
        const { rows, ...metadata } = page(this.options.rooms.managementPlayers(), player => player.seatId)
        return ok({ players: rows, ...metadata })
      }
      if (parts[2] === 'battles') {
        if (method === 'GET' && (parts.length === 3 || parts.length === 4)) {
          await this.auth.authorize(actor)
          const battles = this.options.rooms.managementBattles()
          if (parts.length === 3) {
            const { rows, ...metadata } = page(battles, battle => battle.id)
            return ok({ battles: rows, ...metadata })
          }
          const battle = battles.find(battle => battle.id === parts[3])
          if (!battle) fail('BATTLE_NOT_FOUND', 404)
          return ok(battle)
        }
        if (method === 'POST' && parts.length === 5 && parts[4] === 'terminate') {
          await this.auth.authorize(actor)
          const id = text(parts[3])
          return this.startOperation(actor, request, 'battle.terminate', this.serverScope, { id }, async ctx => {
            await ctx.checkCurrent()
            await this.auth.authorize(actor)
            return this.options.rooms.terminateManagedBattle(id, async () => {
              await ctx.commit(
                async tx => {
                  await this.auth.authorizeInTransaction(tx, actor)
                  await tx.create('audit', {
                    id: randomUUID(),
                    scope: managementScopeKey(this.serverScope),
                    value: {
                      actor: actor.principalId,
                      action: 'battle.terminate',
                      target: id,
                      createdAt: Date.now(),
                    },
                  })
                },
                { finalize: false },
              )
            })
          })
        }
      }
      if (parts[2] === 'accounts') {
        if (parts.length === 3 && method === 'GET') {
          const query = new URL(request.path, 'http://management.local').searchParams
          return ok(
            await this.accounts.list(actor, {
              ...(query.has('limit') ? { limit: Number(query.get('limit')) } : {}),
              ...(query.has('cursor') ? { cursor: query.get('cursor')! } : {}),
            }),
          )
        }
        if (parts.length === 4 && method === 'GET') return ok(await this.accounts.status(actor, parts[3]))
        if (parts.length === 5 && parts[4] === 'deactivate' && method === 'POST')
          return ok(await this.accounts.deactivate(actor, parts[3]))
      }
      if (parts.length === 2 && method === 'PATCH') {
        await this.auth.authorize(actor)
        return this.exclusive(async () => {
          const before = (await this.options.storage.get<ManagedServer>('servers', this.options.serverId))!
          const value = { ...before.value }
          if (input.name !== undefined) value.name = text(input.name, 120)
          if (input.settings !== undefined)
            value.settings = patchServerSettings(
              value.settings ?? this.options.runtimeSettings ?? normalizeServerSettings(),
              input.settings,
              this.options.settingsConstraints,
            )
          if (input.defaultBindingId === null) delete value.defaultBindingId
          else if (input.defaultBindingId !== undefined) {
            const binding = await this.binding(text(input.defaultBindingId))
            if (!binding.value.enabled || binding.value.condition !== 'available') fail('BINDING_UNAVAILABLE', 409)
            value.defaultBindingId = binding.id
          }
          const row = await this.options.storage.transaction(async tx => {
            await this.auth.authorizeInTransaction(tx, actor)
            const saved = await tx.replace('servers', before.id, revision(request), value)
            await this.audit(tx, actor, 'server.update', before.id)
            return saved
          })
          await this.applyPublication()
          return ok({
            ...flatten(row),
            runtimeSettings: this.options.runtimeSettings ?? normalizeServerSettings(),
            ...compareServerSettings(
              row.value.settings ?? this.options.runtimeSettings ?? normalizeServerSettings(),
              this.options.runtimeSettings ?? normalizeServerSettings(),
            ),
          })
        })
      }
      if (parts[2] === 'drain' && parts.length === 3 && method === 'POST') {
        await this.auth.authorize(actor)
        if (input.draining !== undefined && typeof input.draining !== 'boolean') fail('INVALID_REQUEST')
        await this.options.rooms.setDraining(input.draining !== false)
        return ok(this.options.rooms.managementStatus)
      }
      if (parts[2] === 'bindings') {
        if (parts.length === 3 && method === 'GET') {
          await this.auth.authorize(actor)
          return ok({ bindings: (await this.bindings()).map(flatten) })
        }
        if (parts.length === 3 && method === 'POST') {
          await this.auth.authorize(actor)
          if (input.enabled === true || input.visibility === 'public' || input.matchmakingEnabled === true)
            await this.auth.authorize(actor)
          return this.exclusive(async () => {
            const value: Binding = {
              serverId: this.options.serverId,
              workspaceId: this.options.workspace.workspaceId,
              environmentId: text(input.environmentId),
              executionPolicy: 'server',
              enabled: false,
              visibility: 'private',
              matchmakingEnabled: input.enabled === true,
              condition: 'unavailable',
              observedBootId: this.bootId,
            }
            this.patchBinding(value, input)
            await this.options.workspace.getInstallation(value.environmentId)
            const row = await this.options.storage.transaction(async tx => {
              await this.auth.authorizeInTransaction(tx, actor)
              if (value.enabled || value.visibility === 'public' || value.matchmakingEnabled)
                await this.auth.authorizeInTransaction(tx, actor)
              const existing = (await tx.list<Binding>('bindings', managementScopeKey(this.serverScope))).find(
                row => row.value.workspaceId === value.workspaceId && row.value.environmentId === value.environmentId,
              )
              if (existing) fail('ENVIRONMENT_ALREADY_BOUND', 409)
              const saved = await tx.create('bindings', {
                id: randomUUID(),
                scope: managementScopeKey(this.serverScope),
                value,
              })
              await this.audit(tx, actor, 'binding.create', saved.id)
              return saved
            })
            await this.options.workspace.retain(value.environmentId, `binding:${row.id}`)
            const loaded = await this.reloadBinding(row)
            await this.applyPublication()
            return ok(flatten(loaded), 201)
          })
        }
        if (parts.length === 4 && method === 'PATCH') {
          await this.auth.authorize(actor)
          // Enabling or exposing a binding is a publication action, not just configuration editing.
          if (input.enabled === true || input.visibility === 'public' || input.matchmakingEnabled === true) {
            await this.auth.authorize(actor)
          }
          return this.exclusive(async () => {
            const row = await this.binding(parts[3]),
              value = { ...row.value }
            this.patchBinding(value, input)
            if (!value.enabled) {
              const server = await this.options.storage.get<ManagedServer>('servers', this.options.serverId)
              if (server?.value.defaultBindingId === row.id) fail('DEFAULT_BINDING_REQUIRED', 409)
            }
            const saved = await this.options.storage.transaction(async tx => {
              await this.auth.authorizeInTransaction(tx, actor)
              if (value.enabled || value.visibility === 'public' || value.matchmakingEnabled) {
                await this.auth.authorizeInTransaction(tx, actor)
              }
              const result = await tx.replace('bindings', row.id, revision(request), value)
              await this.audit(tx, actor, 'binding.update', row.id)
              return result
            })
            const loaded = value.executionPolicy !== row.value.executionPolicy ? await this.reloadBinding(saved) : saved
            await this.applyPublication()
            return ok(flatten(loaded))
          })
        }
        if (parts.length === 5 && parts[4] === 'reload' && method === 'POST')
          return this.reload(actor, request, parts[3])
        if (parts.length === 4 && method === 'DELETE') {
          await this.auth.authorize(actor)
          return this.exclusive(async () => {
            const row = await this.binding(parts[3])
            const server = (await this.options.storage.get<ManagedServer>('servers', this.options.serverId))!
            if (server.value.defaultBindingId === row.id) fail('DEFAULT_BINDING_REQUIRED', 409)
            await this.options.storage.transaction(async tx => {
              await this.auth.authorizeInTransaction(tx, actor)
              await tx.delete('bindings', row.id, revision(request))
              await this.audit(tx, actor, 'binding.delete', row.id)
            })
            await this.applyPublication()
            await this.options.workspace.releaseRetention(`binding:${row.id}`)

            return ok({ deleted: true })
          })
        }
      }
    }
    if (this.transfers && parts[0] === 'transfers' && parts.length === 2 && method === 'GET') {
      const download = await this.transfers.download(actor, parts[1])
      try {
        return ok(JSON.parse(await readFile(download.file, 'utf8')))
      } finally {
        await download.release()
      }
    }
    if (this.backups && parts[0] === 'backups' && parts.length === 2 && method === 'GET')
      return ok(await this.backups.download(actor, parts[1]))
    if (parts[0] === 'operations') {
      if (parts.length === 1 && method === 'GET') {
        await this.auth.authorize(actor)
        const scopes = new Set([managementScopeKey(this.serverScope), managementScopeKey(this.workspaceScope)])
        return ok({
          operations: (await this.operations.list()).filter(op => scopes.has(op.scope)).map(publicOperation),
        })
      }
      const op = await this.authorizeOperation(actor, parts[1])
      if (parts.length === 2 && method === 'GET') return ok(publicOperation(op))
      if (parts.length === 3 && parts[2] === 'retry' && method === 'POST') {
        const original = object(op.input)
        if (this.backups && op.kind === 'server.backup')
          return ok(
            publicOperation(await this.backups.retry(actor, op.id, text(request.headers?.['idempotency-key'], 200))),
            202,
          )
        if (this.transfers && ['environment.export', 'environment.import'].includes(op.kind))
          return ok(
            publicOperation(await this.transfers.retry(actor, op.id, text(request.headers?.['idempotency-key']))),
            202,
          )
        if (op.committed) fail('OPERATION_ALREADY_COMMITTED', 409)
        if (op.kind === 'battle.terminate')
          return this.request(actor, {
            ...request,
            path: `/servers/${encodeURIComponent(this.options.serverId)}/battles/${encodeURIComponent(text(original.id))}/terminate`,
            body: {},
            retryOf: op.id,
          })
        if (op.kind === 'environment.apply')
          return this.applyEnvironment(
            actor,
            { ...request, retryOf: op.id },
            original.document,
            original.expectedRevision === null ? null : text(original.expectedRevision),
            original.copyFrom === undefined ? undefined : text(original.copyFrom),
          )
        if (op.kind === 'workshop.install')
          return this.installWorkshop(actor, { ...request, retryOf: op.id }, workshopInput(original))
        if (op.kind === 'binding.reload')
          return this.reload(
            actor,
            {
              ...request,
              headers: {
                ...request.headers,
                'if-match':
                  typeof original.expectedRevision === 'number'
                    ? String(original.expectedRevision)
                    : fail('INVALID_REVISION'),
              },
              retryOf: op.id,
            },
            text(original.id),
          )
        fail('OPERATION_RETRY_UNSUPPORTED', 409)
      }
      if (parts.length === 3 && parts[2] === 'cancel' && method === 'POST') {
        if (op.kind === 'server.backup') {
          if (!this.backups) fail('BACKUP_NOT_SUPPORTED', 409)
          await this.backups!.authorize(actor)
        } else if (op.kind === 'battle.terminate') await this.auth.authorize(actor)
        else if (['environment.apply', 'environment.import', 'environment.update'].includes(op.kind))
          await this.auth.authorize(actor)
        else if (op.kind === 'environment.export') await this.auth.authorize(actor)
        else {
          await this.auth.authorize(actor)
        }
        return ok(publicOperation(await this.operations.cancel(op.id)))
      }
    }
    if (path === '/administrators' && method === 'GET') return ok(await this.auth.listAdministrators(actor))
    if (path === '/administrators' && method === 'POST') {
      if (this.accounts.enabled)
        return ok(await this.auth.addAdministrator(actor, { accountId: text(input.accountId) }, revision(request)), 201)
      return ok(await this.auth.inviteAdministrator(actor, text(input.displayName, 80), revision(request)), 201)
    }
    if (parts[0] === 'administrators' && parts.length === 2 && method === 'DELETE') {
      await this.auth.removeAdministrator(actor, parts[1], revision(request))
      return ok({ removed: true })
    }
    if (path === '/credentials' && method === 'POST') {
      if (input.permissions !== undefined || input.principalId !== undefined) fail('INVALID_REQUEST')
      return ok(await this.auth.createServiceToken(actor, { expiresAt: input.expiresAt as number | undefined }), 201)
    }
    if (path === '/credentials' && method === 'GET') return ok({ credentials: await this.auth.listCredentials(actor) })
    if (parts[0] === 'credentials' && parts.length === 3 && parts[2] === 'revoke' && method === 'POST') {
      await this.auth.revokeCredential(actor, parts[1])
      return ok({ revoked: true })
    }
    return fail('NOT_FOUND', 404)
  }
  private async collectRuntimes() {
    const bindings = new Set((await this.bindings()).map(row => row.id))
    for (const id of this.activeRuntimes.keys()) if (!bindings.has(id)) this.activeRuntimes.delete(id)
    const required = new Set(this.activeRuntimes.values())
    for (const [key, runtime] of this.runtimes) {
      if (required.has(key)) continue
      if (this.options.environments.retainedIds().includes(runtime.runtimeId)) {
        try {
          await this.options.environments.retire(runtime.runtimeId)
        } catch {
          continue
        }
      }
      // Retired instances may remain alive for existing rooms, but must never be reused.
      this.runtimes.delete(key)
    }
  }
  private patchBinding(value: Binding, input: Record<string, unknown>) {
    if (input.executionPolicy !== undefined) {
      if (!['server', 'peer'].includes(text(input.executionPolicy))) fail('INVALID_EXECUTION_POLICY')
      value.executionPolicy = input.executionPolicy as 'server' | 'peer'
    }
    if (input.visibility !== undefined) {
      if (typeof input.visibility !== 'string' || !['public', 'private'].includes(input.visibility))
        fail('INVALID_VISIBILITY')
      value.visibility = input.visibility as Binding['visibility']
    }
    for (const key of ['enabled', 'matchmakingEnabled'] as const)
      if (input[key] !== undefined) {
        if (typeof input[key] !== 'boolean') fail('INVALID_REQUEST')
        value[key] = input[key] as boolean
      }
  }
  async beginShutdown() {
    this.closed = true
    clearInterval(this.collector)
    await this.operations.close()
    await this.transfers?.close()
    await this.backups?.close()
  }
  async close() {
    await this.beginShutdown()
    await this.pending
    this.runtimes.clear()
  }
}
