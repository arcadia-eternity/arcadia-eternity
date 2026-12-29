import { satisfies, valid } from 'semver'
import { canonical } from '@arcadia-eternity/pack-loader/native'
import { sha256Hex } from '@arcadia-eternity/const'
import { assertEnvironmentRequirements } from '@arcadia-eternity/content-sdk/environment-rules'
import { EnvironmentDocumentV2Schema, fileDigest } from '@arcadia-eternity/content-sdk/environment-transfer'
import { readManifest } from '@arcadia-eternity/pack-loader/browser-install'
import {
  matchesWorkshopSource,
  parseLockedGit,
  workshopPackageSpec,
  type WorkshopInstallTarget,
  type WorkshopView,
} from '@arcadia-eternity/pack-loader/workshop'
import type { ManagedEnvironmentDocument } from '@arcadia-eternity/protocol'
import type { InstalledContentPackage } from '@/types/contentPackages'
import { browserMediaImportWarning, importBrowserMedia } from '@/services/browserMediaArchive'
import { browserWorkshopLockRegistry } from '@/services/packageSources'
import {
  browserWorkspaceSnapshot,
  isExternalBrowserEnvironment,
  listBrowserPackages,
  leaseBrowserInstallation,
  readBrowserInstallation,
  readBrowserPackage,
  saveBrowserEnvironment,
  saveBrowserPackage,
  type BrowserEnvironmentMaterial,
  type BrowserPackageFiles,
} from '@/services/browserWorkshopLibrary'
import type { ReportProgress } from '../content/installProgress'
import { libraryDependencySpec, planPackageJoin, type PackageEnvironmentTarget } from '../content/packageTarget'
import type { BrowserEditRequest } from './browserInstall'
import { assembleLockedEnvironment, browserHost } from './browserEnvironmentTransfer'
import { acquirePackage, type BrowserPackageInput } from './browserPackageSource'
import { exportGroups } from './environmentMaterials'
import { hasPreparedWebEnvironment } from '@/services/preparedWebEnvironment'
import { installWorkshopPackages } from './upm-browser/install'
import {
  baseLocation,
  baseName,
  candidateArchive,
  hostArchive,
  packageManifest,
  readNpmLock,
  replayNpmLock,
  type NpmLock,
} from './upm-browser/npmLock'
import { projectNpmLock } from './upm-browser/projectNpmLock'

type Prior = Awaited<ReturnType<typeof readBrowserInstallation>>
type LibraryEntry = { pkg: InstalledContentPackage; tree: BrowserPackageFiles }

function digest(files: Map<string, Uint8Array>) {
  return fileDigest(
    [...files].sort(([left], [right]) => (left < right ? -1 : 1)).map(([path, bytes]) => ({ path, bytes })),
  )
}

async function snapshot(id: string, revision: string) {
  const prior = await readBrowserInstallation(id)
  if (prior.info.editRevision !== revision) throw Error('环境已更改，请刷新后重试')
  return prior
}

function installedLock(material?: Pick<BrowserEnvironmentMaterial, 'lockfile'>): NpmLock {
  const lock = material?.lockfile ? readNpmLock(material.lockfile) : { lockfileVersion: 3, packages: { '': {} } }
  delete lock.packages[baseLocation]
  return lock
}

async function heldFiles(lock: NpmLock, material?: Pick<BrowserEnvironmentMaterial, 'transferFiles'>) {
  const groups = await exportGroups(lock, material?.transferFiles ?? new Map())
  const archives = new Map<string, Uint8Array<ArrayBuffer>>()
  const files = new Map<string, Map<string, Uint8Array>>()
  for (const [location, group] of groups) {
    if (!location) {
      for (const file of group) archives.set(file.path, new Uint8Array(file.bytes))
    } else {
      const pin = lock.packages[location]
      files.set(
        pin.resolved + '\n' + (pin.integrity ?? ''),
        new Map(group.map(file => [file.path.slice(location.length + 1), file.bytes])),
      )
    }
  }
  return { archives, files }
}

