import { sha256Hex } from '@arcadia-eternity/const'
import { assertEnvironmentRequirements } from '@arcadia-eternity/content-sdk/environment-rules'
import {
  EnvironmentDocumentV2Schema,
  externalDependency,
  fileDigest,
  hasArchiveCredentials,
  sourceFor,
  type ArchiveReference,
} from '@arcadia-eternity/content-sdk/environment-transfer'
import type {
  EnvironmentExport,
  EnvironmentExportPreview,
  EnvironmentExportSelection,
} from '@arcadia-eternity/content-sdk/management-workspace'
import { checkPresentationMedia, SkinReleaseSchema, SKIN_MANIFEST_MAX_BYTES } from '@arcadia-eternity/schema'
import { canonical } from '@arcadia-eternity/pack-loader/native'
import { readShippedPacks } from '@/services/bundledPacks'
import { matchesShippedPacks } from '@arcadia-eternity/pack-loader/browser-install'
import {
  browserWorkspaceSnapshot,
  readBrowserInstallation,
  saveBrowserEnvironment,
} from '@/services/browserWorkshopLibrary'
import {
  browserMediaImportWarning,
  downloadTransfer,
  exportBrowserMedia,
  importBrowserMedia,
} from '@/services/browserMediaArchive'
import { readPreparedWebCatalog } from '@/services/preparedWebEnvironment'
import { readWebBase, readWebInstallation, usesWebInstallation } from '@/services/webInstallation'
import type { EnvironmentMediaImport } from '@/types/mediaCacheArchive'
import type { ReportProgress } from '../content/installProgress'
import { applyLocalRules, assembleBrowserInstallation } from './browserInstall'
import { base64, expandBrowserMaterials, exportGroups } from './environmentMaterials'
import { archiveIntegrity, capturePackageResource } from './packageArchive'
import { captureBrowserSkins } from './skinMaterial'
import { packPackageFiles } from './upm-browser/github'
import {
  baseLocation,
  baseName,
  candidateArchive,
  decodeJson,
  hostArchive,
  installLimit,
  readNpmLock,
  replayNpmLock,
  sameDependencies,
  type Manifest,
  type NpmLock,
} from './upm-browser/npmLock'

const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value))

async function capture(id: string) {
  const { info, material } = await readBrowserInstallation(id)
  const { installation } = browserWorkspaceSnapshot(info, material)
  const lock: NpmLock = material.lockfile
    ? readNpmLock(material.lockfile)
    : { lockfileVersion: 3, packages: { '': {} } }
  if (
    !material.lockfile &&
    info.packages.some(pkg => pkg.name !== baseName && pkg.name !== info.environmentPackage?.name)
  )
    throw Error('环境缺少依赖锁，请重新应用后导出')
  delete lock.packages[baseLocation]
  for (const pin of Object.values(lock.packages)) {
    if (pin.resolved?.startsWith('https:') && hasArchiveCredentials(pin.resolved))
      throw Error('依赖地址含有凭据，无法导出')
  }
  const root = lock.packages['']
  const dependencies = { ...root.dependencies }
  if (info.packages.some(pkg => pkg.name === baseName)) dependencies[baseName] = '*'
  const document = EnvironmentDocumentV2Schema.parse({ ...installation.document, packages: dependencies })
  const { packages, ...metadata } = document
  const manifest = {
    name: `arcadia-environment-${document.id}`,
    version: '1.0.0',
    private: true,
    dependencies: packages,
    optionalDependencies: root.optionalDependencies,
    peerDependencies: root.peerDependencies,
    peerDependenciesMeta: root.peerDependenciesMeta,
    arcadiaEnvironment: metadata,
  }
  lock.packages[''] = { ...root, name: manifest.name, version: manifest.version, dependencies }
  const groups = await exportGroups(lock, material.transferFiles ?? new Map())
  const extra = groups.get('') ?? []
  extra.push({ path: 'package.json', bytes: encode(manifest) }, { path: 'package-lock.json', bytes: encode(lock) })
  for (const [index, skin] of (material.skins ?? []).entries()) {
    if (skin.name === baseName || groups.has('node_modules/' + skin.name)) continue
    const prefix = `skins/${index}/`
    extra.push({ path: prefix + 'skins.json', bytes: encode(skin) })
    for (const resource of skin.resources) {
      if (resource.kind !== 'file') continue
      const asset = material.assets.get('arcadia-resource:' + resource.sha256)
      if (!asset) throw Error('找不到皮肤资源：' + resource.source)
      extra.push({ path: prefix + resource.source, bytes: new Uint8Array(await asset.arrayBuffer()) })
    }
  }
  groups.set('', extra)
  const choices: EnvironmentExportPreview['dependencies'] = []
  for (const [location, files] of groups) {
    const source = sourceFor(lock, location)
    const dependency = source && externalDependency(source, location)
    if (!dependency) continue
    const bytes = files.reduce((sum, file) => sum + Math.ceil(file.bytes.length / 3) * 4, 0)
    choices.push({ ...dependency, location, bytes })
  }
  const revision = sha256Hex(JSON.stringify([installation.draftRevision, installation.contentRevision, choices]))
  return {
    document,
    groups,
    material,
    contentRevision: installation.contentRevision,
    preview: { revision, dependencies: choices },
  }
}

