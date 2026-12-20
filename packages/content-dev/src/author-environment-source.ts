import {
  optionalSkinDependencies,
  SkinDependenciesSchema,
  presentationResourceDefinition,
  type SkinRelease,
} from '@arcadia-eternity/schema'
import { validateSkinRelease, readStandaloneSkin } from './skin-project.ts'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import { lstat, mkdir, mkdtemp, open, readdir, rm, writeFile } from 'node:fs/promises'
import { runGitProcessTree } from './git-process-tree.ts'
import loader from '@arcadia-eternity/pack-loader/package.json' with { type: 'json' }
import { dirname, isAbsolute, join } from 'node:path'
import { tmpdir } from 'node:os'
import { Readable } from 'node:stream'
import { isDeepStrictEqual, promisify } from 'node:util'
import { parseTagVersions } from '@arcadia-eternity/pack-loader/node'
import { satisfies, valid, validRange } from 'semver'
import YAML from 'yaml'
import { environmentManifestDocument } from './debug-environments.ts'
import { assertEnvironmentRequirements, validateEnvironmentRuleDeclaration } from './environment-rules.ts'
import { matchesArchiveIntegrity, tarFiles } from './managed-sources.ts'
import { teamDocument } from './project-teams.ts'
import { isRecord } from './types.ts'
import { contentError } from './workspace-materials.ts'
import { gitMirrorArguments, normalizeGitHubGitMirror } from './git-mirror.ts'
import { isDependencySpec, isPinnedSource, satisfiesSpec } from './dependency-specs.ts'
import {
  parseDependencySpec,
  parseExactPackageSpec,
  parseLockedGit,
  parseNamedGitCommitSpec,
} from '@arcadia-eternity/pack-loader/workshop'

/** A commit may supply its version through the captured manifest. All other sources require an exact version. */
export type AuthorEnvironmentSource =
  | { kind: 'npm'; name: string; version: string; spec?: string }
  | { kind: 'npm'; name: string; version?: undefined; spec: string }
  | { kind: 'archive'; file: string }
type AcquireOptions = {
  /** Upper bound for the scratch Git repository, capped at the recipe archive limit. */
  maxGitBytes?: number
  /** Omit for editable sources, true for local play, false for battle-only consumers. */
  captureSkins?: boolean
  verifySkin?: (name: string, version: string) => void | Promise<void>
  offline?: boolean
  cache?: string
  signal?: AbortSignal
  /** @deprecated The installed loader determines the content engine version. */
  clientVersion?: string
  /** HTTPS npm registry for npm sources; defaults to the public registry. */
  registry?: string
  githubGitMirror?: string
}
const npmName = /^(?:@[a-z0-9_.-]+\/)?[a-z0-9][a-z0-9_.-]*$/
const candidate = /^file:candidates\/[a-zA-Z0-9_.-]+\.tgz$/
const maxBytes = 256 * 1024 * 1024
const exec = promisify(execFile)

const isPackageName = (name: unknown): name is string =>
  typeof name === 'string' && name.length <= 214 && npmName.test(name)

function exactPackage(name: unknown, version: unknown) {
  if (
    !isPackageName(name) ||
    typeof version !== 'string' ||
    !/^\d/.test(version) ||
    version.trim() !== version ||
    !valid(version)
  )
    throw contentError('ENVIRONMENT_PACKAGE_ID_INVALID', '环境包需要 npm 包名与完整版本号')
  return { kind: 'npm' as const, name, version }
}

/** An exact npm version, Git release tag, or full Git commit. */
export function parseAuthorEnvironmentNpmSpec(spec: string) {
  const parsed = parseExactPackageSpec(spec)
  if (parsed) {
    const source = exactPackage(parsed.name, parsed.version)
    return parsed.source ? { ...source, spec: parsed.source } : source
  }
  const pinned = parseNamedGitCommitSpec(spec)
  if (pinned) return { kind: 'npm' as const, name: pinned.name, spec: pinned.source }
  throw contentError('ENVIRONMENT_PACKAGE_ID_INVALID', '请指定带完整版本的环境包')
}