async function extractTree(
  name: string,
  material: Pick<BrowserEnvironmentMaterial, 'lockfile' | 'transferFiles'>,
  version?: string,
) {
  const lock = installedLock(material)
  const root = Object.keys(lock.packages).find(location => location.split('node_modules/').at(-1) === name)
  if (!root || name === baseName) throw Error('找不到此内容包的锁定版本')
  const { files, archives } = await heldFiles(lock, material)
  const host = version ? await browserHost(version) : undefined
  const replay = await replayNpmLock(lock, lock.packages[''], host, archives, AbortSignal.timeout(180000), files)
  const tree: BrowserPackageFiles = { direct: { [name]: root }, packages: [], archives: new Map() }
  const reachable = new Set([root])
  for (const path of reachable) {
    if (path === baseLocation) continue
    const pkg = replay.packages.get(path)
    if (!pkg) throw Error('找不到此内容包的依赖：' + path)
    for (const dependency of Object.values(pkg.dependencies)) reachable.add(dependency)
    const { location, resolved, integrity, manifest } = pkg
    if (candidateArchive.test(resolved)) tree.archives.set(resolved.slice(5), archives.get(resolved.slice(5))!)
    tree.packages.push({
      location,
      name: manifest.name,
      version: manifest.version,
      resolved,
      integrity: integrity ?? '',
      dependencies: Object.fromEntries(Object.entries(pkg.dependencies).filter(([, path]) => path !== baseLocation)),
      files: files.get(resolved + '\n' + (integrity ?? ''))!,
    })
  }
  return tree
}

async function prepare(
  document: ManagedEnvironmentDocument,
  trees: BrowserPackageFiles[],
  prior?: Prior,
  report?: ReportProgress,
) {
  assertEnvironmentRequirements(document.requires)
  const baseSpec = document.packages[baseName]
  const previousBase = prior?.info.packages.find(pkg => pkg.name === baseName)?.version
  const host = baseSpec ? await browserHost(valid(baseSpec) ?? previousBase) : undefined
  if (host && !satisfies(host.version, baseSpec)) throw Error('当前基础包版本不符合要求')
  let lock = installedLock(prior?.material)
  const { files, archives } = await heldFiles(lock, prior?.material)
  const dependencies = { ...document.packages }
  if (host) {
    dependencies[baseName] = hostArchive
    if (!prior && baseSpec === '*') document.packages[baseName] = '^' + host.version
  }
  for (const [name, spec] of Object.entries(lock.packages[''].dependencies ?? {})) {
    if (candidateArchive.test(spec) && dependencies[name] === prior?.info.dependencySpecs?.[name])
      dependencies[name] = spec
  }
  const root = { ...lock.packages[''], dependencies }
  const checks = new Map<string, Record<string, string>>()
  for (const tree of trees) {
    const changed = new Set(Object.keys(tree.direct))
    for (const item of tree.packages) {
      const key = item.resolved + '\n' + item.integrity
      const previous = files.get(key)
      if (previous && digest(previous) !== digest(item.files)) throw Error('已安装的内容包文件冲突：' + item.name)
      files.set(key, item.files)
      if (tree.direct[item.name] !== item.location) continue
      const installed = lock.packages['node_modules/' + item.name]
      if (
        installed?.version === item.version &&
        (installed.integrity !== item.integrity || installed.resolved !== item.resolved)
      )
        throw Error('目标环境已有同版本的不同材料：' + item.name)
      if (candidateArchive.test(item.resolved)) dependencies[item.name] = item.resolved
      delete root.optionalDependencies?.[item.name]
      delete root.peerDependencies?.[item.name]
    }
    for (const [path, bytes] of tree.archives) {
      const previous = archives.get(path)
      if (previous && sha256Hex(previous) !== sha256Hex(bytes)) throw Error('本地归档路径冲突：' + path)
      archives.set(path, bytes)
    }
    const projected = projectNpmLock(root, lock, tree, new Map(), changed)
    for (const [location, edges] of projected.edges) checks.set(location, edges)
    lock = projected
  }
  report?.({ stage: 'verifying' })
  const replay = await replayNpmLock(
    lock,
    root,
    host,
    archives,
    AbortSignal.timeout(180000),
    location => {
      const pin = lock.packages[location]
      const group = files.get(pin.resolved + '\n' + (pin.integrity ?? ''))
      if (!group) throw Error('缺少已安装的依赖：' + location)
      return group
    },
    report,
  )
  for (const [location, edges] of checks) {
    const actual = replay.packages.get(location)
    if (!actual || Object.entries(edges).some(([name, path]) => actual.dependencies[name] !== path))
      throw Error('内容包依赖冲突：' + location)
  }
  readNpmLock(replay.lockfile)
  report?.({ stage: 'preparing' })
  const result = await assembleLockedEnvironment(document, replay, host)
  const skins = result.material.skins
  for (const skin of prior?.material.skins ?? []) {
    if (
      skins.some(item => item.name === skin.name) ||
      prior?.info.packages.some(pkg => pkg.name === skin.name && pkg.name !== prior.info.environmentPackage?.name)
    )
      continue
    skins.push(skin)
    for (const resource of skin.resources) {
      const key = 'arcadia-resource:' + resource.sha256
      const asset = prior?.material.assets.get(key)
      if (asset) result.material.assets.set(key, asset)
    }
  }
  return {
    info: { ...result.info, external: false, dependencySpecs: document.packages },
    material: { ...result.material, imported: true, requires: document.requires, skins },
  }
}

