import { fail } from './encoding'

export const WORKSHOP_SPEC = 2
export const INDEX_MAX_BYTES = 8 * 1024 * 1024

export type WorkshopKind = 'package' | 'environment' | 'skin'

/**
 * Where a project's versions come from. Git sources publish versions as `v<version>` tags on a release branch;
 * npm sources publish to an npm registry. Either way npm resolves and locks the dependency.
 */
export type WorkshopSource = { type: 'git'; url: string } | { type: 'npm' }

export interface WorkshopProject {
  id: string
  kind: WorkshopKind
  /** Package name from package.json, shared by every source of the project. */
  name: string
  source: WorkshopSource
  title: string
  summary: string
  authors: string[]
  license?: string
  homepage?: string
  tags: string[]
  official: boolean
  featured: boolean
}

export interface WorkshopRevocation {
  name: string
  /** Exact version, or `*` for every release of the package. */
  version: string
  reason: string
  revokedAt: string
}

/** Reviewed declarations and revocations. Versions are read live from each project's source. */
export interface WorkshopIndex {
  type: 'index'
  spec: 2
  registry: string
  generatedAt: string
  projects: WorkshopProject[]
  revocations: WorkshopRevocation[]
}

type Json = Record<string, unknown>
const record = (value: unknown, path: string): Json => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('WORKSHOP_METADATA_INVALID', path)
  return value as Json
}
function exactKeys(value: Json, path: string, required: string[], optional: string[] = []) {
  for (const key of required) if (!(key in value)) fail('WORKSHOP_METADATA_INVALID', `${path}.${key}`)
  for (const key of Object.keys(value))
    if (!required.includes(key) && !optional.includes(key)) fail('WORKSHOP_METADATA_INVALID', `${path}.${key}`)
}
const text = (value: unknown, path: string, max = 200, min = 1) => {
  if (typeof value !== 'string' || value.length < min || value.length > max || /[\p{Cc}]/u.test(value))
    fail('WORKSHOP_METADATA_INVALID', path)
  return value
}
const longText = (value: unknown, path: string, max: number) => {
  if (typeof value !== 'string' || value.length > max || /[^\P{Cc}\t\n\r]/u.test(value))
    fail('WORKSHOP_METADATA_INVALID', path)
  return value
}
const timestamp = (value: unknown, path: string) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value))
    fail('WORKSHOP_METADATA_INVALID', path)
  if (Number.isNaN(Date.parse(value))) fail('WORKSHOP_METADATA_INVALID', path)
  return value
}
const httpsUrl = (value: unknown, path: string) => {
  const url = typeof value === 'string' && value.length <= 2048 ? URL.parse(value) : null
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.hash || url.search)
    fail('WORKSHOP_METADATA_INVALID', path)
  return url.href
}
const array = (value: unknown, path: string, max: number) => {
  if (!Array.isArray(value) || value.length > max) fail('WORKSHOP_METADATA_INVALID', path)
  return value
}

export const npmNamePattern = /^(?:@[a-z0-9][a-z0-9_.-]*\/)?[a-z0-9][a-z0-9_.-]*$/
export const projectIdPattern = /^[a-z0-9][a-z0-9-]{1,62}[a-z0-9](?:\.[a-z0-9][a-z0-9-]{0,62}[a-z0-9])?$/
export const registryIdPattern = /^[a-z0-9][a-z0-9.-]{1,62}[a-z0-9]$/
const semverPattern =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+[0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*)?$/
const tagPattern = /^[a-z0-9\u4e00-\u9fff][a-z0-9\u4e00-\u9fff-]{0,31}$/u
export const isNpmName = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= 214 && npmNamePattern.test(value)
export const isExactVersion = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= 256 && semverPattern.test(value)

/** HTTPS Git repository URL without credentials, query, fragment or a trailing `.git` variant ambiguity. */
export function parseGitRepository(value: unknown, path = 'git'): string {
  const href = httpsUrl(value, path)
  const url = new URL(href)
  const parts = url.pathname.replace(/\/+$/, '').split('/').filter(Boolean)
  if (parts.length < 2 || parts.some(part => part === '.' || part === '..' || !/^[A-Za-z0-9._~-]+$/.test(part)))
    fail('WORKSHOP_METADATA_INVALID', path)
  return url.origin + '/' + parts.join('/').replace(/\.git$/, '')
}

