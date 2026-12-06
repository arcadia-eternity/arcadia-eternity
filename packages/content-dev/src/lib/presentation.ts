import {
  type SkinRelease,
  ResourceDefinitionSchema,
  ContentPresentationSchema,
  presentationResources,
  mediaMimeForFile,
  mediaKindForMime,
  checkPresentationMedia,
  describePresentationFile,
  isContentLocaleField,
  contentLocaleCollection,
} from '@arcadia-eternity/schema'
import { lstat, readdir, readFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import YAML from 'yaml'
import { errorCode, errorMessage, isRecord, type UnknownRecord } from '../types.ts'
import type { ContentSource } from './content.ts'

const maximumBytes = 64 * 1024 * 1024
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
const remote = (value: string) => /^https?:\/\//.test(value)
export function resourceReferences(presentation: unknown) {
  const refs = presentationResources(ContentPresentationSchema.parse(presentation))
  for (const { reference } of refs) {
    if (!validResourceId(typeof reference === 'string' ? reference : reference.id))
      throw new Error('Invalid presentation resource: ' + JSON.stringify(reference))
  }
  return refs
}
export const validResourceId = (value: unknown): value is string =>
  ResourceDefinitionSchema.shape.id.safeParse(value).success
export function validAssetPath(value: unknown) {
  return (
    typeof value === 'string' &&
    !value.startsWith('/') &&
    !value.includes(':') &&
    !value.split('/').some(part => ['node_modules', '.git', '.arcadia', 'dist'].includes(part)) &&
    !value.includes('\\') &&
    !value.includes('\0') &&
    value.split('/').every(part => part && part !== '.' && part !== '..')
  )
}
async function files(root: string, directory: string): Promise<string[]> {
  let entries
  try {
    const info = await lstat(directory)
    if (!info.isDirectory() || info.isSymbolicLink())
      throw new Error(`Presentation directory must be an ordinary directory: ${relative(root, directory)}`)
    entries = await readdir(directory, { withFileTypes: true })
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return []
    throw error
  }
  const output: string[] = []
  for (const entry of entries.sort((a, b) => compare(a.name, b.name))) {
    if (entry.name.startsWith('.')) continue
    const path = join(directory, entry.name)
    if (entry.isSymbolicLink()) throw new Error(`Presentation sources must be ordinary files: ${relative(root, path)}`)
    if (entry.isDirectory()) output.push(...(await files(root, path)))
    else if (entry.isFile()) output.push(path)
  }
  return output
}
export function bindingPresentation(binding: unknown): UnknownRecord {
  if (!isRecord(binding)) throw new Error('presentation binding must be an object')
  const { id: _id, target: _target, ...presentation } = binding
  return presentation
}
function validateBinding(binding: unknown, sources: ContentSource[]) {
  if (!isRecord(binding) || !isRecord(binding.target)) throw new Error('Invalid presentation target')
  const target = binding.target
  if (
    typeof target.kind !== 'string' ||
    !['species', 'skills', 'marks'].includes(target.kind) ||
    typeof target.id !== 'string' ||
    Object.keys(target).some(key => !['kind', 'id'].includes(key))
  )
    throw new Error(
      `Invalid presentation target: ${typeof binding.id === 'string' ? binding.id : JSON.stringify(binding.id)}`,
    )
  if (!sources.some(source => source.kind === target.kind && source.records.some(row => row.id === target.id)))
    throw new Error(`Missing presentation target: ${target.kind}/${target.id}`)
  return resourceReferences(bindingPresentation(binding))
}
export async function readPresentationFile(root: string, location: string, id: string) {
  if (!validAssetPath(location)) throw new Error(`Invalid resource path: ${id}`)
  let path = root
  for (const part of location.split('/')) {
    path = join(path, part)
    if ((await lstat(path)).isSymbolicLink()) throw new Error(`Resource must not use symbolic links: ${id}`)
  }
  const info = await lstat(path)
  if (!info.isFile() || !info.size || info.size > maximumBytes) throw new Error(`Resource size invalid: ${id}`)
  const bytes = await readFile(path)
  if (!bytes.length || bytes.length > maximumBytes) throw new Error(`Resource size invalid: ${id}`)
  return bytes
}
export async function buildResource(root: string, record: ContentSource['records'][number], inspect = false) {
  const parsed = ResourceDefinitionSchema.safeParse(record)
  if (!parsed.success) throw new Error('Invalid resource definition ' + record.id)
  const { id, source, kind, sha256, tags } = parsed.data
  const url = remote(source) ? new URL(source) : undefined
  if (sha256 && !url) throw new Error('Invalid HTTP resource SHA-256: ' + id)
  if (url && (url.username || url.password)) throw new Error('Resource URL must not contain credentials: ' + id)
  const mime = kind === 'unity' ? 'application/vnd.unity' : mediaMimeForFile(url?.pathname ?? source)
  if (!mime || mediaKindForMime(mime) !== kind) throw new Error('Resource type does not match source: ' + id)
  if (url) return { kind: 'http' as const, id, source, mime, ...(sha256 && { sha256 }), ...(tags && { tags }) }
  const bytes = await readPresentationFile(root, source, id)
  if (inspect || kind === 'unity') await checkPresentationMedia(mime, bytes)
  return { ...describePresentationFile(id, source, mime, bytes), ...(tags && { tags }) }
}

/** Read only declared files. References are IDs; locations never become resource identities. */
export async function buildPresentation(
  root: string,
  sources: ContentSource[],
  {
    includeLocales = true,
    skinResources = [],
  }: { includeLocales?: boolean; skinResources?: SkinRelease['resources'] } = {},
) {
  const definitions = sources.filter(source => source.kind === 'resources')
  const bound = new Set<string>()
  const kinds = new Map<string, unknown>(definitions.flatMap(source => source.records).map(row => [row.id, row.kind]))
  const bindings: Array<{ id: string } & Record<string, unknown>> = []
  const targets = new Set()
  for (const source of sources)
    for (const record of source.records) {
      if (
        !['presentations', 'resources'].includes(source.kind) &&
        ['presentation', 'assetRef', 'iconRef', 'sfxRef'].some(key => key in record)
      )
        throw new Error(
          `${relative(root, source.file)}: Move presentation into data/presentations and resources into data/resources`,
        )
      if (source.kind !== 'presentations') continue
      try {
        const refs = validateBinding(record, sources)
        const targetFields = isRecord(record.target) ? record.target : {}
        const target = JSON.stringify([targetFields.kind, targetFields.id])
        if (targets.has(target)) throw new Error(`Duplicate presentation target: ${target}`)
        targets.add(target)
        for (const { reference, kind } of refs) {
          if (typeof reference !== 'string') continue
          if (!kinds.has(reference)) throw new Error('Missing resource ' + reference)
          if (kinds.get(reference) !== kind)
            throw new Error('Resource type mismatch: ' + reference + ' requires ' + kind)
          bound.add(reference)
        }
        bindings.push(record)
      } catch (error) {
        throw new Error(`${relative(root, source.file)}: ${errorMessage(error)}`, { cause: error })
      }
    }
  const compiled = new Map(skinResources.map(resource => [resource.id, resource]))
  const resources = []
  for (const source of definitions) {
    for (const record of source.records) {
      const shared = compiled.get(record.id)
      if (shared && !bound.has(record.id)) continue
      // Keep the default HTTP manifest byte-stable when a skin starts sharing a URL.
      resources.push(shared?.kind === 'file' ? shared : await buildResource(root, record))
    }
  }
  const locales: Record<string, Record<string, unknown>> = {}
  for (const file of includeLocales ? await files(root, join(root, 'locales')) : []) {
    const path = relative(join(root, 'locales'), file).split('\\').join('/')
    const match = /^([A-Za-z0-9-]+)\/([A-Za-z0-9_-]+)\.(json|ya?ml)$/.exec(path)
    if (!match) throw new Error(`Expected locales/<language>/<namespace>.json|yaml: ${path}`)
    const [, language, namespace] = match
    const canonicalLanguage = Intl.getCanonicalLocales(language)[0]
    const text = await readFile(file, 'utf8')
    const value = match[3] === 'json' ? JSON.parse(text) : YAML.parse(text, { uniqueKeys: true, merge: true })
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`Expected locale object: ${path}`)
    const records = contentLocaleCollection(namespace)
    if (!records) throw new Error(`Unsupported content locale namespace: ${path}`)
    const ids = new Set(
      sources.filter(source => source.kind === records).flatMap(source => source.records.map(record => record.id)),
    )
    for (const [id, entry] of Object.entries(value)) {
      if (!ids.has(id)) throw new Error(`${path}: Unknown content ID ${id}`)
      if (
        !entry ||
        typeof entry !== 'object' ||
        Array.isArray(entry) ||
        Object.entries(entry).some(
          ([field, text]) => !isContentLocaleField(namespace, field) || typeof text !== 'string',
        )
      )
        throw new Error(`${path}: Expected name/description strings for ${id}`)
    }
    const target = (locales[canonicalLanguage] ??= {})
    if (Object.hasOwn(target, namespace)) throw new Error(`Duplicate locale namespace: ${path}`)
    target[namespace] = value
  }
  return {
    version: 2,
    bindings: bindings.sort((a, b) => compare(a.id, b.id)),
    defaultLocale: 'zh-CN',
    resources: resources.sort((a, b) => compare(a.id, b.id)),
    locales,
  }
}