export async function previewBrowserExport(id: string) {
  return (await capture(id)).preview
}

export async function exportBrowserEnvironment(id: string, selection: EnvironmentExportSelection, media = false) {
  const { document, groups, material, contentRevision, preview } = await capture(id)
  if (preview.revision !== selection.revision) throw Error('环境已修改，请重新导出')
  const included = new Set(selection.locations)
  const archives: ArchiveReference[] = []
  const files: EnvironmentExport['files'] = []
  for (const [location, group] of groups) {
    const dependency = preview.dependencies.find(item => item.location === location)
    if (dependency && !included.delete(location)) {
      const { name, version, integrity, manual } = dependency
      archives.push({
        location,
        digest: fileDigest(group),
        paths: group.map(file => file.path.slice(location.length + 1)),
        external: { name, version, integrity, manual },
      })
    } else {
      for (const file of group) files.push({ path: file.path, data: base64(file.bytes) })
    }
  }
  if (included.size) throw Error('环境依赖已变更，请重新导出')
  const json = encode({
    format: 'arcadia.environment-export/4',
    document,
    contentRevision,
    archives,
    files,
  } satisfies EnvironmentExport)
  if (json.length > installLimit) throw Error('环境文件超过 128 MiB，请减少附带的依赖')
  if (media) {
    const baseSkin = usesWebInstallation && document.packages[baseName] ? (await readWebInstallation()).skin : undefined
    const resources = [
      ...material.resources,
      ...(material.skins?.flatMap(pack => pack.resources) ?? []),
      ...(baseSkin?.pack.resources ?? []),
    ]
    const hashes = [...new Set(resources.flatMap(row => (row.sha256 ? [row.sha256] : [])))]
    return exportBrowserMedia({ json, hashes, id: document.id })
  }
  downloadTransfer(new Blob([json], { type: 'application/json' }), `environment-${document.id}.json`)
}

export interface BrowserImport {
  bundle: unknown
  environmentId?: string
  allowDownload?: boolean
  mediaArchive?: EnvironmentMediaImport
}

export async function browserHost(requested?: string) {
  const base = await readPreparedWebCatalog()
  const active = base.packages?.find(pkg => pkg.name === baseName)?.version
  const version = requested ?? active
  if (!version || base.packages?.length !== 1) throw Error('此网页发行版缺少独立的基础包')
  if (!usesWebInstallation && requested && requested !== active) throw Error('当前网页不支持此基础包版本')
  const official = usesWebInstallation ? await readWebBase(version, AbortSignal.timeout(180000)) : undefined
  const bytes =
    official?.archive ?? (await packPackageFiles(new Map([['package.json', encode({ name: baseName, version })]])))
  return { base, official, version, integrity: await archiveIntegrity(bytes), files: official?.files }
}

async function prepareImport(input: BrowserImport, report: ReportProgress) {
  report({ stage: 'importing' })
  const bundle = input.bundle as EnvironmentExport
  if (
    !/^arcadia\.environment-export\/[234]$/.test(bundle?.format) ||
    !Array.isArray(bundle.files) ||
    (bundle.format !== 'arcadia.environment-export/2' && !Array.isArray(bundle.archives))
  )
    throw Error('无效的环境文件')
  const document = EnvironmentDocumentV2Schema.parse({
    ...bundle.document,
    id: input.environmentId ?? bundle.document.id,
  })
  assertEnvironmentRequirements(document.requires)
  const { lock, files, packages } = await expandBrowserMaterials(bundle, input.allowDownload === true)
  const manifest = decodeJson(files.get('package.json')!) as Manifest
  for (const name of document.sources) {
    if (name === baseName) continue
    const spec = manifest.dependencies?.[name]
    if (!spec || !candidateArchive.test(spec)) throw Error('环境缺少本地来源归档：' + name)
    document.packages[name] = spec
  }
  const usesBase =
    !!document.packages[baseName] || document.sources.includes(baseName) || !!manifest.dependencies?.[baseName]
  const replacement: Record<string, string> = usesBase ? { [baseName]: hostArchive } : {}
  const declarations = { ...document.packages, ...replacement }
  const root = { ...lock.packages[''], dependencies: declarations }
  if (
    !sameDependencies(manifest, lock.packages['']) ||
    canonical({ ...manifest.dependencies, ...replacement }) !== canonical(declarations)
  )
    throw Error('环境依赖与锁文件不一致')
  report({ stage: 'verifying' })
  const host = usesBase ? await browserHost() : undefined
  if (host) document.packages[baseName] = '^' + host.version
  const replay = await replayNpmLock(
    lock,
    root,
    host,
    files,
    AbortSignal.timeout(180000),
    location => {
      const group = packages.get(location)
      if (!group) throw Error('缺少依赖文件：' + location)
      return group
    },
    report,
  )
  report({ stage: 'preparing' })
  const base = host?.base
  if (
    host?.official &&
    base?.packages &&
    base.rules &&
    replay.packages.size === 1 &&
    (bundle.contentRevision === host.official.runtime.revision ||
      bundle.contentRevision === base.runtimeIdentity?.contentRevision)
  ) {
    const { info, material } = await applyLocalRules(
      {
        runtime: host.official.runtime,
        runtimeIdentity: base.runtimeIdentity,
        presentationRevision: base.presentationRevision,
        assets: new Map(),
        content: base.content,
        resources: base.resources,
        rules: base.rules,
        lockfile: replay.lockfile,
        transferFiles: replay.transferFiles,
        effectIds: base.effectIds,
        effectMarkRelations: base.effectMarkRelations,
      },
      document,
    )
    return { info: { ...info, packages: base.packages, direct: base.packages }, material, document, files }
  }
  const result = await assembleLockedEnvironment(document, replay, host)
  return { ...result, document, files }
}

