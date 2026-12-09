import { sha256Hex } from '@arcadia-eternity/const'
import type { IndependentEnvironmentRules } from '@arcadia-eternity/const'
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
import { unpackPackageArchive } from '@/features/workshop/packageArchive'
import { readSkinPackage } from '@/features/workshop/skinMaterial'
import { validateEnvironmentContent } from './serverContentValidation'
import { readResourceBytes } from './resourceTransport'
import type { PreparedCatalog } from './preparedWebEnvironment'
import type { EffectMarkRelations } from './skillMarkRelationService'

export const usesWebInstallation = import.meta.env.VITE_WEB_INSTALLATION === '1'
const baseName = '@arcadia-eternity/data-pack-base'
const releaseUrl = () => new URL(import.meta.env.BASE_URL + 'official-content/release.json', location.href)
type Release = {
  schemaVersion: number
  version: string
  sha256: string
  defaultEnvironment: string
  environments: {
    id: string
    name: string
    packages: Record<string, string>
    sources: unknown[]
    requires?: unknown
    rules?: IndependentEnvironmentRules
  }[]
}
type Installed = { release: Release; archive: Uint8Array<ArrayBuffer> }

async function stored(key: string, installation?: Installed) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('arcadia.official-content', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('releases')
    open.onsuccess = () => resolve(open.result)
    open.onerror = () => reject(open.error)
  })
  try {
    return await new Promise<Installed | undefined>((resolve, reject) => {
      const tx = db.transaction('releases', installation ? 'readwrite' : 'readonly')
      const store = tx.objectStore('releases')
      const request = installation ? store.put(installation, key) : store.get(key)
      tx.oncomplete = () => resolve(installation ?? request.result)
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

async function install() {
  const url = releaseUrl()
  const previous = await stored(url.href)
  let release: Release
  try {
    const bytes = await readResourceBytes(url.href, {
      maxBytes: 128 * 1024,
      bundledEnvironment: true,
      cache: 'no-cache',
    })
    release = JSON.parse(new TextDecoder().decode(bytes))
  } catch (error) {
    if (!previous) throw error
    release = previous.release
  }
  try {
    const result = await prepare(release, previous)
    if (JSON.stringify(previous?.release) !== JSON.stringify(release))
      await stored(url.href, { release, archive: result.archive })
    return result
  } catch (error) {
    if (!previous || release === previous.release) throw error
    return prepare(previous.release, previous)
  }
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
  if (pkg.name !== baseName || pkg.version !== release.version) throw Error('基础包版本与环境清单不符')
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
  for (const resource of presentation.resources) {
    if (resource.kind === 'file') {
      const bytes = files.get(resource.source)
      if (!bytes) throw Error('基础包缺少文件：' + resource.source)
      verifyPresentationFile(resource, bytes)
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
