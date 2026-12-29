import { fileURLToPath } from 'node:url'
import { build, normalizePath, type Plugin, type ResolvedConfig } from 'vite'

// Build the three entry points together, apart from the UI. They share static
// imports on disk, never a worker instance or a registry of executable effects.
export function battleWorkerBundle(workerPlugins: () => Plugin[]): Plugin {
  const entries = {
    'sandbox-worker': fileURLToPath(new URL('../src/services/sandbox.worker.ts', import.meta.url)),
    expedition: fileURLToPath(new URL('../src/features/expedition/worker.ts', import.meta.url)),
    custom: fileURLToPath(new URL('../src/features/expedition/customWorker.ts', import.meta.url)),
  }
  let target: ResolvedConfig['build']['target']
  const prefix = '\0battle-worker:'
  const assets = new Map<string, string>()
  const references = new Map<string, string>()
  return {
    name: 'battle-worker-bundle',
    apply: 'build',
    enforce: 'pre',
    configResolved(config) {
      target = config.build.target
    },
    async buildStart() {
      const result = await build({
        configFile: false,
        publicDir: false,
        base: './',
        logLevel: 'error',
        plugins: workerPlugins(),
        build: {
          target,
          write: false,
          modulePreload: false,
          rolldownOptions: { input: entries },
        },
      })
      if (Array.isArray(result) || !('output' in result)) throw Error('Expected one battle worker bundle')
      // Standard author code must stay in its entry, never a shared chunk.
      references.clear()
      assets.clear()
      for (const file of result.output) {
        if (file.type === 'asset') {
          // Let the parent build deduplicate WASM also used by the UI.
          const ref = this.emitFile({ type: 'asset', name: file.names[0], source: file.source })
          assets.set(ref, file.fileName)
          continue
        }
        if (
          file.moduleIds.some(id => id.includes('virtual:expedition/')) &&
          !(file.isEntry && file.name === 'expedition')
        )
          throw Error('Expedition effects escaped the standard worker: ' + file.fileName)

        const ref = this.emitFile({
          type: 'asset',
          fileName: file.fileName,
          source: file.code,
        })
        if (file.isEntry) references.set(file.name, ref)
      }
    },
    generateBundle(_, bundle) {
      // The sandbox embeds QuickJS in its single-file release variant. The
      // umbrella package also emits unused WASM files into offline downloads.
      for (const name of Object.keys(bundle)) {
        if (/(?:^|\/)emscripten-module(?:-[\w-]+)?\.wasm$/.test(name))
          throw Error('Unexpected standalone QuickJS asset: ' + name + '. Import helpers from quickjs-emscripten-core.')
      }
      for (const [ref, name] of assets)
        if (this.getFileName(ref) !== name) throw Error('Battle worker asset path changed: ' + name)
    },
    async resolveId(id, importer) {
      if (!id.endsWith('?worker') || !importer) return
      const resolved = await this.resolve(id.slice(0, -'?worker'.length), importer)
      if (!resolved) return
      for (const [name, path] of Object.entries(entries))
        if (normalizePath(resolved.id) === normalizePath(path)) return prefix + name
    },
    load(id) {
      if (!id.startsWith(prefix)) return
      const ref = references.get(id.slice(prefix.length))
      if (!ref) throw Error('Missing battle worker: ' + id)
      return `export default function BattleWorker() {
        return new Worker(import.meta.ROLLUP_FILE_URL_${ref}, {type: 'module'})
      }`
    },
  }
}