async function matchesBundledFiles(
  dependencies: Record<string, string>,
  replay: Awaited<ReturnType<typeof replayNpmLock>>,
) {
  if (!matchesShippedPacks(dependencies) || replay.packages.size !== Object.keys(dependencies).length) return false
  let expectedFiles = 0
  for (const pin of await readShippedPacks(dependencies)) {
    const location = 'node_modules/' + pin.name
    const installed = replay.packages.get(location)
    if (installed?.resolved !== pin.resolved || installed.integrity !== pin.integrity) return false
    for (const [path, bytes] of pin.files) {
      const file = replay.transferFiles.get(location + '/' + path)
      if (!file || file.length !== bytes.length || !file.every((byte, index) => byte === bytes[index])) return false
      expectedFiles++
    }
  }
  return replay.transferFiles.size === expectedFiles
}

export async function assembleLockedEnvironment(
  document: EnvironmentExport['document'],
  replay: Awaited<ReturnType<typeof replayNpmLock>>,
  host: Awaited<ReturnType<typeof browserHost>> | undefined,
) {
  const dependencies = replay.direct
  const installation = {
    ...replay,
    base: host?.official,
    root: { name: `arcadia-environment-${document.id}`, version: '1.0.0', dependencies: document.packages },
    graph: [...replay.packages.values()].map(pkg => ({
      name: pkg.manifest.name,
      version: pkg.manifest.version,
      ...(pkg.location !== baseLocation && { resolved: pkg.resolved }),
    })),
  }
  const { info, material } = await assembleBrowserInstallation(host?.base, installation, {
    id: 'workshop:' + document.id,
    name: document.name,
    direct: Object.keys(dependencies),
    rules: document.rules,
    shipped: !!host?.official && (await matchesBundledFiles(document.packages, replay)),
  })
  const skins = await captureBrowserSkins(undefined, installation, material.assets)
  return { info, material: { ...material, skins } }
}

export async function importBrowserEnvironment(input: BrowserImport, report: ReportProgress) {
  const { info, material, document, files } = await prepareImport(input, report)
  const skins = material.skins ?? []
  for (const [path, bytes] of files) {
    if (!/^skins\/\d+\/skins\.json$/.test(path)) continue
    if (bytes.length > SKIN_MANIFEST_MAX_BYTES) throw Error('皮肤包文件过大')
    const skin = SkinReleaseSchema.parse(decodeJson(bytes))
    const prefix = path.slice(0, -'skins.json'.length)
    for (const resource of skin.resources) {
      await capturePackageResource(
        resource,
        async source => {
          const data = files.get(prefix + source)
          if (!data) throw Error('皮肤资源缺失：' + source)
          return data
        },
        material.assets,
        checkPresentationMedia,
      )
    }
    skins.push(skin)
  }
  report({ stage: 'committing' })
  await saveBrowserEnvironment(
    { ...info, external: false, dependencySpecs: document.packages },
    { ...material, skins, imported: true, requires: document.requires },
    null,
  )
  let warning: string | undefined
  if (input.mediaArchive) {
    report({ stage: 'media' })
    try {
      await importBrowserMedia(input.mediaArchive)
    } catch (error) {
      warning = '环境已导入，' + browserMediaImportWarning(error)
    }
  }
  return { browserEnvironmentId: info.id, warning }
}
