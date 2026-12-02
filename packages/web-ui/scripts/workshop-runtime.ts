// Mount the same npm distribution used by Electron. The browser downloads these tools on first install.
import type { Connect, Plugin } from 'vite'
import { snapshot } from '@webcontainer/snapshot'
import { cp, mkdtemp, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { rolldown } from 'rolldown'

async function buildTools() {
  const source = fileURLToPath(new URL('../workshop-runtime/', import.meta.url))
  const dir = await mkdtemp(join(tmpdir(), 'arcadia-workshop-tools-'))
  try {
    await cp(await realpath(dirname(fileURLToPath(import.meta.resolve('npm/package.json')))), join(dir, 'npm'), {
      recursive: true,
      filter: path => basename(path) !== '.bin',
    })
    for (const file of ['git.mjs', 'install.mjs']) {
      const bundle = await rolldown({ input: join(source, file), platform: 'node', external: ['./git.mjs'] })
      try {
        await bundle.write({ file: join(dir, file), format: 'es' })
      } finally {
        await bundle.close()
      }
    }
    return gzipSync(await snapshot(dir))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

const installerHeaders: Connect.NextHandleFunction = (req, res, next) => {
  if (/^\/workshop-install(?:\.html)?$/.test(req.url?.split('?')[0] ?? '')) {
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
    res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless')
  }
  next()
}

export function workshopRuntimePlugin(): Plugin {
  const id = 'virtual:workshop-runtime-url'
  let dev = false
  let building: Promise<Buffer> | undefined
  function tools() {
    return (building ??= buildTools().catch(error => {
      building = undefined
      throw error
    }))
  }
  return {
    name: 'arcadia-workshop-runtime',
    resolveId: name => (name === id ? '\0' + id : undefined),
    async load(name) {
      if (name !== '\0' + id) return
      if (dev) return 'export default "/@workshop-runtime.bin.gz"'
      const ref = this.emitFile({ type: 'asset', name: 'workshop-runtime.bin.gz', source: await tools() })
      return 'export default import.meta.ROLLUP_FILE_URL_' + ref
    },
    configurePreviewServer(server) {
      server.middlewares.use(installerHeaders)
    },
    configureServer(server) {
      server.middlewares.use(installerHeaders)
      dev = true
      const source = fileURLToPath(new URL('../workshop-runtime/', import.meta.url))
      server.watcher.add(source)
      server.watcher.on('change', file => {
        if (file.startsWith(source)) building = undefined
      })
      server.middlewares.use('/@workshop-runtime.bin.gz', async (_req, res, next) => {
        try {
          res.setHeader('Content-Type', 'application/octet-stream')
          res.end(await tools())
        } catch (error) {
          next(error)
        }
      })
    },
  }
}
