import type { EnvironmentBuildIdentity } from '@arcadia-eternity/battle/engine'
import { nativeBuildIdentity } from '@arcadia-eternity/battle/build'
import { customAlphabet, nanoid } from 'nanoid'
import { sha256Hex } from '@arcadia-eternity/const'
import {
  assertEnvironmentRequirements,
  prepareRulesForContent,
  validateEnvironmentRuleDeclaration,
} from '@arcadia-eternity/content-sdk/environment-rules'
import {
  LocalizedPackageNameSchema,
  PresentationManifestSchema,
  parseWithErrors,
  type PresentationManifest,
} from '@arcadia-eternity/schema'
import {
  buildDisplayCatalogInBatches,
  canonical,
  buildDisplayLocales,
  createDraft,
  digestJson,
  environmentVersion,
  gameplayRevision,
  mapPresentationResources,
  parseDraft,
} from '@arcadia-eternity/pack-loader/native'
import {
  assembleInstallation,
  installationDigest,
  installationPresentationDigest,
  contentDependencies,
  checkArcadiaVersion,
  readManifest,
  validatePackagePresentations,
  validatePrebuiltEffectModule,
  type InstalledNpmPackage,
} from '@arcadia-eternity/pack-loader/browser-install'
import { captureBrowserRoomEnvironment } from '@/services/browserRoomEnvironment'
import type {
  PersonalEnvironmentReference,
  RoomEnvironmentShare,
  ServerEnvironmentContent,
} from '@arcadia-eternity/protocol'
import type { ManagedEnvironmentDocument } from '@/types/management'
import type { ReportProgress } from '../content/installProgress'
import type { DependencyPreview } from '../content/environmentUpdates'
import type { IndependentEnvironmentRules } from '@arcadia-eternity/const'
import { libraryDependencySpec, planPackageJoin, type PackageEnvironmentTarget } from '../content/packageTarget'
import {
  availableVersions,
  dependencySource,
  matchesWorkshopSource,
  npmVersionLister,
  parseDependencySpec,
  planDependencyUpdates,
  ruleChanges,
  verifyWorkshopDependencies,
  resolveWorkshopTarget,
  roomWorkshopLock,
  satisfiesSpec,
  workshopDependencySpec,
  type DependencySelection,
  type WorkshopGraphPackage,
  type WorkshopView,
  type WorkshopInstallTarget,
} from '@arcadia-eternity/pack-loader/workshop'
import { readPreparedWebCatalog, readPreparedWebRuntime, resolveWebCatalog } from '@/services/preparedWebEnvironment'
import {
  browserDeclarations,
  isExternalBrowserEnvironment,
  listBrowserEnvironments,
  readBrowserInstallation,
  saveBrowserEnvironment,
  updateBrowserEnvironmentRelease,
  type BrowserEnvironmentMaterial,
} from '@/services/browserWorkshopLibrary'
import { readEnvironmentJson } from '@/services/serverEnvironment'
import { captureBrowserSkins } from './skinMaterial'
import { capturePackageResource } from './packageArchive'
import { validateEnvironmentContent } from '@/services/serverContentValidation'
import { installationCheckpoint } from '@/services/installationTasks'
import { baseName, readNpmLock, type BrowserInstallation, type BrowserPackageTarget } from './upm-browser/npmLock'
import { installWorkshopPackages } from './upm-browser/install'
import { browserWorkshopLockRegistry, readPackageSources } from '@/services/packageSources'
import { workshopVersionSource } from '@/types/workshop'
import semver, { validRange } from 'semver'

const newEnvironmentId = customAlphabet('0123456789abcdefghijklmnopqrstuvwxyz', 21)

export async function applyLocalRules(material: BrowserEnvironmentMaterial, document: ManagedEnvironmentDocument) {
  const { runtimeIdentity, presentationRevision, runtime } = material
  if (!runtimeIdentity || !presentationRevision) throw Error('环境缺少运行材料')
  assertEnvironmentRequirements(document.requires)
  const declaration = validateEnvironmentRuleDeclaration(document.rules)
  const { rules } = prepareRulesForContent(declaration, runtime.data)
  const revision = await gameplayRevision(runtimeIdentity, runtime.revision, rules)
  return {
    info: {
      id: 'workshop:' + document.id,
      name: document.name,
      editRevision: nanoid(),
      gameplayRevision: revision,
      environmentVersion: environmentVersion(revision, presentationRevision),
    },
    material: { ...material, requires: document.requires, declaration, rules },
  }
}

