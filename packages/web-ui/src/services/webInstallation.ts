import { archiveName, packAssetPath, releaseName } from './installationPaths'
import { installationCheckpoint } from './installationTasks'
import semver from 'semver'
import { automaticInstallation, type ReportProgress } from '@/features/content/installProgress'
import type { WorkshopInstallTarget } from '@arcadia-eternity/pack-loader/workshop'
import { sha256Hex } from '@arcadia-eternity/const'
import {
  saveArchive,
  setActiveAssets,
  cacheArchive,
  readArchiveRecord,
  historyVersions,
  type Installed,
  type Release,
} from './webInstallationStore'
import type {
  BehaviorDefinition,
  ContentPrototypeData,
  EnvironmentBuildIdentity,
} from '@arcadia-eternity/battle/engine'
import {
  assembleInstallation,
  checkArcadiaVersion,
  installationDigest,
  installationPresentationDigest,
  validatePrebuiltEffectModule,
} from '@arcadia-eternity/pack-loader/browser-install'
import {
  buildDisplayCatalogInBatches,
  buildDisplayLocales,
  gameplayRevision,
  mapPresentationResources,
} from '@arcadia-eternity/pack-loader/native'
import {
  LocalizedPackageNameSchema,
  PresentationManifestSchema,
  verifyPresentationFile,
} from '@arcadia-eternity/schema'
import { fetchRegistryArchive, unpackPackageArchive } from '@/features/workshop/packageArchive'
import { readSkinPackage } from '@/features/workshop/skinMaterial'
import { validateEnvironmentContent } from './serverContentValidation'
import { readResourceBytes } from './resourceTransport'
import type { PreparedCatalog } from './preparedWebEnvironment'
import type { EffectMarkRelations } from './skillMarkRelationService'

export const usesWebInstallation = import.meta.env.VITE_WEB_INSTALLATION === '1'
const baseName = '@arcadia-eternity/data-pack-base'
// All builds share the same installation, history and asset keys in IndexedDB.
const releaseUrl = () => new URL(import.meta.env.BASE_URL + 'official-content/' + releaseName(), location.href)
async function install(report: ReportProgress) {
  const url = releaseUrl()
  const cachedRecords = Promise.allSettled([readArchiveRecord<Installed>(url.href), historyVersions(url.href)])
  let shipped: Release | undefined
  let failure: unknown
  try {
    const digest = import.meta.env.VITE_WEB_RELEASE_SHA256
    const bytes = await readResourceBytes(new URL(releaseName(digest), url).href, {
      maxBytes: 128 * 1024,
      bundledEnvironment: true,
      cache: 'no-cache',
    })
    if (digest && sha256Hex(bytes) !== digest) throw Error('网页内容发行清单校验失败')
    const manifest: Release = JSON.parse(new TextDecoder().decode(bytes))
    if (!semver.valid(manifest.version)) throw Error('网页内容发行清单无效')
    shipped = manifest
  } catch (error) {
    failure = error
  }
  // Prefer shipped materials on equal versions and fall back to older compatible installations offline.
  const [current, versionsRecord] = await cachedRecords
  const previous = current.status === 'fulfilled' && current.value?.release ? current.value : undefined
  const history = versionsRecord.status === 'fulfilled' ? versionsRecord.value : []
  if (current.status === 'rejected') console.warn('基础包本地缓存不可用', current.reason)
  const versions = [
    ...new Set(
      [shipped?.version, previous?.release.version, ...history].filter((v): v is string => !!v && !!semver.valid(v)),
    ),
  ].sort(semver.rcompare)
  for (const version of versions) {
    const candidates = [
      shipped?.version === version ? shipped : undefined,
      previous?.release.version === version ? previous.release : undefined,
    ]
    for (const source of [...candidates, ...(history.includes(version) ? ['history' as const] : [])]) {
      if (!source) continue
      try {
        const cached = source === 'history' ? await readArchiveRecord<Installed>([url.href, version]) : previous
        const release = source === 'history' ? cached?.release : source
        if (!release) continue
        const result = await prepare(release, cached, report)
        result.shipped = shipped ?? (release.environments ? release : undefined)
        if (
          result.archive !== previous?.archive ||
          JSON.stringify(previous.release) !== JSON.stringify(result.release)
        ) {
          report({ stage: 'committing', name: '基础包 ' + release.version })
          const saved = await saveArchive(
            url.href,
            { release: result.release, archive: result.archive },
            previous?.release,
            result.assets,
          ).catch(error => {
            console.warn('基础包已校验，无法写入本地缓存', error)
            return undefined
          })
          if (saved && JSON.stringify(saved.release) !== JSON.stringify(result.release)) {
            // A second tab may have installed a different build of the same version.
            if (release === shipped && saved.release.version === release.version) return result
            const stored = await prepare(saved.release, saved)
            stored.shipped = result.shipped
            return stored
          }
        }
        return result
      } catch (error) {
        failure = error
      }
    }
  }
  throw failure ?? Error('没有可用的基础包')
}

