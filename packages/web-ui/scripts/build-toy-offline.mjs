import { build } from 'vite'
import { cp, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { offlineMedia } from './toy-offline-media.mjs'

const dir = await mkdtemp(join(tmpdir(), 'arcadia-toy-'))
try {
  const digest = await offlineMedia(dir)
  const outDir = 'dist-toy-offline'
  await build({
    mode: 'expedition-toy',
    build: { outDir },
    define: { 'import.meta.env.VITE_TOY_OFFLINE_INDEX': JSON.stringify(digest) },
    plugins: [
      {
        name: 'offline-toy-entry',
        transformIndexHtml(html) {
          return html.replace(/<script async src="https:\/\/s1\.hdslb\.com\/[^"]+"><\/script>/, '')
        },
      },
    ],
  })
  await rm(join(outDir, 'ruffle'), { recursive: true, force: true })
  await cp(dir, join(outDir, 'offline'), { recursive: true })
} finally {
  await rm(dir, { recursive: true, force: true })
}
