import { readFile } from 'node:fs/promises'
import { basename } from 'node:path'
import { parse } from 'yaml'
import {
  describePresentationFile,
  inspectMedia,
  PresentationManifestSchema,
  ResourceDataSetSchema,
} from '@arcadia-eternity/schema'

const root = new URL('../../../packs/expedition-assets/', import.meta.url)

export async function stageExpeditionAssets(files, base, extensions, toy = false) {
  const pkg = JSON.parse(await readFile(new URL('package.json', root), 'utf8'))
  const defs = ResourceDataSetSchema.parse(parse(await readFile(new URL('resources.yaml', root), 'utf8')))
  const music = ResourceDataSetSchema.parse(
    parse(await readFile(new URL('../base/data/resources/shared/music.yaml', root), 'utf8')),
  )
  const resources = []
  const ids = new Set()
  for (const { id, source, kind } of defs) {
    if (ids.has(id)) throw Error('Duplicate expedition asset: ' + id)
    ids.add(id)
    if (kind === 'audio' && source.startsWith('bgm:')) {
      const track = music.find(row => row.id === source)
      if (track?.kind !== 'audio' || !track.sha256) throw Error('Invalid base music: ' + source)
      resources.push({ kind: 'http', id, source: track.source, sha256: track.sha256, mime: 'audio/mpeg' })
      continue
    }
    const valid =
      kind === 'image'
        ? /^assets\/(?:[\w-]+\/)*[\w-]+\.(?:webp|png)$/.test(source)
        : kind === 'audio' && /^assets\/audio\/[\w-]+\.mp3$/.test(source)
    if (!valid) throw Error('Invalid expedition asset: ' + id)
    const bytes = await readFile(new URL(source, root))
    const row = describePresentationFile(id, source, inspectMedia(kind, bytes), bytes)
    if (toy && kind === 'audio' && /^assets\/audio\/(seerplan-|seer2-bgm-)/.test(source)) {
      resources.push({
        kind: 'http',
        id,
        mime: row.mime,
        sha256: row.sha256,
        source: `https://seer2-resource.yuuinih.com/music/expedition/${row.sha256}/${basename(source)}`,
      })
      continue
    }
    const path = 'expedition/assets/' + row.sha256 + '/' + basename(source)
    files.set(path, bytes)
    resources.push({ ...row, source: path })
  }
  const pack = { name: pkg.name, version: pkg.version }
  const presentation = PresentationManifestSchema.parse({
    version: 2,
    defaultLocale: 'zh-CN',
    bindings: [],
    locales: {},
    resources,
  })
  files.set('expedition/assets.json', JSON.stringify({ package: pack, presentation }))
  files.set(
    'expedition/environment.json',
    JSON.stringify(
      {
        id: 'expedition:standard',
        name: '阿卡迪亚远征',
        packages: [base, ...extensions],
        assetPacks: [pack],
      },
      null,
      2,
    ),
  )
}
