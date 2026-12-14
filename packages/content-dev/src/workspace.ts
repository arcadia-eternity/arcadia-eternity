import { WorkspaceError } from './types.ts'
export { WorkspaceError } from './types.ts'
import { sha256Hex, sha256StreamHex } from '@arcadia-eternity/const'
import {
  ResourceDefinitionSchema,
  PresentationResourceSchema,
  SkinPackageSchema,
  parseSkinRelease,
  presentationResourceDefinition,
  skinResourceIds,
  isContentLocaleField,
  contentLocaleCollection,
} from '@arcadia-eternity/schema'
import { createReadStream } from 'node:fs'
import { lstat, mkdir, readdir, readFile, realpath, unlink } from 'node:fs/promises'
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { EventEmitter } from 'node:events'
import { isDeepStrictEqual } from 'node:util'
import YAML from 'yaml'
import { valid, validRange } from 'semver'
import type { Document, LineCounter } from 'yaml'
import chokidar from 'chokidar'
import type { FSWatcher } from 'chokidar'
import writeFileAtomic from 'write-file-atomic'
import { resourceReferences, bindingPresentation, validAssetPath } from './lib/presentation.ts'
import { yamlSharing, recordSharing, changedSharedField, sharingSignature } from './lib/yaml-sharing.ts'
import type { NodePath, SharedField } from './lib/yaml-sharing.ts'
import { withSourceLock } from './source-lock.ts'
import { readJson } from './workspace-materials.ts'
import { environmentProjectDocument } from './debug-environments.ts'
import { errorCode, errorMessage, isRecord, type UnknownRecord } from './types.ts'

import type { AuthorEffectCatalog } from './effect-declarations.ts'

export const desktopMetadataNames: ReadonlySet<string> = new Set(['.DS_Store', 'Thumbs.db'])
const ignored = new Set(['node_modules', 'dist', '.git', '.arcadia', ...desktopMetadataNames])
const kinds = [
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
] as const
const contentFilePattern =
  /^data\/(species|skills|marks|behaviors|natures|enhancements|elements|parameterGroups|parameterProfiles|parameterBindings|ruleSets|presets|matchupTables|presentations|resources)\/.+\.(json|ya?ml)$/
const localeFilePattern = /^locales\/([^/]+)\/([^/]+)\.(json|ya?ml)$/
const basePackageName = '@arcadia-eternity/data-pack-base'
const baseProjectId = 'arcadia-eternity.base'
const textLimit = 2 * 1024 * 1024

export interface ManifestArcadia {
  projectId?: string
  namespace?: string
  content?: string
  presentation?: string
  sdkApi?: string
  [key: string]: unknown
}

export interface PackageManifest {
  name?: string
  version?: string
  arcadia?: ManifestArcadia
  [key: string]: unknown
}

export interface SourceRecord {
  id: string
  [key: string]: unknown
}

export interface Diagnostic {
  code: string
  severity: string
  message: string
  file?: string
}

export interface WorkspaceFile {
  file: string
  size?: number
  modified?: number
  error?: string
}

export interface SourceLocation {
  line: number
  column: number
}

export interface WorkspaceRecord {
  kind: string
  record: SourceRecord
  file: string
  version: string
  index: number | null
  sharedFields: SharedField[]
  line?: number
  column?: number
}

export interface WorkspaceAsset {
  id: string
  file?: unknown
  definition: string
  kind?: unknown
  name?: unknown
  size?: number
  modified?: number
  error?: string
  references: Array<{ file: string; kind: string; id: string }>
}

export interface WorkspaceLocaleSource {
  file: string
  version: string
  language: string
  namespace: string
  entries: unknown
  sharedFields: SharedField[]
  locations?: Record<string, SourceLocation>
}

export interface WorkspaceCapabilities {
  sourceEditing: boolean
  structuredSaving: boolean
  localeEditing: boolean
  yamlSharing: string
  externalEditor: boolean
  kinds: readonly string[]
  sdkApi: unknown
}

export interface WorkspaceSnapshot {
  protocolVersion: number
  root: string
  project: ManifestArcadia
  name: string | undefined
  manifestVersion: string
  license?: string
  dependencies: Record<string, string>
  arcadiaRange: string
  version: string | undefined
  records: WorkspaceRecord[]
  files: WorkspaceFile[]
  effectCatalog?: AuthorEffectCatalog
  assets: WorkspaceAsset[]
  locales: Record<string, unknown>
  localeSources: WorkspaceLocaleSource[]
  diagnostics: Diagnostic[]
  capabilities: WorkspaceCapabilities
}

export interface WorkspaceOptions {
  allowSkinProject?: boolean
  watch?: boolean
  readOnly?: boolean
  published?: boolean
}

export interface WriteInput {
  file: string
  expectedVersion: string | null
  text: string
}

export interface RemoveInput {
  file: string
  expectedVersion: string | null
}

export interface SaveRecordInput {
  file: string
  expectedVersion: string | null
  index?: number | null
  record: unknown
}

export interface WorkspaceChange {
  kind: 'record' | 'locale' | 'create-record'
  file: string
  expectedVersion?: string | null
  record?: unknown
  index?: number | null
  id?: string
}

export interface SaveChangesInput {
  changes: WorkspaceChange[]
}

export interface SaveResult {
  file: string
  saved: boolean
  version?: string
  diagnostic?: Diagnostic
}

interface ParsedSource {
  value: unknown
  doc?: Document
  lineCounter: LineCounter
  sharedFields: SharedField[]
}

interface PreparedDraft {
  source: { file: string; version: string | null; text: string }
  parsed: ParsedSource
  next: unknown
}

const object = (value: unknown): value is UnknownRecord =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

const isBaseManifest = (manifest: PackageManifest) =>
  manifest.name === basePackageName || manifest.arcadia?.projectId === baseProjectId
const isInstalledPackage = (root: string) => root.split(sep).includes('node_modules')

