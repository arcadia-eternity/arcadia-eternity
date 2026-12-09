import { readLocalData, writeLocalData } from '@/services/localStorage'
import type { WorkshopPackageSources } from '@/types/workshop'

export const DEFAULT_NPM_REGISTRY = 'https://registry.npmmirror.com/'
const PUBLIC_NPM_REGISTRY = 'https://registry.npmjs.org/'
export const DEFAULT_GITHUB_GIT_MIRROR = 'https://gitclone.com/github.com/'
export const BROWSER_GITHUB_ARCHIVE_MIRROR = 'https://gh-proxy.org/'
export const DEFAULT_BROWSER_GITHUB_CDN = 'https://cdn.jsdelivr.net/gh/'
export const JSDELIVR_PACKAGE_API = 'https://data.jsdelivr.com/v1/packages/gh/'

export function browserWorkshopLockRegistry(registry = readPackageSources().npmRegistry) {
  return registry === DEFAULT_NPM_REGISTRY ? PUBLIC_NPM_REGISTRY : registry
}

export function browserNpmArchiveUrl(source: string, registry = readPackageSources().npmRegistry) {
  if (registry === PUBLIC_NPM_REGISTRY && source.startsWith(DEFAULT_NPM_REGISTRY))
    return PUBLIC_NPM_REGISTRY + source.slice(DEFAULT_NPM_REGISTRY.length)
  const prefix = source.startsWith(DEFAULT_NPM_REGISTRY) ? DEFAULT_NPM_REGISTRY : PUBLIC_NPM_REGISTRY
  if (!source.startsWith(prefix) || (prefix === PUBLIC_NPM_REGISTRY && registry !== DEFAULT_NPM_REGISTRY)) return source
  const pathInRegistry = source.slice(prefix.length).replace(/%2f/i, '/')
  const archive = /^((?:@[\w.-]+\/)?([\w.-]+))\/-\/\2-([\w.+-]+)\.tgz$/.exec(pathInRegistry)
  if (!archive) return source
  const [, name, basename, version] = archive
  // npmmirror's cross-origin redirect fails in browsers. Use the CDN directly for tarball requests.
  const path = name.split('/').map(encodeURIComponent).join('/')
  return `https://cdn.npmmirror.com/packages/${path}/${version}/${basename}-${version}.tgz`
}

export interface PackageSources {
  useMirrors: boolean
  npmRegistry: string
  githubGitMirror: string
}

const npmRegistryKey = 'arcadia.package-sources.npm-registry'
const githubGitMirrorKey = 'arcadia.package-sources.github-git-mirror'
const useMirrorsKey = 'arcadia.package-sources.use-mirrors'

export function usePackageMirrors() {
  return readLocalData(useMirrorsKey) !== 'false'
}

function httpsUrl(value: string, label: string) {
  let url: URL
  try {
    url = new URL(value.trim())
  } catch {
    throw new Error(label + '格式无效')
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
    throw new Error(label + '必须是 HTTPS 地址')
  url.pathname = url.pathname.replace(/\/+$/, '') + '/'
  return url.href
}

export function normalizeNpmRegistry(value: string) {
  return httpsUrl(value, 'npm 源')
}

export function normalizeGitHubGitMirror(value: string) {
  const url = httpsUrl(value, 'GitHub 镜像')
  if (!url.endsWith('/github.com/')) throw new Error('GitHub 镜像地址需以 /github.com/ 结尾')
  return url
}

export function readPackageSourceSettings(): PackageSources {
  const npmRegistry = readLocalData(npmRegistryKey) || DEFAULT_NPM_REGISTRY
  const githubGitMirror = readLocalData(githubGitMirrorKey) || DEFAULT_GITHUB_GIT_MIRROR
  return {
    useMirrors: usePackageMirrors(),
    npmRegistry: tryNormalize(npmRegistry, normalizeNpmRegistry, DEFAULT_NPM_REGISTRY),
    githubGitMirror: tryNormalize(githubGitMirror, normalizeGitHubGitMirror, DEFAULT_GITHUB_GIT_MIRROR),
  }
}

export function readPackageSources(): WorkshopPackageSources {
  const { useMirrors, npmRegistry, githubGitMirror } = readPackageSourceSettings()
  return useMirrors ? { npmRegistry, githubGitMirror } : { npmRegistry: PUBLIC_NPM_REGISTRY }
}

export function savePackageSources(sources: PackageSources) {
  if (sources.useMirrors) {
    const registry = normalizeNpmRegistry(sources.npmRegistry)
    const git = normalizeGitHubGitMirror(sources.githubGitMirror)
    if (!writeLocalData(npmRegistryKey, registry) || !writeLocalData(githubGitMirrorKey, git))
      throw new Error('无法保存下载源')
  }
  if (!writeLocalData(useMirrorsKey, String(sources.useMirrors))) throw new Error('无法保存下载源')
}

function tryNormalize(value: string, normalize: (input: string) => string, fallback: string) {
  try {
    return normalize(value)
  } catch {
    return fallback
  }
}
