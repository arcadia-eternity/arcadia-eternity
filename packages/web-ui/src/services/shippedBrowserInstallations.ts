import { readShippedPacks, type readBundledPacks } from './bundledPacks'
import { assertEnvironmentRequirements, prepareRulesForContent } from '@arcadia-eternity/content-sdk/environment-rules'
import { canonical, environmentVersion, gameplayRevision } from '@arcadia-eternity/pack-loader/native'
import { canUpgradeShippedPacks, matchesShippedRecipe } from '@arcadia-eternity/pack-loader/browser-install'
import { matchesWorkshopSource } from '@arcadia-eternity/pack-loader/workshop'
import { nanoid } from 'nanoid'
import semver from 'semver'
import { readPreparedWebCatalog, readPreparedWebRuntime, resolveWebCatalog } from './preparedWebEnvironment'
import { readWebInstallation, readWebBase, usesWebInstallation } from './webInstallation'
import {
  isExternalBrowserEnvironment,
  type BrowserEnvironmentInfo,
  type BrowserEnvironmentMaterial,
} from './browserWorkshopLibrary'
import type { Release } from './webInstallationStore'

type Installation = { info: BrowserEnvironmentInfo; material: BrowserEnvironmentMaterial }
const baseName = '@arcadia-eternity/data-pack-base'

export function newerShippedRecipe(
  info: BrowserEnvironmentInfo,
  receipts: NonNullable<Release['packages']>,
  channelBase?: string,
) {
  const installed = info.environmentPackage
  if (!isExternalBrowserEnvironment(info) || !installed || !semver.valid(installed.version)) return
  const receipt = receipts.find(pkg => pkg.name === installed.name)
  if (
    !receipt ||
    !semver.valid(receipt.version) ||
    (channelBase
      ? receipt.version === installed.version ||
        info.id !== 'workshop:' + receipt.id ||
        !info.packages.some(pkg => pkg.name === baseName && pkg.version === channelBase)
      : !semver.gt(receipt.version, installed.version)) ||
    (semver.prerelease(receipt.version) && !semver.prerelease(installed.version)) ||
    !matchesWorkshopSource({ name: installed.name, source: { type: 'npm' } }, installed.resolved, {
      version: installed.version,
    })
  )
    return
  const direct = info.direct
  const extras = info.packages.filter(pkg => pkg.name !== installed.name && pkg.name !== baseName)
  if (
    direct.length !== 1 ||
    direct[0]?.name !== installed.name ||
    info.packages.length !== extras.length + 2 ||
    (extras.length > 0 && !canUpgradeShippedPacks(extras)) ||
    !info.packages.some(pkg => pkg.name === baseName)
  )
    return
  return receipt
}

export async function updateShippedInstallation(current: Installation, incoming: Installation): Promise<Installation> {
  const prior = current.material
  const incomingMaterial = incoming.material
  const { runtimeIdentity, presentationRevision } = incomingMaterial
  if (!runtimeIdentity || !presentationRevision) throw Error('随附环境缺少运行材料')
  const declaration =
    prior.recipeDeclaration && canonical(prior.declaration) === canonical(prior.recipeDeclaration)
      ? incomingMaterial.declaration
      : (prior.declaration ?? prior.rules)
  const { rules } = prepareRulesForContent(declaration, incomingMaterial.runtime.data)
  const revision = await gameplayRevision(runtimeIdentity, incomingMaterial.runtime.revision, rules)
  const version = environmentVersion(revision, presentationRevision)
  return {
    info: {
      ...incoming.info,
      randomTeams: rules.team?.randomPool !== undefined,
      id: current.info.id,
      name: current.info.name,
      editRevision: nanoid(),
      environmentVersion: version,
      gameplayRevision: revision,
      previousEnvironmentVersions: [
        ...new Set([...(current.info.previousEnvironmentVersions ?? []), current.info.environmentVersion]),
      ].filter(previous => previous !== version),
    },
    material: { ...incomingMaterial, declaration, rules },
  }
}

async function assembleShippedPacks(
  base: Awaited<ReturnType<typeof readWebBase>>,
  dependencies: Record<string, string>,
) {
  return assembleBundledInstallation(base, await readShippedPacks(dependencies), { id: baseName, name: baseName })
}

