import '../../../bootstrap/workerCompatibility'
import type { RootManifest } from 'upm/resolver'
import { validatePackagePath } from '@arcadia-eternity/pack-loader/browser-install'
import { fs, installShim, walk } from './node'
import { createOpfsBackend } from './opfs'
import { browserNpmArchiveUrl, browserWorkshopLockRegistry, DEFAULT_NPM_REGISTRY } from '@/services/packageSources'

export type UpmInput = {
  manifest: RootManifest
  archives: Map<string, Uint8Array>
  npmRegistry: string
}

export type UpmPackage = {
  location: string
  name: string
  version: string
  resolved: string
  integrity: string
  dependencies: Record<string, string>
  files: Map<string, Uint8Array>
}

type InstalledTree = {
  packages: UpmPackage[]
  direct: Record<string, string>
}

export type UpmResult = InstalledTree | { error: string } | { downloaded: number }

const project = '/project'
const modules = `${project}/node_modules`
const limit = 128 * 1024 * 1024

// The shim and its filesystem live only for the lifetime of this worker.
self.onmessage = ({ data }: MessageEvent<UpmInput>) => {
  void run(data).then(
    result => {
      const transfers = result.packages.flatMap(pkg =>
        [...pkg.files.values()].map(bytes => bytes.buffer as ArrayBuffer),
      )
      self.postMessage(result, { transfer: transfers })
    },
    (error: unknown) => self.postMessage({ error: String(error) } satisfies UpmResult),
  )
}

async function run({ manifest, archives, npmRegistry = DEFAULT_NPM_REGISTRY }: UpmInput): Promise<InstalledTree> {
  if (!installShim({ cwd: project })) throw new Error('无法启动 UPM 文件系统')
  const [{ install }, { fromLockfile, parseLockfile }] = await Promise.all([import('upm'), import('upm/resolver')])
  fs.mkdirSync(`${project}/candidates`, { recursive: true })
  fs.writeFileSync(`${project}/package.json`, JSON.stringify(manifest))
  for (const [path, bytes] of archives) fs.writeFileSync(`${project}/${path}`, bytes)

  // UPM uses global fetch. Allow public registry metadata and HTTPS archives with a byte limit.
  const fetchPackage = globalThis.fetch.bind(globalThis)
  let downloaded = 0
  let reported = 0
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input)
    if (
      url.protocol !== 'https:' ||
      (url.origin !== new URL(npmRegistry).origin && !url.pathname.endsWith('.tgz')) ||
      url.username ||
      url.password ||
      url.hash
    )
      throw new Error('工坊依赖下载地址无效')
    const archiveUrl = browserNpmArchiveUrl(url.href, npmRegistry)
    const request =
      archiveUrl === url.href ? input : input instanceof Request ? new Request(archiveUrl, input) : archiveUrl
    const response = await fetchPackage(request, { ...init, credentials: 'omit', redirect: 'error' })
    if (!response.body) return response
    const body = response.body.pipeThrough(
      new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller) {
          downloaded += chunk.byteLength
          if (downloaded > limit) throw new Error('工坊下载内容过大')
          if (!reported || downloaded - reported >= 256 * 1024) {
            self.postMessage({ downloaded } satisfies UpmResult)
            reported = downloaded
          }
          controller.enqueue(chunk)
        },
      }),
    )
    return new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers })
  }
  await install({
    dir: project,
    store: '/store',
    registry: npmRegistry,
    minReleaseAge: 0,
    production: true,
    storeBackend: await createOpfsBackend(),
    experimental: { resolvePool: 0, linkPool: { size: 0 } },
  })

  const lockRegistry = browserWorkshopLockRegistry(npmRegistry).replace(/\/$/, '')
  const tree = fromLockfile(parseLockfile(readText(`${project}/upm.lock`)), () => lockRegistry)
  const rows = new Map<string, UpmPackage>()
  let files = 0
  let bytes = 0
  function visit(name: string, ref: string, parent: string, optional: boolean): string | undefined {
    const key = `${name}@${ref}`
    const pin = tree.packages[key]
    if (!pin) throw new Error('UPM 锁缺少包：' + key)
    const link = `${parent}/${name}`
    if (!fs.existsSync(link) && optional) return undefined
    const physical = fs.realpathSync(link)
    if (!physical.startsWith(`${modules}/.upm/`)) throw new Error('UPM 包路径无效：' + physical)
    const location = physical.slice(project.length + 1)
    const existing = rows.get(key)
    if (existing) {
      if (existing.location !== location) throw new Error('UPM 包存在多个依赖布局：' + key)
      return location
    }
    if (rows.size >= 300) throw new Error('工坊包过多')
    const row: UpmPackage = {
      location,
      name: pin.fetchName ?? name,
      version: pin.version,
      resolved: pin.resolved,
      integrity: pin.integrity,
      dependencies: Object.create(null) as Record<string, string>,
      files: new Map(),
    }
    rows.set(key, row)
    for (const [path, entry] of walk(physical)) {
      if (++files > 50_000) throw new Error('工坊安装文件过多')
      if (entry.kind === 'dir') continue
      const relative = path.slice(physical.length + 1)
      validatePackagePath(relative)
      if (entry.kind !== 'file' || row.files.size >= 8192 || (bytes += entry.data.length) > limit)
        throw new Error('工坊包文件类型、数量或大小无效：' + relative)
      row.files.set(relative, new Uint8Array(entry.data))
    }
    // UPM places the dependency links beside the installed package in its virtual store entry.
    const siblings = physical.slice(0, -name.length - 1)
    for (const [child, version] of Object.entries({ ...pin.dependencies, ...pin.optionalDependencies })) {
      const dependency = visit(child, version, siblings, Object.hasOwn(pin.optionalDependencies ?? {}, child))
      if (dependency) row.dependencies[child] = dependency
    }
    return location
  }
  const direct = Object.create(null) as Record<string, string>
  for (const [name, ref] of Object.entries(tree.root.dependencies)) {
    const location = visit(
      name,
      ref,
      modules,
      Object.hasOwn(manifest.optionalDependencies ?? {}, name) ||
        manifest.peerDependenciesMeta?.[name]?.optional === true,
    )
    if (location) direct[name] = location
  }
  return { direct, packages: [...rows.values()].sort((a, b) => a.location.localeCompare(b.location, 'en')) }
}

function readText(path: string) {
  return new TextDecoder('utf-8', { fatal: true }).decode(fs.readFileSync(path) as Uint8Array)
}
