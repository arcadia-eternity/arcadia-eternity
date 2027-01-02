import { build } from 'vite'
import { cp, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { offlineMedia, offlineToySdk } from './toy-offline-media.mjs'

const dir = await mkdtemp(join(tmpdir(), 'arcadia-toy-'))
try {
  const sdk = await offlineToySdk()
  const distribution = await offlineMedia(dir)
  const outDir = 'dist-toy-offline'
  await build({
    mode: 'expedition-toy',
    build: { outDir },
    define: {
      'import.meta.env.VITE_MEDIA_DISTRIBUTION': JSON.stringify(distribution),
    },
    plugins: [
      {
        name: 'offline-toy-entry',
        generateBundle() {
          this.emitFile({ type: 'asset', fileName: 'toy-sdk.js', source: sdk })
        },
        transformIndexHtml(html) {
          return html.replace('https://s1.hdslb.com/bfs/seed/toy/app/sdk/toy-sdk.js', './toy-sdk.js')
        },
      },
    ],
  })
  if (distribution.staticRenderer) await rm(join(outDir, 'ruffle'), { recursive: true, force: true })
  await cp(dir, join(outDir, 'media'), { recursive: true })
} finally {
  await rm(dir, { recursive: true, force: true })
}