export interface BrowserEditRequest extends Partial<DependencySelection> {
  report?: ReportProgress
  document: ManagedEnvironmentDocument
  expectedRevision: string | null
  copyFrom?: { id: string; revision: string }
  /** Resolve every declaration again instead of replaying the environment's lock. */
  updateDependencies?: boolean
}

export interface RoomWorkshopRequest {
  workshopLock?: string
  workshop: NonNullable<RoomEnvironmentShare['workshop']>
  reference: PersonalEnvironmentReference
}

export async function editTransferredEnvironment(request: BrowserEditRequest) {
  const { document, expectedRevision, copyFrom } = request
  const id = expectedRevision ? 'workshop:' + document.id : copyFrom?.id
  if (!id || request.updateDependencies || request.versions) return
  const { info, material } = await readBrowserInstallation(id)
  const copyInstalled =
    expectedRevision === null && info.environmentPackage && material.lockfile && material.transferFiles
  if ((!material.imported && !copyInstalled) || canonical(document.packages) !== canonical(browserDeclarations(info)))
    return
  if (info.editRevision !== (expectedRevision ?? copyFrom?.revision)) throw Error('环境已修改，请刷新后重试')
  const { EnvironmentDocumentV2Schema } = await import('@arcadia-eternity/content-sdk/environment-transfer')
  const next = await applyLocalRules(material, EnvironmentDocumentV2Schema.parse(document))
  await saveBrowserEnvironment({ ...info, ...next.info, external: false }, next.material, expectedRevision)
  return { browserEnvironmentId: next.info.id }
}

async function readInstallInputs(id: string, revision: string) {
  const { info, material } = await readBrowserInstallation(id)
  if (info.editRevision !== revision) throw new Error('环境已更改，请重新选择。')
  return {
    info,
    declaration: material.declaration,
    rules: material.rules,
    recipeDeclaration: material.recipeDeclaration,
    lockfile: material.lockfile,
    transferFiles: material.transferFiles,
    imported: material.imported,
  }
}

export async function installBrowserProject(
  view: WorkshopView,
  target: WorkshopInstallTarget,
  alias?: string,
  destination?: PackageEnvironmentTarget,
  report?: ReportProgress,
  preview = false,
) {
  if (!destination && alias && !/^[a-z0-9][a-z0-9_-]{0,79}$/.test(alias)) throw new Error('环境标识无效')
  if (
    destination &&
    (!destination.name.trim() ||
      destination.name.length > 80 ||
      (destination.revision === null
        ? !/^[a-z0-9][a-z0-9_-]{0,79}$/.test(destination.id)
        : !destination.id.startsWith('workshop:')))
  )
    throw new Error('目标环境无效')
  if (target.project.kind === 'skin') throw Error('皮肤请安装到皮肤库')
  if (target.project.kind === 'package' && !destination) throw new Error('请选择目标环境')
  if (target.project.kind === 'environment' && destination && !destination.revision)
    throw new Error('环境发行包需要独立安装')
  const prior = destination?.revision ? await readInstallInputs(destination.id, destination.revision) : undefined
  if (prior?.imported && destination && target.project.kind === 'package' && target.project.name !== baseName) {
    const { prepareWorkshopPackage, joinBrowserPackage } = await import('./browserPackageLibrary')
    const version = prior.info.packages.find(pkg => pkg.name === baseName)?.version
    const entry = await prepareWorkshopPackage(view, target, report, version)
    const result = await joinBrowserPackage(destination, entry, report)
    return { browserEnvironmentId: result.browserEnvironmentId, plan: undefined }
  }
  const updatingRelease = target.project.kind === 'environment' && !!prior
  if (
    updatingRelease &&
    (!isExternalBrowserEnvironment(prior.info) || prior.info.environmentPackage?.name !== target.project.name)
  )
    throw new Error('更新版本必须属于同一环境项目')
  if (target.project.kind === 'package' && destination && prior)
    destination = planPackageJoin(destination, {
      id: prior.info.id,
      name: prior.info.name,
      revision: prior.info.editRevision,
      copyOnJoin: isExternalBrowserEnvironment(prior.info),
    }).destination
  const joined = workshopDependencySpec(target.project, target.version)
  const declared = prior ? { ...browserDeclarations(prior.info) } : {}
  // A release update follows the base its recipe locks.
  if (updatingRelease) delete declared[baseName]
  const requested = Object.entries({
    ...declared,
    [target.project.name]:
      target.project.kind === 'package'
        ? libraryDependencySpec({
            name: target.project.name,
            version: target.version,
            source: { kind: 'npm', spec: target.project.name + '@' + joined },
          })
        : joined,
  }).map(([name, spec]) => ({ name, spec }))
  const followsRecipe = prior?.recipeDeclaration && canonical(prior.declaration) === canonical(prior.recipeDeclaration)
  return prepareBrowserProject(
    view,
    requested,
    prior,
    destination,
    alias,
    followsRecipe ? undefined : prior?.declaration,
    updatingRelease,
    false,
    {
      report,
      preview,
      selected: target.project.kind === 'package' ? { [target.project.name]: target.version } : undefined,
    },
  )
}