function newDocument(id: string, name: string): ManagedEnvironmentDocument {
  return {
    schemaVersion: 2,
    id,
    name,
    packages: hasPreparedWebEnvironment() ? { [baseName]: '*' } : {},
    sources: [],
    requires: {},
    rules: { schemaVersion: 2 },
  }
}

async function describe(
  tree: BrowserPackageFiles,
  source: InstalledContentPackage['source'],
  report?: ReportProgress,
  origin?: Prior,
  baseVersion?: string,
): Promise<LibraryEntry> {
  const name = Object.keys(tree.direct)[0]
  const root = tree.packages.find(item => item.location === tree.direct[name])!
  const manifest = packageManifest(root.files.get('package.json'))
  const { namespace, projectId, sdkApi, effectArtifact } = readManifest(manifest.arcadia)
  const document = newDocument('library', name.slice(0, 80))
  if (baseVersion) document.packages[baseName] = baseVersion
  document.packages[name] = root.version
  const { material } = origin ?? (await prepare(document, [tree], undefined, report))
  const ids = (kind: 'species' | 'skills' | 'marks') =>
    material.content[kind].map(row => row.id).filter(id => id.startsWith(namespace + ':'))
  const contentIds = { species: ids('species'), skills: ids('skills'), marks: ids('marks') }
  const graph = tree.packages.map(({ name, version, integrity, resolved, dependencies }) => ({
    name,
    version,
    integrity,
    resolved,
    dependencies,
  }))
  const metadata: Record<string, unknown> = { ...manifest }
  const author =
    typeof metadata.author === 'object' ? (metadata.author as { name?: string } | null)?.name : metadata.author
  const pkg: InstalledContentPackage = {
    id: sha256Hex(
      JSON.stringify([
        name,
        root.version,
        tree.packages.map(item => [item.name, item.resolved, item.integrity, digest(item.files)]).sort(),
      ]),
    ),
    name,
    version: root.version,
    namespace,
    projectId,
    sdkApi,
    source,
    graph,
    contentIds,
    title: typeof manifest.arcadiaDisplayName === 'string' ? manifest.arcadiaDisplayName : name,
    description: typeof metadata.description === 'string' ? metadata.description : '',
    author: typeof author === 'string' ? author : '',
    license: typeof metadata.license === 'string' ? metadata.license : undefined,
    engines:
      manifest.engines && typeof manifest.engines === 'object'
        ? Object.fromEntries(
            Object.entries(manifest.engines).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
          )
        : undefined,
    dependencyRanges: manifest.dependencies,
    counts: { species: contentIds.species.length, skills: contentIds.skills.length, marks: contentIds.marks.length },
    containsCode: !!effectArtifact,
    installedAt: new Date().toISOString(),
  }
  return { pkg, tree }
}