// Author projects can declare local dependency archives under candidates/.
// Those inputs participate in snapshots, unlike generated pack outputs.
function ignoredArchive(file: string) {
  return file.endsWith('.tgz') && !/^candidates\/[a-zA-Z0-9_.-]+\.tgz$/.test(file)
}

async function isManagedEnvironment(root: string): Promise<boolean> {
  try {
    await lstat(join(root, '.arcadia-prepared.json'))
    return true
  } catch (error) {
    if (errorCode(error) !== 'ENOENT') throw error
  }
  const parent = dirname(root)
  if (!['environments', 'staging', 'imports', 'migration-backups'].includes(basename(parent))) return false
  try {
    return (await readJson(join(dirname(parent), 'workspace.json'))).format === 'arcadia.content-workspace/2'
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return false
    throw error
  }
}

function fail(code: string, message: string, file?: string): never {
  throw new WorkspaceError(code, message, file)
}

export function normalizeArcadiaRange(value: unknown): string {
  if (typeof value !== 'string' || value.length > 256 || (value.trim() && !validRange(value.trim())))
    fail('ARCADIA_VERSION_RANGE_INVALID', '请输入有效的 Arcadia 版本范围。')
  return value.trim()
}

function manifestRange(manifest: PackageManifest): string {
  return isRecord(manifest.engines) && typeof manifest.engines.arcadia === 'string' ? manifest.engines.arcadia : ''
}

export function diagnostic(error: unknown): Diagnostic {
  return {
    code: errorCode(error) ?? 'WORKSPACE_ERROR',
    severity: 'error',
    message: errorMessage(error),
    ...(isRecord(error) && typeof error.file === 'string' ? { file: error.file } : {}),
  }
}

function parse(text: string, file: string): ParsedSource {
  try {
    let doc: Document | undefined
    const lineCounter = new YAML.LineCounter()
    const value: unknown =
      extname(file) === '.json'
        ? JSON.parse(text)
        : (doc = YAML.parseDocument(text, { merge: true, lineCounter })).toJS({ maxAliasCount: 100 })
    if (doc?.errors.length) throw doc.errors[0]
    if (!isDeepStrictEqual(JSON.parse(JSON.stringify(value)), value)) throw new Error('数据必须是有限的 JSON 值')
    return { value, doc, lineCounter, sharedFields: yamlSharing(doc, lineCounter) }
  } catch (error) {
    fail('SOURCE_INVALID', errorMessage(error), file)
  }
}

function safeValue(value: unknown): void {
  if (Array.isArray(value)) value.forEach(safeValue)
  else if (object(value))
    for (const [key, entry] of Object.entries(value)) {
      if (['__proto__', 'prototype', 'constructor', '<<'].includes(key)) fail('SOURCE_INVALID', `不支持的字段：${key}`)
      safeValue(entry)
    }
  else if (value !== null && !['string', 'boolean', 'number'].includes(typeof value))
    fail('SOURCE_INVALID', '不支持的数据值')
  if (typeof value === 'number' && !Number.isFinite(value)) fail('SOURCE_INVALID', '数值必须有限')
}

// Change individual YAML nodes so comments and unrelated records survive a form save.
function updateNodes(doc: Document, before: unknown, after: unknown, path: NodePath = []): void {
  if (isDeepStrictEqual(before, after)) return
  if (
    (object(before) && object(after)) ||
    (Array.isArray(before) && Array.isArray(after) && before.length === after.length)
  ) {
    const from = before as UnknownRecord
    const to = after as UnknownRecord
    for (const key of Object.keys(from)) if (!Object.hasOwn(to, key)) doc.deleteIn([...path, key])
    for (const key of Object.keys(to))
      updateNodes(doc, from[key], to[key], [...path, Array.isArray(after) ? Number(key) : key])
  } else if (!path.length) doc.contents = doc.createNode(after)
  else doc.setIn(path, after)
}

function serializeForm(parsed: ParsedSource, next: unknown, file: string, original: string): string {
  const changed = changedSharedField(parsed.sharedFields, parsed.value, next)
  if (changed)
    fail('SHARED_FIELD_READ_ONLY', `共享字段 ${changed.path.join('.') || '整个对象'} 请在外部编辑器修改`, file)
  if (isDeepStrictEqual(parsed.value, next)) return original
  if (!parsed.doc) return JSON.stringify(next, null, 2) + '\n'
  const signature = sharingSignature(parsed.doc)
  updateNodes(parsed.doc, parsed.value, next)
  const text = String(parsed.doc)
  const saved = parse(text, file)
  if (!isDeepStrictEqual(saved.value, next) || !isDeepStrictEqual(sharingSignature(saved.doc!), signature))
    fail('SOURCE_STRUCTURE_CHANGED', '此次修改无法保留 YAML 共享结构，请在外部编辑器处理', file)
  return text
}