export async function rebuildBrowserProject(
  view: WorkshopView,
  {
    document,
    expectedRevision,
    copyFrom,
    updateDependencies = false,
    report,
    versions,
    sourceChanges,
  }: BrowserEditRequest,
) {
  const id = document.id.replace(/^workshop:/, '')
  const prior =
    expectedRevision !== null
      ? await readInstallInputs('workshop:' + id, expectedRevision)
      : copyFrom && (await readInstallInputs(copyFrom.id, copyFrom.revision))
  if (expectedRevision !== null && prior && isExternalBrowserEnvironment(prior.info))
    throw new Error('环境为只读，请先复制环境')
  let packages = document.packages
  if (versions) {
    if (
      !prior ||
      expectedRevision === null ||
      canonical(browserDeclarations(prior.info)) !== canonical(document.packages)
    )
      throw new Error('环境已更改，请重新检查。')
    packages = planDependencyUpdates(document.packages, { versions, sourceChanges }).packages
  }
  return prepareBrowserProject(
    view,
    Object.entries(packages).map(([name, spec]) => ({ name, spec })),
    prior,
    { id: expectedRevision === null ? id : 'workshop:' + id, name: document.name, revision: expectedRevision },
    undefined,
    document.rules,
    false,
    updateDependencies,
    { report, selected: versions, sourceChanges, preview: !!versions },
  )
}

/** Newest client-compatible base release in range, preferring one this browser already holds. */
async function resolveBrowserBase(
  view: WorkshopView,
  range: string,
  installed: string | undefined,
  update: boolean,
): Promise<string> {
  if (!update && installed && semver.satisfies(installed, range)) return installed
  const catalog = await readPreparedWebCatalog()
  const local = [
    ...(catalog.packages ?? []).filter(pkg => pkg.name === baseName).map(pkg => pkg.version),
    ...(await listBrowserEnvironments()).flatMap(env =>
      env.packages.filter(pkg => pkg.name === baseName).map(pkg => pkg.version),
    ),
  ]
  const held = semver.maxSatisfying(local, range)
  if (held && !update) return held
  const project = view.index.projects.find(item => item.name === baseName)
  if (!project) throw new Error('工坊索引缺少基础包')
  const published = availableVersions(
    view.index,
    project,
    await npmVersionLister(readPackageSources().npmRegistry)(project, AbortSignal.timeout(30_000)),
  )
    .filter(row => row.updateEligible !== false)
    .map(row => row.version)
  const newest = semver.maxSatisfying([...published, ...(held ? [held] : [])], range)
  if (!newest) throw new Error('没有满足 ' + range + ' 的基础包版本')
  return newest
}

