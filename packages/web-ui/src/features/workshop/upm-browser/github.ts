import { rcompare, satisfies } from 'semver'
import { defaultWorkshopFetch, isExactVersion, parseLockedGit } from '@arcadia-eternity/pack-loader/workshop'
import { validatePackagePath } from '@arcadia-eternity/pack-loader/browser-install'
import { createTarDecoder, packTar } from 'modern-tar'
import {
  BROWSER_GITHUB_ARCHIVE_MIRROR,
  DEFAULT_BROWSER_GITHUB_CDN,
  JSDELIVR_PACKAGE_API,
  usePackageMirrors,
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

async function githubJson<T>(path: string, signal: AbortSignal) {
  const bytes = await defaultWorkshopFetch('https://api.github.com/repos/' + path, 8 * 1024 * 1024, signal)
  return bytes ? (JSON.parse(text.decode(bytes)) as T) : undefined
}

export async function githubVersions(repository: string, signal: AbortSignal) {
  const repo = githubRepo(repository)
  const versions = new Map<string, string>()
  for (let page = 1; page <= 10; page++) {
    const tags = await githubJson<{ name: string; commit: { sha: string } }[]>(
      `${repo}/tags?per_page=100&page=${page}`,
      signal,
    )
    if (!tags) throw new Error('无法读取 GitHub 标签：' + repository)
    for (const tag of tags) {
      const version = tag.name.replace(/^v/, '')
      if (
        isExactVersion(version) &&
        shaPattern.test(tag.commit.sha) &&
        (tag.name.startsWith('v') || !versions.has(version))
      )
        versions.set(version, tag.commit.sha)
    }
    if (tags.length < 100)
      return [...versions]
        .map(([version, commit]) => ({ version, commit }))
        .sort((a, b) => rcompare(a.version, b.version))
  }
  throw new Error('GitHub 标签过多：' + repository)
}

type GitObject = { type: string; sha: string }
async function tagCommit(repo: string, tag: string, signal: AbortSignal) {
  let object = (await githubJson<{ object: GitObject }>(`${repo}/git/ref/tags/${encodeURIComponent(tag)}`, signal))
    ?.object
  for (let depth = 0; object?.type === 'tag' && shaPattern.test(object.sha) && depth < 8; depth++)
    object = (await githubJson<{ object: GitObject }>(`${repo}/git/tags/${object.sha}`, signal))?.object
  if (object?.type === 'commit' && shaPattern.test(object.sha)) return object.sha
}

export async function githubRelease(repository: string, range: string, signal: AbortSignal) {
  const repo = githubRepo(repository)
  let version: unknown = range.replace(/^v/, '')
  if (!usePackageMirrors()) {
    const commit = isExactVersion(version)
      ? ((await tagCommit(repo, 'v' + version, signal)) ?? (await tagCommit(repo, version, signal)))
      : (await githubVersions(repository, signal)).find(item => satisfies(item.version, range))?.commit
    if (commit) return `git+${repository}.git#${commit}`
    throw new Error('找不到工坊发行标签：' + repository + '#' + range)
  }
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

async function mirrorFiles(repo: string, commit: string, signal: AbortSignal) {
  const metadata = await defaultWorkshopFetch(
    JSDELIVR_PACKAGE_API + repo + '@' + commit + '?structure=flat',
    8 * 1024 * 1024,
    signal,
  )
  const value = metadata
    ? (JSON.parse(text.decode(metadata)) as {
        version?: string
        files?: { name: string; hash: string; size: number }[]
      })
    : undefined
  if (value?.version !== commit || !Array.isArray(value.files) || value.files.length > 8192)
    throw new Error('Git 发行文件列表缺失或过大：' + repo)
  return value.files.map(row => {
    if (!/^[A-Za-z0-9+/]{43}=$/.test(row.hash)) throw new Error('Git 发行包含无效文件：' + row.name)
    return { path: row.name.replace(/^\/+/, ''), size: row.size, hash: row.hash }
  })
}

async function directFiles(repo: string, commit: string, signal: AbortSignal) {
  const value = await githubJson<{
    truncated: boolean
    tree: { path: string; mode: string; type: string; sha: string; size: number }[]
  }>(`${repo}/git/trees/${commit}?recursive=1`, signal)
  if (!value || value.truncated || !Array.isArray(value.tree) || value.tree.length > 8192)
    throw new Error('Git 发行文件列表缺失或过大：' + repo)
  return value.tree
    .filter(row => row.type !== 'tree')
    .map(row => {
      if (row.type !== 'blob' || !['100644', '100755'].includes(row.mode) || !shaPattern.test(row.sha))
        throw new Error('Git 发行包含不支持的文件类型：' + row.path)
      return { path: row.path, size: row.size, hash: row.sha }
    })
}

async function gitBlobHash(bytes: Uint8Array<ArrayBuffer>) {
  const header = new TextEncoder().encode(`blob ${bytes.byteLength}\0`)
  const blob = new Uint8Array(header.length + bytes.length)
  blob.set(header)
  blob.set(bytes, header.length)
  const digest = await crypto.subtle.digest('SHA-1', blob)
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}

export async function fetchGitFiles(resolved: string, signal: AbortSignal, directory?: string) {
  const pin = parseLockedGit(resolved)
  if (!pin) throw new Error('Git 提交锁无效：' + resolved)
  const repo = githubRepo(pin.repository)
  if (directory) validatePackagePath(directory)
  const mirror = usePackageMirrors()
  const rows = await (mirror ? mirrorFiles : directFiles)(repo, pin.commit, signal)
  const files = new Map<string, Uint8Array<ArrayBuffer>>()
  let total = 0
  for (const { path, size, hash } of rows) {
    if (directory && !path.startsWith(directory + '/')) continue
    validatePackagePath(path)
    if (
      !Number.isSafeInteger(size) ||
      size < 0 ||
      size > 32 * 1024 * 1024 ||
      (total += size) > maxBytes ||
      files.has(directory ? path.slice(directory.length + 1) : path)
    )
      throw new Error('Git 发行文件大小无效或路径重复：' + path)
    const encoded = path.split('/').map(encodeURIComponent).join('/')
    const raw = `https://raw.githubusercontent.com/${repo}/${pin.commit}/${encoded}`
    let bytes
    if (mirror) {
      const cdn = `${DEFAULT_BROWSER_GITHUB_CDN}${repo}@${pin.commit}/${encoded}`
      bytes = await defaultWorkshopFetch(cdn, size, AbortSignal.any([signal, AbortSignal.timeout(15_000)])).catch(
        error => {
          signal.throwIfAborted()
          if (error.code === 'WORKSHOP_LIMIT') throw error
          return null
        },
      )
      bytes ??= await defaultWorkshopFetch(BROWSER_GITHUB_ARCHIVE_MIRROR + raw, size, signal)
    } else {
      bytes = await defaultWorkshopFetch(raw, size, signal)
    }
    if (!bytes || bytes.byteLength !== size) throw new Error('Git 发行文件大小不符：' + path)
    const actual = mirror
      ? btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))))
      : await gitBlobHash(bytes)
    if (actual !== hash) throw new Error('Git 发行文件校验失败：' + path)
    files.set(directory ? path.slice(directory.length + 1) : path, bytes)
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
