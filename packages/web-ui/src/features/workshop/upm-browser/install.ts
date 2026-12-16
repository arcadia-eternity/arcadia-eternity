import { valid } from 'semver'
import { packageLocation } from '@arcadia-eternity/content-sdk/environment-transfer'
import type { ReportProgress } from '../../content/installProgress'
import { readWebBase, usesWebInstallation } from '@/services/webInstallation'
import type { RootManifest } from 'upm/resolver'
import {
  matchesWorkshopSource,
  parseDependencySpec,
  parseLockedGit,
  verifyWorkshopGraph,
  resolveWorkshopTarget,
  workshopDependencySpec,
  satisfiesSpec,
  type WorkshopGraphPackage,
  type WorkshopInstallTarget,
  type WorkshopView,
} from '@arcadia-eternity/pack-loader/workshop'
import {
  baseLocation,
  baseName,
  candidateArchive,
  dependencyFields,
  hostArchive,
  type BrowserInstallation,
  type BrowserPackageTarget,
} from './npmLock'
import { fetchRegistryRecipe } from '../browserRecipe'
import { archiveIntegrity } from '../packageArchive'
import { fetchGitFiles, githubRelease, packPackageFiles } from './github'
import {
  archiveLimit,
  checkBase,
  dependencyEntries,
  packageManifest,
  packageReader,
  readNpmLock,
  replayNpmLock,
  sameDependencies,
} from './npmLock'
import { projectNpmLock } from './projectNpmLock'
import type { UpmInput, UpmResult } from './worker'
import { browserWorkshopLockRegistry, readPackageSources } from '@/services/packageSources'

const text = new TextDecoder('utf-8', { fatal: true })