async function prepareBrowserProject(
  view: WorkshopView,
  requested: { name: string; spec: string }[],
  prior: Awaited<ReturnType<typeof readInstallInputs>> | undefined,
  destination?: PackageEnvironmentTarget,
  alias?: string,
  declaration?: IndependentEnvironmentRules,
  updatingRelease = false,
  updateDependencies = false,
  {
    report,
    selected,
    preview,
    sourceChanges = {},
  }: {
    report?: ReportProgress
    selected?: Record<string, string>
    preview?: boolean
    sourceChanges?: Record<string, string>
  } = {},
) {
  report?.({ stage: 'resolving' })
  const base = await readPreparedWebCatalog()
  const webBaseVersion = base.packages?.find(pkg => pkg.name === baseName)?.version
  if (!webBaseVersion || base.packages?.length !== 1) throw new Error('此网页发行版缺少独立的基础包')
  const priorBaseVersion = prior?.info.packages.find(pkg => pkg.name === baseName)?.version
  const baseSpec = requested.find(row => row.name === baseName)?.spec
  const baseVersion =
    selected?.[baseName] ??
    (baseSpec
      ? await resolveBrowserBase(view, validRange(baseSpec) ?? '*', priorBaseVersion, updateDependencies)
      : (priorBaseVersion ?? webBaseVersion))
  const direct = prior ? prior.info.direct : []
  const previous = preview && selected && prior ? browserDeclarations(prior.info) : undefined
  const previousPins = previous && prior?.lockfile ? readNpmLock(prior.lockfile).packages : undefined
  const retained = new Map<string, WorkshopGraphPackage>()
  const isRetained = (row: WorkshopGraphPackage) => {
    const old = retained.get(row.name)
    return !!old && old.version === row.version && old.resolved === row.resolved
  }
  const targets: BrowserPackageTarget[] = requested.map(({ name, spec: dependencySpec }) => {
    if (name === baseName) {
      if (Object.hasOwn(sourceChanges, name)) throw new Error('基础包需要 npm 来源')
      return resolveWorkshopTarget(view, name, baseVersion)
    }
    const spec = parseDependencySpec(dependencySpec)
    if (!spec) throw new Error('环境依赖来源无效：' + name)
    const range = spec.type === 'range' || spec.type === 'git' ? spec.range : undefined
    const current = prior?.info.packages.find(pkg => pkg.name === name)?.version
    // Identify the project before UPM resolves the declaration to a release.
    const version =
      selected?.[name] ??
      (current && (!range || semver.satisfies(current, range)) ? current : range && semver.minVersion(range)?.version)
    const target = resolveWorkshopTarget(view, name, version ?? current ?? '0.0.0')
    const old = direct.find(row => row.name === name)
    const source = workshopVersionSource(target.project.source)
    const oldSource = previous && dependencySource(previous[name])
    if (previous && oldSource && oldSource !== source) {
      const pin = previousPins?.['node_modules/' + name]
      if (
        !old ||
        !pin ||
        pin.version !== old.version ||
        pin.resolved !== old.resolved ||
        !satisfiesSpec(old.version, previous[name], old.resolved) ||
        (oldSource === 'npm' &&
          !matchesWorkshopSource({ name, source: { type: 'npm' } }, old.resolved, {
            version: old.version,
            npmRegistry: browserWorkshopLockRegistry(),
          }))
      )
        throw new Error('环境依赖与安装记录不符：' + name)
      if (selected && Object.hasOwn(selected, name)) {
        if (sourceChanges[name] !== source || dependencySource(dependencySpec) !== source)
          throw new Error('工坊来源已更改，请重新检查：' + name)
      } else retained.set(name, old)
      return { ...target, dependencySpec }
    }
    if (Object.hasOwn(sourceChanges, name)) throw new Error('工坊来源已更改，请重新检查：' + name)
    if (spec.type === 'git' && (target.project.source.type !== 'git' || target.project.source.url !== spec.repository))
      throw new Error('环境依赖的来源已更改：' + name)
    if (
      old &&
      !matchesWorkshopSource(target.project, old.resolved, {
        version: old.version,
        npmRegistry: browserWorkshopLockRegistry(),
      })
    )
      throw new Error('环境依赖的来源已更改：' + name)
    return { ...target, dependencySpec }
  })
  if (!targets.length || targets.filter(item => item.project.kind === 'environment').length > 1)
    throw new Error('请选择内容包，且最多保留一个环境配方')
  const seed = targets.find(item => item.project.kind === 'environment') ?? targets[0]!
  const previousRecipe = direct.find(row =>
    view.index.projects.some(project => project.kind === 'environment' && project.name === row.name),
  )
  const reuseLock = previousRecipe
    ? previousRecipe.name === seed.project.name && previousRecipe.version === seed.version
    : seed.project.kind !== 'environment'
  const additions = targets.filter(item => item !== seed)
  const pins = Object.fromEntries(
    targets.flatMap(item =>
      selected?.[item.project.name] ? [[item.project.name, workshopDependencySpec(item.project, item.version)]] : [],
    ),
  )
  const installation = await installWorkshopPackages(
    view,
    seed,
    baseVersion,
    additions,
    reuseLock && !updateDependencies ? prior?.lockfile : undefined,
    false,
    new Map(),
    updateDependencies,
    {
      report,
      pins,
      changeBase: baseVersion !== priorBaseVersion,
      isRetained,
      retainedFiles: retained.size ? prior?.transferFiles : undefined,
    },
  )
  const originalSeed = direct.find(row => row.name === seed.project.name && row.version === seed.version)
  if (
    seed.project.kind === 'environment' &&
    originalSeed?.resolved &&
    installation.graph[0]?.resolved !== originalSeed.resolved
  )
    throw new Error('环境配方的发行来源已更改：' + seed.project.name)
  report?.({ stage: 'preparing' })
  const { info, material } = await assembleBrowserProject(
    base,
    seed,
    installation,
    targets,
    destination,
    alias,
    declaration,
  )
  const skins = await captureBrowserSkins(view, installation, material.assets)
  const commit = async (notify = report) => {
    notify?.({ stage: 'committing' })
    if (updatingRelease && destination?.revision)
      await updateBrowserEnvironmentRelease(info, { ...material, skins }, destination.revision)
    else
      await saveBrowserEnvironment(
        {
          ...info,
          dependencySpecs: Object.fromEntries(requested.map(row => [row.name, row.spec])),
          external: !destination && !!info.environmentPackage,
        },
        { ...material, skins },
        destination?.revision ?? null,
      )
  }
  let plan: DependencyPreview | undefined
  if (preview && prior && (selected || updatingRelease)) {
    const versions = (packages?: ReturnType<typeof readNpmLock>['packages']) =>
      new Map(
        Object.entries(packages ?? {})
          .filter(([location]) => location)
          .map(([location, pkg]) => [location.slice('node_modules/'.length), pkg.version]),
      )
    const oldPins = previousPins ?? (prior.lockfile ? readNpmLock(prior.lockfile).packages : undefined)
    const nextPins = material.lockfile ? readNpmLock(material.lockfile).packages : undefined
    const before = versions(oldPins)
    const after = versions(nextPins)
    for (const pkg of prior.info.packages) if (!before.has(pkg.name)) before.set(pkg.name, pkg.version)
    for (const pkg of info.packages) if (!after.has(pkg.name)) after.set(pkg.name, pkg.version)
    for (const [name, version] of Object.entries(selected ?? {}))
      if (
        after.get(name) !== version ||
        !(semver.gt(version, before.get(name)!) || (Object.hasOwn(sourceChanges, name) && version === before.get(name)))
      )
        throw new Error('版本已变更，请重新检查。')
    if (selected)
      for (const { name } of requested) {
        if (Object.hasOwn(selected, name)) continue
        const location = 'node_modules/' + name
        const old = oldPins?.[location]
        const next = nextPins?.[location]
        if (
          before.get(name) !== after.get(name) ||
          (name !== baseName && (old?.resolved !== next?.resolved || old?.integrity !== next?.integrity))
        )
          throw new Error('未选择的依赖发生变化：' + name)
      }
    const changes = [...new Set([...before.keys(), ...after.keys()])].flatMap(name => {
      const source = Object.hasOwn(sourceChanges, name) ? sourceChanges[name] : undefined
      return before.get(name) === after.get(name) && !source
        ? []
        : [{ name, before: before.get(name), after: after.get(name), ...(source && { source }) }]
    })
    const expires = Date.now() + 10 * 60_000
    plan = {
      changes,
      ...(updatingRelease && { rules: ruleChanges(prior.rules, material.rules) }),
      async apply(notify) {
        if (Date.now() >= expires) throw new Error('预览已过期，请重新检查。')
        notify({ stage: 'verifying' })
        const { refreshBrowserInstallIndex } = await import('./workshopSource')
        const fresh = await refreshBrowserInstallIndex()
        if (fresh.freshness !== 'fresh') throw new Error('索引已过期，请重新检查。')
        for (const item of targets) {
          const project = resolveWorkshopTarget(fresh, item.project.name, item.version).project
          if (project.id !== item.project.id || canonical(project.source) !== canonical(item.project.source))
            throw new Error('环境依赖的来源已更改：' + item.project.name)
        }
        verifyWorkshopDependencies(fresh, installation.graph, {
          hostProvided: row => row.name === baseName || isRetained(row),
          npmRegistry: browserWorkshopLockRegistry(),
        })
        await commit(notify)
      },
    }
  } else await commit()
  return { browserEnvironmentId: info.id, ...(plan && { plan }) }
}

