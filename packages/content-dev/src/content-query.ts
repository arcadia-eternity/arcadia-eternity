import { contentLocaleCollection } from '@arcadia-eternity/schema'
import { lstat, readFile, realpath } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import {
  AuthorWorkspace,
  WorkspaceError,
  diagnostic,
  type Diagnostic,
  type PackageManifest,
  type WorkspaceFile,
  type WorkspaceLocaleSource,
  type WorkspaceRecord,
  type WorkspaceSnapshot,
} from './workspace.ts'
import { findAuthorInstallation } from './author-install.ts'
import { recordSharing } from './lib/yaml-sharing.ts'
import { errorCode, isRecord, type UnknownRecord } from './types.ts'

const kinds = ['content', 'presentations', 'resources', 'assets', 'files', 'locales', 'diagnostics'] as const
const contentKinds = [
  'species',
  'skills',
  'marks',
  'behaviors',
  'natures',
  'enhancements',
  'elements',
  'parameterGroups',
  'parameterProfiles',
  'parameterBindings',
  'ruleSets',
  'presets',
  'matchupTables',
  'presentations',
  'resources',
] as const
const scopes = ['project', 'dependencies', 'all'] as const
const details = ['summary', 'full'] as const

type QueryKind = (typeof kinds)[number]
type QueryScope = (typeof scopes)[number]
type QueryDetail = (typeof details)[number]

export interface QueryOptions {
  kind: QueryKind
  scope: QueryScope
  detail: QueryDetail
  search: string
  offset: number
  limit: number
  contentKind?: string
  id?: string
  locale?: string
  namespace?: string
  packageName?: string
}

interface Provenance {
  namespace: string | undefined
  packageName: string | undefined
  packageVersion: string | undefined
  projectId: string | undefined
  scope: QueryScope
  readOnly: boolean
}

type QueryDiagnostic = Record<string, unknown> & { message: string }

interface Catalog {
  snapshot: WorkspaceSnapshot
  owner: Provenance
}

interface Localization {
  locale: string
  localeNamespace: string
  name?: unknown
  description?: unknown
  [key: string]: unknown
}

interface QueryRow {
  row: UnknownRecord
  text: string
  summary: unknown
  full: unknown
}

interface DependencyRequest {
  from: string
  name: string
  optional: boolean
}

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
function invalid(message: string): never {
  throw new WorkspaceError('QUERY_INVALID', message)
}
const pageBytes = 2 * 1024 * 1024
const packageLimit = 256
const packageNamePattern = /^(?:@[a-z0-9_.-]+\/)?[a-z0-9][a-z0-9_.-]*$/i

function options(input: UnknownRecord = {}): QueryOptions {
  const kind = input.kind ?? 'content'
  const scope = input.scope ?? 'project'
  const detail = input.detail ?? 'summary'
  if (typeof kind !== 'string' || !(kinds as readonly string[]).includes(kind)) invalid('查询类型无效')
  if (typeof scope !== 'string' || !(scopes as readonly string[]).includes(scope)) invalid('查询范围无效')
  if (typeof detail !== 'string' || !(details as readonly string[]).includes(detail)) invalid('查询详情级别无效')
  const contentKind = input.contentKind
  if (
    contentKind !== undefined &&
    (typeof contentKind !== 'string' || !(contentKinds as readonly string[]).includes(contentKind))
  )
    invalid('内容类型无效')
  for (const key of ['search', 'id', 'locale', 'namespace', 'packageName'] as const) {
    const value = input[key]
    if (value !== undefined && (typeof value !== 'string' || value.length > 200))
      invalid(`${key} 需要不超过 200 字符的文本`)
  }
  const offset = input.offset ?? 0
  const limit = input.limit ?? 50
  if (typeof offset !== 'number' || !Number.isInteger(offset) || offset < 0) invalid('offset 需要非负整数')
  if (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1 || limit > 100)
    invalid('limit 需要 1–100 的整数')
  return {
    kind: kind as QueryKind,
    scope: scope as QueryScope,
    detail: detail as QueryDetail,
    search: typeof input.search === 'string' ? input.search : '',
    offset,
    limit,
    ...(typeof contentKind === 'string' ? { contentKind } : {}),
    ...(typeof input.id === 'string' ? { id: input.id } : {}),
    ...(typeof input.locale === 'string' ? { locale: input.locale } : {}),
    ...(typeof input.namespace === 'string' ? { namespace: input.namespace } : {}),
    ...(typeof input.packageName === 'string' ? { packageName: input.packageName } : {}),
  }
}

