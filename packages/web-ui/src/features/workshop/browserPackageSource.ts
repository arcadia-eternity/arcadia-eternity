import { sha256Hex } from '@arcadia-eternity/const'
import { validMaterialPath } from '@arcadia-eternity/content-sdk/environment-transfer'
import { validatePackagePath } from '@arcadia-eternity/pack-loader/browser-install'
import {
  defaultWorkshopFetch,
  parseDependencySpec,
  parseExactPackageSpec,
} from '@arcadia-eternity/pack-loader/workshop'
import { previewPackageMedia } from '@/services/browserMediaArchive'
import { readPackageSources } from '@/services/packageSources'
import type { BrowserPackageFiles } from '@/services/browserWorkshopLibrary'
import type { InstalledContentPackage, RemotePackageSource } from '@/types/contentPackages'
import type { EnvironmentMediaImport } from '@/types/mediaCacheArchive'
import type { ReportProgress } from '../content/installProgress'
import { archiveIntegrity, fetchRegistryArchive, unpackPackageArchive } from './packageArchive'
import { fetchGitFiles, githubRelease, packPackageFiles } from './upm-browser/github'
import { runWorker } from './upm-browser/install'
import { archiveLimit, baseName, dependencyEntries, installLimit, packageManifest } from './upm-browser/npmLock'

export type BrowserPackageInput = File | RemotePackageSource | { kind: 'npm'; spec: string }

async function unzip(bytes: Uint8Array<ArrayBuffer>) {
  const { Unzip, UnzipInflate } = await import('fflate')
  const files = new Map<string, Uint8Array<ArrayBuffer>>()
  const paths = new Set<string>()
  let remaining = installLimit
  const reader = new Unzip(entry => {
    const path = entry.name
    if (path.endsWith('/')) return
    validatePackagePath(path)
    const key = path.toLowerCase()
    if (paths.has(key) || paths.size >= 8192) throw Error('ZIP 文件过多或路径重复')
    paths.add(key)
    const chunks: Uint8Array[] = []
    let size = 0
    entry.ondata = (error, chunk, final) => {
      if (error) throw error
      if ((remaining -= chunk.length) < 0) throw Error('ZIP 解压内容过大')
      chunks.push(chunk)
      size += chunk.length
      if (!final) return
      const data = new Uint8Array(size)
      let offset = 0
      for (const part of chunks) {
        data.set(part, offset)
        offset += part.length
      }
      files.set(path, data)
    }
    entry.start()
  })
  reader.register(UnzipInflate)
  for (let offset = 0; offset < bytes.length; offset += 16384)
    reader.push(bytes.subarray(offset, offset + 16384), offset + 16384 >= bytes.length)
  if (files.size !== paths.size || !files.size) throw Error('ZIP 归档不完整')
  if (files.has('package.json')) return files
  const prefix = [...files.keys()][0].split('/')[0] + '/'
  if (!files.has(prefix + 'package.json') || [...files.keys()].some(path => !path.startsWith(prefix)))
    throw Error('ZIP 中找不到唯一的内容包')
  return new Map([...files].map(([path, data]) => [path.slice(prefix.length), data]))
}

async function checkIntegrity(bytes: Uint8Array<ArrayBuffer>, integrity: string) {
  const tokens = integrity.trim().split(/\s+/)
  if (integrity.length > 1024 || tokens.some(token => !/^sha(256|384|512)-[A-Za-z0-9+/]+={0,2}$/.test(token)))
    throw Error('归档完整性格式无效')
  for (const bits of ['256', '384', '512']) {
    if (!tokens.some(token => token.startsWith('sha' + bits))) continue
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-' + bits, bytes))
    if (tokens.includes(`sha${bits}-` + btoa(String.fromCharCode(...hash)))) return
  }
  throw Error('归档完整性校验失败')
}