export async function installWorkshopPackages(
  view: WorkshopView,
  target: BrowserPackageTarget,
  baseVersion: string,
  additions: BrowserPackageTarget[],
  previousLock?: string,
  roomAcquisition = false,
  roomPins: ReadonlyMap<string, string> = new Map(),
  freshInstall = false,
  options: {
    report?: ReportProgress
    pins?: Record<string, string>
    changeBase?: boolean
    isRetained?: (row: WorkshopGraphPackage) => boolean
    retainedFiles?: Map<string, Uint8Array>
  } = {},
): Promise<BrowserInstallation> {
  if (!window.isSecureContext) throw new Error('网页工坊安装需要 HTTPS 或 localhost。')
  const signal = AbortSignal.timeout(180_000)
  const targets = [target, ...additions]
  const { report } = options
  report?.({ stage: 'acquiring', name: target.project.name })
  const recipe =
    target.project.kind === 'environment'
      ? await fetchRecipe(target, roomPins.get(target.project.name), signal)
      : undefined
  const release = recipe && packageManifest(recipe.files.get('package.json'))
  if (
    release &&
    (release.name !== target.project.name ||
      release.version !== target.version ||
      !release.arcadiaEnvironment ||
      release.arcadia ||
      release.arcadiaEnvironment.sources?.length)
  )
    throw new Error('环境包身份与工坊声明不符')
  const lockedBase = dependencyFields.map(field => release?.[field]?.[baseName]).find(spec => spec && valid(spec))
  const explicitBase = targets.find(item => item.project.name === baseName)
  const selectedBaseVersion = explicitBase?.version ?? (usesWebInstallation && lockedBase ? lockedBase : baseVersion)
  if (selectedBaseVersion !== baseVersion) {
    const project = resolveWorkshopTarget(view, baseName, selectedBaseVersion).project
    if (!usesWebInstallation || view.registry !== 'official' || !project.official || project.source.type !== 'npm')
      throw new Error('工坊环境需要其他版本的基础包')
  }
  baseVersion = selectedBaseVersion
  for (const item of targets) {
    if (
      item.project.name === baseName &&
      (item.project.kind !== 'package' || item.project.source.type !== 'npm' || item.version !== baseVersion)
    )
      throw new Error('工坊版本或来源与已安装的基础包不符')
  }
  if (release) checkBase(release, baseVersion)
  const root: RootManifest = {
    dependencies: Object.assign(Object.create(null), release?.dependencies),
    optionalDependencies: Object.assign(Object.create(null), release?.optionalDependencies),
    peerDependencies: Object.assign(Object.create(null), release?.peerDependencies),
    peerDependenciesMeta: release?.peerDependenciesMeta,
  }
  if (release) dependencyEntries(release)
  const recipeLock = recipe?.files.get('npm-shrinkwrap.json') ?? recipe?.files.get('package-lock.json')
  const published = !freshInstall && recipeLock ? readNpmLock(text.decode(recipeLock)) : undefined
  if (published && !sameDependencies(root, published.packages[''])) throw new Error('环境依赖与 npm 锁文件不一致')
  for (const item of release ? additions : targets) {
    if (item.project.name === baseName) continue
    const name = item.project.name
    delete root.optionalDependencies![name]
    delete root.peerDependencies![name]
    root.dependencies![name] = item.dependencySpec ?? workshopDependencySpec(item.project, item.version)
  }
  for (const field of dependencyFields) delete root[field]?.[baseName]
  root.dependencies![baseName] = hostArchive
  const installedBase = usesWebInstallation ? await readWebBase(baseVersion, signal) : undefined
  const legacyHostArchive = () =>
    packPackageFiles(
      new Map([['package.json', new TextEncoder().encode(JSON.stringify({ name: baseName, version: baseVersion }))]]),
    )
  const hostBytes = installedBase?.archive ?? (await legacyHostArchive())
  const host = { version: baseVersion, integrity: await archiveIntegrity(hostBytes), files: installedBase?.files }
  const saved = !freshInstall && previousLock ? readNpmLock(previousLock) : undefined
  if (saved && saved.packages[baseLocation]?.resolved !== hostArchive) throw new Error('环境锁缺少内置基础包')
  if (saved && options.changeBase)
    saved.packages[baseLocation] = { version: baseVersion, resolved: hostArchive, integrity: host.integrity }
  if (roomAcquisition && saved && !sameDependencies(saved.packages[''], root))
    throw new Error('工坊配方与房间锁文件不匹配')
  const locked = saved || published
  const basePin = locked?.packages[baseLocation]
  if (installedBase && basePin?.resolved === hostArchive && basePin.integrity !== host.integrity) {
    // Older browser receipts pinned an archive containing just the host name and version.
    if (basePin.version !== baseVersion || basePin.integrity !== (await archiveIntegrity(await legacyHostArchive())))
      throw Error('锁定的基础包与已安装归档不符')
  }
  const pins = locked?.packages
  const changed: RootManifest = {
    dependencies: Object.create(null),
    optionalDependencies: Object.create(null),
    // The host provides the base at the top level. UPM must not resolve another release for any dependent;
    // the npm layout and `checkBase` still hold every declared range against the host release.
    overrides: { ...(release?.overrides as Record<string, unknown> | undefined), [baseName]: '-' },
  }
  const recorded = new Map(dependencyEntries(locked ? locked.packages[''] : {}).map(entry => [entry.name, entry]))
  const currentEntries = dependencyEntries(root)
  const changedNames = new Set<string>()
  for (const entry of currentEntries) {
    const prior = recorded.get(entry.name)
    const pin = options.pins?.[entry.name]
    if (entry.name !== baseName && (pin || prior?.spec !== entry.spec || prior.optional !== entry.optional)) {
      changedNames.add(entry.name)
      const field = entry.optional ? 'optionalDependencies' : 'dependencies'
      changed[field]![entry.name] = pin ?? entry.spec
    }
  }

  const provided = new Map<string, Map<string, Uint8Array>>()
  if (saved && options.retainedFiles) {
    for (const [path, bytes] of options.retainedFiles) {
      const location = packageLocation(path)
      const pin = saved.packages[location]
      const name = location.slice('node_modules/'.length)
      if (!pin?.version || !options.isRetained?.({ name, version: pin.version, resolved: pin.resolved })) continue
      const key = pin.resolved + '\n' + (pin.integrity ?? '')
      const group = provided.get(key) ?? new Map<string, Uint8Array>()
      group.set(path.slice(location.length + 1), bytes)
      provided.set(key, group)
    }
  }
  let installation
  if (!changedNames.size) {
    report?.({ stage: 'verifying' })
    installation = await replayNpmLock(
      locked || { lockfileVersion: 3, packages: { '': root } },
      root,
      host,
      recipe?.files,
      signal,
      provided,
      report,
    )
  } else {
    const archives = new Map<string, Uint8Array<ArrayBuffer>>()
    const provenance = new Map<string, string>()
    const gitFiles = new Map<string, Map<string, Uint8Array<ArrayBuffer>>>()
    for (const field of ['dependencies', 'optionalDependencies'] as const) {
      for (const [name, spec] of Object.entries(changed[field]!)) {
        if (candidateArchive.test(spec)) {
          const path = spec.slice(5)
          const bytes = recipe?.files.get(path)
          if (!bytes || bytes.length > archiveLimit) throw new Error('工坊归档缺失或过大：' + path)
          archives.set(path, bytes)
          continue
        }
        const parsed = parseDependencySpec(spec)
        if (parsed?.type !== 'git') continue
        const pin = roomPins.get(name)
        const resolved =
          pin ??
          (parsed.commit
            ? `git+${parsed.repository}.git#${parsed.commit}`
            : await githubRelease(parsed.repository, parsed.range!, signal))
        if (parseLockedGit(resolved)?.repository !== parsed.repository) throw new Error('工坊 Git 来源不匹配：' + name)
        let files = gitFiles.get(resolved)
        if (!files) {
          files = await fetchGitFiles(resolved, signal)
          gitFiles.set(resolved, files)
        }
        const path = `git-${archives.size}.tgz`
        archives.set(path, await packPackageFiles(files))
        provenance.set('file:' + path, resolved)
        changed[field]![name] = 'file:' + path
      }
    }
    // Give UPM the unchanged top-level registry versions for peer settlement. The npm lock
    // remains authoritative for the existing branch and its nested edges.
    for (const [name, entry] of recorded) {
      const pin = pins?.['node_modules/' + name]
      if (
        name === baseName ||
        !pin?.version ||
        changedNames.has(name) ||
        !currentEntries.some(current => current.name === name)
      )
        continue
      if (
        pin.version &&
        matchesWorkshopSource({ name, source: { type: 'npm' } }, pin.resolved, {
          version: pin.version,
          npmRegistry: browserWorkshopLockRegistry(),
        })
      )
        changed[entry.optional ? 'optionalDependencies' : 'dependencies']![name] ??= pin.version
    }
    report?.({ stage: 'resolving' })
    const installed = await runWorker(
      { manifest: changed, archives, npmRegistry: readPackageSources().npmRegistry },
      signal,
      report,
    )
    report?.({ stage: 'verifying' })
    const lock = projectNpmLock(root, locked || undefined, installed, provenance, changedNames)
    for (const row of installed.packages) {
      const resolved = provenance.get(row.resolved) ?? row.resolved
      provided.set(resolved + '\n' + row.integrity, row.files)
    }
    installation = await replayNpmLock(lock, root, host, recipe?.files, signal, provided, report)
    for (const [location, edges] of lock.edges) {
      const actual = installation.packages.get(location)
      if (actual && Object.entries(edges).some(([name, edge]) => actual.dependencies[name] !== edge))
        throw new Error('npm 布局改变了 UPM 锁定的依赖：' + location)
    }
  }

  const { packages, direct, lockfile } = installation
  const rootPackage = packages.get(direct[target.project.name])
  const manifest = release ?? rootPackage?.manifest
  if (!manifest || manifest.name !== target.project.name) throw new Error('工坊项目版本不符')
  const graph: WorkshopGraphPackage[] = [
    {
      name: manifest.name,
      version: manifest.version,
      ...(manifest.name !== baseName && { resolved: recipe?.resolved ?? rootPackage?.resolved }),
    },
    ...[...packages.values()]
      .filter(row => row !== rootPackage)
      .map(({ manifest, resolved }) => ({
        name: manifest.name,
        version: manifest.version,
        ...(manifest.name !== baseName && { resolved }),
      })),
  ]
  const verification = {
    hostProvided: (item: WorkshopGraphPackage) => item.name === baseName || !!options.isRetained?.(item),
    npmRegistry: browserWorkshopLockRegistry(),
  }
  for (const item of targets) {
    if (item === target && release) {
      verifyWorkshopGraph(view, target, graph, verification)
      continue
    }
    const row = packages.get(direct[item.project.name])
    const spec = item.dependencySpec ?? workshopDependencySpec(item.project, item.version)
    if (
      !row ||
      (!row.manifest.arcadia && row.manifest.name !== baseName) ||
      !satisfiesSpec(row.manifest.version, spec, row.resolved)
    )
      throw new Error('内容包身份不匹配：' + item.project.name)
    verifyWorkshopGraph(
      view,
      { ...item, version: row.manifest.version },
      [{ name: row.manifest.name, version: row.manifest.version, resolved: row.resolved }, ...graph],
      verification,
    )
  }
  return {
    base: installedBase,
    root: manifest,
    packages,
    transferFiles: installation.transferFiles,
    graph,
    lockfile,
    ...(recipe && { readRecipe: packageReader(recipe.files).read }),
  }
}