function runtimeDependencies(manifest: PackageManifest): Array<[string, boolean]> {
  const entries = new Map<string, boolean>()
  const metadata = isRecord(manifest.peerDependenciesMeta) ? manifest.peerDependenciesMeta : {}
  for (const field of ['dependencies', 'peerDependencies', 'optionalDependencies'] as const) {
    const value = manifest[field]
    if (!isRecord(value)) continue
    for (const name of Object.keys(value).sort(compare)) {
      if (!packageNamePattern.test(name)) throw new WorkspaceError('DEPENDENCY_INVALID', '依赖包名无效', 'package.json')
      const optional = isRecord(metadata[name]) && metadata[name].optional === true
      entries.set(name, field === 'optionalDependencies' || optional)
    }
  }
  return [...entries].sort(([a], [b]) => compare(a, b))
}

// Resolve declared packages without executing package exports or consulting global module paths.
async function installedPackage(from: string, name: string): Promise<{ root: string; manifest: PackageManifest }> {
  for (let directory = from; ; directory = dirname(directory)) {
    const candidate = join(directory, 'node_modules', name)
    try {
      const root = await realpath(candidate)
      const file = join(root, 'package.json')
      const info = await lstat(file)
      if (!info.isFile() || info.size > pageBytes)
        throw new WorkspaceError('DEPENDENCY_INVALID', '依赖清单需要不超过 2 MiB 的普通文件', file)
      return { root, manifest: JSON.parse(await readFile(file, 'utf8')) as PackageManifest }
    } catch (error) {
      if (errorCode(error) !== 'ENOENT') throw error
    }
    if (dirname(directory) === directory) throw new WorkspaceError('DEPENDENCY_MISSING', `未安装声明的依赖：${name}`)
  }
}

function provenance(snapshot: WorkspaceSnapshot, scope: QueryScope, manifest: PackageManifest): Provenance {
  return {
    namespace: snapshot.project.namespace,
    packageName: manifest.name,
    packageVersion: manifest.version,
    projectId: snapshot.project.projectId,
    scope,
    readOnly: scope === 'dependencies' || !snapshot.capabilities.sourceEditing,
  }
}

async function catalogs(
  workspace: AuthorWorkspace,
  scope: QueryScope,
): Promise<{ catalogs: Catalog[]; diagnostics: QueryDiagnostic[] }> {
  const manifest = JSON.parse((await workspace.read('package.json')).text) as PackageManifest
  const project = await workspace.snapshot()
  const own: Catalog = { snapshot: project, owner: provenance(project, 'project', manifest) }
  const result: Catalog[] = scope === 'dependencies' ? [] : [own]
  const diagnostics: QueryDiagnostic[] = []
  if (scope === 'project') return { catalogs: result, diagnostics }
  const installed = await findAuthorInstallation(workspace.root, manifest.dependencies)
  const declared = isRecord(manifest.dependencies) ? manifest.dependencies : {}
  const queue: DependencyRequest[] = runtimeDependencies(manifest).map(([name, optional]) => ({
    from: installed && Object.hasOwn(declared, name) ? installed.directory : workspace.root,
    name,
    optional,
  }))
  const visited = new Set([workspace.root])
  const identities = new Map<string | undefined, string | undefined>([[project.project.namespace, manifest.name]])
  let inspected = 0
  while (queue.length) {
    if (++inspected > packageLimit) {
      diagnostics.push({
        code: 'DEPENDENCY_QUERY_LIMIT',
        severity: 'warning',
        message: '依赖查询超过 256 项，请缩小依赖树；结果不完整',
      })
      break
    }
    const next = queue.shift()
    if (!next) break
    const { from, name, optional } = next
    let dependency: AuthorWorkspace | undefined
    try {
      const { root, manifest: metadata } = await installedPackage(from, name)
      if (visited.has(root)) continue
      visited.add(root)
      if (metadata.arcadia || metadata.name === '@arcadia-eternity/data-pack-base') {
        dependency = await AuthorWorkspace.open(root, { watch: false, readOnly: true, published: !!metadata.arcadia })
        const snapshot = await dependency.snapshot()
        const owner = provenance(snapshot, 'dependencies', metadata)
        const previous = identities.get(owner.namespace)
        if (previous !== undefined)
          diagnostics.push({
            ...owner,
            code: 'NAMESPACE_CONFLICT',
            severity: 'error',
            message: `命名空间 ${owner.namespace} 同时用于 ${previous} 和 ${metadata.name}`,
          })
        identities.set(owner.namespace, metadata.name)
        result.push({ snapshot, owner })
        // Match the loader's visible content dependencies: stop at each content package.
      } else {
        queue.push(
          ...runtimeDependencies(metadata).map(([child, absentAllowed]) => ({
            from: root,
            name: child,
            optional: absentAllowed,
          })),
        )
      }
    } catch (error) {
      if (!(optional && errorCode(error) === 'DEPENDENCY_MISSING'))
        diagnostics.push({ ...diagnostic(error), packageName: name, scope: 'dependencies', readOnly: true })
    } finally {
      await dependency?.close()
    }
  }
  return { catalogs: result, diagnostics }
}

