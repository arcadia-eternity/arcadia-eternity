// Build the private expedition pack from source, without evaluating its effects.
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { gzipSync } from 'fflate'
import { packTar } from 'modern-tar'
import { compileEffectModule } from '../src/npm/effect-artifact.ts'
import { manifest, data, presentation } from '../../expedition/content/phantom/content.mjs'

const root = fileURLToPath(new URL('../../expedition/content/phantom/', import.meta.url))
export async function packPhantom() {
  const files = new Map()
  const resources = []
  for (const name of [
    'portrait.png',
    'fight.swf',
    ...['11906', '11907', '11908', '11909'].map(id => 'icon-' + id + '.png'),
  ]) {
    const source = 'assets/' + name
    const bytes = await readFile(join(root, 'media', name))
    if (!bytes?.length) throw Error('Missing phantom media ' + name)
    files.set(source, bytes)
    resources.push({
      id: name.split('.')[0],
      kind: 'file',
      source,
      mime: name.endsWith('.swf') ? 'application/x-shockwave-flash' : 'image/png',
      bytes: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'),
    })
  }
  const effects = await compileEffectModule(join(root, 'effects'), root, manifest.name)
  for (const [name, value] of Object.entries({
    'package.json': manifest,
    'dist/content.json': { data },
    'dist/presentation.json': { ...presentation, resources },
    'dist/arcadia-effects.json': effects,
  }))
    files.set(name, Buffer.from(JSON.stringify(value)))
  return gzipSync(
    await packTar(
      [...files].map(([name, body]) => ({
        header: { name: 'package/' + name, size: body.length, mtime: new Date(0) },
        body,
      })),
    ),
    { level: 9, mtime: 0 },
  )
}
