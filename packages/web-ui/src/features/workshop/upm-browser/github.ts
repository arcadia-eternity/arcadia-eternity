import { satisfies, rcompare } from 'semver'
import { defaultWorkshopFetch, parseLockedGit } from '@arcadia-eternity/pack-loader/workshop'
import { validatePackagePath } from '@arcadia-eternity/pack-loader/browser-install'
import { packTar } from 'modern-tar'

const shaPattern = /^[0-9a-f]{40}$/
const maxBytes = 128 * 1024 * 1024

function githubRepo(repository: string) {
  const repo = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)$/.exec(repository)?.[1]
  if (!repo) throw new Error('浏览器 Git 发行仅支持公开 GitHub 仓库：' + repository)
  return repo
}

async function githubJson<T>(path: string, signal: AbortSignal): Promise<T | undefined> {
  const bytes = await defaultWorkshopFetch('https://api.github.com/repos/' + path, 8 * 1024 * 1024, signal)
  return bytes ? JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) : undefined
}

type GitObject = { sha: string; type: string }
export async function githubRelease(repository: string, range: string, signal: AbortSignal) {
  const repo = githubRepo(repository)
  let tag = 'v' + range
  if (!/^v\d+\.\d+\.\d+(?:[-+][\w.+-]+)?$/.test(tag)) {
    const versions = []
    for (let page = 1; page <= 10; page++) {
      const tags = await githubJson<{ name: string }[]>(`${repo}/tags?per_page=100&page=${page}`, signal)
      if (!tags) break
      versions.push(...tags.map(entry => entry.name).filter(name => satisfies(name, range)))
      if (tags.length < 100) break
      if (page === 10) throw new Error('GitHub 标签过多，请指定发行版本：' + repository)
    }
    tag = versions.sort(rcompare)[0] ?? ''
  }
  let object =
    tag && (await githubJson<{ object: GitObject }>(repo + '/git/ref/tags/' + encodeURIComponent(tag), signal))?.object
  for (let depth = 0; object && object.type === 'tag' && shaPattern.test(object.sha) && depth < 8; depth++)
    object = (await githubJson<{ object: GitObject }>(repo + '/git/tags/' + object.sha, signal))?.object
  if (!object || object.type !== 'commit' || !shaPattern.test(object.sha))
    throw new Error('找不到工坊发行标签：' + repository + '#' + range)
  return `git+${repository}.git#${object.sha}`
}

export async function fetchGitFiles(resolved: string, signal: AbortSignal) {
  const pin = parseLockedGit(resolved)
  if (!pin) throw new Error('Git 提交锁无效：' + resolved)
  const repo = githubRepo(pin.repository)
  const value = await githubJson<{
    truncated: boolean
    tree: { path: string; mode: string; type: string; sha: string; size?: number }[]
  }>(`${repo}/git/trees/${pin.commit}?recursive=1`, signal)
  if (!value || value.truncated || !Array.isArray(value.tree) || value.tree.length > 8192)
    throw new Error('Git 发行文件列表缺失或过大：' + repo)
  const files = new Map<string, Uint8Array<ArrayBuffer>>()
  let size = 0
  for (const row of value.tree) {
    if (row.type === 'tree') continue
    validatePackagePath(row.path)
    if (
      row.type !== 'blob' ||
      !['100644', '100755'].includes(row.mode) ||
      !shaPattern.test(row.sha) ||
      !Number.isSafeInteger(row.size) ||
      row.size! < 0
    )
      throw new Error('Git 发行包含不支持的文件类型：' + row.path)
    if ((size += row.size!) > maxBytes || files.has(row.path)) throw new Error('Git 发行过大或路径重复：' + row.path)
    const url = `https://raw.githubusercontent.com/${repo}/${pin.commit}/${row.path.split('/').map(encodeURIComponent).join('/')}`
    const bytes = await defaultWorkshopFetch(url, Math.min(row.size!, 32 * 1024 * 1024), signal)
    if (!bytes || bytes.byteLength !== row.size) throw new Error('Git 发行文件大小不符：' + row.path)
    const header = new TextEncoder().encode(`blob ${bytes.byteLength}\0`)
    const blob = new Uint8Array(header.byteLength + bytes.byteLength)
    blob.set(header)
    blob.set(bytes, header.byteLength)
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-1', blob))
    if (Array.from(hash, byte => byte.toString(16).padStart(2, '0')).join('') !== row.sha)
      throw new Error('Git 发行文件校验失败：' + row.path)
    files.set(row.path, bytes)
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