export function parseAuthorEnvironmentSource(value: unknown): AuthorEnvironmentSource {
  if (isRecord(value)) {
    if (value.kind === 'npm') {
      const parsed = parseDependencySpec(value.spec)
      if (parsed?.type === 'git' && parsed.commit && value.version === undefined && isPackageName(value.name))
        return { kind: 'npm', name: value.name, spec: value.spec as string }
      const source = exactPackage(value.name, value.version)
      if (value.spec === undefined) return source
      const exact =
        parsed?.type === 'git'
          ? !!parsed.commit || parsed.range === source.version
          : parsed?.type === 'range'
            ? parsed.range === source.version
            : parsed?.type === 'tarball'
      if (!exact) throw contentError('ENVIRONMENT_PACKAGE_SOURCE_INVALID', '环境包来源需要明确版本')
      return { ...source, spec: value.spec as string }
    }
    if (
      value.kind === 'archive' &&
      typeof value.file === 'string' &&
      value.file.length > 0 &&
      /\.tgz$/i.test(value.file)
    )
      return { kind: 'archive', file: value.file }
  }
  throw contentError('ENVIRONMENT_PACKAGE_SOURCE_INVALID', '请选择 npm 环境包及完整版本，或环境包 .tgz 文件')
}

async function readArchive(stream: AsyncIterable<Buffer>, signal: AbortSignal) {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of stream) {
    signal.throwIfAborted()
    size += chunk.length
    if (size > maxBytes) throw contentError('SOURCE_LIMIT')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks, size)
}

