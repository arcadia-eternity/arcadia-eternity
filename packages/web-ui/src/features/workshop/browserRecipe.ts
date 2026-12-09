import type { WorkshopInstallTarget } from '@arcadia-eternity/pack-loader/workshop'
import { fetchRegistryArchive, unpackPackageArchive } from './packageArchive'

export async function fetchRegistryRecipe(target: WorkshopInstallTarget, signal: AbortSignal) {
  const { compressed, resolved } = await fetchRegistryArchive(target, signal)
  const files = await unpackPackageArchive(compressed, 128 * 1024 * 1024 - compressed.byteLength)
  return { resolved, files }
}
