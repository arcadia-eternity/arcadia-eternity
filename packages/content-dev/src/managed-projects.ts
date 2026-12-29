import { sha256Hex } from '@arcadia-eternity/const'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { withOfficialUpdateDirectory, type PackageUpdate } from './package-updates.ts'
export {
  officialPackage,
  findPackageUpdate,
  selectPackageUpdate,
  startAutomaticContentUpdates,
  selectServerBase,
  selectServerBaseInRange,
  installServerBaseUpdate,
} from './package-updates.ts'
import { isDeepStrictEqual, promisify } from 'node:util'
import { gt, satisfies, valid, validRange } from 'semver'
import { candidateSpec, isCustomRegistry, isInstallSpec, isPinnedSource, matchesDirectPin } from './dependency-specs.ts'
import { parseDependencySpec, parseLockedGit, planDependencyUpdates } from '@arcadia-eternity/pack-loader/workshop'
import {
  inspectNpmProject,
  matchesShippedPacks,
  npmProcessEnvironment,
  readShippedArchives,
  resolveNpmInvocation,
  withShippedEnvironmentProject,
  withShippedCatalogArchive,
} from '@arcadia-eternity/pack-loader/node'
import { normalizeEnvironmentDocument } from './debug-environments.ts'
import { acquireSource } from './managed-sources.ts'
import { contentError, materialFiles, writeMaterials } from './workspace-materials.ts'
import { packageLocation } from './environment-sharing.ts'
import { lockedClosure, validateInstalledClosure } from './environment-member-transfer.ts'
import type {
  ContentWorkspace,
  EnvironmentInstallation,
  PrepareEnvironmentInput,
  StaticPreparer,
} from './content-workspace.ts'
import type { ManagedSource } from './managed-sources.ts'
import { errorCode, isRecord, type UnknownRecord } from './types.ts'
import { writeGitMirrorConfig } from './git-mirror.ts'

export interface ManagedProjectsOptions {
  bundledPackageRoot?: string
  /**
   * Root of the newest client-compatible base release satisfying a range. Without `latest`, only
   * releases already on this host qualify; with it the host may acquire a newer release.
   */
  resolveBaseVersion?: (range: string, options: { latest: boolean; signal: AbortSignal }) => Promise<string | undefined>
  registry?: string
  githubGitMirror?: string
  offline?: boolean
  /** Host permission to acquire metadata/materials; never grants authority to execute them. */
  allowThirdPartyContent?: boolean
  sources?: Record<string, ManagedSource>
  npmUserConfig?: string
  timeoutMs?: number
  maxBytes?: number
  maxFiles?: number
  maxConcurrent?: number
}

const execute = promisify(execFile)
const DEFAULT_TIMEOUT = 120_000
const DEFAULT_BYTES = 256 * 1024 * 1024
const packageName = /^(?:@[a-z0-9_.-]+\/)?[a-z0-9][a-z0-9_.-]*$/

function limit(value: number | undefined, fallback: number, maximum: number): number {
  const result = value ?? fallback
  if (!Number.isSafeInteger(result) || result < 1 || result > maximum) throw contentError('INSTALL_LIMIT_INVALID')
  return result
}
function registryUrl(value: string | undefined): string {
  const url = new URL(value ?? 'https://registry.npmjs.org/')
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
    throw contentError('INSTALL_REGISTRY_INVALID')
  return url.href
}
function checkDependencySpecs(manifest: UnknownRecord) {
  for (const field of ['dependencies', 'optionalDependencies', 'peerDependencies'] as const) {
    if (manifest[field] === undefined) continue
    if (!manifest[field] || typeof manifest[field] !== 'object' || Array.isArray(manifest[field]))
      throw contentError('INSTALL_DEPENDENCY_INVALID')
    const entries = manifest[field]
    if (!isRecord(entries)) throw contentError('INSTALL_DEPENDENCY_INVALID')
    for (const [name, range] of Object.entries(entries)) {
      if (!packageName.test(name) || !isInstallSpec(range)) throw contentError('INSTALL_DEPENDENCY_SOURCE_FORBIDDEN')
    }
  }
}
export function checkLock(lock: unknown, candidates = false): void {
  if (!isRecord(lock) || lock.lockfileVersion !== 3 || !isRecord(lock.packages))
    throw contentError('INSTALL_LOCK_INVALID')
  for (const [location, value] of Object.entries(lock.packages)) {
    if (!isRecord(value) || value.link) throw contentError('INSTALL_LOCK_INVALID')
    const entry = value
    if (
      location &&
      (!location.startsWith('node_modules/') || location.split('/').includes('..') || location.includes('\\'))
    )
      throw contentError('INSTALL_LOCK_INVALID')
    if (typeof entry.resolved !== 'string') continue
    if (!isPinnedSource(entry, candidates)) throw contentError('INSTALL_DEPENDENCY_SOURCE_FORBIDDEN')
  }
}

