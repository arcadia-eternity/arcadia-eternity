import { readElementCatalog, readSkillParameterCatalog } from '@arcadia-eternity/const'
import { prepareRulesForContent } from '@arcadia-eternity/content-sdk/environment-rules'
import { canonical, digestJson, environmentVersion, gameplayRevision } from '@arcadia-eternity/pack-loader/native'
import type {
  ManagedEnvironment,
  ManagedEnvironmentDocument,
  ManagedReadyEnvironmentInstallation,
  ServerEnvironmentContent,
} from '@arcadia-eternity/protocol'
import {
  browserDirectPackages,
  renameBrowserEnvironment,
  saveBrowserEnvironment,
  type BrowserEnvironmentInfo,
  type BrowserEnvironmentMaterial,
} from '@/services/browserWorkshopLibrary'
import {
  readBuiltinWebEnvironment,
  readPreparedWebCatalog,
  readPreparedWebRuntime,
} from '@/services/preparedWebEnvironment'
import { openInstaller } from '../workshop/installNavigation'

const baseName = '@arcadia-eternity/data-pack-base'
type Builtin = NonNullable<Awaited<ReturnType<typeof readPreparedWebCatalog>>['builtins']>[number]
export type BrowserWorkspaceEntry = Builtin | BrowserEnvironmentInfo

export function browserEditorSnapshot(
  entry: BrowserWorkspaceEntry,
  material?: BrowserEnvironmentMaterial,
  content: ServerEnvironmentContent | undefined = material?.content,
) {
  const builtin = 'material' in entry
  const direct = builtin ? entry.packages : browserDirectPackages(entry)
  const revision = (!builtin && entry.editRevision) || entry.environmentVersion || entry.gameplayRevision
  const document: ManagedEnvironmentDocument = {
    schemaVersion: 2,
    id: builtin ? entry.id : entry.id.slice('workshop:'.length),
    name: entry.name,
    packages: Object.fromEntries(direct.filter(pkg => pkg.name !== baseName).map(pkg => [pkg.name, pkg.version])),
    sources: [baseName],
    requires: {},
    rules: builtin ? entry.rules : (material?.declaration ?? material?.rules ?? { schemaVersion: 2 }),
  }
  const environment: ManagedEnvironment = { document, revision, builtin }
  const installation: ManagedReadyEnvironmentInstallation = {
    installationId: entry.id,
    workspaceId: 'browser',
    environmentId: document.id,
    document,
    draftRevision: revision,
    environmentVersion: entry.environmentVersion,
    contentRevision: material?.runtime.revision ?? entry.gameplayRevision,
    status: 'ready',
    createdAt: 0,
    packages: entry.packages,
    ...(content && {
      contentCatalog: {
        species: content.species,
        skills: content.skills,
        marks: content.marks,
        stages: content.enhancements ?? [],
      },
      elementCatalog: readElementCatalog(material?.runtime.data ?? content),
      skillParameters: material ? readSkillParameterCatalog(material.runtime.data) : content.skillParameters,
    }),
  }
  return { installation, environment }
}

async function readBundledInstallation(id?: string) {
  const base = id ? await readBuiltinWebEnvironment(id) : await readPreparedWebCatalog()
  if (
    !base.runtimeIdentity ||
    !base.packages?.length ||
    (!id && (base.packages.length !== 1 || base.packages[0]?.name !== baseName))
  )
    throw new Error('此网页发行版缺少创建环境所需的基础包')
  const material: BrowserEnvironmentMaterial = {
    runtime: await readPreparedWebRuntime(
      undefined,
      'material' in base ? String(base.material) : 'environment',
      base.runtimeRevision,
    ),
    runtimeIdentity: base.runtimeIdentity,
    presentationRevision: base.presentationRevision,
    resources: base.resources,
    content: base.content,
    rules: base.rules ?? { schemaVersion: 2 },
    assets: new Map(),
    effectMarkRelations: base.effectMarkRelations,
  }
  return { material, packages: base.packages }
}

export async function saveBrowserWorkspaceDocument(
  document: ManagedEnvironmentDocument,
  expectedRevision: string | null,
  source?: { entry: BrowserWorkspaceEntry; environment: ManagedEnvironment; material?: BrowserEnvironmentMaterial },
) {
  const name = document.name.trim()
  if (!name || name.length > 80 || !/^[a-z0-9][a-z0-9_-]{0,79}$/.test(document.id))
    throw new Error('请输入有效的环境名称和标识')
  const id = 'workshop:' + document.id
  const entry = source?.entry
  if (
    expectedRevision !== null &&
    (!entry || 'material' in entry || id !== entry.id || expectedRevision !== source?.environment.revision)
  )
    throw new Error('环境已更改，请刷新后重试。')
  const samePackages = canonical(document.packages) === canonical(source?.environment.document.packages ?? {})
  const sameRules = source && canonical(document.rules) === canonical(source.environment.document.rules)
  if (expectedRevision !== null && samePackages && sameRules) {
    await renameBrowserEnvironment(id, expectedRevision, name)
    return id
  }
  if (Object.hasOwn(document.packages, baseName)) throw new Error('此浏览器使用网页内置的基础包')
  const installed = entry && !('material' in entry) ? entry : undefined
  // The popup must open during the original save click. Resolve packages and commit the complete graph there.
  if (
    Object.keys(document.packages).length &&
    (!samePackages || (installed && !sameRules && !source?.material?.runtimeIdentity))
  ) {
    const result = await openInstaller({
      document: { ...document, name, id: expectedRevision === null ? document.id : id },
      expectedRevision,
      ...(expectedRevision === null &&
        installed &&
        source && { copyFrom: { id: installed.id, revision: source.environment.revision } }),
    })
    return result.browserEnvironmentId
  }
  let packages = entry?.packages ?? []
  let direct = installed ? browserDirectPackages(installed) : packages.filter(pkg => pkg.name !== baseName)
  let material = samePackages ? source?.material : undefined
  if (!material || (!material.runtimeIdentity && !sameRules)) {
    const builtinId = samePackages && entry && 'material' in entry ? entry.id : undefined
    const bundled = await readBundledInstallation(builtinId)
    if (
      samePackages &&
      installed &&
      !installed.packages.some(pkg => pkg.name === baseName && pkg.version === bundled.packages[0]?.version)
    )
      throw new Error('已安装的基础包与网页版本不同，请重新安装此环境')
    material = bundled.material
    packages = bundled.packages
    if (!builtinId) direct = []
  }
  let gameplay = entry?.gameplayRevision
  let version = entry?.environmentVersion
  if (!sameRules || !samePackages || !gameplay || !version) {
    if (!material.runtimeIdentity) throw new Error('此环境缺少运行材料')
    const { rules } = prepareRulesForContent(document.rules, material.runtime.data)
    gameplay = await gameplayRevision(material.runtimeIdentity, material.runtime.revision, rules)
    const presentation =
      material.presentationRevision ?? (await digestJson({ content: material.content, resources: material.resources }))
    version = environmentVersion(gameplay, presentation)
    material = { ...material, declaration: document.rules, rules, presentationRevision: presentation }
  }
  await saveBrowserEnvironment(
    {
      id,
      name,
      editRevision: crypto.randomUUID(),
      packages,
      direct,
      gameplayRevision: gameplay,
      environmentVersion: version,
    },
    material,
    expectedRevision,
  )
  return id
}
