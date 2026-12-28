import type {
  MarkSchemaType,
  SkillSchemaType,
  SpeciesSchemaType,
  ContentPresentation,
  LocalizedPackageName,
} from '@arcadia-eternity/schema'
import type { NativeRuntimeIdentity } from './session'
import type { PROTOCOL_VERSION } from './version'
export type EnvironmentRules = import('@arcadia-eternity/const').EnvironmentRules

export interface ContentPackageSummary {
  name: string
  version: string
  projectId?: string
  namespace?: string
  displayName?: LocalizedPackageName
}

/** A fixed, player-owned recipe. The signaling server never acquires or executes its materials. */
export interface PersonalEnvironmentReference {
  kind: 'personal'
  protocolVersion: typeof PROTOCOL_VERSION
  descriptor: ServerEnvironmentDescriptor
  rules?: EnvironmentRules
  source: { kind: 'file'; name: string } | { kind: 'https'; url: string }
}

/** Server execution identity. A browser acknowledges this; it does not independently load the code. */
export interface ServerEnvironmentDescriptor {
  id: string
  protocolVersion: typeof PROTOCOL_VERSION
  /** Logical source identity remains stable when a new revision is published. */
  environmentId?: string
  /** Former workspace IDs for migrating saved selections after an upgrade. */
  previousEnvironmentIds?: string[]
  environmentName?: string
  /** Set on the public list entry selected by the server as its default. */
  isDefault?: boolean
  /** Omitted by older servers that do not advertise queue availability. */
  matchmakingEnabled?: boolean
  matchmakingPriority?: number
  /** Omitted by older servers. A peer-only listing must never be submitted for server execution. */
  executionPolicy?: 'server' | 'peer'
  /** Captured sandbox revision required before a client can acknowledge peer execution readiness. */
  peerRevision?: string
  runtime: NativeRuntimeIdentity
  packages: (ContentPackageSummary & { projectId: string; namespace: string })[]
  resourceRevision: string
  /** Identity of the captured gameplay materials and rules, independent of the publication binding. */
  gameplayRevision?: string
  /** Portable digest of gameplay and presentation, independent of the source or logical ID. */
  environmentVersion?: string
  rules?: EnvironmentRules
  /** Optional mark presentation overrides outside the legacy strict catalog. */
  shieldColors?: Record<string, string>
  remoteResources?: { projectId: string; id: string; url: string; mime?: string; sha256?: string; tags?: string[] }[]
  resources: {
    projectId: string
    id: string
    variant: string
    tags?: string[]
    sha256: string
    bytes: number
    mime: string
    url: string
  }[]
}

/** Optional author-provided names and Markdown descriptions for the active room environment. */
export interface ContentDisplayText {
  name?: string
  description?: string
  presentation?: ContentPresentation
}

export interface ServerContentLocales {
  defaultLocale: string
  bundles: Record<string, Record<string, Record<string, unknown>>>
}

export interface ServerEnvironmentContent {
  /** Effect references and presentation relations supplied by the installed packages. */
  effectIds?: string[]
  effectMarkRelations?: import('@arcadia-eternity/const').EffectMarkRelations
  skillParameters?: import('@arcadia-eternity/const').SkillParameterCatalog
  elements?: import('@arcadia-eternity/const').ElementDefinition[]
  matchupTables?: import('@arcadia-eternity/const').MatchupTable[]
  enhancements?: import('@arcadia-eternity/const').EnhancementStage[]
  natures?: import('@arcadia-eternity/const').NatureDefinition[]
  locales?: ServerContentLocales
  species: (SpeciesSchemaType & ContentDisplayText)[]
  skills: (Omit<SkillSchemaType, 'effect'> & ContentDisplayText)[]
  marks: (Pick<MarkSchemaType, 'id' | 'tags'> & ContentDisplayText)[]
}

/** Client assertion of protocol/display readiness, never a code-admission credential. */
export interface ServerEnvironmentAcceptance {
  /** The client can consume actor-scoped decisions and multiple active pets. */
  doubles?: true
  environmentId: string
  protocolVersion: typeof PROTOCOL_VERSION
  resourceRevision: string
  gameplayRevision?: string
  peerRevision?: string
  /** Personal-room preparation is invalidated by a host or configuration change. */
  challengeGeneration?: number
  /** Legacy wire name: public catalog and core display compatibility are ready; media remains on-demand. */
  resourcesReady: boolean
}
