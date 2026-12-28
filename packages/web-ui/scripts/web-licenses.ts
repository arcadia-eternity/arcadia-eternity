import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { unpackTar } from 'modern-tar'
import type { Plugin } from 'vite'
import { bundledLicenses, licenseName } from '../../../scripts/bundled-licenses.ts'

async function archiveNotices(path: string, bytes: string | Uint8Array) {
  const entries = await unpackTar(gunzipSync(bytes))
  const manifest = entries.find(entry => entry.header.name === 'package/package.json')
  if (!manifest?.data) throw new Error(`Missing package manifest in ${path}`)
  const { name, version, license } = JSON.parse(new TextDecoder().decode(manifest.data))
  // Reference the originals inside the archive instead of duplicating the texts in the Toy download.
  const notices = entries
    .filter(
      entry =>
        entry.data &&
        /^package\/(?:licen[cs]e|copying|notice|(?:dist\/)?third_party_notices)(?:[._-]|$)/i.test(entry.header.name),
    )
    .map(entry => entry.header.name)
    .sort()
  return { path, name, version, license: license ?? null, notices }
}

// Worker builds run before Vite knows whether the importing branch survives.
// Keep their module IDs only for chunks that actually reach the parent output.
export function webLicenses(ruffleFiles: string[]) {
  const workers = new Map<string, string[]>()
  const worker = (): Plugin => ({
    name: 'arcadia-worker-licenses',
    generateBundle(_, bundle) {
      for (const file of Object.values(bundle)) if (file.type === 'chunk') workers.set(file.fileName, file.moduleIds)
    },
  })

  function inventory(target: 'web' | 'sw'): Plugin {
    return {
      name: `arcadia-${target}-licenses`,
      apply: 'build',
      generateBundle: {
        order: 'post',
        async handler(_, bundle) {
          const root = this.environment.config.root
          const outputs = new Map<string, string[]>()
          const archives = []
          const assets = []
          for (const path of Object.keys(bundle).sort()) {
            const file = bundle[path]
            if (file.type === 'chunk') {
              // plugin-legacy emits a prebuilt polyfill chunk without its module graph.
              outputs.set(
                path,
                file.facadeModuleId === '\0vite/legacy-polyfills'
                  ? [resolve(root, 'node_modules/core-js/package.json')]
                  : file.moduleIds,
              )
            } else {
              outputs.set(path, workers.get(path) ?? file.originalFileNames.map(id => resolve(root, id)))
              if (/^(?:bundled-packs|official-content)\/[\da-f]{64}\.(?:bin|tgz)$/.test(path))
                archives.push(await archiveNotices(path, file.source))
            }
          }
          if (target === 'web') {
            const sdk = bundle['toy-sdk.js']
            if (sdk?.type === 'asset') {
              // build-toy-offline removes the copied Ruffle runtime after Vite exits.
              assets.push({
                path: sdk.fileName,
                source: 'https://s1.hdslb.com/bfs/seed/toy/app/sdk/toy-sdk.js',
                sha256: createHash('sha256').update(sdk.source).digest('hex'),
                license: null,
              })
            } else {
              for (const file of ruffleFiles)
                outputs.set('ruffle/' + file, [resolve(root, 'node_modules/@ruffle-rs/ruffle', file)])
            }
          }
          const dependencies = await bundledLicenses(outputs)
          const packages = dependencies.map(([, pkg]) => ({
            ...pkg,
            source: 'https://www.npmjs.com/package/' + pkg.name + '/v/' + pkg.version,
          }))
          const missingLicenseFiles = dependencies
            .filter(([, pkg]) => !Object.keys(pkg.notices).some(file => licenseName.test(file)))
            .map(([id]) => id)
          for (const archive of archives)
            if (!archive.notices.some(file => licenseName.test(file.slice('package/'.length))))
              missingLicenseFiles.push(archive.name + '@' + archive.version)
          if (missingLicenseFiles.length) this.warn('No bundled license file: ' + missingLicenseFiles.join(', '))
          this.emitFile({
            type: 'asset',
            fileName: `licenses/${target}.json`,
            source: JSON.stringify({ schemaVersion: 1, packages, missingLicenseFiles, archives, assets }),
          })
        },
      },
    }
  }
  return { worker, renderer: inventory('web'), serviceWorker: inventory('sw') }
}
