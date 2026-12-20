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
  const resources = []
  const ids = new Set()
  for (const { id, source, kind } of defs) {
    const valid =
      kind === 'image'
        ? /^assets\/(?:[\w-]+\/)*[\w-]+\.(?:webp|png)$/.test(source)
        : kind === 'audio' && /^assets\/audio\/[\w-]+\.mp3$/.test(source)
    if (!valid || ids.has(id)) throw Error('Invalid expedition asset: ' + id)
    ids.add(id)
    const bytes = await readFile(new URL(source, root))
    const row = describePresentationFile(id, source, inspectMedia(kind, bytes), bytes)
    const battle = /^assets\/audio\/seer2-bgm-(100[2-5])\.mp3$/.exec(source)
    if (toy && kind === 'audio' && /^assets\/audio\/(seerplan-|seer2-bgm-)/.test(source)) {
      resources.push({
        kind: 'http',
        id,
        mime: row.mime,
        sha256: row.sha256,
        source: battle
          ? `https://seer2-resource.yuuinih.com/music/battle/BGM_${battle[1]}.mp3`
          : `https://seer2-resource.yuuinih.com/music/expedition/${row.sha256}/${basename(source)}`,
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