/** Ordinary source files are authoritative. No project database or generated-output writes. */
export class AuthorWorkspace extends EventEmitter {
  root: string
  projectKind: 'pack' | 'environment' = 'pack'
  published = false
  readOnly = false
  baseProject?: ManifestArcadia & { projectId: string; namespace: string }
  #watcher: FSWatcher | undefined
  #queues = new Map<string, Promise<unknown>>()
  #effectDeclarations = new Map<string, { version: string; namespace: string; catalog: AuthorEffectCatalog }>()
  #dirty = new Set<string>()
  #closed = false
  constructor(root: string) {
    super()
    this.root = root
  }
  static async open(
    directory: string,
    { watch = true, readOnly = false, published = false, allowSkinProject = false }: WorkspaceOptions = {},
  ): Promise<AuthorWorkspace> {
    const workspace = new AuthorWorkspace(await realpath(directory))
    const manifest = JSON.parse((await workspace.read('package.json')).text) as PackageManifest
    workspace.published = published || isInstalledPackage(workspace.root)
    workspace.readOnly = readOnly || workspace.published || isBaseManifest(manifest)
    if (isBaseManifest(manifest) && (!workspace.published || !manifest.arcadia)) {
      const pack = JSON.parse((await workspace.read('pack.json')).text) as UnknownRecord
      if (pack.id !== baseProjectId) fail('PROJECT_INVALID', '基础包身份不一致', 'pack.json')
      workspace.baseProject = { projectId: baseProjectId, namespace: baseProjectId }
    }
    if (!workspace.baseProject && !manifest.arcadia && object(manifest.arcadiaEnvironment)) {
      workspace.projectKind = 'environment'
      workspace.readOnly ||= await isManagedEnvironment(workspace.root)
    } else if (
      !workspace.baseProject &&
      !(allowSkinProject && manifest.arcadiaSkins === 'skins.json' && manifest.arcadia === undefined) &&
      (!object(manifest.arcadia) ||
        typeof manifest.arcadia.projectId !== 'string' ||
        typeof manifest.arcadia.namespace !== 'string')
    )
      fail('PROJECT_INVALID', '请选择包含 arcadia 身份的资料包或 arcadiaEnvironment 环境包', 'package.json')
    if (watch) {
      workspace.#watcher = chokidar.watch(workspace.root, {
        ignoreInitial: true,
        ignored: path => {
          const parts = relative(workspace.root, path).split(sep)
          return (
            parts.some(part => ignored.has(part) && !(workspace.published && part === 'dist')) ||
            ignoredArchive(parts.join('/'))
          )
        },
        atomic: true,
        awaitWriteFinish: { stabilityThreshold: 150, pollInterval: 50 },
        followSymlinks: false,
      })
      workspace.#watcher.on('all', (type, path) =>
        workspace.emit('change', { type, file: relative(workspace.root, path).split(sep).join('/') }),
      )
      await new Promise<void>((resolve, reject) => {
        workspace.#watcher!.once('ready', resolve)
        workspace.#watcher!.once('error', reject)
      })
      workspace.#watcher.on('error', error =>
        workspace.emit('change', { type: 'rescan', diagnostic: diagnostic(error) }),
      )
    }
    return workspace
  }
  async assertWritable(): Promise<void> {
    if (
      this.readOnly ||
      isBaseManifest(JSON.parse((await this.read('package.json')).text) as PackageManifest) ||
      (this.projectKind === 'environment' && (await isManagedEnvironment(this.root)))
    )
      fail('WRITE_DISABLED', '此项目为只读，请在自己的源项目中创作。')
  }
  async path(file: string, { create = false }: { create?: boolean } = {}): Promise<string> {
    if (this.#closed) fail('WORKSPACE_CLOSED', '工作区已关闭')
    if (
      typeof file !== 'string' ||
      !file ||
      isAbsolute(file) ||
      file.includes('\\') ||
      file.includes('\0') ||
      file.includes(':')
    )
      fail('PATH_INVALID', '需要项目内相对路径')
    const parts = file.split('/')
    if (
      parts.some(
        part => !part || part === '.' || part === '..' || (ignored.has(part) && !(this.published && part === 'dist')),
      )
    )
      fail('PATH_INVALID', '此路径不是可编辑源文件', file)
    if ((await realpath(this.root)) !== this.root) fail('PATH_INVALID', '项目目录已改变，请重新打开')
    let current = this.root
    for (let index = 0; index < parts.length; index++) {
      current = join(current, parts[index])
      try {
        const info = await lstat(current)
        if (info.isSymbolicLink() || (index < parts.length - 1 ? !info.isDirectory() : !info.isFile()))
          fail('PATH_INVALID', '源路径必须是普通文件／目录', file)
      } catch (error) {
        if (create && errorCode(error) === 'ENOENT') continue
        throw error
      }
    }
    return current
  }
  async read(file: string): Promise<{ file: string; text: string; version: string }> {
    const path = await this.path(file)
    if ((await lstat(path)).size > textLimit) fail('SOURCE_TOO_LARGE', '文本超过 2 MiB，请在外部编辑器打开', file)
    const bytes = await readFile(path)
    if (bytes.length > textLimit || bytes.includes(0)) fail('SOURCE_INVALID', '文件不是受支持的源文本', file)
    return { file, text: bytes.toString('utf8'), version: sha256Hex(bytes) }
  }
  async files(): Promise<WorkspaceFile[]> {
    const result: WorkspaceFile[] = []
    const walk = async (directory: string, prefix = ''): Promise<void> => {
      for (const entry of (await readdir(directory, { withFileTypes: true })).sort((a, b) =>
        a.name.localeCompare(b.name),
      )) {
        const file = prefix + entry.name
        if ((ignored.has(entry.name) && !(this.published && entry.name === 'dist')) || ignoredArchive(file)) continue
        if (entry.isSymbolicLink()) {
          result.push({ file, error: '不支持符号链接' })
          continue
        }
        if (entry.isDirectory()) await walk(join(directory, entry.name), file + '/')
        else if (entry.isFile()) {
          const info = await lstat(await this.path(file))
          result.push({ file, size: info.size, modified: info.mtimeMs })
        }
        if (result.length > 10000) fail('SOURCE_TOO_LARGE', '项目超过 10000 个源文件')
      }
    }
    await walk(this.root)
    return result
  }
  async revision({
    contentOnly = false,
    excludeFile,
  }: { contentOnly?: boolean; excludeFile?: string } = {}): Promise<string> {
    const hashes: Array<[string, string]> = []
    for (const entry of await this.files()) {
      if (entry.file === excludeFile || (contentOnly && entry.file.startsWith('debug/teams/'))) continue
      if (entry.error) fail('PATH_INVALID', entry.error, entry.file)
      hashes.push([entry.file, await sha256StreamHex(createReadStream(await this.path(entry.file)))])
    }
    return sha256Hex(JSON.stringify(hashes))
  }
  async #effectCatalog(project: ManifestArcadia, files: WorkspaceFile[]): Promise<AuthorEffectCatalog | undefined> {
    if (typeof project.effectSources !== 'string' || !project.effectSources || this.published) return
    const catalog: AuthorEffectCatalog = { definitions: [], issues: [] }
    if (!project.effectArtifact || project.effects) {
      catalog.issues.push({
        file: 'package.json',
        message: 'effectSources 需要指定 effectArtifact，并移除 effects 入口。',
      })
      return catalog
    }
    const directory = relative(this.root, resolve(this.root, project.effectSources)).split(sep).join('/')
    const sources = files.filter(
      entry => (!directory || entry.file.startsWith(directory + '/')) && entry.file.endsWith('.effect.ts'),
    )
    const current = new Set(sources.map(entry => entry.file))
    for (const file of this.#effectDeclarations.keys()) if (!current.has(file)) this.#effectDeclarations.delete(file)
    const namespace = project.namespace ?? ''
    for (const { file } of sources) {
      try {
        const source = await this.read(file)
        let cached = this.#effectDeclarations.get(file)
        if (!cached || cached.version !== source.version || cached.namespace !== namespace) {
          const { inspectEffectDeclarations } = await import('./effect-declarations.ts')
          cached = {
            version: source.version,
            namespace,
            catalog: inspectEffectDeclarations(file, source.text, namespace),
          }
          this.#effectDeclarations.set(file, cached)
        }
        catalog.definitions.push(...cached.catalog.definitions)
        catalog.issues.push(...cached.catalog.issues)
      } catch (error) {
        catalog.issues.push({ file, message: errorMessage(error) })
      }
    }
    const seen = new Set<string>(),
      duplicates = new Set<string>()
    for (const effect of catalog.definitions) {
      if (seen.has(effect.id)) duplicates.add(effect.id)
      seen.add(effect.id)
    }
    catalog.definitions = catalog.definitions.filter(effect => {
      if (!duplicates.has(effect.id)) return true
      catalog.issues.push({ file: effect.file, message: `效果 ID 重复：${effect.id}` })
      return false
    })
    return catalog
  }
  async snapshot(): Promise<WorkspaceSnapshot> {
    const source = await this.read('package.json')
    const manifest = JSON.parse(source.text) as PackageManifest
    const project: ManifestArcadia = this.baseProject ?? manifest.arcadia ?? {}
    const environmentProject = this.projectKind === 'environment'
    const readOnly = this.readOnly || isBaseManifest(manifest)
    const baseSources = new Map<string, string>()
    if (this.baseProject) {
      const pack = JSON.parse((await this.read('pack.json')).text) as UnknownRecord
      const data = object(pack.data) ? pack.data : {}
      const paths = object(pack.paths) ? pack.paths : {}
      const dataDir = typeof paths.dataDir === 'string' ? paths.dataDir : 'data'
      for (const kind of kinds)
        for (const file of Array.isArray(data[kind]) ? (data[kind] as string[]) : [])
          baseSources.set(`${dataDir}/${file}`, kind)
    }
    const files = await this.files(),
      records: WorkspaceRecord[] = [],
      diagnostics: Diagnostic[] = [],
      ids = new Set<string>()
    const locales: Record<string, unknown> = {},
      localeSources: WorkspaceLocaleSource[] = []
    if (environmentProject) {
      project.kind = 'environment'
      try {
        const { id, name } = environmentProjectDocument(manifest)
        project.id = id
        project.name = name
      } catch (error) {
        diagnostics.push({ ...diagnostic(error), file: source.file })
      }
    } else if (this.published) {
      const arcadia = manifest.arcadia
      if (!arcadia) fail('PROJECT_INVALID', '安装包缺少内容入口', 'package.json')
      if (typeof arcadia.content !== 'string') fail('PROJECT_INVALID', '安装包缺少内容入口', 'package.json')
      // Published views follow the declared runtime artifacts, even when stale raw sources ship alongside them.
      const content = await this.read(arcadia.content)
      const data = (JSON.parse(content.text) as UnknownRecord).data
      safeValue(data)
      if (!object(data)) fail('SOURCE_INVALID', '安装包缺少内容数据', content.file)
      const add = (kind: string, record: unknown, source: { file: string; version: string }, index: number) => {
        if (!object(record) || typeof record.id !== 'string') fail('SOURCE_INVALID', '安装内容缺少 ID', source.file)
        records.push({
          kind,
          record: record as SourceRecord,
          file: source.file,
          version: source.version,
          index,
          sharedFields: [],
        })
      }
      for (const kind of contentKinds) {
        const list = data[kind]
        if (list !== undefined && !Array.isArray(list)) fail('SOURCE_INVALID', '安装内容需要数组', content.file)
        if (!Array.isArray(list)) continue
        for (const [index, record] of list.entries()) add(kind, record, content, index)
      }
      if (typeof arcadia.presentation === 'string') {
        const source = await this.read(arcadia.presentation)
        const presentation = JSON.parse(source.text) as UnknownRecord
        safeValue(presentation)
        if (presentation.version !== 2) fail('SOURCE_INVALID', '安装包需要 v2 表现格式', source.file)
        if (Array.isArray(presentation.bindings))
          for (const [index, record] of presentation.bindings.entries()) add('presentations', record, source, index)
        if (Array.isArray(presentation.resources))
          for (const [index, resource] of presentation.resources.entries()) {
            if (!object(resource)) continue
            add('resources', presentationResourceDefinition(PresentationResourceSchema.parse(resource)), source, index)
          }
        if (object(presentation.locales))
          for (const [language, namespaces] of Object.entries(presentation.locales)) {
            if (!object(namespaces)) continue
            for (const [namespace, entries] of Object.entries(namespaces)) {
              localeSources.push({
                file: source.file,
                version: source.version,
                language,
                namespace,
                entries,
                sharedFields: [],
              })
            }
          }
      }
    }
    for (const entry of this.published ? [] : files) {
      if (environmentProject && !(manifest.arcadiaSkins && entry.file.startsWith('data/resources/'))) continue
      if (entry.error) {
        diagnostics.push({ code: 'PATH_INVALID', severity: 'error', file: entry.file, message: entry.error })
        continue
      }
      const baseKind = baseSources.get(entry.file)
      const match: readonly string[] | RegExpExecArray | null = baseKind
        ? [entry.file, baseKind]
        : contentFilePattern.exec(entry.file)
      const locale = localeFilePattern.exec(entry.file)
      if (this.baseProject && locale && !contentLocaleCollection(locale[2])) continue
      if (!match && !locale) continue
      try {
        const source = await this.read(entry.file),
          parsed = parse(source.text, entry.file)
        const { value, doc, lineCounter, sharedFields } = parsed
        if (locale) {
          if (
            !object(value) ||
            Object.values(value).some(
              entry =>
                !object(entry) ||
                Object.entries(entry).some(
                  ([key, text]) => !isContentLocaleField(locale[2], key) || typeof text !== 'string',
                ),
            )
          )
            fail('SOURCE_INVALID', '语言文件需要以对象 ID 映射名称与描述文本', entry.file)
          safeValue(value)
          locales[entry.file] = value
          localeSources.push({
            file: entry.file,
            version: source.version,
            language: locale[1],
            namespace: locale[2],
            entries: value,
            sharedFields,
            locations: Object.fromEntries(
              Object.keys(value).flatMap(id => {
                const node = doc?.getIn([id], true)
                if (!YAML.isNode(node) || !node.range) return []
                const position = lineCounter.linePos(node.range[0])
                return [[id, { line: position.line, column: position.col }]]
              }),
            ),
          })
          continue
        }
        const values = Array.isArray(value) ? value : [value]
        for (const [index, record] of values.entries()) {
          if (!object(record) || typeof record.id !== 'string' || !record.id)
            fail('SOURCE_INVALID', '每条内容需要 ID', entry.file)
          const key = `${match![1]}:${record.id}`
          if (ids.has(key))
            diagnostics.push({
              code: 'DUPLICATE_ID',
              severity: 'error',
              file: entry.file,
              message: `重复内容 ID：${key}`,
            })
          ids.add(key)
          const node = doc?.getIn(Array.isArray(value) ? [index] : [], true)
          const position = YAML.isNode(node) && node.range ? lineCounter.linePos(node.range[0]) : undefined
          records.push({
            kind: match![1],
            file: entry.file,
            index: Array.isArray(value) ? index : null,
            version: source.version,
            record: record as SourceRecord,
            sharedFields: recordSharing(sharedFields, Array.isArray(value) ? index : null),
            ...(position ? { line: position.line, column: position.col } : {}),
          })
        }
      } catch (error) {
        diagnostics.push(diagnostic(error))
      }
    }
    for (const row of records) {
      if (
        ['species', 'skills', 'marks'].includes(row.kind) &&
        ['presentation', 'assetRef', 'iconRef', 'sfxRef'].some(key => key in row.record)
      )
        diagnostics.push({
          code: 'PRESENTATION_MIGRATION_REQUIRED',
          severity: 'error',
          file: row.file,
          message: '此对象仍使用旧资源格式，请将表现与资源迁移到 data/presentations 和 data/resources。',
        })
    }
    const skinReferences: { file: string; id: string; resources: Set<string> }[] = []
    if (manifest.arcadiaSkins === 'skins.json') {
      const grouped = this.published ? [] : files.filter(entry => /^data\/skins\/.+\.ya?ml$/.test(entry.file))
      const paths = grouped.length
        ? grouped.map(entry => entry.file)
        : [this.published ? 'skins.json' : 'skins.source.json']
      for (const file of paths) {
        try {
          const source = await this.read(file)
          const value = parse(source.text, file).value
          const release = this.published ? parseSkinRelease(value, manifest) : undefined
          const { skins } =
            release ??
            SkinPackageSchema.parse(
              file.startsWith('data/skins/') ? { skins: Array.isArray(value) ? value : [value] } : value,
            )
          if (release) {
            const known = new Set(records.filter(row => row.kind === 'resources').map(row => row.record.id))
            for (const [index, resource] of release.resources.entries()) {
              if (known.has(resource.id)) continue
              records.push({
                file,
                version: source.version,
                index,
                sharedFields: [],
                kind: 'resources',
                record: presentationResourceDefinition(resource),
              })
            }
          }
          for (const skin of skins) skinReferences.push({ file, id: skin.id, resources: skinResourceIds([skin]) })
        } catch (error) {
          diagnostics.push({ ...diagnostic(error), file })
        }
      }
    }
    const assets: WorkspaceAsset[] = records
      .filter(row => row.kind === 'resources')
      .map(row => ({
        id: row.record.id,
        file: row.record.source,
        definition: row.file,
        kind: row.record.kind,
        name: row.record.name ?? row.record.id,
        ...files.find(file => file.file === row.record.source),
        references: [],
      }))
    const byId = new Map(assets.map(row => [row.id, row]))
    for (const skin of skinReferences) {
      for (const id of skin.resources) {
        const asset = byId.get(id)
        if (asset) asset.references.push({ kind: 'skins', file: skin.file, id: skin.id })
        else
          diagnostics.push({
            code: 'RESOURCE_MISSING',
            severity: 'error',
            file: skin.file,
            message: '皮肤 ' + skin.id + ' 缺少资源 ' + id,
          })
      }
    }
    const targets = new Set<string>()
    for (const source of records.filter(row => row.kind === 'presentations')) {
      try {
        const target = source.record.target
        const targetKind = object(target) && typeof target.kind === 'string' ? target.kind : undefined
        const targetId = object(target) && typeof target.id === 'string' ? target.id : undefined
        const key = JSON.stringify([targetKind, targetId])
        if (targets.has(key)) throw new Error(`重复表现关联：${key}`)
        targets.add(key)
        if (!records.some(row => row.kind === targetKind && row.record.id === targetId))
          throw new Error(`表现关联的对象不存在：${key}`)
        for (const { reference: ref } of resourceReferences(bindingPresentation(source.record))) {
          if (typeof ref !== 'string') continue
          const resource = byId.get(ref)
          if (resource) resource.references.push({ file: source.file, kind: targetKind!, id: targetId! })
          else
            diagnostics.push({
              code: 'RESOURCE_MISSING',
              severity: 'error',
              file: source.file,
              message: `资源引用不存在：${ref}`,
            })
        }
      } catch (error) {
        diagnostics.push({ ...diagnostic(error), file: source.file })
      }
    }
    for (const resource of assets) {
      if (
        typeof resource.file !== 'string' ||
        (!/^https?:\/\//.test(resource.file) && !files.some(row => row.file === resource.file && !row.error))
      )
        diagnostics.push({
          code: 'RESOURCE_MISSING',
          severity: 'error',
          file: resource.definition,
          message: `素材位置已失效，请重新定位：${resource.id}`,
        })
    }
    return {
      protocolVersion: 1,
      root: this.root,
      project,
      name: this.baseProject ? '基础包' : manifest.name,
      manifestVersion: source.version,
      license: typeof manifest.license === 'string' ? manifest.license : undefined,
      dependencies: isRecord(manifest.dependencies)
        ? Object.fromEntries(
            Object.entries(manifest.dependencies).filter(
              (entry): entry is [string, string] => typeof entry[1] === 'string',
            ),
          )
        : {},
      arcadiaRange: manifestRange(manifest),
      version: manifest.version,
      records,
      files,
      effectCatalog: await this.#effectCatalog(project, files),
      assets,
      locales,
      localeSources,
      diagnostics,
      capabilities: {
        sourceEditing: !readOnly,
        structuredSaving: !readOnly && !environmentProject,
        localeEditing: !readOnly && !environmentProject,
        yamlSharing: 'read-only-fields',
        externalEditor: !readOnly,
        kinds: environmentProject ? [] : kinds,
        sdkApi: project.sdkApi,
      },
    }
  }
  setDirty(file: string, dirty: boolean): void {
    if (dirty) this.#dirty.add(file)
    else this.#dirty.delete(file)
  }
  get hasDirtyFiles(): boolean {
    return this.#dirty.size > 0
  }
  clearDirty(): void {
    this.#dirty.clear()
  }
  async asset(file: string): Promise<{ file: string; bytes: Buffer; version: string }> {
    if (!file.startsWith('assets/') && !(await this.snapshot()).assets.some(row => row.file === file))
      fail('PATH_INVALID', '请选择项目声明的素材', file)
    const path = await this.path(file)
    if ((await lstat(path)).size > 64 * 1024 * 1024) fail('SOURCE_TOO_LARGE', '素材超过 64 MiB', file)
    const bytes = await readFile(path)
    return { file, bytes, version: sha256Hex(bytes) }
  }
  async #serialize<T>(file: string, action: () => Promise<T>): Promise<T> {
    const pending = (this.#queues.get(file) ?? Promise.resolve())
      .catch(() => {})
      .then(() => withSourceLock(this.root, file, action))
    this.#queues.set(file, pending)
    try {
      return await pending
    } finally {
      if (this.#queues.get(file) === pending) this.#queues.delete(file)
    }
  }
  async #version(file: string): Promise<string | null> {
    try {
      return (await this.read(file)).version
    } catch (error) {
      if (errorCode(error) === 'ENOENT') return null
      throw error
    }
  }
  async #check(file: string, expectedVersion: string | null | undefined, fromForm: boolean): Promise<void> {
    await this.assertWritable()
    if (this.#dirty.has(file) && !fromForm) fail('UNSAVED_CHANGES', '此文件有未保存表单', file)
    if (expectedVersion !== (await this.#version(file)))
      fail('REVISION_CONFLICT', '文件已在外部修改，未保存输入仍保留', file)
  }
  async write({ file, expectedVersion, text }: WriteInput, { fromForm = false }: { fromForm?: boolean } = {}) {
    await this.assertWritable()
    if (typeof text !== 'string' || Buffer.byteLength(text) > textLimit)
      fail('SOURCE_TOO_LARGE', '源文本超过大小限制', file)
    await this.path(file, { create: true })
    return this.#serialize(file, async () => {
      const path = await this.path(file, { create: true })
      await this.#check(file, expectedVersion, fromForm)
      await mkdir(dirname(path), { recursive: true })
      await this.path(file, { create: true })
      await this.#check(file, expectedVersion, fromForm)
      await writeFileAtomic(path, text)
      if (fromForm) this.#dirty.delete(file)
      this.emit('change', { type: 'change', file })
      return { file, version: sha256Hex(text) }
    })
  }
  async editPackage(input: UnknownRecord): Promise<void> {
    await this.assertWritable()
    const source = await this.read('package.json')
    if (input.expectedVersion !== source.version)
      fail('REVISION_CONFLICT', '包声明已在外部修改，请核对后重试。', source.file)
    const manifest = JSON.parse(source.text) as PackageManifest
    if (input.field === 'version') {
      if (typeof input.value !== 'string' || valid(input.value) !== input.value)
        fail('SOURCE_INVALID', '请输入完整的 npm 版本号。', source.file)
      manifest.version = input.value
    } else if (input.field === 'name' && this.projectKind === 'environment') {
      if (
        typeof input.value !== 'string' ||
        input.value.length > 214 ||
        !/^(?:@[a-z0-9][a-z0-9_.-]*\/)?[a-z0-9][a-z0-9_.-]*$/.test(input.value) ||
        [basePackageName, 'constructor', 'prototype', 'node_modules', 'favicon.ico'].includes(input.value) ||
        Object.hasOwn(manifest.dependencies ?? {}, input.value)
      )
        fail('SOURCE_INVALID', '环境发行包名无效或与依赖重名。', source.file)
      manifest.name = input.value
    } else if (input.field === 'repository') {
      if (
        typeof input.value !== 'string' ||
        !/^https:\/\/github\.com\/[a-z0-9-]+\/[a-z0-9._-]+\.git$/i.test(input.value)
      )
        fail('SOURCE_INVALID', '请输入完整的 GitHub HTTPS 仓库地址。', source.file)
      manifest.repository = { type: 'git', url: input.value }
    } else if (input.field === 'dependency') {
      const name = input.name
      if (
        typeof name !== 'string' ||
        name.length > 214 ||
        !/^(?:@[a-z0-9][a-z0-9_.-]*\/)?[a-z0-9][a-z0-9_.-]*$/.test(name) ||
        ['constructor', 'prototype', 'node_modules', 'favicon.ico', manifest.name].includes(name)
      )
        fail('SOURCE_INVALID', '依赖包名无效。', source.file)
      if (manifest.dependencies !== undefined && !isRecord(manifest.dependencies))
        fail('SOURCE_INVALID', 'dependencies 必须是对象。', source.file)
      const dependencies = { ...manifest.dependencies }
      if (input.value === null) delete dependencies[name]
      else {
        if (typeof input.value !== 'string' || !input.value.trim() || !validRange(input.value))
          fail('SOURCE_INVALID', '请输入 npm 版本或兼容范围。', source.file)
        dependencies[name] = input.value.trim()
      }
      if (Object.keys(dependencies).length) manifest.dependencies = dependencies
      else delete manifest.dependencies
    } else fail('SOURCE_INVALID', '未知的包声明修改。', source.file)
    await this.write({
      file: source.file,
      expectedVersion: source.version,
      text: JSON.stringify(manifest, null, 2) + '\n',
    })
  }
  async saveArcadiaRange(value: string, expectedRange: string): Promise<void> {
    await this.assertWritable()
    const range = normalizeArcadiaRange(value)
    const source = await this.read('package.json')
    const manifest = JSON.parse(source.text) as PackageManifest
    if (manifestRange(manifest) !== expectedRange)
      fail('REVISION_CONFLICT', '兼容范围已在外部修改，请核对后再保存。', source.file)
    if (manifest.engines !== undefined && !isRecord(manifest.engines))
      fail('SOURCE_INVALID', 'package.json 的 engines 必须是对象。', source.file)
    const engines = manifest.engines ?? {}
    if (range) engines.arcadia = range
    else delete engines.arcadia
    if (Object.keys(engines).length) manifest.engines = engines
    else delete manifest.engines
    await this.write({
      file: source.file,
      expectedVersion: source.version,
      text: JSON.stringify(manifest, null, 2) + '\n',
    })
  }
  async remove({ file, expectedVersion }: RemoveInput): Promise<void> {
    await this.assertWritable()
    await this.path(file, { create: true })
    return this.#serialize(file, async () => {
      await this.#check(file, expectedVersion, false)
      const path = await this.path(file)
      await unlink(path)
      this.emit('change', { type: 'unlink', file })
    })
  }
  async saveRecord({
    file,
    expectedVersion,
    index = null,
    record,
  }: SaveRecordInput): Promise<{ file: string; version?: string }> {
    const { results } = await this.saveChanges(
      { changes: [{ kind: 'record', file, expectedVersion, index, record }] },
      { fromForm: true },
    )
    const result = results[0]
    if (!result.saved) fail(result.diagnostic!.code, result.diagnostic!.message, result.diagnostic!.file ?? file)
    return { file: result.file, version: result.version }
  }
  /** Prepare the whole review first; commit each source once, reporting partial writes explicitly. */
  async saveChanges(
    { changes }: SaveChangesInput,
    { fromForm = false }: { fromForm?: boolean } = {},
  ): Promise<{ results: SaveResult[]; complete: boolean }> {
    await this.assertWritable()
    if (
      this.projectKind === 'environment' &&
      !(
        Array.isArray(changes) &&
        changes.length &&
        changes.every(change => change?.file?.startsWith('data/resources/')) &&
        JSON.parse((await this.read('package.json')).text).arcadiaSkins === 'skins.json'
      )
    )
      fail('PROJECT_INVALID', '资料包内容编辑只适用于资料包项目')
    if (!Array.isArray(changes) || !changes.length || changes.length > 1000)
      fail('SOURCE_INVALID', '请选择 1–1000 项修改')
    const catalog = changes.some(change => ['locale', 'create-record'].includes(change?.kind))
      ? await this.snapshot()
      : undefined
    const created = new Set<string>()
    for (const change of changes.filter(change => change?.kind === 'create-record')) {
      const kind = /^data\/(species|skills|marks|presentations|resources)\/.+\.(json|ya?ml)$/.exec(change.file)?.[1]
      const createdRecord = change.record
      if (!kind || !object(createdRecord) || typeof createdRecord.id !== 'string' || !createdRecord.id)
        fail('SOURCE_INVALID', '新建内容需要有效类型、ID 和源文件位置', change.file)
      const key = JSON.stringify([kind, createdRecord.id])
      if (created.has(key) || catalog!.records.some(row => row.kind === kind && row.record.id === createdRecord.id))
        fail('DUPLICATE_ID', '此内容 ID 已存在，请使用其他标识', change.file)
      created.add(key)
    }
    const files = new Map<string, PreparedDraft>(),
      targets = new Set<string>()
    for (const change of changes) {
      const { file, expectedVersion, kind, record, index = null, id } = change
      const creating = kind === 'create-record'
      if (typeof expectedVersion !== 'string' && !(expectedVersion === null && (creating || kind === 'locale')))
        fail('SOURCE_INVALID', '保存需要已读取的源版本', file)
      if (creating && expectedVersion !== null) fail('SOURCE_INVALID', '新建内容不能覆盖已有文件', file)
      if (creating && index !== null) fail('SOURCE_INVALID', '新建内容需要独立文件，不能指定数组位置', file)
      const isLocale = kind === 'locale'
      if (kind !== 'record' && !isLocale && !creating) fail('SOURCE_INVALID', '不支持的修改类型', file)
      if (
        !(
          isLocale
            ? /^locales\/[^/]+\/[^/]+\.(json|ya?ml)$/
            : /^data\/(species|skills|marks|behaviors|natures|enhancements|elements|parameterGroups|parameterProfiles|parameterBindings|ruleSets|presets|matchupTables|presentations|resources)\/.+\.(json|ya?ml)$/
        ).test(file)
      )
        fail('PATH_INVALID', '请选择已有的内容或语言源文件', file)
      const key = JSON.stringify([file, isLocale ? id : index])
      if (targets.has(key)) fail('SOURCE_INVALID', '同一内容出现重复修改', file)
      targets.add(key)
      if (!files.has(file)) {
        if (this.#dirty.has(file) && !fromForm) fail('UNSAVED_CHANGES', '此文件有未保存表单', file)
        await this.path(file, { create: expectedVersion === null })
        const version = await this.#version(file)
        if (version !== expectedVersion) fail('REVISION_CONFLICT', '来源已改变或新建位置已被占用，请核对', file)
        const source = expectedVersion === null ? { file, version: null, text: '{}' } : await this.read(file)
        if (source.version !== expectedVersion)
          fail('REVISION_CONFLICT', '文件已改变，草稿仍保留，请核对外部变化', file)
        const parsed = parse(source.text, file)
        safeValue(parsed.value)
        files.set(file, { source, parsed, next: JSON.parse(JSON.stringify(parsed.value)) })
      }
      const prepared = files.get(file)!
      if (prepared.source.version !== expectedVersion)
        fail('REVISION_CONFLICT', '同一文件的草稿版本不一致，请核对外部变化', file)
      safeValue(record)
      if (!object(record)) fail('SOURCE_INVALID', '保存内容必须是对象', file)
      if (!isLocale) {
        const sourceKind = file.split('/')[1]
        if (sourceKind === 'resources') {
          if (
            !ResourceDefinitionSchema.safeParse(record).success ||
            typeof record.source !== 'string' ||
            (!/^https?:\/\//.test(record.source) && !validAssetPath(record.source))
          )
            fail('SOURCE_INVALID', '资源需要稳定 ID、类型和项目内路径或 HTTP 地址', file)
        } else if (sourceKind === 'presentations') {
          if (
            !object(record.target) ||
            typeof record.target.kind !== 'string' ||
            !['species', 'skills', 'marks'].includes(record.target.kind) ||
            typeof record.target.id !== 'string'
          )
            fail('SOURCE_INVALID', '表现需要对应的内容对象', file)
          resourceReferences(bindingPresentation(record))
        } else if (['presentation', 'assetRef', 'iconRef', 'sfxRef'].some(key => key in record))
          fail('SOURCE_INVALID', '请将表现关联和资源定义分别保存到 data/presentations 与 data/resources', file)
      }
      if (isLocale) {
        const namespace = /^locales\/[^/]+\/([^/]+)\.(json|ya?ml)$/.exec(file)?.[1] ?? ''
        const target = prepared.next
        if (
          typeof id !== 'string' ||
          !id ||
          ['__proto__', 'constructor', 'prototype'].includes(id) ||
          !object(target) ||
          Object.entries(record).some(
            ([key, value]) => !isContentLocaleField(namespace, key) || typeof value !== 'string',
          )
        )
          fail('SOURCE_INVALID', '名称与描述需要文本值', file)
        const contentKind = contentLocaleCollection(namespace)
        if (
          !contentKind ||
          catalog!.records.filter(row => row.kind === contentKind && row.record.id === id).length +
            Number(created.has(JSON.stringify([contentKind, id]))) !==
            1
        )
          fail('SOURCE_INVALID', '名称与描述需要对应唯一的已有内容对象', file)
        target[id] = record
      } else {
        if (typeof record.id !== 'string' || !record.id) fail('SOURCE_INVALID', '内容需要 ID', file)
        if (creating) {
          prepared.next = record
          continue
        }
        const before =
          index === null
            ? prepared.next
            : Array.isArray(prepared.next) && Number.isInteger(index)
              ? prepared.next[index]
              : undefined
        if (!object(before) || before.id !== record.id) fail('SOURCE_INVALID', '内容位置或身份已改变，请核对来源', file)
        if (index === null) prepared.next = record
        else if (Array.isArray(prepared.next)) prepared.next[index] = record
      }
    }
    const prepared = [...files]
      .map(([file, { source, parsed, next }]) => ({
        file,
        expectedVersion: source.version,
        text:
          source.version === null
            ? extname(file) === '.json'
              ? JSON.stringify(next, null, 2) + '\n'
              : YAML.stringify(next)
            : serializeForm(parsed, next, file, source.text),
      }))
      .sort((a, b) => Number(a.file.startsWith('locales/')) - Number(b.file.startsWith('locales/')))
    const results: SaveResult[] = []
    for (const change of prepared) {
      try {
        const result = await this.write(change, { fromForm })
        results.push({ ...result, saved: true })
      } catch (error) {
        results.push({ file: change.file, saved: false, diagnostic: diagnostic(error) })
        break
      }
    }
    return { results, complete: results.length === prepared.length && results.every(result => result.saved) }
  }
  async close(): Promise<void> {
    this.#closed = true
    await this.#watcher?.close()
    await Promise.allSettled(this.#queues.values())
    this.removeAllListeners()
  }
}
