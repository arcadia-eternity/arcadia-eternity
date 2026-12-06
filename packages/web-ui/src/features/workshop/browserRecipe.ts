import type { WorkshopInstallTarget } from '@arcadia-eternity/pack-loader/workshop'
import type { FileSystemTree } from '@webcontainer/api'
import { fetchRegistryArchive, unpackPackageArchive } from './packageArchive'

/** Only portable recipe inputs are mounted. Package configuration, scripts and modules never become tool inputs. */
export async function fetchRegistryRecipe(target: WorkshopInstallTarget, signal: AbortSignal) {
  const { compressed, resolved } = await fetchRegistryArchive(target, signal)
  const files = await unpackPackageArchive(compressed, 128 * 1024 * 1024 - compressed.byteLength)
  const tree: FileSystemTree = {}
  const candidates: FileSystemTree = {}
  for (const [path, contents] of files) {
    if (['package.json', 'package-lock.json', 'npm-shrinkwrap.json'].includes(path)) tree[path] = { file: { contents } }
    else if (/^candidates\/[\w.-]+\.tgz$/.test(path)) candidates[path.slice(11)] = { file: { contents } }
  }
  tree.candidates = { directory: candidates }
  return { tree, resolved, files }
}