function rootDeclarations(manifest: UnknownRecord) {
  const declarations = new Map<string, { spec: string; optional: boolean }>()
  const peerMeta = isRecord(manifest.peerDependenciesMeta) ? manifest.peerDependenciesMeta : {}
  for (const field of ['peerDependencies', 'dependencies', 'optionalDependencies'] as const) {
    const entries = manifest[field]
    if (entries === undefined) continue
    if (!isRecord(entries)) throw contentError('INSTALL_DEPENDENCY_SOURCE_FORBIDDEN')
    for (const [name, spec] of Object.entries(entries)) {
      if (!packageName.test(name) || !isInstallSpec(spec)) throw contentError('INSTALL_DEPENDENCY_SOURCE_FORBIDDEN')
      const meta = peerMeta[name]
      declarations.set(name, {
        spec,
        optional:
          field === 'optionalDependencies' ||
          (field === 'peerDependencies' && isRecord(meta) && meta.optional === true),
      })
    }
  }
  return declarations
}
/** No inherited npm configuration, loader hooks, or author script can alter install behavior. */
export function installationEnvironment(
  cache: string,
  configuration: string,
  gitConfiguration?: string,
): Record<string, string> {
  const result: Record<string, string> = {}
  for (const key of ['PATH', 'Path', 'SystemRoot', 'WINDIR', 'TEMP', 'TMP', 'TMPDIR', 'HOME', 'USERPROFILE', 'LANG'])
    if (process.env[key]) result[key] = process.env[key]
  if (process.env.ELECTRON_RUN_AS_NODE === '1' || process.versions.electron) result.ELECTRON_RUN_AS_NODE = '1'
  return {
    ...result,
    npm_config_cache: cache,
    npm_config_userconfig: configuration,
    npm_config_globalconfig: configuration + '.global',
    npm_config_ignore_scripts: 'true',
    // npm 12 refuses Git and remote tarball dependencies by default; both are supported workshop distributions.
    npm_config_allow_git: 'all',
    npm_config_allow_remote: 'all',
    npm_config_engine_strict: 'true',
    npm_config_strict_peer_deps: 'true',
    npm_config_force: 'false',
    npm_config_legacy_peer_deps: 'false',
    npm_config_audit: 'false',
    npm_config_fund: 'false',
    ...(gitConfiguration && {
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: gitConfiguration,
    }),
  }
}

/**
 * Resolves a captured draft into a standard installed npm project. Construction and
 * source registration belong to the host, while requests contain only environment IDs.
 * The ContentWorkspace still owns immutable versions, leases, and publication.
 */
