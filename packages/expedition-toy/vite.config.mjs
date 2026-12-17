import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { expeditionContent, expeditionMovieHashes } from '../web-ui/scripts/expedition-content.mjs'
import { ruffleDirectory, ruffleRuntimeHashes } from '../web-ui/scripts/ruffle-runtime.ts'

export default defineConfig(async () => {
  const assets = await expeditionContent()
  const hashes = ruffleRuntimeHashes()
  for (const file of Object.keys(hashes)) assets.set('ruffle/' + file, await readFile(new URL(file, ruffleDirectory)))
  for (const license of ['LICENSE_MIT', 'LICENSE_APACHE'])
    assets.set('licenses/ruffle-' + license + '.txt', await readFile(new URL(license, ruffleDirectory)))
  assets.set(
    'licenses/content.md',
    await readFile(new URL('../../packs/base/dist/THIRD_PARTY_NOTICES.md', import.meta.url)),
  )
  return {
    base: './',
    publicDir: false,
    worker: { format: 'es' },
    build: { sourcemap: false },
    resolve: { alias: { '@': fileURLToPath(new URL('../web-ui/src/', import.meta.url)) }, dedupe: ['vue'] },
    define: {
      __EXPEDITION_MOVIE_HASHES__: JSON.stringify(expeditionMovieHashes(assets)),
      __RUFFLE_RUNTIME_SHA256__: JSON.stringify(hashes),
      'import.meta.env.VITE_WEB_INSTALLATION': JSON.stringify('0'),
    },
    plugins: [
      vue(),
      {
        name: 'expedition-content',
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            const key = new URL(req.url, 'http://localhost').pathname.slice(1)
            const data = assets.get(key)
            if (!data) return next()
            res.setHeader(
              'Content-Type',
              key.endsWith('.wasm') ? 'application/wasm' : key.endsWith('.js') ? 'text/javascript' : 'application/json',
            )
            res.end(data)
          })
        },
        generateBundle(_, bundle) {
          for (const chunk of Object.values(bundle)) {
            if (chunk.type !== 'chunk') continue
            for (const id of Object.keys(chunk.modules)) {
              if (
                /\/web-ui\/src\/(main\.ts|App\.vue|pages\/|stores\/|router\/|features\/(workshop|management|authoring)\/)|\/node_modules\/(socket\.io-client|electron|element-plus)\//.test(
                  id,
                )
              )
                this.error('Unexpected Toy dependency: ' + id)
            }
          }
          for (const [fileName, source] of assets) this.emitFile({ type: 'asset', fileName, source })
        },
      },
    ],
  }
})