async function assembleBrowserProject(
  base: Awaited<ReturnType<typeof readPreparedWebCatalog>>,
  target: WorkshopInstallTarget,
  installation: BrowserInstallation,
  targets: WorkshopInstallTarget[],
  destination?: PackageEnvironmentTarget,
  alias?: string,
  overrideRules?: IndependentEnvironmentRules,
) {
  if ((target.project.kind === 'environment') !== !!installation.root.arcadiaEnvironment)
    throw new Error('工坊项目类型与发行内容不符')
  const id = destination
    ? destination.revision === null
      ? 'workshop:' + destination.id
      : destination.id
    : 'workshop:' + (alias ?? newEnvironmentId())
  const name = destination?.name ?? (alias ?? target.project.title) + ' ' + target.version
  return assembleBrowserInstallation(base, installation, {
    id,
    name,
    direct: targets.map(item => item.project.name),
    rules: overrideRules,
  })
}

export async function assembleBrowserInstallation(
  base: Awaited<ReturnType<typeof readPreparedWebCatalog>> | undefined,
  { base: official, root, packages, graph, lockfile, transferFiles }: BrowserInstallation,
  {
    id,
    name,
    direct,
    rules: overrideRules,
    shipped = false,
    signal,
  }: {
    id: string
    name: string
    direct: string[]
    rules?: IndependentEnvironmentRules
    shipped?: boolean
    signal?: AbortSignal
  },
) {
  const checkpoint = installationCheckpoint(signal)
  signal?.throwIfAborted()
  const recipe = root.arcadiaEnvironment
  if (recipe) {
    checkArcadiaVersion(root.name, root.engines)
    if (![1, 2].includes(recipe.schemaVersion) || !Array.isArray(recipe.sources) || recipe.sources.length)
      throw new Error('浏览器需要已发行、无需本地源码的环境')
    assertEnvironmentRequirements(recipe.requires)
  }
  if (official) base = resolveWebCatalog(official.catalog)
  const installed: InstalledNpmPackage[] = []
  if (base) {
    const basePackage = base.packages?.find(pkg => pkg.name === baseName)
    if (!basePackage) throw new Error('此网页发行版缺少独立的基础包')
    installed.push(
      official?.hostPackage ?? {
        name: baseName,
        version: basePackage.version,
        displayName: basePackage.displayName,
        location: 'node_modules/' + baseName,
        officialHost: 'base',
        dependencies: {},
        presentation: { version: 2, defaultLocale: 'zh-CN', bindings: [], locales: {}, resources: base.resources },
      },
    )
  }
  const presentations: { namespace: string; manifest: PresentationManifest }[] = []
  const resources = [...(base?.resources ?? [])]
  const urls = new Map(resources.map(item => ['base/' + item.id, item.source]))
  const assets = new Map<string, Blob>()
  const namespaces = new Set(['base']),
    projects = new Set(['base'])
  const names = new Set([baseName])
  for (const [location, pkg] of packages) {
    await checkpoint()
    const name = pkg.manifest.name
    const raw = pkg.manifest
    checkArcadiaVersion(name, raw.engines)
    if (raw.arcadiaEnvironment) {
      if (raw !== root || raw.arcadia) throw new Error('环境依赖必须为内容包')
      continue
    }
    if (name === baseName) continue
    const entry: InstalledNpmPackage = { name, version: raw.version, location, dependencies: pkg.dependencies }
    installed.push(entry)
    if (raw.arcadia === undefined) {
      if (raw === root) throw new Error('工坊项目缺少内容包声明：' + name)
      continue
    }
    if (names.has(name)) throw new Error('环境中存在多份同名内容包：' + name)
    names.add(name)
    const manifest = readManifest(raw.arcadia)
    if (raw.arcadiaDisplayName !== undefined)
      entry.displayName = parseWithErrors(LocalizedPackageNameSchema, raw.arcadiaDisplayName)
    const { projectId, namespace } = manifest
    if (projects.has(projectId) || namespaces.has(namespace)) throw new Error('重复的工坊包身份：' + name)
    projects.add(projectId)
    namespaces.add(namespace)
    const data = await pkg.readJson(manifest.content)
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('内容文档无效：' + name)
    const draft = parseDraft({ ...createDraft(projectId, name, namespace), ...data })
    if (
      draft.project.id !== projectId ||
      draft.project.namespace !== namespace ||
      draft.dependencies.length ||
      draft.requirements.length
    )
      throw new Error('工坊包身份或依赖声明不一致：' + name)
    entry.manifest = manifest
    entry.draft = draft
    if (!manifest.presentation) continue
    const presentation = parseWithErrors(PresentationManifestSchema, await pkg.readJson(manifest.presentation))
    entry.presentation = presentation
    presentations.push({ namespace, manifest: presentation })
    for (const resource of presentation.resources) {
      const key = namespace + '/' + resource.id
      if (urls.has(key)) throw new Error('重复的资源标识：' + key)
      const source = await capturePackageResource(resource, path => pkg.read(path), assets)
      urls.set(key, source)
      resources.push({ ...resource, id: namespace + ':' + resource.id, source })
    }
  }
  if (shipped) installed.sort((left, right) => (left.location < right.location ? -1 : 1))
  const byLocation = new Map(installed.map(pkg => [pkg.location, pkg]))
  await checkpoint()
  validatePackagePresentations(installed)
  await checkpoint()
  const [runtime, authoring] = base
    ? await Promise.all([
        official?.runtime ?? readPreparedWebRuntime(undefined, base.runtimeRevision),
        official?.authoring ??
          readEnvironmentJson<{ build: EnvironmentBuildIdentity; effectIds: string[] }>(
            new URL(import.meta.env.BASE_URL + 'dist/catalog.json', document.baseURI).href,
            fetch,
          ),
      ])
    : [undefined, undefined]
  const assembled = await assembleInstallation(
    shipped && official
      ? official.shippedHost
      : {
          build: authoring?.build ?? nativeBuildIdentity,
          base: runtime?.data ?? { species: [], skills: [], marks: [] },
          templates: [],
          effectIds: authoring?.effectIds,
          effectModules: runtime?.modules,
        },
    {
      packages: installed,
      members: installed
        .filter(pkg => pkg.manifest || pkg.officialHost)
        .map(pkg => ({ name: pkg.name, dependencies: contentDependencies(pkg, byLocation) })),
      digest: shipped
        ? await installationDigest(installed)
        : await digestJson(
            [...packages.values()].map(pkg => [
              pkg.location,
              pkg.manifest.version,
              pkg.resolved,
              pkg.integrity ?? null,
              pkg.dependencies,
            ]),
          ),
    },
    {},
    async pkg => {
      const file = pkg.manifest!.effectArtifact
      if (!file) throw new Error('此包缺少预构建的 Effect：' + pkg.name)
      return validatePrebuiltEffectModule(await packages.get(pkg.location)!.readJson(file), pkg.name)
    },
    async (pkg, hash, path) => {
      const bytes = await packages.get(pkg.location)!.read(path)
      if (sha256Hex(bytes) !== hash) throw new Error('内容素材校验失败：' + path)
      return bytes
    },
    checkpoint,
  )
  await checkpoint()
  const display = await buildDisplayCatalogInBatches(checkpoint, assembled.data, [], presentations, {
    includeRuleDetails: true,
  })
  for (const kind of ['species', 'skills', 'marks'] as const) {
    const baseRows = new Map(base?.content[kind].map(row => [row.id, row.presentation]))
    for (const row of display[kind]) {
      if (baseRows.has(row.id)) {
        const presentation = baseRows.get(row.id)
        if (presentation) row.presentation = presentation
      } else if (row.presentation)
        row.presentation = mapPresentationResources(row.presentation, ref => {
          const key = typeof ref === 'string' ? row.id.split(':')[0] + '/' + ref : ref.namespace + '/' + ref.id
          const url = urls.get(key)
          if (!url) throw new Error('未找到展示资源：' + key)
          return url
        })
    }
  }
  const locales = buildDisplayLocales(presentations, base?.content.locales?.bundles ?? {}, assembled.data)
  const content: ServerEnvironmentContent = { ...display, locales }
  content.effectIds = base?.effectIds ?? []
  content.effectMarkRelations = base?.effectMarkRelations ?? {}
  await checkpoint()
  validateEnvironmentContent(content, { includeRuleDetails: true })
  await checkpoint()
  const declaration = overrideRules ?? (recipe ? recipe.rules : base?.rules)
  const { rules } = prepareRulesForContent(declaration, assembled.data)
  const runtimeIdentity = {
    kind: 'native-v4' as const,
    coreBuildId: assembled.build.coreBuildId,
    registryBuildId: assembled.build.registryBuildId,
    contentRevision: assembled.revision,
  }
  const revision = await gameplayRevision(runtimeIdentity, assembled.sandbox.revision, rules)
  await checkpoint()
  const presentationRevision = shipped
    ? await installationPresentationDigest(installed)
    : await digestJson({ content, resources })
  const version = environmentVersion(revision, presentationRevision)
  const receipt = graph.map(item => {
    const pkg = installed.find(pkg => pkg.name === item.name)
    return {
      ...item,
      ...(pkg?.manifest && { namespace: pkg.manifest.namespace, projectId: pkg.manifest.projectId }),
      ...(pkg?.displayName && { displayName: pkg.displayName }),
    }
  })
  const environmentRoot = recipe ? graph.find(item => item.name === root.name) : undefined
  const environmentPackage = recipe
    ? {
        name: root.name,
        version: root.version,
        ...(environmentRoot?.resolved && { resolved: environmentRoot.resolved }),
      }
    : undefined
  return {
    info: {
      id,
      name,
      environmentVersion: version,
      gameplayRevision: revision,
      packages: receipt,
      editRevision: nanoid(),
      ...(environmentPackage && { environmentPackage }),
      direct: direct.map(name => receipt.find(row => row.name === name)!),
    },
    material: {
      content,
      resources,
      assets,
      lockfile,
      transferFiles,
      runtime: assembled.sandbox,
      runtimeIdentity,
      presentationRevision,
      declaration: validateEnvironmentRuleDeclaration(declaration ?? rules),
      ...(recipe && { recipeDeclaration: validateEnvironmentRuleDeclaration(recipe.rules ?? { schemaVersion: 2 }) }),
      effectIds: base?.effectIds ?? [],
      rules,
      effectMarkRelations: base?.effectMarkRelations,
    },
  }
}

