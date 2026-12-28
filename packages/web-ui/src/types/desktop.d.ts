import type { DebugEnvironmentBridge } from '@/features/authoring/debugEnvironment'
import type { EnvironmentMediaArchive, MediaCacheArchiveResult } from './mediaCacheArchive'

interface DesktopUpdateCheckResult {
  hasUpdate: boolean
  version?: string
}

export type LocalBattleHostStatus =
  | { status: 'idle' | 'starting' | 'stopping' }
  | { status: 'cancelled' }
  | {
      status: 'running'
      url: string
      serverId: string
      projectName: string
      localRecovery?: boolean
      network?: {
        host: string
        port: number
        scope: 'local' | 'network'
        publicOrigin?: string
        availableHosts: string[]
        inviteUrls: string[]
      }
    }
  | { status: 'failed'; code: string; message: string }

export interface ArcadiaDesktopApi {
  setTeamDraftPending?(pending: boolean): void
  onProfileChanged?: (callback: () => void) => () => void
  profile?: (input: { action: 'read' | 'raw' } | { action: 'activity'; busy: boolean } | { action: 'commit'; expected: import('@arcadia-eternity/local-profile').ProfileExpectation; next: import('@arcadia-eternity/local-profile').Envelope }) => Promise<{ value?: unknown; error?: { code: string; message: string } }>

  localEnvironment?: (input: Record<string, unknown>) => Promise<{ result?: unknown; error?: { code: string; message: string } }>
  openGitInstallGuide?: () => Promise<void>
  workshop?: (
    input: import('./workshop').WorkshopRequest,
  ) => Promise<{ result?: unknown; error?: { code: string; message?: string } }>
  managementRequest?: import('./managementIpc').ManagementIpcBridge
  author?: (
    input: Record<string, unknown>,
  ) => Promise<{ result?: unknown; error?: { code: string; message: string; file?: string } }>
  onAuthorChanged?: (callback: (event: { id: string; file?: string; type: string }) => void) => () => void
  getBackendConfig(): Promise<{ schemaVersion: 1; backendOrigin: string; autoConnect?: boolean }>
  bundledOfficialMedia?: boolean
  openServerWebsite(input: { url: string }): Promise<void>
  openRemotePlay(input: { url: string; mode?: 'play' | 'management' }): Promise<unknown>
  listContentPackages?: () => Promise<import('./contentPackages').ContentLibrarySnapshot>
  refreshOfficialEnvironments?: () => Promise<void>
  prepareLocalContent?: (environmentId?: string, packages?: string[]) => Promise<{
    skins?: import('../services/skins').ResolvedSkinMaterial[]
    packages?: import('@arcadia-eternity/protocol').ServerEnvironmentDescriptor['packages']
    environmentVersion?: string
    gameplayRevision?: string
    environmentId?: string
    environmentName?: string
    draftRevision?: string
    token: string
    rules?: import('@arcadia-eternity/protocol').PersonalEnvironmentReference['rules']
    environment?: import('@arcadia-eternity/battle/sandbox').SandboxEnvironment
    content: import('@arcadia-eternity/protocol').ServerEnvironmentContent
    resources: import('@arcadia-eternity/schema').PresentationManifest['resources']
  }>
  readLocalRuntime?: (token: string) => Promise<import('@arcadia-eternity/battle/sandbox').SandboxEnvironment>
  captureWorkshopRoom?: (input: {workshop: NonNullable<import('@arcadia-eternity/protocol').RoomEnvironmentShare['workshop']>; packageSources?: import('./workshop').WorkshopPackageSources; baseVersion?: string}) =>
    ReturnType<NonNullable<ArcadiaDesktopApi['capturePersonalEnvironment']>>
  capturePersonalEnvironment?: (environmentId?: string) => Promise<{
    share?: import('@arcadia-eternity/protocol').RoomEnvironmentShare
    rules?: import('@arcadia-eternity/protocol').PersonalEnvironmentReference['rules']
    environment: import('@arcadia-eternity/battle/sandbox').SandboxEnvironment
    content: import('@arcadia-eternity/protocol').ServerEnvironmentContent
    runtime: import('@arcadia-eternity/protocol').NativeRuntimeIdentity
    packages: import('@arcadia-eternity/protocol').ServerEnvironmentDescriptor['packages']
    media?: import('@/services/mediaLoader').MediaResource[]
    assets: { id: string; mime: string; data: string }[]
  }>
  releaseLocalContent?: (token: string) => Promise<void>
  contentPackageAction?: (
    input: import('./contentPackages').ContentPackageAction,
  ) => Promise<string | null>
  listContentProjects?: () => Promise<ContentProjectSummary[]>
  addContentProject?: () => Promise<string | null>
  contentProjectAction?: (input: ContentProjectAction) => Promise<unknown>
  localServer?: (input: import('./localServer').LocalServerRequest) => Promise<import('./localServer').LocalServerSnapshot>
  getLocalBattleStatus?: () => Promise<LocalBattleHostStatus>
  installContentPackageFile?: (options?: { offline?: boolean }) => Promise<string | null>
  installNpmContentPackage?: (options: {
    spec: string
    offline?: boolean
    packageSources: import('./workshop').WorkshopPackageSources
  }) => Promise<string>
  getLocalServerPort: () => Promise<number | null>
  hasMediaCache?: (scope: string, url: string, limit: number, ownScope: boolean) => Promise<boolean>
  readMediaCache?: (scope: string, url: string, limit: number, originalUrl?: string) => Promise<Uint8Array | null>
  writeMediaCache?: (scope: string, url: string, bytes: Uint8Array) => Promise<void>
  clearMediaCache?: (scope: string) => Promise<void>
  mediaCacheUsage?: (scope: string) => Promise<{ files: number; bytes: number }>
  exportMediaCache?: () => Promise<MediaCacheArchiveResult | null>
  importMediaCache?: () => Promise<MediaCacheArchiveResult | null>
  exportEnvironmentWithMedia?: (
    id: string,
    mode: import('@arcadia-eternity/content-sdk/management-workspace').EnvironmentExportSelection,
    hashes: string[],
  ) => Promise<MediaCacheArchiveResult | null>
  previewEnvironmentMediaArchive?: (file: File) => Promise<EnvironmentMediaArchive>
  importEnvironmentMediaArchive?: (file: File, sha256: string) => Promise<null>
  exportPackageWithMedia?: (id: string) => Promise<MediaCacheArchiveResult | null>
  getAppVersion: () => Promise<string>
  openManualUpdate?: () => Promise<void>
  checkForUpdates?: () => Promise<DesktopUpdateCheckResult>
  onUpdateProgress?: (callback: (value: { transferred: number; total: number }) => void) => () => void
  downloadUpdate?: () => Promise<void>
  downloadAndInstallUpdate?: () => Promise<void>
  relaunch: () => Promise<void>
  showItemInFolder: (path: string) => Promise<void>
}

