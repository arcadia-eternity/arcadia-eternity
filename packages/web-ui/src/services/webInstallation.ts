import semver from 'semver'
import { officialEnvironmentCatalog, registryJson } from '@arcadia-eternity/content-sdk/registry-releases'
import type { WorkshopInstallTarget } from '@arcadia-eternity/pack-loader/workshop'
import { readPackageSources } from './packageSources'
import { sha256Hex } from '@arcadia-eternity/const'
import { saveArchive, readArchiveRecord, historyVersions, type Installed, type Release } from './webInstallationStore'
import type {
  BehaviorDefinition,
  ContentPrototypeData,
  EnvironmentBuildIdentity,
} from '@arcadia-eternity/battle/engine'
import { assertEnvironmentRequirements, prepareRulesForContent } from '@arcadia-eternity/content-sdk/environment-rules'
import {
  assembleInstallation,
  checkArcadiaVersion,
  validatePrebuiltEffectModule,
} from '@arcadia-eternity/pack-loader/browser-install'
import {
  buildDisplayCatalog,
  buildDisplayLocales,
  digestJson,
  environmentVersion,
  gameplayRevision,
  mapPresentationResources,
} from '@arcadia-eternity/pack-loader/native'
import { PresentationManifestSchema, verifyPresentationFile } from '@arcadia-eternity/schema'
import { fetchRegistryArchive, unpackPackageArchive } from '@/features/workshop/packageArchive'
import { readSkinPackage } from '@/features/workshop/skinMaterial'
import { validateEnvironmentContent } from './serverContentValidation'
import { readResourceBytes } from './resourceTransport'
import type { PreparedCatalog } from './preparedWebEnvironment'
import type { EffectMarkRelations } from './skillMarkRelationService'

export const usesWebInstallation = import.meta.env.VITE_WEB_INSTALLATION === '1'
const baseName = '@arcadia-eternity/data-pack-base'
const releaseUrl = () => new URL(import.meta.env.BASE_URL + 'official-content/release.json', location.href)
async function install() {
  const url = releaseUrl()
  const previous = await readArchiveRecord<Installed>(url.href)
  let shipped: Release | undefined
  let failure: unknown
  try {
    const bytes = await readResourceBytes(url.href, {
      maxBytes: 128 * 1024,
      bundledEnvironment: true,
      cache: 'no-cache',
    })
    const manifest: Release = JSON.parse(new TextDecoder().decode(bytes))
    if (!semver.valid(manifest.version)) throw Error('网页内容发行清单无效')
    shipped = manifest
  } catch (error) {
    failure = error
  }
  // Prefer shipped materials on equal versions and fall back to older compatible installations offline.
  const history = await historyVersions(url.href)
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
        let result = await prepare(release, cached)
        try {
          const signal = AbortSignal.timeout(12_000)
          const catalog = await officialEnvironmentCatalog(release.version, name =>
            registryJson(
              readPackageSources().npmRegistry + encodeURIComponent(name) + '/latest',
              'application/json',
              signal,
            ),
          )
          const updatedRelease = { ...release, ...catalog }
          if (JSON.stringify(updatedRelease) !== JSON.stringify(release))
            result = await prepare(updatedRelease, { release: updatedRelease, archive: result.archive })
        } catch {
          // Keep the last installed catalog when the registry is unavailable or incompatible.
        }
        result.catalog.shippedRevision = shipped && sha256Hex(JSON.stringify(shipped))
        if (JSON.stringify(previous?.release) !== JSON.stringify(result.release)) {
          const saved = await saveArchive(
            url.href,
            { release: result.release, archive: result.archive },
            previous?.release,
            result.assets,
          )
          if (saved && JSON.stringify(saved.release) !== JSON.stringify(result.release))
            return prepare(saved.release, saved)
        }
        return result
      } catch (error) {
        failure = error
      }
    }
  }
  throw failure ?? Error('没有可用的基础包')
}

