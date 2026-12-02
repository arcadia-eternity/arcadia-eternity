import { readElementCatalog, readSkillParameterCatalog } from '@arcadia-eternity/const'
import { prepareRulesForContent } from '@arcadia-eternity/content-sdk/environment-rules'
import { canonical, digestJson, environmentVersion, gameplayRevision } from '@arcadia-eternity/pack-loader/native'
import type {
  ManagedEnvironment,
  ManagedEnvironmentDocument,
  ManagedReadyEnvironmentInstallation,
} from '@arcadia-eternity/protocol'
import {
  browserDirectPackages,
  readBrowserInstallation,
  renameBrowserEnvironment,
  saveBrowserEnvironment,
  type BrowserEnvironmentMaterial,
} from '@/services/browserWorkshopLibrary'
import { readPreparedWebCatalog, readPreparedWebRuntime } from '@/services/preparedWebEnvironment'
import { openInstaller } from '../workshop/installNavigation'

const baseName = '@arcadia-eternity/data-pack-base'
type Installation = Awaited<ReturnType<typeof readBrowserInstallation>>

export function browserEditorSnapshot({ info, material }: Installation) {
  const direct = browserDirectPackages(info).filter(row => row.name !== baseName)
  const revision = info.editRevision ?? info.environmentVersion
  const document: ManagedEnvironmentDocument = {
    schemaVersion: 2,
    id: info.id,
    name: info.name,
    packages: Object.fromEntries(direct.map(row => [row.name, row.version])),
    sources: [baseName],
    requires: {},
    rules: material.declaration ?? material.rules,
  }
  const { species, skills, marks, enhancements } = material.content
  const installation: ManagedReadyEnvironmentInstallation = {
    installationId: info.id,
    workspaceId: 'browser',
    environmentId: info.id,
    document,
    draftRevision: revision,
    environmentVersion: info.environmentVersion,
    contentRevision: material.runtime.revision,
    status: 'ready',
    createdAt: 0,
    packages: info.packages,
    contentCatalog: { species, skills, marks, stages: enhancements ?? [] },
    elementCatalog: readElementCatalog(material.runtime.data),
    skillParameters: readSkillParameterCatalog(material.runtime.data),
  }
  const environment: ManagedEnvironment = { document, revision }
  return { installation, environment }
}

export async function applyBrowserEnvironmentEdit(
  current: Installation,
  original: ManagedEnvironmentDocument,
  document: ManagedEnvironmentDocument,
) {
  document.name = document.name.trim()
  if (!document.name || document.name.length > 80 || document.id !== current.info.id) throw new Error('目标环境无效')
  const { info } = current
  const revision = info.editRevision ?? info.environmentVersion
  const packagesChanged = canonical(document.packages) !== canonical(original.packages)
  if (!packagesChanged && canonical(original.rules) === canonical(document.rules))
    return renameBrowserEnvironment(info.id, revision, document.name)
  if (Object.hasOwn(document.packages, baseName)) throw new Error('此浏览器使用网页内置的基础包')
  // Open the isolated installer within the original click when npm must resolve a new graph.
  if (Object.keys(document.packages).length && (packagesChanged || !current.material.runtimeIdentity)) {
    await openInstaller({ document, expectedRevision: revision })
    return
  }

  let material = current.material
  let packages = info.packages
  let direct = info.direct
  if (packagesChanged || !material.runtimeIdentity) {
    const base = await readPreparedWebCatalog()
    if (!base.runtimeIdentity || base.packages?.length !== 1 || base.packages[0]?.name !== baseName)
      throw new Error('此网页发行版缺少独立的基础包')
    if (
      !packagesChanged &&
      !info.packages.some(pkg => pkg.name === baseName && pkg.version === base.packages![0]!.version)
    )
      throw new Error('已安装的基础包与网页版本不同，请重新安装此环境')
    material = {
      runtime: await readPreparedWebRuntime(undefined, 'environment', base.runtimeRevision),
      runtimeIdentity: base.runtimeIdentity,
      presentationRevision: base.presentationRevision,
      resources: base.resources,
      content: base.content,
      rules: document.rules,
      assets: new Map(),
      effectMarkRelations: base.effectMarkRelations,
    }
    packages = base.packages
    direct = []
  }
  const { rules } = prepareRulesForContent(document.rules, material.runtime.data)
  const gameplay = await gameplayRevision(material.runtimeIdentity!, material.runtime.revision, rules)
  const presentationRevision =
    material.presentationRevision ?? (await digestJson({ content: material.content, resources: material.resources }))
  const version = environmentVersion(gameplay, presentationRevision)
  const next: BrowserEnvironmentMaterial = { ...material, rules, presentationRevision, declaration: document.rules }
  await saveBrowserEnvironment(
    {
      ...info,
      name: document.name,
      editRevision: crypto.randomUUID(),
      packages,
      direct,
      gameplayRevision: gameplay,
      environmentVersion: version,
    },
    next,
    revision,
  )
}