function translations(snapshot: WorkspaceSnapshot, row: WorkspaceRecord, locale: string | undefined): Localization[] {
  return snapshot.localeSources
    .flatMap((source: WorkspaceLocaleSource): Localization[] => {
      const entries = isRecord(source.entries) ? source.entries : undefined
      const entry = entries?.[row.record.id]
      return contentLocaleCollection(source.namespace) === row.kind &&
        (!locale || source.language === locale) &&
        isRecord(entry)
        ? [{ locale: source.language, localeNamespace: source.namespace, ...entry }]
        : []
    })
    .sort((a, b) => compare(a.locale, b.locale) || compare(a.localeNamespace, b.localeNamespace))
}

function nameFields(localizations: Localization[], requested: string | undefined, fallback: unknown) {
  const locale = requested ?? localizations.find(entry => entry.locale === 'zh-CN')?.locale ?? localizations[0]?.locale
  const names: string[] = [
    ...new Set<string>(
      localizations
        .filter(entry => entry.locale === locale)
        .map(entry => entry.name)
        .filter((value): value is string => typeof value === 'string' && value.length > 0),
    ),
  ]
  return {
    ...(locale ? { locale } : {}),
    ...(names.length === 1
      ? { name: names[0].slice(0, 200) }
      : !names.length && typeof fallback === 'string'
        ? { name: fallback.slice(0, 200) }
        : {}),
    ...(names.length > 1 ? { ambiguousName: true } : {}),
  }
}

export interface DependencyReference {
  projectId: string
  packageName: string
  kind: 'skills' | 'marks'
  id: string
  label: string
}

export async function dependencyReferences(workspace: AuthorWorkspace, locale: string) {
  const { catalogs: sources, diagnostics } = await catalogs(workspace, 'all')
  const items: DependencyReference[] = []
  const projectIds = new Set<string>()
  const conflicts = new Set<string>()
  for (const { owner } of sources) {
    if (!owner.projectId) continue
    if (projectIds.has(owner.projectId)) {
      conflicts.add(owner.projectId)
      diagnostics.push({ message: `多个内容包使用项目标识 ${owner.projectId}，请检查项目依赖。` })
    }
    projectIds.add(owner.projectId)
  }
  for (const { owner, snapshot } of sources) {
    if (owner.scope !== 'dependencies' || !owner.projectId || !owner.packageName || conflicts.has(owner.projectId))
      continue
    for (const row of snapshot.records) {
      if (row.kind !== 'skills' && row.kind !== 'marks') continue
      const { name } = nameFields(translations(snapshot, row, locale), locale, row.record.name)
      items.push({
        projectId: owner.projectId,
        packageName: owner.packageName,
        kind: row.kind,
        id: row.record.id,
        label: name ?? row.record.id,
      })
    }
  }
  return { items, diagnostics: diagnostics.map(entry => entry.message) }
}

