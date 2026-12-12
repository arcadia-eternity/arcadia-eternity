import {
  type SkinRelease,
  optionalSkinDependencies,
  parseSkinRelease,
  SKIN_MANIFEST_MAX_BYTES,
  type SkinIdentity,
  checkPresentationMedia,
} from '@arcadia-eternity/schema'
import { assertGraphNotRevoked, type WorkshopView } from '@arcadia-eternity/pack-loader/workshop'
import type { SkinMaterial } from '@/services/skins'
import type { BrowserInstallation } from './upm-browser/npmLock'
import { capturePackageResource, fetchRegistryArchive, packageLimit, unpackPackageArchive } from './packageArchive'

export async function readSkinPackage(
  read: (path: string, limit: number) => Promise<Uint8Array>,
  expected?: SkinIdentity,
  allowAttached = false,
): Promise<SkinMaterial> {
  const json = async (path: string, limit: number) =>
    JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await read(path, limit)))
  const manifest = await json('package.json', 1024 * 1024)
  const pack = parseSkinRelease(await json('skins.json', SKIN_MANIFEST_MAX_BYTES), manifest, expected, allowAttached)
  const assets = new Map<string, Blob>()
  let remaining = packageLimit
  for (const resource of pack.resources) {
    if (resource.kind === 'file') {
      remaining -= resource.bytes
      if (remaining < 0) throw Error('工坊归档过大')
      await capturePackageResource(resource, path => read(path, resource.bytes), assets, checkPresentationMedia)
    }
  }
  return { pack, assets }
}

export async function openSkinArchive(bytes: Uint8Array<ArrayBuffer>, expected?: SkinIdentity, allowAttached = false) {
  const files = await unpackPackageArchive(bytes)
  return readSkinPackage(
    async (path, limit) => {
      const file = files.get(path)
      if (!file || file.length > limit) throw Error('文件缺失或过大：' + path)
      return file
    },
    expected,
    allowAttached,
  )
}

export async function captureBrowserSkins(
  view: WorkshopView | undefined,
  { root, packages, readRecipe }: BrowserInstallation,
  assets: Map<string, Blob>,
) {
  const packs: SkinRelease[] = []
  function retain(material: SkinMaterial) {
    for (const [key, blob] of material.assets) if (!assets.has(key)) assets.set(key, blob)
    packs.push(material.pack)
  }
  async function attach(
    manifest: { name: string; version: string; arcadiaSkins?: unknown },
    read: (path: string) => Promise<Uint8Array>,
  ) {
    if (manifest.arcadiaSkins === undefined) return
    try {
      const material = await readSkinPackage(
        async (path, limit) => {
          const bytes = await read(path)
          if (bytes.length > limit) throw Error('皮肤包文件过大：' + path)
          return bytes
        },
        manifest,
        true,
      )
      retain(material)
    } catch (error) {
      console.warn('无法载入随包皮肤', manifest.name, error)
    }
  }
  if (readRecipe) await attach(root, readRecipe)
  for (const pkg of packages.values()) if (pkg.manifest.arcadia) await attach(pkg.manifest, pkg.read)
  if (!root.arcadiaEnvironment || !readRecipe || !view) return packs
  const dependencies = optionalSkinDependencies(root.arcadiaSkinDependencies)
  const signal = AbortSignal.timeout(15000)
  let remaining = packageLimit
  for (const [name, version] of Object.entries(dependencies)) {
    try {
      if (signal.aborted || remaining <= 0) break
      const listed = view.index.projects.find(row => row.name === name)
      if (listed && (listed.kind !== 'skin' || listed.source.type !== 'npm')) continue
      const local = version.startsWith('file:')
      if (!local) assertGraphNotRevoked(view, [{ name, version }])
      const bytes = local
        ? new Uint8Array(await readRecipe(version.slice(5)))
        : (await fetchRegistryArchive({ project: { name, source: { type: 'npm' } }, version }, signal, remaining))
            .compressed
      const material = await openSkinArchive(bytes, local ? { name } : { name, version })
      assertGraphNotRevoked(view, [material.pack])
      const size = [...material.assets.values()].reduce((n, file) => n + file.size, 0)
      if (size > remaining) continue
      remaining -= size
      retain(material)
    } catch {
      // A missing optional appearance must not invalidate the assembled battle.
    }
  }
  return packs
}