async function gitArchive(
  url: string,
  source: Extract<NonNullable<ReturnType<typeof parseDependencySpec>>, { type: 'git' }>,
  version: string | undefined,
  signal: AbortSignal,
  budget: number,
  githubGitMirror?: string,
) {
  const mirrorArguments = gitMirrorArguments(githubGitMirror)
  signal.throwIfAborted()
  const directory = await mkdtemp(join(tmpdir(), 'arcadia-environment-git-'))
  const nullFile = process.platform === 'win32' ? 'NUL' : '/dev/null'
  const env = {
    ...Object.fromEntries(
      Object.entries(process.env).filter(([key]) =>
        /^(path|systemroot|windir|tmp|temp|tmpdir|https?_proxy|all_proxy|no_proxy|git_ssl_cainfo|git_ssl_capath|ssl_cert_file|ssl_cert_dir)$/i.test(
          key,
        ),
      ),
    ),
    GIT_ALLOW_PROTOCOL: 'https',
    GIT_TERMINAL_PROMPT: '0',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: nullFile,
    GIT_CEILING_DIRECTORIES: dirname(directory),
  }
  const git = (args: string[], maxBuffer = 8 * 1024 * 1024, network?: 'resolve' | 'fetch') => {
    const command = [
      '--no-replace-objects',
      '-c',
      `core.hooksPath=${nullFile}`,
      '-c',
      'submodule.recurse=false',
      '-c',
      'credential.helper=',
      '-c',
      'http.followRedirects=false',
      ...mirrorArguments,
      ...args,
    ]
    if (!network)
      return exec('git', command, { cwd: directory, env, signal, encoding: 'buffer', maxBuffer, windowsHide: true })
    const check = async () => {
      let remaining = budget
      async function visit(path: string) {
        try {
          const stat = await lstat(path)
          remaining -= stat.size
          if (remaining < 0) throw contentError('SOURCE_LIMIT')
          if (stat.isDirectory()) for (const name of await readdir(path)) await visit(join(path, name))
        } catch (error) {
          // Git renames its temporary pack and index while the scan is running.
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
        }
      }
      await visit(directory)
    }
    return runGitProcessTree(command, {
      cwd: directory,
      env,
      signal,
      maxBuffer,
      check: network === 'fetch' ? check : undefined,
    })
  }
  try {
    const commit =
      source.commit ??
      parseTagVersions((await git(['ls-remote', '--tags', '--', url], undefined, 'resolve')).stdout.toString()).find(
        tag => tag.version === version,
      )?.commit
    if (!commit) throw contentError('WORKSHOP_RELEASE_MISSING')
    await git(['init', '--bare', '--template='])
    // Keep incoming data in a pack so disk accounting sees it as it arrives.
    await git(
      ['-c', 'fetch.unpackLimit=1', 'fetch', '--depth=1', '--no-tags', '--no-recurse-submodules', '--', url, commit],
      undefined,
      'fetch',
    )
    if ((await git(['rev-parse', 'FETCH_HEAD^{commit}'])).stdout.toString().trim() !== commit)
      throw contentError('WORKSHOP_SOURCE_MISMATCH')
    // A release must not be able to omit or modify its tracked locks through .gitattributes.
    await mkdir(join(directory, 'info'), { recursive: true })
    await writeFile(
      join(directory, 'info', 'attributes'),
      '/package-lock.json -export-ignore -export-subst\n/npm-shrinkwrap.json -export-ignore -export-subst\n',
    )
    return (await git(['archive', '--format=tar.gz', '--prefix=package/', commit], maxBytes)).stdout
  } catch (error) {
    signal.throwIfAborted()
    if ((error as NodeJS.ErrnoException).code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER')
      throw contentError('SOURCE_LIMIT')
    throw error
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

async function archiveBytes(source: AuthorEnvironmentSource, options: AcquireOptions, signal: AbortSignal) {
  if (source.kind === 'archive') {
    if (!isAbsolute(source.file)) throw contentError('SOURCE_PATH_INVALID')
    const file = await open(source.file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    try {
      const info = await file.stat()
      if (!info.isFile() || info.size > maxBytes) throw contentError('SOURCE_ARCHIVE_INVALID')
      return await readArchive(file.createReadStream({ autoClose: false, signal }), signal)
    } finally {
      await file.close()
    }
  }
  const parsed = parseDependencySpec(source.spec)
  const offline = options.offline ?? process.env.npm_config_offline === 'true'
  if (parsed?.type === 'git') {
    if (offline) throw contentError('WORKSHOP_OFFLINE')
    const declaration = source.spec!
    const url = declaration.startsWith('git+https://')
      ? new URL(declaration.slice(4, declaration.indexOf('#'))).href
      : parsed.repository + '.git'
    const budget = options.maxGitBytes ?? maxBytes
    if (!Number.isSafeInteger(budget) || budget < 1 || budget > maxBytes) throw contentError('INSTALL_LIMIT_INVALID')
    return gitArchive(url, parsed, source.version, signal, budget, normalizeGitHubGitMirror(options.githubGitMirror))
  }
  const { tarball } = (await import('pacote')).default
  const cache = options.cache ?? process.env.npm_config_cache
  if (options.registry !== undefined) {
    const url = URL.parse(options.registry)
    if (!url || url.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
      throw contentError('INSTALL_DEPENDENCY_SOURCE_FORBIDDEN')
  }
  const spec = source.spec ? source.name + '@' + source.spec : source.name + '@' + source.version
  return tarball.stream(spec, stream => readArchive(stream, signal), {
    allowGit: 'none',
    allowRemote: 'all',
    ignoreScripts: true,
    ...(cache && { cache: join(cache, '_cacache') }),
    ...(options.registry && { registry: options.registry }),
    offline,
    preferOffline: true,
    retry: { retries: 0 },
    signal,
  })
}

function archiveLock(
  bytes: Buffer,
  packages: Record<string, string>,
  files: Map<string, Buffer>,
  retained: Map<string, Buffer>,
) {
  const lock: unknown = JSON.parse(bytes.toString())
  if (
    !isRecord(lock) ||
    ![2, 3].includes(Number(lock.lockfileVersion)) ||
    !isRecord(lock.packages) ||
    !isRecord(lock.packages['']) ||
    !isDeepStrictEqual(lock.packages[''].dependencies ?? {}, packages)
  )
    throw contentError('INSTALL_LOCK_INVALID')
  for (const [name, spec] of Object.entries(packages)) {
    const pin = lock.packages['node_modules/' + name]
    if (
      !isRecord(pin) ||
      typeof pin.version !== 'string' ||
      (candidate.test(spec) ? pin.resolved !== spec : !satisfiesSpec(pin.version, spec, pin.resolved as string))
    )
      throw contentError('INSTALL_LOCK_INVALID')
  }
  for (const [location, entry] of Object.entries(lock.packages)) {
    if (!location) continue
    if (
      !/^(?:node_modules\/(?:@[a-z0-9_.-]+\/)?[a-z0-9][a-z0-9_.-]*\/)*node_modules\/(?:@[a-z0-9_.-]+\/)?[a-z0-9][a-z0-9_.-]*$/.test(
        location,
      ) ||
      !isRecord(entry) ||
      entry.link ||
      typeof entry.resolved !== 'string' ||
      (typeof entry.integrity !== 'string' && !parseLockedGit(entry.resolved))
    )
      throw contentError('INSTALL_LOCK_INVALID')
    if (candidate.test(entry.resolved)) {
      const bytes = retainCandidate(entry.resolved, files, retained)
      if (typeof entry.integrity !== 'string' || !matchesArchiveIntegrity(bytes, entry.integrity))
        throw contentError('SOURCE_INTEGRITY_MISMATCH')
    } else if (!isPinnedSource(entry)) throw contentError('INSTALL_LOCK_INVALID')
  }
}

function retainCandidate(spec: string, files: Map<string, Buffer>, retained: Map<string, Buffer>) {
  const path = spec.slice(5)
  const bytes = files.get('package/' + path)
  if (!bytes) throw contentError('ENVIRONMENT_SOURCE_MISSING', '环境包缺少依赖归档 ' + path)
  retained.set(path, bytes)
  return bytes
}

function retainSkinFiles(pack: SkinRelease, files: Map<string, Buffer>, retained: Map<string, Buffer>, prefix: string) {
  retained.set(prefix + 'skins.json', files.get('package/skins.json')!)
  for (const row of pack.resources) {
    if (row.kind === 'file') retained.set(prefix + row.source, files.get('package/' + row.source)!)
  }
}

/** Capture the exact archive once. Only data fields and portable project inputs reach the new directory. */
export async function acquireAuthorEnvironment(
  source: AuthorEnvironmentSource,
  destination: string,
  options: AcquireOptions = {},
) {
  source = parseAuthorEnvironmentSource(source)
  if (!isAbsolute(destination)) throw contentError('SOURCE_PATH_INVALID')
  const signal = AbortSignal.any([AbortSignal.timeout(120_000), ...(options.signal ? [options.signal] : [])])
  signal.throwIfAborted()
  const bytes = await archiveBytes(source, options, signal)
  if (bytes.length < 2 || bytes.readUInt16LE(0) !== 0x8b1f) throw contentError('SOURCE_ARCHIVE_INVALID')
  const entries = await tarFiles(Readable.from([bytes]), {
    signal,
    timeoutMs: 120_000,
    maxFiles: 50000,
    maxBytes,
    rejectPrivateFiles: true,
  })
  if (entries.some(entry => !entry.name.startsWith('package/'))) throw contentError('ENVIRONMENT_PACKAGE_INVALID')
  const files = new Map(entries.map(entry => [entry.name, entry.bytes] as const))
  const raw = files.get('package/package.json')
  if (!raw || raw.length > 1024 * 1024) throw contentError('ENVIRONMENT_PACKAGE_INVALID')
  const manifest: unknown = JSON.parse(raw.toString())
  if (!isRecord(manifest) || manifest.arcadia || !isRecord(manifest.arcadiaEnvironment))
    throw contentError('ENVIRONMENT_PACKAGE_REQUIRED', '请选择带有 arcadiaEnvironment 声明的环境包')
  const { name, version } = exactPackage(manifest.name, manifest.version)
  if (source.kind === 'npm' && (name !== source.name || (source.version !== undefined && version !== source.version)))
    throw contentError('SOURCE_PACKAGE_IDENTITY_MISMATCH')
  const document = environmentManifestDocument(manifest)
  if (document.sources.length) throw contentError('ENVIRONMENT_SOURCE_NOT_PORTABLE', '请将本机来源打包为可安装的依赖')
  assertEnvironmentRequirements(document.requires)
  validateEnvironmentRuleDeclaration(document.rules)
  const { packages: dependencies, ...arcadiaEnvironment } = document
  const range = isRecord(manifest.engines) ? manifest.engines.arcadia : undefined
  if (
    range !== undefined &&
    (typeof range !== 'string' || !validRange(range) || !satisfies(loader.arcadiaEngineVersion, range))
  )
    throw contentError('ARCADIA_VERSION_INCOMPATIBLE')
  const retained = new Map<string, Buffer>()
  for (const [dep, spec] of Object.entries(dependencies)) {
    if (candidate.test(spec)) retainCandidate(spec, files, retained)
    else if (!isDependencySpec(spec)) throw contentError('INSTALL_VERSION_INVALID', '无效的依赖声明 ' + dep)
  }
  const lock = files.get('package/npm-shrinkwrap.json') ?? files.get('package/package-lock.json')
  if (lock) {
    if (lock.length > 16 * 1024 * 1024) throw contentError('SOURCE_LIMIT')
    archiveLock(lock, dependencies, files, retained)
    retained.set('package-lock.json', lock)
  }
  for (const [key, data] of files) {
    if (/^package\/LICENSE(?:\.(?:md|txt))?$/i.test(key)) retained.set(key.slice('package/'.length), data)
    if (!/^package\/debug\/teams\/[^/]+\.yaml$/.test(key)) continue
    if (data.length > 1024 * 1024) throw contentError('SOURCE_LIMIT')
    const team = teamDocument(YAML.parse(data.toString()))
    const path = 'debug/teams/' + team.id + '.yaml'
    if (key !== 'package/' + path) throw contentError('TEAM_INVALID')
    retained.set(path, data)
  }
  const skinDependencies =
    options.captureSkins === undefined
      ? SkinDependenciesSchema.parse(manifest.arcadiaSkinDependencies ?? {})
      : options.captureSkins
        ? optionalSkinDependencies(manifest.arcadiaSkinDependencies)
        : {}
  if (options.captureSkins !== false && manifest.arcadiaSkins !== undefined) {
    const pack = await validateSkinRelease(files, manifest).catch(error => {
      if (!options.captureSkins) throw error
      return undefined
    })
    if (pack && options.captureSkins) retainSkinFiles(pack, files, retained, 'skins/0/')
    else if (pack) {
      retainSkinFiles(pack, files, retained, '')
      const resources = pack.resources.map(presentationResourceDefinition)
      retained.set('data/skins/main.yaml', Buffer.from(YAML.stringify(pack.skins)))
      retained.set('data/resources/skins.yaml', Buffer.from(YAML.stringify(resources)))
    }
  }
  let remaining = maxBytes - [...retained.values()].reduce((size, row) => size + row.length, 0)
  let index = 0
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(15000)])
  for (const [skinName, spec] of Object.entries(skinDependencies)) {
    const local = spec.startsWith('file:')
    if (!options.captureSkins) {
      if (local) retainCandidate(spec, files, retained)
      continue
    }
    try {
      deadline.throwIfAborted()
      if (!local) await options.verifySkin?.(skinName, spec)
      const bytes = local
        ? files.get('package/' + spec.slice(5))
        : await archiveBytes(exactPackage(skinName, spec), options, deadline)
      if (!bytes) continue
      const skin = await readStandaloneSkin(bytes, skinName, deadline, local ? undefined : spec)
      if (local) await options.verifySkin?.(skinName, skin.pack.version)
      const size = skin.pack.resources.reduce(
        (n, row) => n + (row.kind === 'file' ? row.bytes : 0),
        skin.files.get('package/skins.json')!.length,
      )
      if (size > remaining) continue
      remaining -= size
      retainSkinFiles(skin.pack, skin.files, retained, 'skins/' + ++index + '/')
    } catch {
      options.signal?.throwIfAborted()
      // Optional cosmetics cannot block the rules installation.
    }
  }
  const recipe = {
    name,
    version,
    private: true,
    ...(typeof manifest.license === 'string' && { license: manifest.license }),
    ...(typeof manifest.description === 'string' && { description: manifest.description }),
    ...(range !== undefined && { engines: { arcadia: range } }),
    dependencies,
    ...(options.captureSkins === undefined && manifest.arcadiaSkins === 'skins.json' && { arcadiaSkins: 'skins.json' }),
    ...(!options.captureSkins && Object.keys(skinDependencies).length && { arcadiaSkinDependencies: skinDependencies }),
    arcadiaEnvironment,
  }
  retained.set('package.json', Buffer.from(JSON.stringify(recipe, null, 2) + '\n'))
  await mkdir(destination, { mode: 0o700 })
  try {
    for (const [path, data] of retained) {
      signal.throwIfAborted()
      await mkdir(dirname(join(destination, path)), { recursive: true })
      await writeFile(join(destination, path), data, { flag: 'wx', mode: 0o600 })
    }
    return {
      directory: destination,
      name,
      version,
      document,
      integrity: 'sha512-' + createHash('sha512').update(bytes).digest('base64'),
    }
  } catch (error) {
    await rm(destination, { recursive: true, force: true })
    throw error
  }
}
