import { unpackTar } from 'modern-tar'
import { maxSatisfying } from 'semver'
import { validatePackagePath } from '@arcadia-eternity/pack-loader/browser-install'
import type { Json } from '@arcadia-eternity/pack-loader/native'
import {
  defaultWorkshopFetch,
  isExactVersion,
  matchesWorkshopSource,
  parseDependencySpec,
  satisfiesSpec,
  isNpmName,
  workshopDependencySpec,
  WorkshopError,
  type WorkshopGraphPackage,
  type WorkshopInstallTarget,
  type WorkshopVersionLister,
  type WorkshopView,
  verifyWorkshopGraph,
} from '@arcadia-eternity/pack-loader/workshop'

export const baseName = '@arcadia-eternity/data-pack-base'
const limit = 128 * 1024 * 1024
const json = (bytes: Uint8Array) => JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
interface Manifest {
  name: string
  version: string
  dependencies?: Record<string, string>
  optionalDependencies?: Record<string, string>
  peerDependencies?: Record<string, string>
  engines?: Json
  arcadia?: unknown
  arcadiaEnvironment?: { schemaVersion: number; rules?: unknown; requires?: unknown; sources: string[] }
}
interface PackageFiles {
  expectedVersion?: string
  resolved: string
  read(path: string): Promise<Uint8Array>
}
export interface BrowserPackage extends PackageFiles {
  manifest: Manifest
  readJson(path: string): Promise<unknown>
}