export async function installBrowserPackage(input: BrowserPackageInput, report?: ReportProgress) {
  const { tree, source, media } = await acquirePackage(input, report)
  const { pkg } = await describe(tree, source, report)
  report?.({ stage: 'committing' })
  const id = await saveBrowserPackage(pkg, tree)
  if (media) {
    try {
      report?.({ stage: 'media' })
      await importBrowserMedia(media)
    } catch (error) {
      return { id, warning: '内容包已安装，' + browserMediaImportWarning(error) }
    }
  }
  return { id }
}

export async function prepareWorkshopPackage(
  view: WorkshopView,
  target: WorkshopInstallTarget,
  report?: ReportProgress,
  version?: string,
) {
  const host = await browserHost(version)
  const installation = await installWorkshopPackages(
    view,
    target,
    host.version,
    [],
    undefined,
    false,
    new Map(),
    false,
    { report },
  )
  const tree = await extractTree(target.project.name, installation, host.version)
  const spec = workshopPackageSpec(target.project, target.version)
  return describe(tree, { kind: 'npm', spec, label: spec }, report, undefined, host.version)
}

export async function browserMember(id: string, revision: string, name: string) {
  const origin = await snapshot(id, revision)
  const tree = await extractTree(
    name,
    origin.material,
    origin.info.packages.find(pkg => pkg.name === baseName)?.version,
  )
  const root = tree.packages.find(item => item.location === tree.direct[name])!
  const npm = matchesWorkshopSource({ name, source: { type: 'npm' } }, root.resolved, {
    version: root.version,
    npmRegistry: browserWorkshopLockRegistry(),
  })
  const source = npm
    ? { kind: 'npm' as const, spec: name + '@' + root.version, label: name + '@' + root.version }
    : { kind: 'file' as const, label: parseLockedGit(root.resolved) ? root.resolved : origin.info.name }
  return describe(tree, source, undefined, origin)
}

function declarations(prior: Prior) {
  const document = browserWorkspaceSnapshot(prior.info, prior.material).environment.document
  const recipe = prior.info.environmentPackage?.name
  if (recipe) {
    delete document.packages[recipe]
    const dependencies = installedLock(prior.material).packages[''].dependencies
    for (const [name, spec] of Object.entries(dependencies ?? {})) {
      if (name !== baseName) document.packages[name] ??= spec
    }
  }
  return document
}

