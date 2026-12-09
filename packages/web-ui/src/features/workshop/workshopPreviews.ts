import {
  WORKSHOP_COVER_THUMB_FILE,
  WORKSHOP_COVER_THUMB_MAX_BYTES,
  WORKSHOP_COVER_THUMB_MAX_DIMENSION,
  isExactVersion,
  isNpmName,
  projectIdPattern,
  workshopSite,
  type WorkshopProject,
} from '@arcadia-eternity/pack-loader/workshop'
import { revocation, workshopThumbnailUrl } from './workshopFormat'
import type { WorkshopSummary } from '@/types/workshop'

const manifestLimit = 2 * 1024 * 1024
const maxPreviewProjects = 10_000
const unsupportedPngChunks = new Set(['acTL', 'iCCP', 'iTXt', 'zTXt'])

async function fetchBytes(url: string, limit: number, signal: AbortSignal, cache?: RequestCache) {
  const response = await fetch(url, {
    signal,
    redirect: 'error',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    cache,
  })
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > limit) {
    await response.body?.cancel()
    return undefined
  }
  const bytes = new Uint8Array(limit)
  const reader = response.body.getReader()
  let length = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return bytes.subarray(0, length)
      if (length + value.byteLength > limit) {
        await reader.cancel()
        return undefined
      }
      bytes.set(value, length)
      length += value.byteLength
    }
  } finally {
    reader.releaseLock()
  }
}

type Preview = { name: string; version: string } & (
  { source: { type: 'npm' }; commit?: never } | { source: { type: 'git'; url: string }; commit: string }
)
type Previews = ReadonlyMap<string, Preview>

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function parsePreviews(value: unknown): Previews | undefined {
  if (!record(value) || value.version !== 1 || !record(value.projects)) return undefined
  const projects = Object.entries(value.projects)
  if (projects.length > maxPreviewProjects) return undefined
  const entries = new Map<string, Preview>()
  for (const [id, item] of projects) {
    if (!projectIdPattern.test(id) || !record(item) || !isNpmName(item.name) || !isExactVersion(item.version)) continue
    if (!record(item.source)) continue
    const { type, url } = item.source
    const count = Object.keys(item.source).length
    if (type === 'npm' && count === 1 && item.commit === undefined) {
      entries.set(id, { name: item.name, source: { type }, version: item.version })
    } else if (type === 'git' && count === 2 && typeof url === 'string') {
      const commit = item.commit
      if (typeof commit !== 'string' || !/^[a-f0-9]{40}$/i.test(commit)) continue
      entries.set(id, { name: item.name, source: { type, url }, version: item.version, commit })
    }
  }
  return entries
}

export async function fetchWorkshopPreviews(sites: readonly string[], signal: AbortSignal) {
  for (const site of sites) {
    if (signal.aborted) break
    try {
      const url = new URL('previews.json', workshopSite(site))
      const bytes = await fetchBytes(
        url.href,
        manifestLimit,
        AbortSignal.any([signal, AbortSignal.timeout(2500)]),
        'no-store',
      )
      if (!bytes) continue
      const previews = parsePreviews(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)))
      if (previews) return previews
    } catch {
      // Optional metadata. If another configured mirror exists, try it.
    }
  }
  return undefined
}

export function previewThumbnail(previews: Previews | undefined, view: WorkshopSummary, project: WorkshopProject) {
  const preview = previews?.get(project.id)
  if (!preview || preview.name !== project.name || preview.source.type !== project.source.type) return undefined
  if (project.source.type === 'git' && (preview.source.type !== 'git' || preview.source.url !== project.source.url))
    return undefined
  if (revocation(view.revocations, project.name, preview.version)) return undefined
  return workshopThumbnailUrl(project, preview)
}

function boundedPng(bytes: Uint8Array) {
  if (bytes.length < 45) return false
  const png = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (png.getUint32(0) !== 0x89504e47 || png.getUint32(4) !== 0x0d0a1a0a) return false
  if (png.getUint32(8) !== 13 || png.getUint32(12) !== 0x49484452) return false
  const width = png.getUint32(16)
  const height = png.getUint32(20)
  if (!width || !height || width > WORKSHOP_COVER_THUMB_MAX_DIMENSION || height > WORKSHOP_COVER_THUMB_MAX_DIMENSION)
    return false
  let hasImageData = false
  for (let offset = 8; offset + 12 <= bytes.length;) {
    const length = png.getUint32(offset)
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8))
    offset += length + 12
    if (offset > bytes.length || unsupportedPngChunks.has(type)) return false
    if (type === 'IDAT') hasImageData ||= length > 0
    if (type === 'IEND') return hasImageData && length === 0 && offset === bytes.length
  }
  return false
}

export async function fetchWorkshopThumbnail(url: string, outer: AbortSignal) {
  const address = URL.parse(url)
  if (
    !address ||
    !address.href.startsWith(`${address.origin}/`) ||
    address.search ||
    address.hash ||
    !(
      (address.origin === 'https://cdn.jsdelivr.net' && /^\/(?:gh|npm)\//.test(address.pathname)) ||
      (address.origin === 'https://raw.githubusercontent.com' &&
        /^\/[\w.-]+\/[\w.-]+\/[a-f0-9]{40}\//.test(address.pathname))
    ) ||
    !address.pathname.endsWith(`/${WORKSHOP_COVER_THUMB_FILE}`)
  )
    return undefined
  const signal = AbortSignal.any([outer, AbortSignal.timeout(5000)])
  const bytes = await fetchBytes(address.href, WORKSHOP_COVER_THUMB_MAX_BYTES, signal)
  if (!bytes || !boundedPng(bytes)) return undefined
  const image = new Blob([bytes.slice()], { type: 'image/png' })
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(image)
    bitmap.close()
  }
  return signal.aborted ? undefined : image
}
