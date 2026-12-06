import { ElMessageBox } from 'element-plus'
import { packTar } from 'modern-tar'
import type { WorkshopProject, WorkshopVersion } from '@arcadia-eternity/pack-loader/workshop'
import { installedSkins, installSkins, loadSkins, type SkinMaterial } from '@/services/skins'
import { readResourceBytes } from '@/services/resourceTransport'
import { fetchRegistryArchive, packageLimit } from './packageArchive'
import { releaseArtUrl } from './workshopFormat'
import { openSkinArchive, readSkinPackage } from './skinMaterial'

export async function fetchSkinRelease(project: WorkshopProject, release: WorkshopVersion) {
  const expected = { name: project.name, version: release.version }
  const signal = AbortSignal.timeout(120000)
  if (project.source.type === 'npm') {
    const { compressed, resolved } = await fetchRegistryArchive(
      { project, version: release.version },
      signal,
      packageLimit,
    )
    return { material: await openSkinArchive(compressed, expected), origin: resolved }
  }
  const origin = releaseArtUrl(project, release, 'package.json')
  if (!origin) throw Error('缺少可用的皮肤发行文件')
  const material = await readSkinPackage(
    (path, maxBytes) => readResourceBytes(new URL(path, origin).href, { maxBytes, signal, timeoutMs: 60000 }),
    expected,
  )
  return { material, origin }
}

export async function exportSkinArchive({ pack, assets }: SkinMaterial) {
  const files = new Map<string, Blob>()
  for (const row of pack.resources) {
    if (row.kind !== 'file') continue
    const blob = assets.get('arcadia-resource:' + row.sha256)
    if (!blob) throw Error('缺少资源：' + row.source)
    files.set(row.source, blob)
  }
  const { name, version, license } = pack
  const manifest = { name, version, license, arcadiaSkins: 'skins.json', files: ['skins.json', ...files.keys()] }
  files.set('package.json', new Blob([JSON.stringify(manifest)]))
  files.set('skins.json', new Blob([JSON.stringify(pack)]))
  const tar = await packTar(
    Array.from(files, ([path, body]) => ({ header: { name: 'package/' + path, size: body.size }, body })),
  )
  if (tar.length > packageLimit) throw Error('工坊归档过大')
  return new Response(new Blob([tar]).stream().pipeThrough(new CompressionStream('gzip'))).blob()
}

export async function confirmSkinInstall(input: SkinMaterial, origin: string) {
  const { pack } = input
  await loadSkins()
  const current = installedSkins.value.find(row => !row.bundled && row.name === pack.name)
  if (current) {
    const replace = await ElMessageBox.confirm(
      [pack.name, current.version + ' → ' + pack.version, current.origin + ' → ' + origin].join(' · '),
      '替换已安装的皮肤包？',
      { confirmButtonText: '替换', cancelButtonText: '取消' },
    ).then(
      () => true,
      () => false,
    )
    if (!replace) return false
  }
  await installSkins(input, origin)
  return true
}
