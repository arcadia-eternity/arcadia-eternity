import { WebContainer, type FileSystemTree } from '@webcontainer/api'
import runtimeUrl from 'virtual:workshop-runtime-url'
import { validatePackagePath } from '@arcadia-eternity/pack-loader/browser-install'
import type { Json } from '@arcadia-eternity/pack-loader/native'
import {
  verifyWorkshopGraph,
  workshopDependencySpec,
  type WorkshopGraphPackage,
  type WorkshopInstallTarget,
  type WorkshopView,
} from '@arcadia-eternity/pack-loader/workshop'
import { fetchRegistryRecipe } from './browserRecipe'

export const baseName = '@arcadia-eternity/data-pack-base'
interface Manifest {
  name: string
  version: string
  engines?: Json
  arcadia?: unknown
  arcadiaSkins?: unknown
  arcadiaSkinDependencies?: unknown
  arcadiaEnvironment?: { schemaVersion: number; rules?: unknown; requires?: unknown; sources: string[] }
}
interface PackageRow {
  location: string
  manifest: Manifest
  resolved: string
  integrity?: string
  dependencies: Record<string, string>
  files: string[]
}
interface Inspection {
  release?: { manifest: Manifest; resolved: string; files: string[] }
  packages: PackageRow[]
}
export interface BrowserPackage extends Omit<PackageRow, 'files'> {
  read(path: string): Promise<Uint8Array>
  readJson(path: string): Promise<unknown>
}
export interface BrowserInstallation {
  lockfile: string
  root: Manifest
  readRecipe?: (path: string) => Promise<Uint8Array>
  packages: Map<string, BrowserPackage>
  graph: WorkshopGraphPackage[]
}

// WebContainer allows one live instance per page. Keep each installation's npm cache and filesystem private.
let queue = Promise.resolve()
export function withBrowserPackages<T>(
  view: WorkshopView,
  target: WorkshopInstallTarget,
  baseVersion: string,
  use: (installation: BrowserInstallation) => Promise<T>,
  additions: WorkshopInstallTarget[] = [],
  previousLock?: string,
  roomAcquisition = false,
): Promise<T> {
  const result = queue.then(() => install(view, target, baseVersion, use, additions, previousLock, roomAcquisition))
  queue = result.then(
    () => {},
    () => {},
  )
  return result
}

async function install<T>(
  view: WorkshopView,
  target: WorkshopInstallTarget,
  baseVersion: string,
  use: (installation: BrowserInstallation) => Promise<T>,
  additions: WorkshopInstallTarget[],
  previousLock?: string,
  roomAcquisition = false,
) {
  if (!window.isSecureContext || !window.crossOriginIsolated)
    throw new Error('网页工坊安装需要 HTTPS 和跨源隔离，请检查站点的 COOP/COEP 响应头。')
  const controller = new AbortController()
  const { signal } = controller
  const timer = window.setTimeout(() => controller.abort(new Error('工坊 npm 安装超时')), 180_000)
  let wc: WebContainer | undefined
  const abort = () => {
    wc?.teardown()
    wc = undefined
  }
  async function prepare() {
    if (
      additions.some(
        item => item.project.name === baseName && (item.project.source.type !== 'npm' || item.version !== baseVersion),
      )
    )
      throw new Error('工坊版本或来源与网页内置基础包不符')
    const recipe =
      target.project.kind === 'environment' && target.project.source.type === 'npm'
        ? await fetchRegistryRecipe(target, signal)
        : undefined
    const response = await fetch(runtimeUrl, { signal })
    if (!response.ok || !response.body) throw new Error('无法加载工坊 npm 工具')
    const snapshot = await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
    signal.throwIfAborted()
    const container = await WebContainer.boot({ coep: 'credentialless' })
    if (signal.aborted) {
      container.teardown()
      signal.throwIfAborted()
    }
    wc = container
    await wc.fs.mkdir('tools')
    await wc.mount(snapshot, { mountPoint: 'tools' })
    const inputs: FileSystemTree = {
      'request.json': {
        file: {
          contents: JSON.stringify({
            target,
            roomAcquisition,
            baseVersion,
            additions: additions.map(item => ({
              name: item.project.name,
              spec: workshopDependencySpec(item.project, item.version),
            })),
            spec: workshopDependencySpec(target.project, target.version),
            resolved: recipe?.resolved,
          }),
        },
      },
    }
    if (previousLock) inputs['previous-lock.json'] = { file: { contents: previousLock } }
    if (recipe) inputs.recipe = { directory: recipe.tree }
    await wc.mount(inputs)
    const process = await wc.spawn('node', ['tools/install.mjs'])
    let output = ''
    await process.output.pipeTo(
      new WritableStream({
        write(chunk) {
          output = (output + chunk).slice(-4096)
        },
      }),
    )
    if (await process.exit) throw new Error(output.trim() || '工坊 npm 安装失败')
    const result: Inspection = JSON.parse(await wc.fs.readFile('result.json', 'utf8'))
    const packages = new Map<string, BrowserPackage>()
    for (const { files, ...row } of result.packages) {
      const regular = new Set(files)
      const read = (file: string) => {
        validatePackagePath(file)
        if (!regular.has(file)) throw new Error('发行包缺少文件：' + file)
        return container.fs.readFile('project/' + row.location + '/' + file)
      }
      packages.set(row.location, {
        ...row,
        read,
        readJson: async file => JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await read(file))),
      })
    }
    const rootRow = result.release ?? packages.get('node_modules/' + target.project.name)
    const root = rootRow?.manifest
    if (!rootRow || !root || root.name !== target.project.name || root.version !== target.version)
      throw new Error('工坊项目版本不符')
    const graph: WorkshopGraphPackage[] = [rootRow, ...[...packages.values()].filter(row => row !== rootRow)].map(
      ({ manifest, resolved }) => ({
        name: manifest.name,
        version: manifest.version,
        ...(manifest.name !== baseName && { resolved }),
      }),
    )
    verifyWorkshopGraph(view, target, graph, { hostProvided: item => item.name === baseName })
    for (const item of additions) {
      const row = packages.get('node_modules/' + item.project.name)
      if (!row || (!row.manifest.arcadia && row.manifest.name !== baseName) || row.manifest.version !== item.version)
        throw new Error('内容包身份不匹配：' + item.project.name)
      verifyWorkshopGraph(
        view,
        item,
        [{ name: row.manifest.name, version: row.manifest.version, resolved: row.resolved }, ...graph],
        { hostProvided: member => member.name === baseName },
      )
    }
    const lockfile = await wc.fs.readFile('project/package-lock.json', 'utf8')
    const recipeFiles = new Set(result.release?.files)
    async function readRecipe(path: string) {
      validatePackagePath(path)
      const bytes = recipe?.files.get(path)
      if (bytes) return bytes
      if (!recipeFiles.has(path)) throw Error('环境包缺少文件：' + path)
      return container.fs.readFile('recipe/' + path)
    }
    return { root, packages, graph, lockfile, ...(result.release && { readRecipe }) }
  }
  try {
    const installation = await Promise.race([
      prepare(),
      new Promise<never>((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true })),
    ])
    // The timeout covers network access and npm. Material readers remain alive through assembly and persistence.
    window.clearTimeout(timer)
    return await use(installation)
  } finally {
    window.clearTimeout(timer)
    abort()
  }
}