async function fetchRecipe(target: WorkshopInstallTarget, pinned: string | undefined, signal: AbortSignal) {
  if (target.project.source.type === 'npm') return fetchRegistryRecipe(target, signal)
  const resolved = pinned ?? (await githubRelease(target.project.source.url, target.version, signal))
  if (!matchesWorkshopSource(target.project, resolved)) throw new Error('工坊 Git 来源不匹配：' + target.project.name)
  return { files: await fetchGitFiles(resolved, signal), resolved }
}

export async function runWorker(input: UpmInput, signal: AbortSignal, report?: ReportProgress) {
  signal.throwIfAborted()
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  let abort: () => void = () => {}
  try {
    return await new Promise<Extract<UpmResult, { packages: unknown }>>((resolve, reject) => {
      abort = () => reject(signal.reason)
      signal.addEventListener('abort', abort, { once: true })
      worker.onmessage = ({ data }: MessageEvent<UpmResult>) => {
        if ('downloaded' in data) report?.({ stage: 'installing', bytes: data.downloaded })
        else if ('error' in data) reject(new Error(data.error))
        else resolve(data)
      }
      worker.onerror = event => reject(new Error(event.message || 'UPM 浏览器安装器启动失败'))
      worker.onmessageerror = () => reject(new Error('UPM 浏览器安装结果无法读取'))
      worker.postMessage(input)
    })
  } finally {
    signal.removeEventListener('abort', abort)
    worker.terminate()
  }
}