export async function assembleBundledInstallation(
  base: Awaited<ReturnType<typeof readWebBase>>,
  packs: Awaited<ReturnType<typeof readBundledPacks>>,
  identity: { id: string; name: string },
  signal?: AbortSignal,
) {
  const dependencies = Object.fromEntries(packs.map(pin => [pin.name, pin.version]))
  dependencies[baseName] = base.release.version
  const { assembleBrowserInstallation } = await import('@/features/workshop/browserInstall')
  const { hostArchive, replayNpmLock } = await import('@/features/workshop/upm-browser/npmLock')
  const { archiveIntegrity } = await import('@/features/workshop/packageArchive')
  const root = { dependencies: { ...dependencies, [baseName]: hostArchive } }
  const pins = Object.fromEntries(
    packs.map(({ name, version, resolved, integrity, dependencies }) => [
      'node_modules/' + name,
      { name, version, resolved, integrity, dependencies },
    ]),
  )
  const timeout = AbortSignal.timeout(120_000)
  const installation = await replayNpmLock(
    { lockfileVersion: 3, packages: { '': root, ...pins } },
    root,
    { version: base.release.version, integrity: await archiveIntegrity(base.archive), files: base.files },
    undefined,
    signal ? AbortSignal.any([signal, timeout]) : timeout,
    location => {
      const pack = packs.find(pin => 'node_modules/' + pin.name === location)
      if (!pack) throw Error('SHIPPED_DEPENDENCY_MISMATCH')
      return pack.files
    },
  )
  return assembleBrowserInstallation(
    undefined,
    {
      ...installation,
      base,
      root: { name: baseName, version: base.release.version, dependencies },
      graph: [...installation.packages.values()].map(({ manifest: { name, version }, resolved }) => ({
        name,
        version,
        ...(name !== baseName && { resolved }),
      })),
    },
    { ...identity, direct: [], shipped: true, signal },
  )
}

/** Prepare the distribution's packages as workspace receipts and materials. */
export async function shippedBrowserInstallations(shipped?: Release): Promise<Installation[]> {
  if (!usesWebInstallation) {
    const catalog = await readPreparedWebCatalog()
    if (!catalog.project || !catalog.environmentVersion || !catalog.runtimeIdentity || !catalog.rules)
      throw Error('网页环境缺少运行材料')
    return [
      {
        info: {
          id: 'workshop:' + catalog.project.id,
          randomTeams: catalog.rules.team?.randomPool !== undefined,
          name: catalog.project.name,
          environmentVersion: catalog.environmentVersion,
          gameplayRevision: catalog.gameplayRevision,
          editRevision: nanoid(),
          external: true,
          packages: catalog.packages ?? [],
          direct: [],
        },
        material: {
          runtime: await readPreparedWebRuntime(undefined, catalog.runtimeRevision),
          runtimeIdentity: catalog.runtimeIdentity,
          presentationRevision: catalog.presentationRevision,
          content: catalog.content,
          resources: catalog.resources,
          rules: catalog.rules,
          declaration: catalog.rules,
          effectIds: catalog.effectIds,
          effectMarkRelations: catalog.effectMarkRelations,
          assets: new Map(),
        },
      },
    ]
  }

  shipped ??= (await readWebInstallation()).shipped
  if (!shipped?.environments?.length || !shipped.packages?.length) throw Error('随附环境缺少发行包身份')
  const base = await readWebBase(shipped.version, AbortSignal.timeout(120_000))
  const catalog = resolveWebCatalog(base.catalog)
  const { runtimeIdentity, presentationRevision } = catalog
  if (!runtimeIdentity || !presentationRevision) throw Error('随附环境缺少运行材料')
  const shared = new Map<string, ReturnType<typeof assembleShippedPacks>>()
  return Promise.all(
    shipped.environments.map(async doc => {
      const receipt = shipped.packages!.find(pkg => pkg.id === doc.id)
      if (
        !receipt ||
        doc.sources.length ||
        (Object.keys(doc.packages).length !== 1 && !(await matchesShippedRecipe(doc))) ||
        doc.packages[base.hostPackage.name] !== base.release.version
      )
        throw Error('随附环境的发行包或依赖无效')
      assertEnvironmentRequirements(doc.requires)
      const environmentPackage = {
        name: receipt.name,
        version: receipt.version,
        resolved:
          receipt.resolved ??
          `https://registry.npmjs.org/${receipt.name}/-/${receipt.name.split('/').at(-1)}-${receipt.version}.tgz`,
      }
      const key = JSON.stringify(Object.entries(doc.packages).sort())
      if (Object.keys(doc.packages).length > 1 && !shared.has(key))
        shared.set(key, assembleShippedPacks(base, doc.packages))
      const combined = await shared.get(key)
      const material = combined?.material ?? {
        runtime: base.runtime,
        runtimeIdentity,
        presentationRevision,
        content: catalog.content,
        resources: catalog.resources,
        effectIds: catalog.effectIds,
        effectMarkRelations: catalog.effectMarkRelations,
        assets: new Map(),
      }
      const { rules } = prepareRulesForContent(doc.rules, material.runtime.data)
      const revision = await gameplayRevision(material.runtimeIdentity, material.runtime.revision, rules)
      return {
        info: {
          id: 'workshop:' + doc.id,
          randomTeams: rules.team?.randomPool !== undefined,
          name: doc.name,
          environmentVersion: environmentVersion(revision, material.presentationRevision),
          gameplayRevision: revision,
          editRevision: nanoid(),
          external: true,
          packages: [environmentPackage, ...(combined?.info.packages ?? catalog.packages ?? [])],
          direct: [environmentPackage],
          environmentPackage,
        },
        material: {
          ...material,
          rules,
          declaration: doc.rules ?? { schemaVersion: 2 },
          recipeDeclaration: doc.rules ?? { schemaVersion: 2 },
        },
      }
    }),
  )
}