/** Reuse the installed file trees, keeping the composed material out of IndexedDB. */
export async function acquireBrowserBattlePackages(
  id: string,
  ids: string[],
  signal: AbortSignal,
  authorize: (names: string[]) => Promise<boolean>,
) {
  const [prior, library] = await Promise.all([readBrowserInstallation(id), listBrowserPackages()])
  const document = declarations(prior)
  const names = new Set(prior.info.packages.map(pkg => pkg.name))
  const trees: BrowserPackageFiles[] = []
  const host = prior.info.packages.find(pkg => pkg.name === baseName)
  if (host) document.packages[baseName] = host.version
  for (const key of ids) {
    signal.throwIfAborted()
    const pkg = library.find(row => row.id === key)
    if (!pkg || pkg.bundled || pkg.error) throw Error('附加包已不可用，请重新选择')
    if (names.has(pkg.name) || pkg.name === baseName) throw Error('已存在同名内容包：' + pkg.name)
    names.add(pkg.name)
    const tree = await readBrowserPackage(key)
    const root = tree.packages.find(row => row.location === tree.direct[pkg.name])
    if (!root || root.name !== pkg.name || root.version !== pkg.version || Object.keys(tree.direct).length !== 1)
      throw Error('附加包已更改，请重新选择')
    document.packages[pkg.name] = libraryDependencySpec(pkg)
    trees.push(tree)
  }
  const next = await prepare(EnvironmentDocumentV2Schema.parse(document), trees, prior)
  signal.throwIfAborted()
  for (const pkg of prior.info.packages) {
    if (pkg.name === prior.info.environmentPackage?.name) continue
    if (
      !next.info.packages.some(
        row => row.name === pkg.name && row.version === pkg.version && row.resolved === pkg.resolved,
      )
    )
      throw Error('附加包会改变已有依赖：' + pkg.name)
  }
  if (canonical(next.material.rules) !== canonical(prior.material.rules)) throw Error('附加包会改变当前对战规则')
  const previous = new Map(prior.material.runtime.modules.map(row => [row.artifact.packageId, row.artifact.source]))
  const effects = next.material.runtime.modules.filter(
    row => previous.get(row.artifact.packageId) !== row.artifact.source,
  )
  if (effects.length && !(await authorize(effects.map(row => row.artifact.packageId))))
    throw Error('未授权使用附加包效果')
  signal.throwIfAborted()
  return leaseBrowserInstallation(next)
}

export async function joinBrowserPackage(
  target: PackageEnvironmentTarget,
  entry: LibraryEntry,
  report?: ReportProgress,
) {
  const prior = target.revision ? await snapshot(target.id, target.revision) : undefined
  const { destination } = planPackageJoin(
    target,
    prior
      ? {
          ...target,
          name: prior.info.name,
          copyOnJoin: isExternalBrowserEnvironment(prior.info),
        }
      : target,
  )
  const { pkg, tree } = entry
  const document = prior ? declarations(prior) : newDocument(destination.id, destination.name)
  document.id = destination.id.replace(/^workshop:/, '')
  document.name = destination.name
  document.packages[pkg.name] = libraryDependencySpec(pkg)
  const next = await prepare(EnvironmentDocumentV2Schema.parse(document), [tree], prior, report)
  report?.({ stage: 'committing' })
  await saveBrowserEnvironment(next.info, next.material, destination.revision)
  return { browserEnvironmentId: next.info.id, name: next.info.name }
}

export async function editLibraryEnvironment(request: BrowserEditRequest) {
  const { document, expectedRevision, copyFrom, report } = request
  if (request.updateDependencies || request.versions) return
  const library = await listBrowserPackages()
  const id = expectedRevision ? 'workshop:' + document.id : copyFrom?.id
  const prior = id ? await snapshot(id, (expectedRevision ?? copyFrom?.revision)!) : undefined
  const original = prior && declarations(prior)
  const trees: BrowserPackageFiles[] = []
  for (const [name, spec] of Object.entries(document.packages)) {
    if (name === baseName || original?.packages[name] === spec || name === prior?.info.environmentPackage?.name)
      continue
    const matches = library.filter(
      pkg => pkg.name === name && (spec === pkg.version || spec === libraryDependencySpec(pkg)),
    )
    if (!matches.length) return
    if (matches.length > 1) throw Error('包库存在同名版本，请从包库选择来源加入环境')
    trees.push(await readBrowserPackage(matches[0].id))
  }
  if (!trees.length && !prior?.material.imported) return
  const next = EnvironmentDocumentV2Schema.parse(document)
  const recipe = prior?.info.environmentPackage?.name
  if (recipe && next.packages[recipe]) {
    delete next.packages[recipe]
    next.packages = { ...original?.packages, ...next.packages }
  }
  const result = await prepare(next, trees, prior, report)
  report?.({ stage: 'committing' })
  await saveBrowserEnvironment(result.info, result.material, expectedRevision)
  return { browserEnvironmentId: result.info.id }
}
