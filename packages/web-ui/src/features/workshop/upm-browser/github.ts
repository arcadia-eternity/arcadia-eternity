import { satisfies } from 'semver'
import { defaultWorkshopFetch, isExactVersion, parseLockedGit } from '@arcadia-eternity/pack-loader/workshop'
import { validatePackagePath } from '@arcadia-eternity/pack-loader/browser-install'
import { createTarDecoder, packTar } from 'modern-tar'
import {
  BROWSER_GITHUB_ARCHIVE_MIRROR,
  DEFAULT_BROWSER_GITHUB_CDN,
  JSDELIVR_PACKAGE_API,
} from '@/services/packageSources'

const shaPattern = /^[0-9a-f]{40}$/
const maxBytes = 128 * 1024 * 1024
const text = new TextDecoder('utf-8', { fatal: true })

function githubRepo(repository: string) {
  const repo = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)$/.exec(repository)?.[1]
  if (!repo) throw new Error('浏览器 Git 发行仅支持公开 GitHub 仓库：' + repository)
  return repo
}

async function archivedCommit(repository: string, tag: string, signal: AbortSignal) {
  const url = `${BROWSER_GITHUB_ARCHIVE_MIRROR}${repository}/archive/refs/tags/${encodeURIComponent(tag)}.tar.gz`
  const response = await fetch(url, {
    credentials: 'omit',
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
  })
  if (!response.ok || !response.body) {
    await response.body?.cancel()
    if (response.status === 404) return undefined
    throw new Error('无法读取 Git 发行归档：' + repository + '#' + tag)
  }
  // Git archives record the commit in the global PAX comment, before the tracked files.
  let expanded = 0
  const reader = response.body
    .pipeThrough(new DecompressionStream('gzip'))
    .pipeThrough(
      new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller) {
          expanded += chunk.byteLength
          if (expanded > 2 * 1024 * 1024) throw new Error('Git 发行归档头过大')
          controller.enqueue(chunk)
        },
      }),
    )
    .pipeThrough(createTarDecoder({ strict: true }))
    .getReader()
  try {
    const { value } = await reader.read()
    const commit = value?.header.pax?.comment
    if (commit && shaPattern.test(commit)) return commit
    throw new Error('Git 发行归档缺少提交：' + repository + '#' + tag)
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

export async function githubRelease(repository: string, range: string, signal: AbortSignal) {
  const repo = githubRepo(repository)
  let version: unknown = range.replace(/^v/, '')
  if (!isExactVersion(version)) {
    const metadata = await defaultWorkshopFetch(
      `${JSDELIVR_PACKAGE_API}${repo}/resolved?specifier=${encodeURIComponent(range)}`,
      64 * 1024,
      signal,
    )
    version = metadata && JSON.parse(text.decode(metadata))?.version
  }
  if (isExactVersion(version) && satisfies(version, range)) {
    const commit =
      (await archivedCommit(repository, 'v' + version, signal)) ?? (await archivedCommit(repository, version, signal))
    if (commit) return `git+${repository}.git#${commit}`
  }
  throw new Error('找不到工坊发行标签：' + repository + '#' + range)
}

export async function fetchGitFiles(resolved: string, signal: AbortSignal) {
  const pin = parseLockedGit(resolved)
  if (!pin) throw new Error('Git 提交锁无效：' + resolved)
  const repo = githubRepo(pin.repository)
  const metadata = await defaultWorkshopFetch(
    JSDELIVR_PACKAGE_API + repo + '@' + pin.commit + '?structure=flat',
    8 * 1024 * 1024,
    signal,
  )
  const value = metadata
    ? (JSON.parse(text.decode(metadata)) as {
        version?: string
        files?: { name: string; hash: string; size: number }[]
      })
    : undefined
  if (value?.version !== pin.commit || !Array.isArray(value.files) || value.files.length > 8192)
    throw new Error('Git 发行文件列表缺失或过大：' + repo)
  const files = new Map<string, Uint8Array<ArrayBuffer>>()
  let size = 0
  for (const row of value.files) {
    const path = row.name.replace(/^\/+/, '')
    validatePackagePath(path)
    if (!/^[A-Za-z0-9+/]{43}=$/.test(row.hash) || !Number.isSafeInteger(row.size) || row.size! < 0)
      throw new Error('Git 发行包含无效文件：' + path)
    if ((size += row.size) > maxBytes || files.has(path)) throw new Error('Git 发行过大或路径重复：' + path)
    const url =
      DEFAULT_BROWSER_GITHUB_CDN + repo + '@' + pin.commit + '/' + path.split('/').map(encodeURIComponent).join('/')
    const bytes = await defaultWorkshopFetch(url, Math.min(row.size!, 32 * 1024 * 1024), signal)
    if (!bytes || bytes.byteLength !== row.size) throw new Error('Git 发行文件大小不符：' + path)
    const digest = await crypto.subtle.digest('SHA-256', bytes)
    if (btoa(String.fromCharCode(...new Uint8Array(digest))) !== row.hash)
      throw new Error('Git 发行文件校验失败：' + path)
    files.set(path, bytes)
  }
  return files
}

export async function packPackageFiles(files: Map<string, Uint8Array<ArrayBuffer>>) {
  const tar = await packTar(
    [...files]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([path, body]) => ({
        header: { type: 'file', name: 'package/' + path, size: body.byteLength, mtime: new Date(0) },
        body,
      })),
  )
  return new Uint8Array(
    await new Response(new Blob([tar]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer(),
  )
}