async function prepare(release: Release, previous?: Installed, report?: ReportProgress) {
  // The shared base installation outlives individual route requests.
  const checkpoint = installationCheckpoint()
  if (release.schemaVersion !== 1 || !/^[a-f0-9]{64}$/.test(release.sha256)) throw Error('网页内容发行清单无效')
  report?.({
    stage: previous?.release.sha256 === release.sha256 ? 'verifying' : 'acquiring',
    name: '基础包 ' + release.version,
  })
  const cached = previous?.release.sha256 === release.sha256 ? previous.archive : undefined
  const valid =
    cached instanceof Uint8Array && cached.byteLength <= 32 * 1024 * 1024 && sha256Hex(cached) === release.sha256
  const archive = valid
    ? cached
    : new Uint8Array(
        await readResourceBytes(
          new URL(archiveName(release.sha256, import.meta.env.MODE === 'expedition-toy'), releaseUrl()).href,
          {
            maxBytes: 32 * 1024 * 1024,
            bundledEnvironment: true,
            idleTimeoutMs: 60_000,
            cache: cached ? 'reload' : 'default',
          },
        ),
      )
  report?.({ stage: 'verifying', name: '基础包 ' + release.version })
  if (!valid && sha256Hex(archive) !== release.sha256) throw Error('基础包归档校验失败')
  const files = await unpackPackageArchive(archive)
  await checkpoint()
  function json(path: string) {
    const bytes = files.get(path)
    if (!bytes) throw Error('基础包缺少文件：' + path)
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  }
  const pkg = json('package.json')
  if (
    pkg.name !== baseName ||
    pkg.version !== release.version ||
    pkg.arcadia?.projectId !== 'base' ||
    pkg.arcadia.namespace !== 'base'
  )
    throw Error('基础包版本与环境清单不符')
  checkArcadiaVersion(pkg.name, pkg.engines)
  const { arcadia } = pkg
  const displayName = LocalizedPackageNameSchema.optional().parse(pkg.arcadiaDisplayName)
  const authoring: {
    build: EnvironmentBuildIdentity
    effectIds: string[]
    templates: BehaviorDefinition[]
    effectMarkRelations?: EffectMarkRelations
  } = json(arcadia.catalog)
  const data: ContentPrototypeData = json(arcadia.content).data
  const artifact = validatePrebuiltEffectModule(json(arcadia.effectArtifact), pkg.name)
  function recordId(row: unknown) {
    if (!row || typeof row !== 'object' || !('id' in row) || typeof row.id !== 'string')
      throw Error('基础包记录缺少标识')
    return row.id
  }
  const entry = {
    location: 'node_modules/' + baseName,
    name: baseName,
    version: pkg.version,
    dependencies: {},
    officialHost: arcadia.catalog,
    catalogIds: {
      species: data.species.map(recordId),
      skills: data.skills.map(recordId),
      marks: data.marks.map(recordId),
    },
  }
  const shippedHost = {
    build: authoring.build,
    templates: authoring.templates,
    effectIds: authoring.effectIds,
    base: data,
    effectModules: [{ artifact, namespace: '', role: 'catalog' as const }],
  }
  const assembled = await assembleInstallation(
    shippedHost,
    { packages: [entry], members: [{ name: baseName, dependencies: [] }], digest: await installationDigest([entry]) },
    {},
    async () => artifact,
    async (_pkg, _hash, path) => files.get(path)!,
    checkpoint,
  )
  await checkpoint()
  const presentation = PresentationManifestSchema.parse(json(arcadia.presentation))
  const assets = new Map<string, Uint8Array>()
  for (const resource of presentation.resources) {
    if (resource.kind === 'file') {
      const bytes = files.get(resource.source)
      if (!bytes) throw Error('基础包缺少文件：' + resource.source)
      verifyPresentationFile(resource, bytes)
      assets.set(resource.sha256, bytes)
    }
  }
  const presentations = [{ namespace: '', manifest: presentation }]
  await checkpoint()
  const display = await buildDisplayCatalogInBatches(checkpoint, assembled.data, [], presentations, {
    includeRuleDetails: true,
  })
  const resources = presentation.resources.map(row =>
    row.kind === 'file'
      ? { ...row, source: packAssetPath(row.sha256, import.meta.env.MODE === 'expedition-toy') }
      : row,
  )
  const sources = new Map(resources.map(row => [row.id, row.source]))
  for (const kind of ['species', 'skills', 'marks'] as const)
    for (const row of display[kind])
      if (row.presentation)
        row.presentation = mapPresentationResources(row.presentation, ref => {
          const source = sources.get(typeof ref === 'string' ? ref : ref.id)
          if (!source) throw Error('基础包展示资源缺失')
          return source
        })
  const content = {
    ...display,
    locales: buildDisplayLocales(presentations, {}, assembled.data),
    effectIds: authoring.effectIds,
    effectMarkRelations: authoring.effectMarkRelations ?? {},
  }
  const hostPackage = { ...entry, presentation, ...(displayName && { displayName }) }
  await checkpoint()
  const presentationRevision = await installationPresentationDigest([hostPackage])
  const runtimeIdentity = {
    kind: 'native-v4' as const,
    contentRevision: assembled.revision,
    coreBuildId: assembled.build.coreBuildId,
    registryBuildId: assembled.build.registryBuildId,
  }
  const packages = [{ name: baseName, version: release.version, namespace: '', ...(displayName && { displayName }) }]
  const rules = { schemaVersion: 2 as const }
  const revision = await gameplayRevision(runtimeIdentity, assembled.sandbox.revision, rules)
  const catalog: PreparedCatalog = {
    packages,
    gameplayRevision: revision,
    rules,
    content,
    resources,
    effectIds: authoring.effectIds,
    effectMarkRelations: authoring.effectMarkRelations,
    presentationRevision,
    runtimeIdentity,
    runtimeRevision: assembled.sandbox.revision,
  }
  await checkpoint()
  validateEnvironmentContent(content, { includeRuleDetails: true })
  await checkpoint()
  const pack = json(pkg.arcadiaEternityPack)
  const prefix = pkg.arcadiaEternityPack.replace(/[^/]+$/, '') + pack.paths.localesDir + '/'
  const locales = Object.fromEntries(
    pack.locales.map((group: { locale: string; files: string[] }) => {
      const namespaces = Object.fromEntries(
        group.files.map(file => [file.slice(file.lastIndexOf('/') + 1, -'.json'.length), json(prefix + file)]),
      )
      if (namespaces.battle && namespaces.element && !namespaces.battle.element)
        namespaces.battle.element = Object.fromEntries(
          Object.entries(namespaces.element as Record<string, { name: string }>).map(([id, row]) => [id, row.name]),
        )
      return [group.locale, namespaces]
    }),
  )
  const skin = pkg.arcadiaSkins
    ? await readSkinPackage(
        async (path, limit) => {
          const bytes = files.get(path)
          if (!bytes || bytes.length > limit) throw Error('基础包皮肤文件无效：' + path)
          return bytes
        },
        pkg,
        true,
      )
    : undefined
  return {
    release,
    shipped: undefined as Release | undefined,
    assets,
    archive,
    files,
    locales,
    skin,
    catalog,
    runtime: assembled.sandbox,
    hostPackage,
    shippedHost,
    authoring: { ...authoring, build: assembled.build },
  }
}