function rowsFor(catalog: Catalog, query: QueryOptions): QueryRow[] {
  const { snapshot, owner } = catalog
  const identify = (id: string, kind: string, source: UnknownRecord = {}): UnknownRecord => ({
    ...owner,
    kind,
    id,
    qualifiedId: `${owner.namespace}:${id}`,
    ...source,
  })
  if (query.kind === 'locales')
    return snapshot.localeSources.flatMap(source => {
      const entries = isRecord(source.entries) ? source.entries : {}
      return Object.entries(entries).flatMap(([id, record]): QueryRow[] => {
        if (!isRecord(record)) return []
        const row = identify(id, 'locales', {
          contentKind: contentLocaleCollection(source.namespace),
          file: source.file,
          version: source.version,
          locale: source.language,
          localeNamespace: source.namespace,
          ...(source.locations?.[id] ?? {}),
        })
        return [
          {
            row,
            text: JSON.stringify({ ...row, ...record }),
            full: { ...row, record, sharedFields: recordSharing(source.sharedFields, id) },
            summary: {
              ...row,
              ...(typeof record.name === 'string' ? { name: record.name.slice(0, 200) } : {}),
              ...(typeof record.description === 'string'
                ? { descriptionPreview: record.description.slice(0, 240) }
                : {}),
            },
          },
        ]
      })
    })
  if (query.kind === 'files' || query.kind === 'diagnostics')
    return (query.kind === 'files' ? snapshot.files : snapshot.diagnostics).map(
      (entry: WorkspaceFile | Diagnostic): QueryRow => {
        const row: UnknownRecord = { ...owner, kind: query.kind, ...entry }
        return { row, text: JSON.stringify(row), full: row, summary: row }
      },
    )
  if (query.kind === 'assets')
    return snapshot.assets.map((asset): QueryRow => {
      const definition = snapshot.records.find(
        row => row.kind === 'resources' && row.record.id === asset.id && row.file === asset.definition,
      )
      const { kind: resourceKind, ...metadata } = asset
      const row = identify(asset.id, 'assets', {
        contentKind: 'resources',
        resourceKind,
        ...metadata,
        ...(definition ? { version: definition.version, index: definition.index } : {}),
      })
      const { references, ...summary } = row
      return {
        row,
        text: JSON.stringify(row),
        full: row,
        summary: { ...summary, referenceCount: Array.isArray(references) ? references.length : 0 },
      }
    })
  return snapshot.records
    .filter(row => !['presentations', 'resources'].includes(query.kind) || row.kind === query.kind)
    .map((source): QueryRow => {
      const localizations = translations(snapshot, source, query.locale)
      const row = identify(source.record.id, source.kind, {
        contentKind: source.kind,
        file: source.file,
        version: source.version,
        index: source.index,
        ...(source.line ? { line: source.line, column: source.column } : {}),
        ...nameFields(localizations, query.locale, source.record.name),
      })
      return {
        row,
        text: JSON.stringify({ ...row, record: source.record, localizations }),
        summary: row,
        full: { ...row, record: source.record, sharedFields: source.sharedFields, localizations },
      }
    })
}

/** Read-only discovery over disk data. Never loads effects or changes workbench selection/drafts. */
export async function queryContent(workspace: AuthorWorkspace, input: UnknownRecord = {}) {
  const query = options(input)
  const { catalogs: sources, diagnostics } = await catalogs(workspace, query.scope)
  const needle = query.search.toLowerCase()
  const rows = sources
    .flatMap(source => rowsFor(source, query))
    .filter(
      ({ row, text }) =>
        (query.id === undefined || row.id === query.id || row.qualifiedId === query.id) &&
        (query.contentKind === undefined || row.contentKind === query.contentKind) &&
        (query.namespace === undefined || row.namespace === query.namespace) &&
        (query.packageName === undefined || row.packageName === query.packageName) &&
        (query.kind !== 'locales' || query.locale === undefined || row.locale === query.locale) &&
        text.toLowerCase().includes(needle),
    )
  if (
    query.id !== undefined &&
    ['content', 'presentations', 'resources', 'assets'].includes(query.kind) &&
    rows.length > 1
  )
    diagnostics.push({
      code: 'CONTENT_AMBIGUOUS',
      severity: 'warning',
      message: '此 ID 对应多个对象；请使用 contentKind、namespace 或 packageName 明确目标',
    })
  const items: unknown[] = []
  let bytes = 0
  for (const candidate of rows.slice(query.offset, query.offset + query.limit)) {
    const item = candidate[query.detail === 'full' ? 'full' : 'summary']
    const size = Buffer.byteLength(JSON.stringify(item))
    if (bytes + size > pageBytes) {
      if (!items.length)
        throw new WorkspaceError('QUERY_ITEM_TOO_LARGE', '此详情超过 2 MiB，请查询摘要并读取对应源码文件')
      break
    }
    bytes += size
    items.push(item)
  }
  const next = query.offset + items.length
  return { total: rows.length, offset: query.offset, nextOffset: next < rows.length ? next : null, items, diagnostics }
}