export async function prepareRoomWorkshop(view: WorkshopView, request: RoomWorkshopRequest) {
  const { workshop, reference } = request
  const base = await readPreparedWebCatalog()
  const baseVersion = base.packages?.find(pkg => pkg.name === baseName)?.version
  if (!baseVersion || base.packages?.length !== 1) throw new Error('此网页缺少独立基础包')
  const lockfile = request.workshopLock ? roomWorkshopLock(request.workshopLock, view) : undefined
  const declaration = lockfile ? readNpmLock(lockfile).packages[''].dependencies : undefined
  const lockedDependencies = new Map(Object.entries(declaration ?? {}))
  const targets = workshop.map(({ name, version, resolved }) => {
    const target = resolveWorkshopTarget(view, name, version)
    if (
      !matchesWorkshopSource(target.project, resolved, {
        version,
        npmRegistry: browserWorkshopLockRegistry(),
      })
    )
      throw new Error('WORKSHOP_SOURCE_MISMATCH')
    // A room pin identifies the installed release. Its declaration can contain a version range.
    const dependencySpec = lockedDependencies.get(name)
    if (dependencySpec && target.project.kind === 'package' && name !== baseName) {
      if (!satisfiesSpec(version, dependencySpec, resolved)) throw new Error('WORKSHOP_SOURCE_MISMATCH')
      return { ...target, dependencySpec }
    }
    return target
  })
  const seed = targets.find(item => item.project.kind === 'environment') ?? targets[0]
  if (!seed) throw new Error('房间缺少工坊来源')
  const installation = await installWorkshopPackages(
    view,
    seed,
    baseVersion,
    targets.filter(item => item !== seed),
    lockfile,
    true,
    new Map(workshop.map(({ name, resolved }) => [name, resolved])),
  )
  for (const pin of workshop) {
    if (
      !installation.graph.some(
        row => row.name === pin.name && row.version === pin.version && row.resolved === pin.resolved,
      )
    )
      throw new Error('工坊发行来源或版本已变化，请从房主获取')
  }
  const { info, material } = await assembleBrowserProject(base, seed, installation, targets)
  material.rules = reference.rules ?? material.rules
  const { bundle } = await captureBrowserRoomEnvironment(info, material)
  if (bundle.descriptor.id !== reference.descriptor.id) throw new Error('工坊材料与本房版本不一致，请从房主获取')
  return { bundle }
}