let installation: ReturnType<typeof install> | undefined
export function readWebInstallation() {
  if (installation) return installation
  const report = automaticInstallation({ stage: 'checking', name: '基础包' })
  return (installation = install(report)
    .then(result => {
      setActiveAssets(result.assets)
      return result
    })
    .catch(error => {
      installation = undefined
      throw error
    })
    .finally(() => report()))
}

async function downloadBase(version: string, signal: AbortSignal) {
  const { compressed } = await fetchRegistryArchive(
    { project: { name: baseName, source: { type: 'npm' } }, version },
    signal,
  )
  const files = await unpackPackageArchive(compressed)
  const manifest = JSON.parse(new TextDecoder().decode(files.get('package.json')))
  if (manifest.name !== baseName || manifest.version !== version || !manifest.engines?.arcadia)
    throw Error('基础包版本声明无效')
  checkArcadiaVersion(baseName, manifest.engines)
  // UPM receives the same content-only host package shipped with the webpage.
  const { name, arcadia, engines, arcadiaEternityPack, arcadiaSkins, license } = manifest
  files.set(
    'package.json',
    new TextEncoder().encode(
      JSON.stringify({ name, version, arcadia, engines, arcadiaEternityPack, arcadiaSkins, license }),
    ),
  )
  const { packPackageFiles } = await import('@/features/workshop/upm-browser/github')
  const archive = await packPackageFiles(files)
  const release: Release = { schemaVersion: 1, version, sha256: sha256Hex(archive) }
  return prepare(release, { release, archive })
}