async function prepare(release: Release, previous?: Installed) {
  if (release.schemaVersion !== 1 || !/^[a-f0-9]{64}$/.test(release.sha256)) throw Error('网页内容发行清单无效')
  const archive =
    previous?.release.sha256 === release.sha256
      ? previous.archive
      : new Uint8Array(
          await readResourceBytes(new URL(release.sha256 + '.tgz', releaseUrl()).href, {
            maxBytes: 32 * 1024 * 1024,
            bundledEnvironment: true,
            idleTimeoutMs: 60_000,
          }),
        )
  if (sha256Hex(archive) !== release.sha256) throw Error('基础包归档校验失败')
  const files = await unpackPackageArchive(archive)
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
  const assembled = await assembleInstallation(
    {
      build: authoring.build,
      templates: authoring.templates,
      effectIds: authoring.effectIds,
      base: data,
      effectModules: [{ artifact, namespace: '', role: 'catalog' }],
    },
    { packages: [entry], members: [{ name: baseName, dependencies: [] }], digest: await digestJson([entry]) },
    {},
    async () => artifact,
    async (_pkg, _hash, path) => files.get(path)!,
  )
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
  const display = buildDisplayCatalog(assembled.data, [], presentations, { includeRuleDetails: true })
  const resources = presentation.resources.map(row =>
    row.kind === 'file' ? { ...row, source: 'pack-assets/' + row.sha256 } : row,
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
  const presentationRevision = await digestJson([
    {
      projectId: 'base',
      namespace: '',
      manifest: presentation,
      files: presentation.resources.filter(row => row.kind === 'file').map(row => row.sha256),
    },
  ])
  const runtimeIdentity = {
    kind: 'native-v4' as const,
    contentRevision: assembled.revision,
    coreBuildId: assembled.build.coreBuildId,
    registryBuildId: assembled.build.registryBuildId,
  }
  const packages = [{ name: baseName, version: release.version, namespace: '' }]
  const builtins = await Promise.all(
    release.environments.map(async doc => {
      if (doc.sources.length || Object.keys(doc.packages).length !== 1 || doc.packages[baseName] !== pkg.version)
        throw Error('官方环境依赖无效')
      assertEnvironmentRequirements(doc.requires)
      const { rules } = prepareRulesForContent(doc.rules, assembled.sandbox.data)
      const revision = await gameplayRevision(runtimeIdentity, assembled.sandbox.revision, rules)
      return {
        id: doc.id,
        name: doc.name,
        packages,
        material: 'environment',
        rules,
        gameplayRevision: revision,
        environmentVersion: environmentVersion(revision, presentationRevision),
      }
    }),
  )
  const primary = builtins.find(doc => doc.id === release.defaultEnvironment)
  if (!primary || new Set(builtins.map(doc => doc.id)).size !== builtins.length) throw Error('官方默认环境清单无效')
  const catalog: PreparedCatalog = {
    releaseRevision: sha256Hex(JSON.stringify(release)),
    ...primary,
    builtins,
    defaultEnvironment: primary.id,
    content,
    resources,
    effectIds: authoring.effectIds,
    effectMarkRelations: authoring.effectMarkRelations,
    presentationRevision,
    runtimeIdentity,
    runtimeRevision: assembled.sandbox.revision,
  }
  validateEnvironmentContent(content, { includeRuleDetails: true })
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
    assets,
    archive,
    files,
    locales,
    skin,
    catalog,
    runtime: assembled.sandbox,
    hostPackage: { ...entry, presentation },
    authoring: { ...authoring, build: assembled.build },
  }
}

let installation: ReturnType<typeof install> | undefined
export function readWebInstallation() {
  return (installation ??= install().catch(error => {
    installation = undefined
    throw error
  }))
}

export async function refreshWebInstallation() {
  const previous = await readWebInstallation()
  installation = undefined
  try {
    const updated = await readWebInstallation()
    if (JSON.stringify(previous.release) !== JSON.stringify(updated.release))
      window.dispatchEvent(new Event('arcadia-web-content-updated'))
    return updated
  } catch (error) {
    installation = Promise.resolve(previous)
    throw error
  }
}

/** Use the same verified npm transport as workshop recipes and packages. Commit both presets with their base. */
export async function activateWebCatalog(target: WorkshopInstallTarget) {
  const current = await readWebInstallation()
  if (target.project.name !== baseName || target.project.source.type !== 'npm') throw Error('WORKSHOP_SOURCE_MISMATCH')
  if (target.version === current.release.version) return
  if (!semver.gt(target.version, current.release.version)) throw Error('所选版本低于已安装版本')
  const signal = AbortSignal.timeout(120_000)
  const { npmRegistry } = readPackageSources()
  const [{ compressed }, catalog] = await Promise.all([
    fetchRegistryArchive(target, signal, undefined, npmRegistry),
    officialEnvironmentCatalog(target.version, name =>
      registryJson(npmRegistry + encodeURIComponent(name) + '/latest', 'application/json', signal),
    ),
  ])
  const files = await unpackPackageArchive(compressed)
  const manifest = JSON.parse(new TextDecoder().decode(files.get('package.json')))
  if (manifest.version !== target.version || !manifest.engines?.arcadia) throw Error('基础包版本声明无效')
  checkArcadiaVersion(baseName, manifest.engines)
  // The installed host supplies engine dependencies. UPM receives a content-only package just as on desktop.
  const { name, version, arcadia, engines, arcadiaEternityPack, arcadiaSkins, license } = manifest
  files.set(
    'package.json',
    new TextEncoder().encode(
      JSON.stringify({ name, version, arcadia, engines, arcadiaEternityPack, arcadiaSkins, license }),
    ),
  )
  const { packPackageFiles } = await import('@/features/workshop/upm-browser/github')
  const archive = await packPackageFiles(files)
  const release = { schemaVersion: 1, version, sha256: sha256Hex(archive), ...catalog }
  const next = await prepare(release, { release, archive })
  next.catalog.shippedRevision = current.catalog.shippedRevision
  const saved = await saveArchive(releaseUrl().href, { release, archive }, current.release, next.assets)
  if (!saved || JSON.stringify(saved.release) !== JSON.stringify(release)) throw Error('基础包已变更，请重新检查更新')
  installation = Promise.resolve(next)
  window.dispatchEvent(new Event('arcadia-web-content-updated'))
}
