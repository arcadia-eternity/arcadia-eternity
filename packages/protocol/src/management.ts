/** Public management wire contracts shared by HTTP, desktop IPC and UI. No storage or credential implementation types. */
export interface ManagedServiceCredential {
  id: string
  principalId: string
  createdAt: number
  expiresAt: number
  serverId: string
}
export interface ManagementScope {
  kind: 'workspace' | 'server'
  id: string
}
export interface ManagementCapabilities {
  serverId: string
  workspaceId: string
  supportedFeatures: string[]
  isAdministrator: boolean
  resourceRestrictions: { resourceId?: string; action?: string; reason: string }[]
}
export interface ManagedServer {
  id: string
  revision: number
  name: string
  workspaceId: string
  defaultBindingId?: string
  draining: boolean
  status: string
  settings?: ManagedServerSettings
  runtimeSettings?: ManagedServerSettings
  pendingRestart?: string[]
  requiresRestart?: boolean
  activeBattles?: number
  rooms?: number
  /** Battles waiting for a worker. Older servers also included matchmaking entries. */
  queued?: number
  /** Prepared players still waiting to be paired. */
  matchmakingQueue?: number
  listenAddress?: { host: string; port: number }
}
export interface ManagedServerSettings {
  host: string
  port: number
  publicOrigin?: string
  corsOrigins: string[]
  battleCapacity: {
    maxConcurrentBattles: number
    maxIdleWorkers: number
    maxQueuedBattles: number
    battleQueueTimeoutMs: number
  }
}
export type SpeciesEligibility = 'species' | 'all' | 'off' | string[]
export interface ManagedEnvironmentDocument {
  schemaVersion: 2
  id: string
  name: string
  packages: Record<string, string>
  sources: string[]
  rules: import('@arcadia-eternity/const').IndependentEnvironmentRules
  requires: { engine?: string; sdk?: string; capabilities?: string[] }
}
export interface ManagedEnvironment {
  document: ManagedEnvironmentDocument
  revision: string
  environmentPackage?: { name: string; version: string; resolved?: string }
  builtin?: boolean
  readOnly?: boolean
  requiredPackages?: string[]
}
export interface ManagedReadyEnvironmentInstallation {
  installationId: string
  environmentId: string
  workspaceId: string
  document: ManagedEnvironmentDocument
  draftRevision: string
  contentRevision: string
  environmentVersion?: string
  ruleComposition?: {
    requiredCapabilities?: string[]
    rules: import('./environment').EnvironmentRules
    fields: { path: string[]; value: unknown; sources: string[]; effectiveSources: string[] }[]
    ruleSets: { id: string; name: string; rules: import('@arcadia-eternity/const').EnvironmentRuleDeclaration }[]
  }
  skillParameters?: import('@arcadia-eternity/const').SkillParameterCatalog
  contentCatalog?: Record<'species' | 'skills' | 'marks' | 'stages', { id: string; name?: string }[]>
  elementCatalog?: {
    elements: import('@arcadia-eternity/const').ElementDefinition[]
    matchupTables: import('@arcadia-eternity/const').MatchupTable[]
  }
  members?: {
    archiveIntegrity?: string
    resolved?: string
    integrity?: string
    name: string
    version: string
    projectId: string
    namespace: string
    direct: boolean
    dependencies: string[]
    requiredBy: string[]
  }[]
  packages: unknown[]
  createdAt: number
  status: 'ready'
}
export interface ManagedUnavailableEnvironmentInstallation {
  installationId: string
  workspaceId: string
  environmentId?: string
  status: 'unavailable'
  reason: string
}
export type ManagedEnvironmentInstallation =
  ManagedReadyEnvironmentInstallation | ManagedUnavailableEnvironmentInstallation
export interface ManagedBinding {
  id: string
  revision: number
  serverId: string
  workspaceId: string
  environmentId: string
  enabled: boolean
  visibility: 'public' | 'private'
  matchmakingEnabled: boolean
  executionPolicy?: 'server' | 'peer'
  condition: string
  reason?: string
}
export interface ManagementOperation {
  id: string
  kind: string
  status: 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled' | 'interrupted'
  progress?: number | { stage?: string; message?: string; completed?: number; total?: number }
  error?: { code: string; message: string; retryable?: boolean } | string
  cancelRequested?: boolean
  createdAt?: number
  updatedAt?: number
  revision?: number
  attempt?: number
  committed?: boolean
  result?: unknown
  retryOf?: string
  rootOperationId?: string
}
export interface ManagedAdministrator {
  principalId: string
  displayName: string
  accountId?: string
}
export interface AdministratorList {
  revision: number
  administrators: ManagedAdministrator[]
}
export interface ManagedAccount {
  accountId: string
  status: 'active' | 'deactivated'
  createdAt: number
  deactivatedAt?: number | null
}

/** Public operational metadata. Never includes session tokens, teams or hidden decisions. */
export interface ManagedPlayer {
  seatId: string
  name: string
  kind: 'guest' | 'account'
  accountId?: string
  connected: boolean
  roomCode?: string
  battleId?: string
}
export interface ManagedBattle {
  id: string
  roomCode: string
  environmentId: string
  environmentName: string
  bindingId?: string
  installationId?: string
  execution: 'server' | 'peer'
  state: 'running' | 'reconnecting'
  startedAt: number
  turn?: number
  players: { seatId: string; name: string; connected: boolean }[]
}
export interface ManagementAuditEntry {
  id: string
  actor: string
  action: string
  target: string
  reason?: string
  createdAt: number
}