export class ManagedProjects {
  readonly root: string
  #options: ManagedProjectsOptions & {
    registry: string
    sources: Record<string, ManagedSource>
    timeoutMs: number
    maxBytes: number
    maxFiles: number
    maxConcurrent: number
  }
  #controller = new AbortController()
  #pending = new Set<Promise<unknown>>()
  #active = 0
  get registry() {
    return this.#options.registry
  }
  constructor(root: string, options: ManagedProjectsOptions = {}) {
    this.root = resolve(root)
    if (
      options.sources !== undefined &&
      (!options.sources || typeof options.sources !== 'object' || Array.isArray(options.sources))
    )
      throw contentError('INSTALL_SOURCES_INVALID')
    this.#options = {
      ...options,
      get bundledPackageRoot() {
        return options.bundledPackageRoot
      },
      registry: registryUrl(options.registry),
      sources: structuredClone(options.sources ?? {}),
      timeoutMs: limit(options.timeoutMs, DEFAULT_TIMEOUT, 3600_000),
      maxBytes: limit(options.maxBytes, DEFAULT_BYTES, 4 * 1024 * 1024 * 1024),
      maxFiles: limit(options.maxFiles, 50_000, 1_000_000),
      maxConcurrent: limit(options.maxConcurrent, 2, 16),
    }
    for (const name of Object.keys(this.#options.sources))
      if (!packageName.test(name)) throw contentError('INSTALL_SOURCE_NAME_INVALID')
  }
  async #npm(args: string[], cwd: string, signal: AbortSignal): Promise<string> {
    const invocation = await resolveNpmInvocation(args)
    const cache = join(this.root, 'npm-cache')
    const configuration = this.#options.npmUserConfig ?? join(this.root, 'empty.npmrc')
    const gitConfiguration = this.#options.githubGitMirror ? join(this.root, 'github-git.npmrc') : undefined
    await mkdir(cache, { recursive: true, mode: 0o700 })
    if (!this.#options.npmUserConfig) {
      await writeFile(configuration, '', { mode: 0o600 })
      await writeFile(configuration + '.global', '', { mode: 0o600 })
    }
    if (gitConfiguration) await writeGitMirrorConfig(gitConfiguration, this.#options.githubGitMirror)
    try {
      const { stdout } = await execute(invocation.file, invocation.args, {
        cwd,
        signal,
        timeout: this.#options.timeoutMs,
        killSignal: 'SIGTERM',
        maxBuffer: 2 * 1024 * 1024,
        windowsHide: true,
        env: npmProcessEnvironment(
          installationEnvironment(cache, configuration, gitConfiguration),
          this.#options.offline || args.includes('--offline'),
        ),
      })
      return stdout
    } catch (error) {
      signal.throwIfAborted()
      if (isRecord(error) && typeof error.stderr === 'string' && /\bERESOLVE\b/.test(error.stderr))
        throw contentError('ENVIRONMENT_DEPENDENCY_CONFLICT')
      if (
        this.#options.offline &&
        isRecord(error) &&
        typeof error.stderr === 'string' &&
        /\bENOTCACHED\b|transport ['‘][^'’]+['’] not allowed/.test(error.stderr)
      )
        throw contentError('INSTALL_SOURCE_OFFLINE')
      // Do not include subprocess output/configuration paths in public task errors.
      throw contentError('NPM_INSTALL_FAILED')
    }
  }
  /** Resolve an author lock in isolation from the source tree and its linked development SDK. */
  async authorLock(manifest: UnknownRecord, previous?: string) {
    const allowed = [
      'name',
      'version',
      'license',
      'engines',
      'dependencies',
      'devDependencies',
      'optionalDependencies',
      'peerDependencies',
      'peerDependenciesMeta',
    ]
    const metadata = Object.fromEntries(
      allowed.filter(key => Object.hasOwn(manifest, key)).map(key => [key, manifest[key]]),
    )
    checkDependencySpecs(metadata)
    checkDependencySpecs({ dependencies: metadata.devDependencies })
    for (const field of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
      const specs = metadata[field]
      if (isRecord(specs) && Object.values(specs).some(value => !isInstallSpec(value, false)))
        throw contentError('INSTALL_DEPENDENCY_SOURCE_FORBIDDEN')
    }
    if (previous) checkLock(JSON.parse(previous))
    const project = join(this.root, 'project')
    await mkdir(project)
    await writeFile(join(project, 'package.json'), JSON.stringify(metadata))
    const path = join(project, 'package-lock.json')
    if (previous) await writeFile(path, previous)
    await this.#npm(
      ['install', '--package-lock-only', '--ignore-scripts', '--registry', this.#options.registry],
      project,
      this.#controller.signal,
    )
    const result = await readFile(path, 'utf8')
    checkLock(JSON.parse(result))
    return result
  }
  async #packSource(source: ManagedSource, destination: string, signal: AbortSignal, expectedName?: string) {
    const captured = await acquireSource(source, {
      destination,
      preserveNpmArchive: true,
      signal,
      maxBytes: this.#options.maxBytes,
      maxFiles: this.#options.maxFiles,
      timeoutMs: this.#options.timeoutMs,
    })
    const manifest: UnknownRecord = JSON.parse(await readFile(join(captured.directory, 'package.json'), 'utf8'))
    if (
      typeof manifest.name !== 'string' ||
      !packageName.test(manifest.name) ||
      (expectedName && manifest.name !== expectedName)
    )
      throw contentError('INSTALL_SOURCE_IDENTITY')
    if (typeof manifest.version !== 'string' || !valid(manifest.version)) throw contentError('INSTALL_SOURCE_VERSION')
    checkDependencySpecs(manifest)
    try {
      checkLock(JSON.parse(await readFile(join(captured.directory, 'npm-shrinkwrap.json'), 'utf8')))
    } catch (error) {
      if (errorCode(error) !== 'ENOENT') throw error
    }
    if (captured.archive) return { file: captured.archive, provenance: captured.provenance }
    const output = join(destination, 'packed')
    await mkdir(output)
    await this.#npm(
      ['pack', '--ignore-scripts', '--json', '--pack-destination', output, '--registry', this.#options.registry],
      captured.directory,
      signal,
    )
    const files = await readdir(output)
    if (files.length !== 1 || !files[0].endsWith('.tgz')) throw contentError('INSTALL_PACK_INVALID')
    return { file: join(output, files[0]), provenance: captured.provenance }
  }
  async withLocalArchive<T>(file: string, signal: AbortSignal, consume: (archive: string) => Promise<T>) {
    return this.withSourceArchive({ kind: 'archive', file }, signal, consume)
  }
  async withSourceArchive<T>(
    source: ManagedSource,
    signal: AbortSignal,
    consume: (archive: string, provenance: Record<string, string>) => Promise<T>,
  ) {
    await mkdir(this.root, { recursive: true, mode: 0o700 })
    const staging = await mkdtemp(join(this.root, 'archive-'))
    try {
      const captured = await this.#packSource(source, join(staging, 'source'), signal)
      return await consume(captured.file, captured.provenance)
    } finally {
      await rm(staging, { recursive: true, force: true })
    }
  }
  prepareEnvironment(
    workspace: ContentWorkspace,
    input: {
      onProgress?: PrepareEnvironmentInput['onProgress']
      environmentId: string
      seedDirectory?: string
      useSelectedBase?: boolean
      updateDependencies?: boolean
      dependencyUpdate?: PrepareEnvironmentInput['dependencyUpdate']
      releaseUpdate?: PrepareEnvironmentInput['releaseUpdate']
      expectedRevision: string | null
      document?: PrepareEnvironmentInput['document']
      environmentPackage?: PrepareEnvironmentInput['environmentPackage']
      signal?: AbortSignal
      beforeCommit?: () => Promise<void>
      installationOperationId?: PrepareEnvironmentInput['installationOperationId']
      onCommitted?: PrepareEnvironmentInput['onCommitted']
    },
    validate: StaticPreparer,
    officialBaseRoot?: string,
  ): Promise<EnvironmentInstallation> {
    if (typeof validate !== 'function') return Promise.reject(contentError('STATIC_PREPARER_REQUIRED'))
    if (
      (input.dependencyUpdate && 'token' in input.dependencyUpdate) ||
      (input.releaseUpdate && 'token' in input.releaseUpdate)
    )
      return workspace.prepareEnvironment(input, validate)
    return this.#track(
      this.#prepare(
        async () => {
          const draft = await workspace.getDraft(input.environmentId).catch(error => {
            if (errorCode(error) !== 'ENOENT') throw error
            return undefined
          })
          if ((draft?.revision ?? null) !== input.expectedRevision) throw contentError('REVISION_CONFLICT')
          return input.document ?? draft?.document
        },
        {
          ...input,
          officialBaseRoot,
          projectDirectory: input.seedDirectory ?? join(workspace.root, 'environments', input.environmentId),
        },
        async (directory, signal, document) => {
          return workspace.prepareEnvironment({ ...input, document, projectDirectory: directory, signal }, validate)
        },
      ),
    )
  }
  /** Transfer an installed project to the host's existing library without a second copy. */
  prepareProject<T>(
    document: unknown,
    input: {
      signal?: AbortSignal
      onProgress?: PrepareEnvironmentInput['onProgress']
      projectDirectory?: string
      updateDependencies?: boolean
      dependencyUpdate?: PrepareEnvironmentInput['dependencyUpdate']
    },
    consume: (directory: string, signal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    return this.#track(this.#prepare(async () => document, input ?? {}, consume))
  }
  #track<T>(task: Promise<T>): Promise<T> {
    this.#pending.add(task)
    task.finally(() => this.#pending.delete(task)).catch(() => {})
    return task
  }
  async #prepare<T>(
    readDocument: () => Promise<unknown>,
    input: {
      signal?: AbortSignal
      onProgress?: PrepareEnvironmentInput['onProgress']
      projectDirectory?: string
      officialBaseRoot?: string
      environmentPackage?: PrepareEnvironmentInput['environmentPackage']
      useSelectedBase?: boolean
      updateDependencies?: boolean
      dependencyUpdate?: PrepareEnvironmentInput['dependencyUpdate']
    },
    consume: (directory: string, signal: AbortSignal, document: PrepareEnvironmentInput['document']) => Promise<T>,
  ): Promise<T> {
    if (this.#controller.signal.aborted) throw contentError('INSTALLER_CLOSED')
    if (this.#active >= this.#options.maxConcurrent) throw contentError('INSTALL_BUSY')
    if (typeof consume !== 'function') throw contentError('PROJECT_CONSUMER_REQUIRED')
    this.#active++
    let directory: string | undefined
    const signal = AbortSignal.any([
      this.#controller.signal,
      ...(input.signal ? [input.signal] : []),
      AbortSignal.timeout(this.#options.timeoutMs),
    ])
    try {
      signal.throwIfAborted()
      await input.onProgress?.({ stage: 'resolving' })
      const document = normalizeEnvironmentDocument(await readDocument())
      if (Object.keys(document.packages).length + document.sources.length > 200)
        throw contentError('INSTALL_PACKAGE_LIMIT')
      const dependencies: Record<string, string> = {}
      const requested =
        input.dependencyUpdate && 'versions' in input.dependencyUpdate
          ? planDependencyUpdates(document.packages, input.dependencyUpdate).pins
          : document.packages
      for (const [name, range] of Object.entries(requested)) {
        if (!isInstallSpec(range)) throw contentError('INSTALL_VERSION_INVALID')
        dependencies[name] = range
      }
      const baseName = '@arcadia-eternity/data-pack-base'
      const includesBase = Object.hasOwn(dependencies, baseName) || document.sources.includes(baseName)
      if (Object.hasOwn(dependencies, baseName) && document.sources.includes(baseName))
        throw contentError('INSTALL_DUPLICATE_PACKAGE')
      let baseRoot = input.officialBaseRoot ?? this.#options.bundledPackageRoot
      if (includesBase && !baseRoot) throw contentError('BUNDLED_PACKAGE_UNAVAILABLE')
      let baseVersion = ''
      if (includesBase) {
        // Older hosts recorded their staged archive or exact version; the declaration stays authoritative.
        const declared = dependencies[baseName]
        const range = declared && validRange(declared) ? declared : '*'
        const usable = async (root: string | undefined) => {
          if (!root) return undefined
          const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
          if (manifest.name !== baseName) throw contentError('BUNDLED_PACKAGE_INVALID')
          return satisfies(manifest.version, range) ? { root, version: manifest.version as string } : undefined
        }
        let selected: { root: string; version: string } | undefined
        if (!input.updateDependencies && !input.useSelectedBase && input.projectDirectory) {
          const seed = join(input.projectDirectory, 'node_modules', baseName)
          const resolved = await realpath(seed).catch(error => {
            if (errorCode(error) !== 'ENOENT') throw error
            return undefined
          })
          if (resolved && resolved !== join(await realpath(input.projectDirectory), 'node_modules', baseName))
            throw contentError('MATERIAL_PATH_ESCAPE')
          selected = await usable(resolved)
        }
        const newer = (a?: { version: string }, b?: { version: string }) =>
          b && (!a || gt(b.version, a.version)) ? b : a
        if (input.useSelectedBase) selected = await usable(baseRoot)
        else if (!selected) {
          const resolve = (latest: boolean) => this.#options.resolveBaseVersion?.(range, { latest, signal })
          selected = newer(await usable(baseRoot), await usable(await resolve(false))) as typeof selected
          if (input.updateDependencies || !selected) {
            await input.onProgress?.({ stage: 'acquiring' })
            selected = newer(selected, await usable(await resolve(true))) as typeof selected
          }
        }
        if (!selected) throw contentError('BASE_PACK_VERSION_UNAVAILABLE', '本机缺少环境所需的基础包 ' + range)
        baseRoot = selected.root
        baseVersion = selected.version
        dependencies[baseName] = baseVersion
        if (
          (Object.keys(dependencies).every(name => name === baseName) || matchesShippedPacks(dependencies)) &&
          document.sources.every(name => name === baseName)
        ) {
          await input.onProgress?.({ stage: 'preparing' })
          return await withShippedEnvironmentProject(
            baseRoot!,
            async staged => {
              const manifest = JSON.parse(await readFile(join(staged, 'package.json'), 'utf8'))
              const saved = input.projectDirectory
                ? JSON.parse(
                    await readFile(join(input.projectDirectory, 'package.json'), 'utf8').catch(error => {
                      if (errorCode(error) !== 'ENOENT') throw error
                      return '{}'
                    }),
                  )
                : {}
              const project = {
                ...manifest,
                ...saved,
                dependencies: manifest.dependencies,
              }
              const lock = JSON.parse(await readFile(join(staged, 'package-lock.json'), 'utf8'))
              lock.name = project.name
              lock.version = project.version
              lock.packages[''] = { name: project.name, version: project.version, dependencies: project.dependencies }
              await writeFile(join(staged, 'package.json'), JSON.stringify(project))
              await writeFile(join(staged, 'package-lock.json'), JSON.stringify(lock))
              signal.throwIfAborted()
              return consume(staged, signal, document)
            },
            dependencies,
          )
        }
      }
      // Acquisition approval is separate from any runtime execution policy. This
      // installer never evaluates author modules or invokes lifecycle scripts.
      if (
        !this.#options.allowThirdPartyContent &&
        (Object.keys(dependencies).some(name => name !== baseName) || document.sources.some(name => name !== baseName))
      )
        throw contentError('THIRD_PARTY_CONTENT_NOT_AUTHORIZED')
      await mkdir(join(this.root, 'staging'), { recursive: true, mode: 0o700 })
      directory = await mkdtemp(join(this.root, 'staging', 'prepare-'))
      await mkdir(join(directory, 'candidates'))
      const localSpecs = new Set(
        Object.entries(dependencies)
          .filter(([name, spec]) => name !== baseName && spec.startsWith('file:'))
          .map(([, spec]) => spec),
      )
      if (includesBase) {
        await withShippedCatalogArchive(baseRoot!, undefined, async file => {
          const bytes = await readFile(file)
          const filename = `candidates/base-${sha256Hex(bytes)}.tgz`
          await writeFile(join(directory!, filename), bytes)
          dependencies[baseName] = 'file:' + filename
        })
      }
      const provenance: Record<string, unknown> = {}
      for (const [index, name] of document.sources.entries()) {
        if (name === baseName) continue
        if (Object.hasOwn(dependencies, name)) throw contentError('INSTALL_DUPLICATE_PACKAGE')
        const source = this.#options.sources[name]
        if (!source) throw contentError('INSTALL_SOURCE_NOT_REGISTERED')
        if (this.#options.offline && (source.kind === 'url' || source.kind === 'git'))
          throw contentError('INSTALL_SOURCE_OFFLINE')
        await input.onProgress?.({ stage: 'acquiring', completed: index, total: document.sources.length })
        const staged = join(directory, 'source-' + index)
        const captured = await this.#packSource(source, staged, signal, name)
        const archiveDigest = sha256Hex(await readFile(captured.file))
        const filename = `candidates/source-${index}-${archiveDigest}.tgz`
        await rename(captured.file, join(directory, filename))
        dependencies[name] = 'file:' + filename
        provenance[name] = captured.provenance
        await rm(staged, { recursive: true, force: true })
      }
      const savedManifest = input.projectDirectory
        ? (JSON.parse(
            await readFile(join(input.projectDirectory, 'package.json'), 'utf8').catch(error => {
              if (errorCode(error) !== 'ENOENT') throw error
              return '{}'
            }),
          ) as UnknownRecord)
        : {}
      const seedDirectory = input.projectDirectory
      // An update lets npm resolve every declaration again. Exact pins resolve to themselves.
      const lock =
        input.projectDirectory && !input.updateDependencies
          ? await readFile(join(input.projectDirectory, 'package-lock.json')).catch(error => {
              if (errorCode(error) !== 'ENOENT') throw error
              return undefined
            })
          : undefined
      const locked = lock ? JSON.parse(lock.toString()) : undefined
      if (locked) checkLock(locked, true)
      const manifest = {
        ...savedManifest,
        name: savedManifest.name ?? 'arcadia-managed-environment',
        version: '1.0.0',
        private: true,
        dependencies,
        arcadiaManagedSources: provenance,
      }
      const effective = () => rootDeclarations(manifest)
      const pinMatches = (
        candidate: typeof locked,
        name: string,
        spec: string,
        optional: boolean,
        comparePrevious: boolean,
      ) => {
        const previous = comparePrevious ? rootDeclarations(candidate.packages[''] ?? {}) : undefined
        if (comparePrevious && name === baseName) return true // Staged independently by the host.
        const pin = candidate.packages[`node_modules/${name}`]
        return pin === undefined
          ? optional
          : matchesDirectPin(name, spec, pin, this.registry, previous?.get(name)?.spec)
      }
      const pinsMatch = (candidate: typeof locked, comparePrevious = false) =>
        [...effective()].every(([name, { spec, optional }]) =>
          pinMatches(candidate, name, spec, optional, comparePrevious),
        )
      const verifyRegistryPins = async (candidate: typeof locked) => {
        if (this.#options.offline || !isCustomRegistry(this.registry)) return
        const pins = [...effective()].filter(
          ([name, { spec }]) =>
            parseDependencySpec(spec)?.type === 'range' && candidate.packages[`node_modules/${name}`],
        )
        if (!pins.length) return
        // Online verification must not fall back to cached metadata when the registry is unavailable.
        const cache = await mkdtemp(join(directory!, 'registry-metadata-'))
        try {
          for (const [name] of pins) {
            const pin = candidate.packages[`node_modules/${name}`]
            const dist = JSON.parse(
              await this.#npm(
                [
                  'view',
                  `${name}@${pin.version}`,
                  'dist',
                  '--json',
                  '--offline=false',
                  '--prefer-online',
                  '--fetch-retries=0',
                  '--no-update-notifier',
                  '--cache',
                  cache,
                  '--registry',
                  this.registry,
                  ...(name.startsWith('@') ? [`--${name.split('/')[0]}:registry=${this.registry}`] : []),
                ],
                directory!,
                signal,
              ),
            )
            const integrity =
              dist?.integrity ??
              (typeof dist?.shasum === 'string' && /^[a-f0-9]{40}$/i.test(dist.shasum)
                ? 'sha1-' + Buffer.from(dist.shasum, 'hex').toString('base64')
                : undefined)
            if (dist?.tarball !== pin.resolved || integrity !== pin.integrity)
              throw contentError('INSTALL_DEPENDENCY_SOURCE_MISMATCH')
          }
        } finally {
          await rm(cache, { recursive: true, force: true })
        }
      }
      const retainedRoots = locked
        ? [...effective()]
            .filter(([name, { spec }]) => name !== baseName && pinMatches(locked, name, spec, false, true))
            .map(([name]) => `node_modules/${name}`)
        : []
      const retained = lockedClosure(locked?.packages ?? {}, retainedRoots)
      const stageArchive = async (spec: string) => {
        try {
          if (!seedDirectory)
            throw contentError(this.#options.offline ? 'INSTALL_SOURCE_OFFLINE' : 'ENVIRONMENT_SOURCE_MISSING')
          const relativeFile = spec.slice(5)
          const sourceFile = join(await realpath(seedDirectory), relativeFile)
          if ((await realpath(sourceFile)) !== sourceFile) throw contentError('MATERIAL_PATH_ESCAPE')
          await writeFile(join(directory!, relativeFile), await readFile(sourceFile))
        } catch (error) {
          if (this.#options.offline && errorCode(error) === 'ENOENT') throw contentError('INSTALL_SOURCE_OFFLINE')
          throw error
        }
      }
      const hasGit =
        [...effective()].some(
          ([name, { spec, optional }]) =>
            parseDependencySpec(spec)?.type === 'git' && (!optional || locked?.packages[`node_modules/${name}`]),
        ) || [...retained.keys()].some(location => parseLockedGit(locked?.packages[location]?.resolved))
      const selected = input.dependencyUpdate && 'versions' in input.dependencyUpdate && input.dependencyUpdate.versions
      const updatingBaseOnly = selected && Object.keys(selected).length === 1 && Object.hasOwn(selected, baseName)
      const reuseGit = hasGit && (this.#options.offline || (updatingBaseOnly && locked && pinsMatch(locked, true)))
      if (!reuseGit) {
        for (const location of retained.keys()) {
          const pin = locked.packages[location]?.resolved
          if (typeof pin === 'string' && candidateSpec.test(pin)) localSpecs.add(pin)
        }
        for (const spec of localSpecs) await stageArchive(spec)
      }

      if (reuseGit) {
        if (!seedDirectory || !locked) throw contentError('INSTALL_SOURCE_OFFLINE')
        if (updatingBaseOnly) retained.delete(`node_modules/${baseName}`)
        const limits = { signal, maxBytes: this.#options.maxBytes, maxFiles: this.#options.maxFiles }
        const seedMaterials = await materialFiles(seedDirectory, { ...limits, subtree: 'node_modules' })
        const installedFiles = new Map(seedMaterials.map(file => [file.path, file.bytes]))
        const localArchives = await validateInstalledClosure(locked.packages, retained, async path =>
          path.startsWith('node_modules/')
            ? installedFiles.get(path)
            : (await materialFiles(seedDirectory, { ...limits, subtree: path })).find(file => file.path === path)
                ?.bytes,
        )
        const captured: Awaited<ReturnType<typeof materialFiles>> = []
        for (const location of Object.keys(locked.packages))
          if (location && !retained.has(location)) delete locked.packages[location]
        for (const file of seedMaterials) if (retained.has(packageLocation(file.path))) captured.push(file)
        captured.push(...[...localArchives].map(([path, bytes]) => ({ path, bytes })))
        const additions = [...effective()].filter(
          ([name, { spec }]) =>
            name !== baseName && !retained.has(`node_modules/${name}`) && parseDependencySpec(spec)?.type !== 'git',
        )
        if (
          [...effective()].some(
            ([name, { spec, optional }]) =>
              !optional && parseDependencySpec(spec)?.type === 'git' && !retained.has(`node_modules/${name}`),
          )
        )
          throw contentError('INSTALL_SOURCE_OFFLINE')
        if (additions.length) {
          const local = await mkdtemp(join(directory, 'local-'))
          await mkdir(join(local, 'candidates'))
          for (const [, { spec }] of additions) {
            if (!spec.startsWith('file:')) continue
            if (localSpecs.has(spec)) await stageArchive(spec)
            const path = spec.slice(5)
            await writeFile(join(local, path), await readFile(join(directory, path)))
          }
          await writeFile(
            join(local, 'package.json'),
            JSON.stringify({
              name: 'arcadia-local-sources',
              version: '1.0.0',
              private: true,
              dependencies: Object.fromEntries(
                additions.filter(([, item]) => !item.optional).map(([name, item]) => [name, item.spec]),
              ),
              optionalDependencies: Object.fromEntries(
                additions.filter(([, item]) => item.optional).map(([name, item]) => [name, item.spec]),
              ),
            }),
          )
          await this.#npm(
            [
              'install',
              '--offline',
              '--ignore-scripts',
              '--omit=dev',
              '--no-audit',
              '--no-fund',
              '--registry',
              this.#options.registry,
            ],
            local,
            signal,
          )
          const localLock = JSON.parse(await readFile(join(local, 'package-lock.json'), 'utf8'))
          checkLock(localLock, true)
          const localFiles = await materialFiles(local, limits)
          const installed = new Set(localFiles.map(file => file.path))
          for (const [location, entry] of Object.entries(localLock.packages)) {
            if (!location || !installed.has(location + '/package.json')) continue
            const previous = locked.packages[location]
            if (
              previous &&
              (!isRecord(entry) ||
                previous.version !== entry.version ||
                previous.resolved !== entry.resolved ||
                previous.integrity !== entry.integrity)
            )
              throw contentError('ENVIRONMENT_DEPENDENCY_CONFLICT')
            locked.packages[location] ??= entry
          }
          const existing = new Map(captured.map(file => [file.path, file.bytes]))
          for (const file of localFiles) {
            if (!packageLocation(file.path) && !file.path.startsWith('candidates/')) continue
            const previous = existing.get(file.path)
            if (previous && !previous.equals(file.bytes)) throw contentError('ENVIRONMENT_DEPENDENCY_CONFLICT')
            if (!previous) captured.push(file)
          }
        }
        if (includesBase) {
          // Use the canonical host tree and lock identity for the bundled package.
          await withShippedEnvironmentProject(baseRoot!, async staged => {
            const location = `node_modules/${baseName}`
            const previous = locked.packages[location]
            if (previous && previous.version !== baseVersion) throw contentError('ENVIRONMENT_DEPENDENCY_CONFLICT')
            for (let i = captured.length - 1; i >= 0; i--)
              if (captured[i].path.startsWith(location + '/')) captured.splice(i, 1)
            captured.push(...(await materialFiles(staged, { ...limits, subtree: location })))
            locked.packages[location] = { name: baseName, version: baseVersion }
            dependencies[baseName] = baseVersion
          })
        }
        const { arcadiaManagedSources: _provenance, ...rootLock } = manifest
        locked.packages[''] = rootLock
        if (!pinsMatch(locked, true)) throw contentError('INSTALL_DEPENDENCY_SOURCE_MISMATCH')
        locked.name = manifest.name
        locked.version = manifest.version
        const assembled = await mkdtemp(join(directory, 'offline-'))
        await writeMaterials(
          assembled,
          [
            ...captured,
            { path: 'package.json', bytes: Buffer.from(JSON.stringify(manifest)) },
            { path: 'package-lock.json', bytes: Buffer.from(JSON.stringify(locked)) },
          ],
          limits,
        )
        await inspectNpmProject(assembled)
        signal.throwIfAborted()
        await input.onProgress?.({ stage: 'preparing' })
        return await consume(assembled, signal, document)
      }
      if (
        locked &&
        pinsMatch(locked, true) &&
        (!this.#options.offline ||
          !Object.entries(locked.packages).some(
            ([location, entry]) => !retained.has(location) && isRecord(entry) && parseLockedGit(entry.resolved),
          ))
      ) {
        // A captured installation is sufficient for rule edits and reuse after the source/cache is gone.
        if (
          localSpecs.size &&
          !document.sources.length &&
          isDeepStrictEqual(savedManifest.dependencies, dependencies)
        ) {
          if (isDeepStrictEqual(locked.packages['']?.dependencies, dependencies)) {
            const inspection = await inspectNpmProject(input.projectDirectory!).catch(() => undefined)
            signal.throwIfAborted()
            if (inspection) {
              await verifyRegistryPins(locked)
              const captured = await mkdtemp(join(directory, 'captured-'))
              const limits = { signal, maxBytes: this.#options.maxBytes, maxFiles: this.#options.maxFiles }
              await writeMaterials(captured, await materialFiles(input.projectDirectory!, limits), limits)
              return await consume(captured, signal, document)
            }
          }
        }
      }
      if (locked) {
        // Leave compatible pins available to npm when it resolves added or changed declarations.
        const incompatible = [...effective()]
          .filter(([name, { spec }]) => name !== baseName && !pinMatches(locked, name, spec, false, true))
          .map(([name]) => `node_modules/${name}`)
        const available = Object.fromEntries(
          Object.entries(locked.packages).filter(
            ([location]) => !incompatible.some(root => location === root || location.startsWith(root + '/')),
          ),
        ) as Parameters<typeof lockedClosure>[0]
        const kept = lockedClosure(available, retainedRoots)
        const packages = Object.fromEntries(
          Object.entries(available).filter(([location]) => !location || kept.has(location)),
        )
        await writeFile(join(directory, 'package-lock.json'), JSON.stringify({ ...locked, packages }))
      }
      await writeFile(join(directory, 'package.json'), JSON.stringify(manifest, null, 2) + '\n', { mode: 0o600 })
      await this.#npm(
        [
          'install',
          '--package-lock-only',
          '--ignore-scripts',
          '--omit=dev',
          '--package-lock=true',
          '--no-audit',
          '--no-fund',
          '--registry',
          this.#options.registry,
          ...(this.#options.offline ? ['--offline'] : []),
        ],
        directory,
        signal,
      )
      const nextLock = JSON.parse(await readFile(join(directory, 'package-lock.json'), 'utf8'))
      checkLock(nextLock, true)
      if (!pinsMatch(nextLock)) throw contentError('INSTALL_DEPENDENCY_SOURCE_MISMATCH')
      await verifyRegistryPins(nextLock)
      const resolvedArchives = new Set(
        Object.values(nextLock.packages).flatMap(entry => (isRecord(entry) ? [entry.resolved] : [])),
      )
      for (const file of await readdir(join(directory, 'candidates')))
        if (!resolvedArchives.has('file:candidates/' + file)) await rm(join(directory, 'candidates', file))

      await input.onProgress?.({ stage: 'installing' })
      // Shipped environments are staged directly, so npm has not cached their pinned tarballs.
      if (this.#options.offline) {
        const archives = await readShippedArchives(nextLock.packages)
        if (archives.length) {
          const cacheInputs = await mkdtemp(join(directory, 'shipped-'))
          const files = archives.map((_, i) => join(cacheInputs, i + '.tgz'))
          try {
            for (const [i, bytes] of archives.entries()) await writeFile(files[i]!, bytes)
            await this.#npm(['cache', 'add', ...files, '--offline', '--ignore-scripts'], directory, signal)
          } finally {
            await rm(cacheInputs, { recursive: true, force: true })
          }
        }
      }
      await this.#npm(
        [
          'ci',
          '--ignore-scripts',
          '--omit=dev',
          '--no-audit',
          '--no-fund',
          '--registry',
          this.#options.registry,
          ...(this.#options.offline ? ['--offline'] : []),
        ],
        directory,
        signal,
      )
      await mkdir(join(directory, 'node_modules'), { recursive: true })
      // Standard package/lock validation and bounded material capture before static preparation.
      await input.onProgress?.({ stage: 'verifying' })
      await inspectNpmProject(directory)
      await materialFiles(directory, { signal, maxBytes: this.#options.maxBytes, maxFiles: this.#options.maxFiles })
      signal.throwIfAborted()
      await input.onProgress?.({ stage: 'preparing' })
      return await consume(directory, signal, document)
    } catch (error) {
      if (isRecord(error) && (error.name === 'AbortError' || error.name === 'TimeoutError')) throw error
      const diagnostics = isRecord(error) && Array.isArray(error.diagnostics) ? error.diagnostics : []
      const firstDiagnostic = isRecord(diagnostics[0]) ? diagnostics[0] : undefined
      const code = isRecord(error) ? (error.code ?? firstDiagnostic?.code) : undefined
      if (typeof code === 'string' && /^[A-Z][A-Z0-9_]{2,79}$/.test(code)) throw contentError(code)
      throw contentError('ENVIRONMENT_INSTALL_FAILED')
    } finally {
      try {
        if (directory) await rm(directory, { recursive: true, force: true })
      } finally {
        this.#active--
      }
    }
  }
  async close(): Promise<void> {
    this.#controller.abort(contentError('INSTALLER_CLOSED'))
    await Promise.allSettled([...this.#pending])
  }
}

// Strip npm dependencies from the base archive used by the desktop offline installer.
export async function withOfficialUpdateArchive<T>(
  candidate: PackageUpdate,
  npmCli: string | undefined,
  signal: AbortSignal,
  use: (file: string, environmentPackages: string) => Promise<T>,
) {
  return withOfficialUpdateDirectory(candidate, signal, (directory, environmentPackages) =>
    withShippedCatalogArchive(directory, npmCli, file => use(file, environmentPackages)),
  )
}