/** Resolve a workspace dependency without changing the webpage's active base. */
export async function readWebBase(version: string, signal: AbortSignal) {
  const current = await readWebInstallation()
  if (current.release.version === version) return current
  const url = releaseUrl().href
  const cached =
    (await readArchiveRecord<Installed>([url, 'dependency', version])) ??
    (await readArchiveRecord<Installed>([url, version]))
  if (!cached && current.shipped?.version === version) return prepare(current.shipped)
  if (cached) return prepare(cached.release, cached)
  const next = await downloadBase(version, signal)
  await cacheArchive(url, { release: next.release, archive: next.archive }, next.assets)
  return next
}

export async function activateWebCatalog(target: WorkshopInstallTarget) {
  const current = await readWebInstallation()
  if (target.project.name !== baseName || target.project.source.type !== 'npm') throw Error('WORKSHOP_SOURCE_MISMATCH')
  if (target.version === current.release.version) return
  if (!semver.gt(target.version, current.release.version)) throw Error('所选版本低于已安装版本')
  const next = await readWebBase(target.version, AbortSignal.timeout(120_000))
  next.shipped = current.shipped
  const saved = await saveArchive(
    releaseUrl().href,
    { release: next.release, archive: next.archive },
    current.release,
    next.assets,
  )
  if (!saved || JSON.stringify(saved.release) !== JSON.stringify(next.release))
    throw Error('基础包已变更，请重新检查更新')
  installation = Promise.resolve(next)
  setActiveAssets(next.assets)
  window.dispatchEvent(new Event('arcadia-web-content-updated'))
}