export async function acquirePackage(input: BrowserPackageInput, report?: ReportProgress) {
  if (!window.isSecureContext) throw Error('安装内容包需要 HTTPS 或 localhost')
  const signal = AbortSignal.timeout(180000)
  let source: InstalledContentPackage['source']
  let media: EnvironmentMediaImport | undefined
  let resolved: string | undefined
  let bytes: Uint8Array<ArrayBuffer>
  if (input instanceof File) {
    source = { kind: 'file', label: input.name }
    if (/\.tar$/i.test(input.name)) {
      const archive = await previewPackageMedia(input)
      media = archive.media
      bytes = archive.bytes
    } else {
      if (input.size > archiveLimit) throw Error('内容包归档超过 32 MiB')
      bytes = new Uint8Array(await input.arrayBuffer())
    }
  } else if (input.kind === 'npm') {
    const exact = parseExactPackageSpec(input.spec)
    if (!exact || exact.name === baseName) throw Error('请填写包名和确切版本')
    source = { kind: 'npm', spec: input.spec, label: input.spec }
    if (exact.source) {
      const git = parseDependencySpec(exact.source)
      if (git?.type !== 'git') throw Error('GitHub 发行来源无效')
      resolved = await githubRelease(git.repository, exact.version, signal)
      bytes = await packPackageFiles(await fetchGitFiles(resolved, signal))
    } else {
      const archive = await fetchRegistryArchive(
        { project: { name: exact.name, source: { type: 'npm' } }, version: exact.version },
        signal,
      )
      bytes = archive.compressed
      resolved = archive.resolved
    }
  } else {
    const url = new URL(input.url)
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.href.length > 2048)
      throw Error('请输入不含凭据和查询参数的 HTTPS 地址')
    if (input.kind === 'git') {
      if (!/^[a-f0-9]{40}$/i.test(input.commit)) throw Error('请填写完整提交 SHA')
      const pin = `git+${url.href.replace(/\/$/, '').replace(/\.git$/, '')}.git#${input.commit.toLowerCase()}`
      bytes = await packPackageFiles(await fetchGitFiles(pin, signal, input.artifactPath))
      source = {
        kind: 'file',
        label: `${url.href}@${input.commit}${input.artifactPath ? '/' + input.artifactPath : ''}`,
      }
      if (!input.artifactPath) resolved = pin
    } else {
      const archive = await defaultWorkshopFetch(url.href, archiveLimit, signal)
      if (!archive) throw Error('找不到内容包归档')
      if (input.integrity) await checkIntegrity(archive, input.integrity)
      bytes = archive
      source = { kind: 'file', label: url.href }
    }
  }
  report?.({ stage: 'verifying' })
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && !resolved) bytes = await packPackageFiles(await unzip(bytes))
  if (bytes.length > archiveLimit) throw Error('内容包归档超过 32 MiB')
  const files = await unpackPackageArchive(bytes, installLimit)
  const paths = new Set<string>()
  for (const path of files.keys()) {
    const key = path.toLowerCase()
    if (
      paths.has(key) ||
      !validMaterialPath('node_modules/package/' + key) ||
      /(^|\/)(\.env(\.|$)|\.(netrc|ssh|aws)(\/|$))/.test(key)
    )
      throw Error('内容包包含私有文件、无效路径或重复路径：' + path)
    paths.add(key)
  }
  const manifest = packageManifest(files.get('package.json'))
  const { name, version } = manifest
  if (!manifest.arcadia || manifest.arcadiaEnvironment || name === baseName)
    throw Error('请选择非基础包的内容包发行归档')
  if (source.spec) {
    const exact = parseExactPackageSpec(source.spec)!
    if (name !== exact.name || version !== exact.version) throw Error('内容包与请求的名称或版本不符')
  }
  const path = `candidates/${sha256Hex(bytes)}.tgz`
  const local = 'file:' + path
  const archives = new Map([[path, bytes]])
  const integrity = await archiveIntegrity(bytes)
  let tree: BrowserPackageFiles
  if (dependencyEntries(manifest).some(entry => entry.name !== baseName)) {
    report?.({ stage: 'resolving', name })
    const installed = await runWorker(
      {
        manifest: { dependencies: { [name]: local }, overrides: { [baseName]: '-' } },
        archives,
        npmRegistry: readPackageSources().npmRegistry,
      },
      signal,
      report,
    )
    const root = installed.packages.find(pkg => pkg.location === installed.direct[name])
    if (!root || root.name !== name || root.version !== version) throw Error('内容包依赖解析失败')
    Object.assign(root, { resolved: resolved ?? local, integrity, files })
    tree = { ...installed, archives }
  } else {
    const location = 'node_modules/' + name
    tree = {
      direct: { [name]: location },
      archives,
      packages: [{ name, version, location, resolved: resolved ?? local, integrity, files, dependencies: {} }],
    }
  }
  if (resolved) archives.clear()
  return { tree, source, media }
}