function source(value: unknown, path: string): WorkshopSource {
  const item = record(value, path)
  if (item.type === 'npm') {
    exactKeys(item, path, ['type'])
    return { type: 'npm' }
  }
  exactKeys(item, path, ['type', 'url'])
  if (item.type !== 'git') fail('WORKSHOP_METADATA_INVALID', path + '.type')
  return { type: 'git', url: parseGitRepository(item.url, path + '.url') }
}

export function parseProject(value: unknown, path = 'project'): WorkshopProject {
  const item = record(value, path)
  exactKeys(
    item,
    path,
    ['id', 'kind', 'name', 'source', 'title', 'summary', 'authors', 'tags', 'official', 'featured'],
    ['license', 'homepage'],
  )
  if (typeof item.id !== 'string' || !projectIdPattern.test(item.id)) fail('WORKSHOP_METADATA_INVALID', path + '.id')
  if (item.kind !== 'package' && item.kind !== 'environment' && item.kind !== 'skin')
    fail('WORKSHOP_METADATA_INVALID', path + '.kind')
  if (!isNpmName(item.name)) fail('WORKSHOP_METADATA_INVALID', path + '.name')
  const tags = array(item.tags, path + '.tags', 12).map(tag => {
    if (typeof tag !== 'string' || !tagPattern.test(tag)) fail('WORKSHOP_METADATA_INVALID', path + '.tags')
    return tag
  })
  if (typeof item.official !== 'boolean' || typeof item.featured !== 'boolean')
    fail('WORKSHOP_METADATA_INVALID', path + '.official')
  return {
    id: item.id,
    kind: item.kind,
    name: item.name,
    source: source(item.source, path + '.source'),
    title: text(item.title, path + '.title', 80),
    summary: longText(item.summary, path + '.summary', 500),
    authors: array(item.authors, path + '.authors', 16).map((author, index) =>
      text(author, `${path}.authors.${index}`, 80),
    ),
    ...(item.license !== undefined && { license: text(item.license, path + '.license', 100) }),
    ...(item.homepage !== undefined && { homepage: httpsUrl(item.homepage, path + '.homepage') }),
    tags,
    official: item.official,
    featured: item.featured,
  }
}

export function parseRevocation(value: unknown, path = 'revocation'): WorkshopRevocation {
  const item = record(value, path)
  exactKeys(item, path, ['name', 'version', 'reason', 'revokedAt'])
  if (!isNpmName(item.name)) fail('WORKSHOP_METADATA_INVALID', path + '.name')
  if (item.version !== '*' && !isExactVersion(item.version)) fail('WORKSHOP_METADATA_INVALID', path + '.version')
  return {
    name: item.name,
    version: item.version as string,
    reason: text(item.reason, path + '.reason', 500),
    revokedAt: timestamp(item.revokedAt, path + '.revokedAt'),
  }
}

export function parseIndex(value: unknown): WorkshopIndex {
  const item = record(value, 'index')
  exactKeys(item, 'index', ['type', 'spec', 'registry', 'generatedAt', 'projects', 'revocations'])
  if (item.type !== 'index' || item.spec !== WORKSHOP_SPEC) fail('WORKSHOP_METADATA_INVALID', 'index.type')
  const registry = text(item.registry, 'index.registry', 64)
  if (!registryIdPattern.test(registry)) fail('WORKSHOP_METADATA_INVALID', 'index.registry')
  const projects = array(item.projects, 'index.projects', 10000).map((entry, index) =>
    parseProject(entry, `index.projects.${index}`),
  )
  for (const key of ['id', 'name'] as const)
    if (new Set(projects.map(project => project[key])).size !== projects.length)
      fail('WORKSHOP_METADATA_INVALID', 'index.projects.' + key)
  return {
    type: 'index',
    spec: 2,
    registry,
    generatedAt: timestamp(item.generatedAt, 'index.generatedAt'),
    projects,
    revocations: array(item.revocations, 'index.revocations', 10000).map((entry, index) =>
      parseRevocation(entry, `index.revocations.${index}`),
    ),
  }
}

export function revocationFor(index: Pick<WorkshopIndex, 'revocations'>, name: string, version: string) {
  return index.revocations.find(item => item.name === name && (item.version === '*' || item.version === version))
}