interface ContentProjectPackage {
  name: string
  version: string
  location: string
  dependencies: Record<string, string>
  integrity?: string
  projectId?: string
  namespace?: string
  containsCode?: boolean
}
export interface ContentProjectSummary {
  id: string
  name: string
  directory: string
  installed: boolean
  approved: boolean
  exported?: boolean
  dependencies: Record<string, string>
  error?: string
  inspection?: {
    checkedAt: string
    digest: string
    packages: ContentProjectPackage[]
    contentIds: { species: string[]; skills: string[]; marks: string[] }
  }
}
export interface ContentProjectAction {
  id: string
  action: 'inspect' | 'install' | 'approve' | 'validate' | 'verify' | 'rename' | 'forget' | 'export'
  name?: string
  offline?: boolean
  includeLocalArtifacts?: boolean
}

declare global {
  interface Window {
    arcadiaDesktop?: ArcadiaDesktopApi
    arcadiaAuthorPreview?: {
      onChanged?(listener: (change: { type: string; file?: string }) => void): () => void
      environment: DebugEnvironmentBridge
      teams: import('@/components/team/library').ProjectTeamStorage
      returnToEditor(): void
    }
    arcadiaRemotePlay?: Pick<ArcadiaDesktopApi, 'hasMediaCache' | 'readMediaCache' | 'writeMediaCache' | 'clearMediaCache' | 'mediaCacheUsage'> & {
  setTeamDraftPending?(pending: boolean): void
      updateProfileDraft?: (data: import('@arcadia-eternity/local-profile').ProfileData) => Promise<void>
      requestProfileSave?: (input: { data: import('@arcadia-eternity/local-profile').ProfileData; expectedRevision: number | null }) => Promise<void>
      getBootConfig(): Promise<{
        schemaVersion: 1
        mode: 'remote-play'
        purpose: 'play' | 'management'
        backendOrigin: string
        sessionId: string
        autoConnect?: false
        profile?: import('@arcadia-eternity/local-profile').ProfileSnapshot | null
      }>
      close(): Promise<void>
    }
  }
}
