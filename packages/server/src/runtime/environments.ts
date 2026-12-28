import { environmentPaths, PROTOCOL_VERSION } from '@arcadia-eternity/protocol'
import { sha256Hex } from '@arcadia-eternity/const'
import { prepareRulesForContent, validateEnvironmentRules } from '@arcadia-eternity/content-sdk/environment-rules'
import {
  buildDisplayCatalog,
  buildDisplayLocales,
  environmentVersion,
  gameplayIdentity,
} from '@arcadia-eternity/pack-loader/native'
import { randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import {
  catalogMaterialDigest,
  emptyNpmContentHost,
  matchesShippedRecipe,
  prepareNpmProject,
  readNpmAdmission,
  type PreparedNpmEnvironment,
} from '@arcadia-eternity/pack-loader/node'
import type {
  ServerEnvironmentContent,
  ServerEnvironmentDescriptor,
  ServerEnvironmentListing,
} from '@arcadia-eternity/protocol'
import { createServerRuntime, loadServerBase, type ServerRuntime } from './native'

// Room and descriptor requests predate format negotiation. Omission means singles on the wire.
// Keep the revision of the original document and never mutate a leased descriptor.
export function compatibleDescriptor<T extends ServerEnvironmentListing>(entry: T): T {
  if (entry.rules?.mechanics?.format !== 'singles') return entry
  const { format: _format, ...mechanics } = entry.rules.mechanics
  return { ...entry, rules: { ...entry.rules, mechanics } }
}

interface Environment {
  presentationRevision: string
  runtime: ServerRuntime
  data: PreparedNpmEnvironment['data']
  descriptor: ServerEnvironmentDescriptor
  content: ServerEnvironmentContent
  nativeEligible: boolean
  thirdParty?: boolean
  bundled?: boolean
  assetFile(hash: string): string | undefined
  dispose(): Promise<void>
  retired: boolean
  references: number
  disposing?: Promise<void>
}
type PublishedEnvironment = Omit<Environment, 'content'> & {
  catalogJson: string
  contentSha256: string
  resourcesSha256: string
}
export type EnvironmentAdmissionRules = ReturnType<typeof validateEnvironmentRules>
export interface EnvironmentPublication {
  runtimeId: string
  environmentId?: string
  previousEnvironmentIds?: string[]
  environmentName?: string
  bindingId?: string
  installationId?: string
  enabled: boolean
  public: boolean
  matchmaking: boolean
  executionPolicy?: 'server' | 'peer'
  rules?: EnvironmentAdmissionRules
}
export interface EnvironmentLease {
  readonly environmentId?: string
  readonly environmentName?: string
  readonly bindingId?: string
  readonly installationId?: string
  readonly admissionKey?: string
  readonly runtime: ServerRuntime
  readonly descriptor: ServerEnvironmentDescriptor
  readonly legacyBuiltinAcceptance?: boolean
  readonly isNpm: boolean
  readonly nativeEligible: boolean
  readonly executionPolicy?: 'server' | 'peer'
  readonly rules?: EnvironmentAdmissionRules
  release(): Promise<void>
}
export class EnvironmentError extends Error {
  constructor(readonly code: string) {
    super(code)
  }
}
const digest = (value: unknown) => sha256Hex(JSON.stringify(value))

/** Local administrator API. Public HTTP/socket clients can only select prepared entries. */
export class ServerEnvironmentRegistry {
  constructor(
    private readonly officialBase?: Readonly<PreparedNpmEnvironment>,
    private readonly knowsOfficialMaterial?: (digest: string) => Promise<boolean>,
    private readonly matchmakingOrder: readonly string[] = [],
  ) {}

  private readonly entries = new Map<string, PublishedEnvironment>()
  private revision = 0
  get catalogRevision() {
    return this.revision
  }
  private readonly disposingIds = new Set<string>()
  private initializing?: Promise<void>
  private defaultId?: string
  private builtinId?: string
  private publication?: Map<string, EnvironmentPublication>
  private readonly peerMaterialIds = new Set<string>()
  private closed = false
  async ready(): Promise<void> {
    if (this.closed) throw new EnvironmentError('SERVER_STOPPED')
    this.initializing ??= (async () => {
      const base = this.officialBase ?? (await loadServerBase())
      const runtime = createServerRuntime(base)
      const id = digest(runtime.identity)
      // The host owns the lifetime of its trusted base snapshot.
      this.publishPrepared(base, runtime, id, {
        bundled: true,
        nativeEligible: true,
        thirdParty: false,
        dispose: async () => {},
      })
      this.defaultId ??= id
      this.builtinId = id
    })().catch(error => {
      this.initializing = undefined
      throw error
    })
    await this.initializing
  }

  private publish(environment: Environment) {
    if (this.closed) throw new EnvironmentError('SERVER_STOPPED')
    const { content, ...entry } = environment
    // Older clients validate nested presentation records strictly, but ignore optional descriptor fields.
    const shieldColors = new Map<string, string>()
    for (const mark of content.marks) {
      if (mark.presentation?.shieldColor) shieldColors.set(mark.id, mark.presentation.shieldColor)
    }
    if (shieldColors.size) entry.descriptor = { ...entry.descriptor, shieldColors: Object.fromEntries(shieldColors) }
    const catalogJson = JSON.stringify(
      shieldColors.size
        ? {
            ...content,
            marks: content.marks.map(mark => {
              if (!mark.presentation?.shieldColor) return mark
              const { shieldColor: _color, ...presentation } = mark.presentation
              return { ...mark, presentation }
            }),
          }
        : content,
    )
    if (
      Buffer.byteLength(catalogJson) > 16 * 1024 * 1024 ||
      Buffer.byteLength(JSON.stringify(entry.descriptor)) > 16 * 1024 * 1024
    )
      throw new EnvironmentError('PUBLIC_CATALOG_TOO_LARGE')
    const { resources, remoteResources } = entry.descriptor
    this.entries.set(entry.descriptor.id, {
      ...entry,
      catalogJson,
      contentSha256: sha256Hex(catalogJson),
      resourcesSha256: digest({ files: resources, remote: remoteResources ?? [] }),
    })
    this.revision++
  }

  async prepareNpm(
    directory: string,
    approvalFile: string | Awaited<ReturnType<typeof readNpmAdmission>> = resolve(directory, 'arcadia-admission.json'),
    preparation: {
      effectPreparation?: 'compile' | 'prebuilt-only'
      document?: { packages: Record<string, string> }
    } = {},
  ): Promise<ServerEnvironmentDescriptor> {
    if (this.closed) throw new EnvironmentError('SERVER_STOPPED')
    const approval = typeof approvalFile === 'string' ? await readNpmAdmission(approvalFile) : approvalFile
    const prepared = await prepareNpmProject(directory, emptyNpmContentHost, approval, preparation)
    try {
      const verified = prepared.verifiedShippedBase
      const approved =
        verified &&
        preparation.document &&
        preparation.document.packages['@arcadia-eternity/data-pack-base'] === verified.version &&
        (await matchesShippedRecipe(preparation.document)) &&
        (await this.knowsOfficialMaterial?.(verified.digest))
      const thirdParty = !approved && prepared.installation.packages.some(pkg => pkg.manifest)
      let bundled = false
      const installedBase = prepared.installation.packages.find(pkg => pkg.officialHost)
      if (installedBase) {
        const shipped = this.officialBase ?? (await loadServerBase())
        const catalog = prepared.sandbox.modules.find(module => module.role === 'catalog')
        // officialHost comes from package metadata, so a package name is not a trust
        // boundary. Compare it with the official artifact selected by this host.
        const sameCode = catalog && digest(catalog.artifact) === digest(shipped.sandbox.modules[0].artifact)
        bundled = Boolean(
          sameCode &&
          !thirdParty &&
          (['species', 'skills', 'marks'] as const).every(
            kind => digest(prepared.data[kind]) === digest(shipped.data[kind]),
          ),
        )
        let trustedCode = approved || sameCode
        if (!approved && !bundled && this.knowsOfficialMaterial && (!sameCode || !thirdParty)) {
          const known = await this.knowsOfficialMaterial(
            await catalogMaterialDigest(resolve(directory, installedBase.location)),
          )
          if (known) {
            trustedCode = true
            bundled = !thirdParty
          }
        }
        if (!trustedCode && approval.policy.profile === 'official')
          throw new EnvironmentError('THIRD_PARTY_EXECUTION_FORBIDDEN')
      }
      const runtime = createServerRuntime(prepared)
      // Local code edits do not change the metadata identity. Every preparation is
      // a fresh room-selectable instance, so it cannot silently reuse an older runtime.
      const id = digest({ runtime: runtime.identity, instance: randomUUID() })
      this.publishPrepared(prepared, runtime, id, {
        bundled,
        thirdParty,
        nativeEligible: approval.policy.profile === 'official' && !thirdParty,
        dispose: prepared.dispose,
      })
      return { ...this.descriptor(id), peerRevision: prepared.sandbox.revision }
    } catch (error) {
      await prepared.dispose()
      throw error
    }
  }

  private publishPrepared(
    prepared: Readonly<PreparedNpmEnvironment>,
    runtime: ServerRuntime,
    id: string,
    options: Pick<Environment, 'bundled' | 'thirdParty' | 'nativeEligible' | 'dispose'>,
  ) {
    const legacyResources = prepared.releases.flatMap(release =>
      release.assets.map(asset => ({
        ...asset,
        projectId: release.project.id,
        url: environmentPaths.asset(id, asset.sha256),
      })),
    )
    const resources = [
      ...legacyResources,
      ...prepared.presentation.flatMap(pkg =>
        pkg.resources.map(asset => ({
          id: asset.id,
          ...(asset.tags?.length && { tags: asset.tags }),
          variant: 'default',
          projectId: pkg.projectId,
          sha256: asset.sha256,
          bytes: asset.bytes,
          mime: asset.mime,
          url: environmentPaths.asset(id, asset.sha256),
        })),
      ),
    ]
    const files = new Map(
      prepared.presentation.flatMap(pkg => pkg.resources.map(asset => [asset.sha256, asset.file] as const)),
    )
    const content: ServerEnvironmentContent = buildDisplayCatalog(prepared.data, [], prepared.presentation, {
      effectMarkRelations: prepared.authoring?.effectMarkRelations ?? {},
    })
    content.effectIds = prepared.authoring?.effectIds ?? []
    content.locales = buildDisplayLocales(prepared.presentation, {}, content)
    const descriptor: ServerEnvironmentDescriptor = {
      id,
      protocolVersion: PROTOCOL_VERSION,
      runtime: runtime.identity,
      resources,
      remoteResources: prepared.presentation.flatMap(pkg =>
        pkg.manifest.resources
          .filter(asset => asset.kind === 'http')
          .map(asset => ({
            projectId: pkg.projectId,
            id: asset.id,
            url: asset.source,
            ...(asset.sha256 && { sha256: asset.sha256 }),
            ...(asset.tags?.length && { tags: asset.tags }),
            ...(asset.mime ? { mime: asset.mime } : {}),
          })),
      ),
      resourceRevision: digest({ content, resources, presentation: prepared.presentation.map(pkg => pkg.manifest) }),
      packages: prepared.installation.members.map(({ name, version, projectId, namespace, displayName }) => ({
        name,
        version,
        projectId,
        namespace,
        ...(displayName && { displayName }),
      })),
    }
    this.publish({
      presentationRevision: prepared.presentationRevision,
      runtime,
      data: prepared.data,
      descriptor,
      content,
      ...options,
      assetFile: hash => files.get(hash) ?? prepared.assetFile(hash),
      references: 0,
      retired: false,
    })
  }

  /** Private host lifecycle inspection, including retired entries still held by leases. */
  retainedIds(): string[] {
    return [...new Set([...this.entries.keys(), ...this.disposingIds])]
  }
  /** Resolve admission against the same captured catalog that the room host will use. */
  prepareRules(runtimeId: string, declaration: unknown) {
    return prepareRulesForContent(declaration, this.entry(runtimeId).data)
  }
  /** Atomically replace admission policy; removing publication never invalidates existing leases. */
  setPublication(entries: readonly EnvironmentPublication[], defaultRuntimeId?: string): void {
    if (this.closed) throw new EnvironmentError('SERVER_STOPPED')
    const next = new Map<string, EnvironmentPublication>()
    for (const publication of entries) {
      const entry = this.entry(publication.runtimeId)
      if (entry.retired) throw new EnvironmentError('ENVIRONMENT_RETIRED')
      let rules: EnvironmentAdmissionRules
      try {
        rules = this.prepareRules(publication.runtimeId, publication.rules).rules
      } catch (error) {
        const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined
        throw new EnvironmentError(code === 'ENVIRONMENT_RULES_UNSUPPORTED' ? code : 'ENVIRONMENT_RULES_INVALID')
      }
      const executionPolicy = publication.executionPolicy ?? 'server'
      if (executionPolicy !== 'server' && executionPolicy !== 'peer')
        throw new EnvironmentError('ENVIRONMENT_EXECUTION_POLICY_INVALID')
      const previous = next.get(publication.runtimeId)
      if (previous && previous.executionPolicy !== executionPolicy)
        throw new EnvironmentError('ENVIRONMENT_EXECUTION_POLICY_CONFLICT')
      if (previous && JSON.stringify(previous.rules) !== JSON.stringify(rules))
        throw new EnvironmentError('ENVIRONMENT_RULES_CONFLICT')
      next.set(publication.runtimeId, {
        ...structuredClone(publication),
        executionPolicy,
        rules,
        enabled: publication.enabled || previous?.enabled || false,
        public: (publication.enabled && publication.public) || previous?.public || false,
        matchmaking: (publication.enabled && publication.matchmaking) || previous?.matchmaking || false,
      })
    }
    if (defaultRuntimeId !== undefined && !next.get(defaultRuntimeId)?.enabled)
      throw new EnvironmentError('DEFAULT_ENVIRONMENT_REQUIRED')
    this.publication = next
    this.revision++
    for (const publication of next.values())
      if (publication.executionPolicy === 'peer') this.peerMaterialIds.add(publication.runtimeId)
    this.defaultId = defaultRuntimeId ?? this.builtinId
  }
  private publicEntries() {
    return [...this.entries.values()].filter(
      entry =>
        !entry.retired &&
        (!this.publication ||
          (this.publication.get(entry.descriptor.id)?.enabled && this.publication.get(entry.descriptor.id)?.public)),
    )
  }
  listVersions() {
    return this.publicEntries().map(entry => {
      const id = entry.descriptor.id
      const rules = this.publication?.get(id)?.rules ?? entry.runtime.defaultRules ?? { schemaVersion: 1 as const }
      return [id, this.versionsForRules(id, rules).environmentVersion]
    })
  }
  private listing(entry: PublishedEnvironment, summary = false) {
    const descriptor = this.publicDescriptor(entry, summary)
    const matchmakingEnabled = this.publication?.get(descriptor.id)?.matchmaking ?? true
    const index = this.matchmakingOrder.indexOf(descriptor.environmentId ?? descriptor.id)
    return {
      ...descriptor,
      matchmakingEnabled,
      ...(matchmakingEnabled && index >= 0 && { matchmakingPriority: this.matchmakingOrder.length - index }),
      ...(descriptor.id === this.defaultId && { isDefault: true }),
    }
  }
  list(): ServerEnvironmentDescriptor[] {
    return this.publicEntries().map(entry => this.listing(entry))
  }
  summaries() {
    return this.publicEntries().map(entry => {
      const { resources: _files, remoteResources: _remote, ...metadata } = this.listing(entry, true)
      const { contentSha256, resourcesSha256 } = entry
      return { ...metadata, contentSha256, resourcesSha256 }
    })
  }
  defaultRuntime() {
    return structuredClone(this.entry().descriptor.runtime)
  }
  versionsForRules(id: string, rules: EnvironmentAdmissionRules) {
    const entry = this.entry(id)
    const runtime = entry.descriptor.runtime
    const gameplayRevision = sha256Hex(
      gameplayIdentity(runtime, entry.runtime.sandbox?.revision ?? runtime.contentRevision, rules),
    )
    return { gameplayRevision, environmentVersion: environmentVersion(gameplayRevision, entry.presentationRevision) }
  }
  private publicDescriptor(entry: PublishedEnvironment, summary = false): ServerEnvironmentDescriptor {
    const descriptor = structuredClone(
      summary ? { ...entry.descriptor, resources: [], remoteResources: undefined } : entry.descriptor,
    )
    const publication = this.publication?.get(entry.descriptor.id)
    const policy = publication?.executionPolicy
    const rules = structuredClone(publication?.rules ?? entry.runtime.defaultRules ?? { schemaVersion: 1 as const })
    const peerRevision = (entry.bundled || policy === 'peer') && entry.runtime.sandbox?.revision
    return {
      ...descriptor,
      ...this.versionsForRules(descriptor.id, rules),
      ...(publication?.environmentId && {
        environmentId: publication.environmentId,
        environmentName: publication.environmentName,
        ...(publication.previousEnvironmentIds?.length && {
          previousEnvironmentIds: publication.previousEnvironmentIds,
        }),
      }),
      rules,
      ...(policy ? { executionPolicy: policy } : {}),
      ...(peerRevision ? { peerRevision } : {}),
    }
  }
  /** Captured static material only. No imports, factories or VM are evaluated by delivery. */
  peerMaterials(id: string) {
    const entry = this.entry(id)
    if (!entry.runtime.sandbox || (!entry.bundled && !this.peerMaterialIds.has(id)))
      throw new EnvironmentError('ENVIRONMENT_PEER_MATERIALS_UNAVAILABLE')
    const descriptor = this.publicDescriptor(entry)
    const captured = entry.runtime.sandbox
    const payload = structuredClone({
      protocolVersion: PROTOCOL_VERSION,
      environmentId: id,
      resourceRevision: descriptor.resourceRevision,
      runtime: descriptor.runtime,
      packages: descriptor.packages,
      environment: { revision: captured.revision, data: captured.data, modules: captured.modules },
    })
    if (Buffer.byteLength(JSON.stringify(payload)) > 64 * 1024 * 1024)
      throw new EnvironmentError('ENVIRONMENT_PEER_MATERIALS_TOO_LARGE')
    return payload
  }
  private entry(id = this.defaultId): PublishedEnvironment {
    const entry = id && this.entries.get(id)
    if (!entry) throw new EnvironmentError('ENVIRONMENT_NOT_FOUND')
    return entry
  }
  descriptor(id?: string): ServerEnvironmentDescriptor {
    return this.publicDescriptor(this.entry(id))
  }
  hasThirdPartyPackages(id: string): boolean {
    return this.entry(id).thirdParty === true
  }
  /** Host-only selection for future rooms. Existing room leases keep their original runtime. */
  selectDefault(id: string): ServerEnvironmentDescriptor {
    if (this.closed) throw new EnvironmentError('SERVER_STOPPED')
    const entry = this.entry(id)
    if (entry.retired) throw new EnvironmentError('ENVIRONMENT_RETIRED')
    if (this.publication && !this.publication.get(id)?.enabled) throw new EnvironmentError('ENVIRONMENT_NOT_PUBLISHED')
    const previous = this.descriptor()
    this.defaultId = id
    this.revision++
    return previous
  }
  content(id: string): ServerEnvironmentContent {
    return JSON.parse(this.contentJson(id)) as ServerEnvironmentContent
  }
  contentJson(id: string): string {
    return this.entry(id).catalogJson
  }
  asset(id: string, hash: string) {
    const entry = this.entry(id)
    const asset = entry.descriptor.resources.find(asset => asset.sha256 === hash)
    const file = asset && entry.assetFile(hash)
    if (!asset || !file) throw new EnvironmentError('RESOURCE_NOT_FOUND')
    entry.references++
    let released = false
    return {
      mime: asset.mime,
      file,
      bytes: asset.bytes,
      sha256: asset.sha256,
      release: async () => {
        if (released) return
        released = true
        entry.references--
        await this.collect(entry)
      },
    }
  }

  /** Keep a lease for every room or retained checkpoint; retiring never destroys a referenced environment. */
  acquire(id?: string, builtinOnly = false, purpose: 'room' | 'matchmaking' = 'room'): EnvironmentLease {
    if (this.closed) throw new EnvironmentError('SERVER_STOPPED')
    const entry = this.entry(id ?? (builtinOnly && !this.publication ? this.builtinId : undefined))
    if (entry.retired) throw new EnvironmentError('ENVIRONMENT_RETIRED')
    const publication = this.publication?.get(entry.descriptor.id)
    if (this.publication && !publication?.enabled) throw new EnvironmentError('ENVIRONMENT_NOT_PUBLISHED')
    if (this.publication && purpose === 'matchmaking' && !publication?.matchmaking)
      throw new EnvironmentError('ENVIRONMENT_MATCHMAKING_DISABLED')
    entry.references++
    let released = false
    return {
      runtime: entry.runtime,
      bindingId: publication?.bindingId,
      installationId: publication?.installationId,
      environmentId: publication?.environmentId,
      environmentName: publication?.environmentName,
      admissionKey: digest({
        runtimeId: entry.descriptor.id,
        bindingId: publication?.bindingId,
        installationId: publication?.installationId,
        rules: publication?.rules,
        executionPolicy: publication?.executionPolicy,
      }),
      descriptor: this.publicDescriptor(entry),
      legacyBuiltinAcceptance: !publication && entry.descriptor.id === this.builtinId,
      isNpm: !entry.bundled,
      nativeEligible: entry.nativeEligible,
      ...(publication ? { executionPolicy: publication.executionPolicy ?? 'server' } : {}),
      rules: structuredClone(publication?.rules ?? entry.runtime.defaultRules),
      release: async () => {
        if (released) return
        released = true
        entry.references--
        await this.collect(entry)
      },
    }
  }
  async retire(id: string): Promise<void> {
    const entry = this.entry(id)
    if (id === this.defaultId || id === this.builtinId) throw new EnvironmentError('DEFAULT_ENVIRONMENT_REQUIRED')
    entry.retired = true
    this.revision++
    await this.collect(entry)
  }
  private async collect(entry: PublishedEnvironment) {
    if (!entry.retired || entry.references) return
    const id = entry.descriptor.id
    this.disposingIds.add(id)
    this.entries.delete(id)
    this.revision++
    this.peerMaterialIds.delete(id)
    entry.disposing ??= entry.dispose()
    await entry.disposing
    this.disposingIds.delete(id)
  }
  async stop(): Promise<void> {
    this.closed = true
    for (const entry of this.entries.values()) entry.retired = true
    await Promise.all([...this.entries.values()].map(entry => this.collect(entry)))
  }
}