export async function resolveBrowserPackages(
  view: WorkshopView,
  target: WorkshopInstallTarget,
  baseVersion: string,
  list: WorkshopVersionLister,
) {
  const signal = AbortSignal.timeout(180_000)
  let total = 0
  async function download(url: string, max = 32 * 1024 * 1024) {
    const bytes = await defaultWorkshopFetch(url, Math.min(limit - total, max), signal)
    if (!bytes) throw new Error('无法获取发行文件：' + url)
    total += bytes.byteLength
    return bytes
  }
  async function open(name: string, spec: string): Promise<PackageFiles> {
    const dep = parseDependencySpec(spec)
    if (!dep || dep.type === 'tarball') throw new Error('浏览器暂不支持此依赖来源：' + spec)
    if (dep.type === 'git' && !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/.test(dep.repository))
      throw new Error('浏览器只支持公开 GitHub 仓库：' + spec)
    const source = dep.type === 'git' ? { type: 'git' as const, url: dep.repository } : { type: 'npm' as const }
    const range = dep.range
    let version = range
    if (range && !isExactVersion(range)) {
      const available = await list({ ...target.project, name, source }, signal)
      version =
        maxSatisfying(
          available.map(row => row.version),
          range,
        ) ?? undefined
      if (!version) throw new Error('没有符合依赖要求的版本：' + name + '@' + range)
    }
    if (dep.type === 'git') {
      const repo = dep.repository.slice('https://github.com/'.length)
      let commit = dep.commit
      if (!commit) {
        const api = 'https://api.github.com/repos/' + repo + '/git/'
        let { object } = json(await download(api + 'ref/tags/v' + version))
        if (object?.type === 'tag' && /^[a-f0-9]{40}$/.test(object.sha))
          ({ object } = json(await download(api + 'tags/' + object.sha)))
        if (object?.type !== 'commit' || !/^[a-f0-9]{40}$/.test(object.sha)) throw new Error('发行标签缺少提交')
        commit = object.sha
      }
      return {
        expectedVersion: version,
        resolved: 'git+' + dep.repository + '.git#' + commit,
        async read(path) {
          validatePackagePath(path)
          const encoded = path.split('/').map(encodeURIComponent).join('/')
          try {
            return await download('https://raw.githubusercontent.com/' + repo + '/' + commit + '/' + encoded)
          } catch (error) {
            signal.throwIfAborted()
            if (error instanceof WorkshopError && error.code === 'WORKSHOP_LIMIT') throw error
            return download('https://cdn.jsdelivr.net/gh/' + repo + '@' + commit + '/' + encoded)
          }
        },
      }
    }
    const metadata = json(await download('https://registry.npmjs.org/' + name + '/' + version))
    const { tarball, integrity } = metadata.dist ?? {}
    if (
      metadata.name !== name ||
      metadata.version !== version ||
      !matchesWorkshopSource({ name, source }, tarball, { version }) ||
      typeof integrity !== 'string' ||
      !integrity.startsWith('sha512-')
    )
      throw new Error('npm 发行信息无效：' + name)
    const compressed = new Uint8Array(await download(tarball))
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-512', compressed))
    if ('sha512-' + btoa(String.fromCharCode(...hash)) !== integrity) throw new Error('npm 归档校验失败：' + name)
    let expanded = 0
    let count = 0
    const stream = new Blob([compressed])
      .stream()
      .pipeThrough(new DecompressionStream('gzip'))
      .pipeThrough(
        new TransformStream({
          transform(chunk, controller) {
            expanded += chunk.byteLength
            if (expanded + total > limit) throw new Error('工坊归档过大')
            controller.enqueue(chunk)
          },
        }),
      )
    const entries = await unpackTar(stream, {
      strict: true,
      filter(header) {
        if (++count > 8192 || header.size > limit - total) throw new Error('工坊归档过大')
        if (header.type === 'directory') return false
        if (header.type !== 'file' || !header.name.startsWith('package/')) throw new Error('工坊归档含不支持的条目')
        validatePackagePath(header.name.slice(8))
        return true
      },
    })
    total += expanded
    const files = new Map(entries.map(entry => [entry.header.name.slice(8), entry.data]))
    if (files.size !== entries.length) throw new Error('工坊归档含重复路径')
    return {
      expectedVersion: version,
      resolved: tarball,
      async read(path) {
        validatePackagePath(path)
        const data = files.get(path)
        if (!data) throw new Error('归档缺少文件：' + path)
        return data
      },
    }
  }

  const packages = new Map<string, BrowserPackage>()
  const visiting = new Set<string>()
  async function visit(name: string, spec: string) {
    if (!isNpmName(name) || visiting.has(name)) throw new Error('无效或循环的包依赖：' + name)
    if (name === baseName) {
      if (parseDependencySpec(spec)?.type !== 'range' || !satisfiesSpec(baseVersion, spec))
        throw new Error('此项目要求的基础包为 ' + spec + '，当前网页内置 ' + baseVersion)
      return
    }
    const existing = packages.get(name)
    if (existing) {
      if (
        parseDependencySpec(spec)?.type === 'range' &&
        !matchesWorkshopSource({ name, source: { type: 'npm' } }, existing.resolved, {
          version: existing.manifest.version,
        })
      )
        throw new Error('依赖来源冲突：' + name)
      if (!satisfiesSpec(existing.manifest.version, spec, existing.resolved)) throw new Error('依赖版本冲突：' + name)
      return
    }
    if (packages.size >= 30) throw new Error('环境依赖过多')
    visiting.add(name)
    const files = await open(name, spec)
    const readJson = async (path: string) => json(await files.read(path))
    const manifest: Manifest = await readJson('package.json')
    if (
      !manifest ||
      manifest.name !== name ||
      (files.expectedVersion !== undefined && files.expectedVersion !== manifest.version) ||
      !isExactVersion(manifest.version) ||
      !satisfiesSpec(manifest.version, spec, files.resolved)
    )
      throw new Error('发行包名称或版本不匹配：' + name)
    if (Object.keys(manifest.optionalDependencies ?? {}).length || Object.keys(manifest.peerDependencies ?? {}).length)
      throw new Error('此项目的可选依赖或 peer 依赖需要桌面客户端')
    packages.set(name, { ...files, readJson, manifest })
    for (const [child, childSpec] of Object.entries(manifest.dependencies ?? {})) await visit(child, childSpec)
    visiting.delete(name)
  }
  const { project, version } = target
  await visit(project.name, workshopDependencySpec(project, version))
  const graph: WorkshopGraphPackage[] = [
    { name: baseName, version: baseVersion },
    ...Array.from(packages.values(), ({ manifest: { name, version }, resolved }) => ({ name, version, resolved })),
  ]
  if (project.name === baseName && project.source.type !== 'npm') throw new Error('基础包来源不匹配')
  verifyWorkshopGraph(view, target, graph, { hostProvided: item => item.name === baseName })
  return { packages, graph }
}
