import { unpackTar } from 'modern-tar'
import { validatePackagePath } from '@arcadia-eternity/pack-loader/browser-install'
import {
  defaultWorkshopFetch,
  matchesWorkshopSource,
  type WorkshopInstallTarget,
} from '@arcadia-eternity/pack-loader/workshop'
import type { FileSystemTree } from '@webcontainer/api'

/** Only portable recipe inputs are mounted. Package configuration, scripts and modules never become tool inputs. */
export async function fetchRegistryRecipe(target: WorkshopInstallTarget, signal: AbortSignal) {
  const { name } = target.project
  const { version } = target
  const limit = 128 * 1024 * 1024
  const download = async (url: string) => {
    const bytes = await defaultWorkshopFetch(url, 32 * 1024 * 1024, signal)
    if (!bytes) throw new Error('无法获取发行文件：' + url)
    return bytes
  }
  const metadata = JSON.parse(
    new TextDecoder().decode(await download('https://registry.npmjs.org/' + name + '/' + version)),
  )
  const { tarball, integrity } = metadata.dist ?? {}
  if (
    metadata.name !== name ||
    metadata.version !== version ||
    !matchesWorkshopSource(target.project, tarball, { version }) ||
    typeof integrity !== 'string' ||
    !integrity.startsWith('sha512-')
  )
    throw new Error('npm 发行信息无效：' + name)
  const compressed = new Uint8Array(await download(tarball))
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-512', compressed))
  if ('sha512-' + btoa(String.fromCharCode(...hash)) !== integrity) throw new Error('npm 归档校验失败：' + name)
  const total = compressed.byteLength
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
  const files = new Map(entries.map(entry => [entry.header.name.slice(8), entry.data]))
  if (files.size !== entries.length) throw new Error('工坊归档含重复路径')

  const tree: FileSystemTree = {}
  const candidates: FileSystemTree = {}
  for (const [path, contents] of files) {
    if (!contents) throw new Error('工坊归档条目缺少文件内容：' + path)
    if (['package.json', 'package-lock.json', 'npm-shrinkwrap.json'].includes(path)) tree[path] = { file: { contents } }
    else if (/^candidates\/[\w.-]+\.tgz$/.test(path)) candidates[path.slice(11)] = { file: { contents } }
  }
  tree.candidates = { directory: candidates }
  return { tree, resolved: tarball }
}
