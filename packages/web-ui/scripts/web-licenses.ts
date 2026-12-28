import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { unpackTar } from 'modern-tar'
import type { Plugin } from 'vite'
import { bundledLicenses, licenseName } from '../../../scripts/bundled-licenses.ts'
import expedition from '../../expedition/standard-packages.json' with { type: 'json' }

type LicenseReview =
  | { id: string; reason: 'media'; archive: string; paths: string[] }
  | { id: string; reason: 'external-terms' | 'AGPL' | 'redistribution'; url: string }

const phantom = expedition.extensions.find(pkg => pkg.name === '@arcadia-eternity/expedition-phantom')

async function archiveNotices(path: string, bytes: string | Uint8Array, review: LicenseReview[]) {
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
  const archive = { path, name, version, license: license ?? null, notices }
  // Only the pinned local extension contains this repository's code. Its game media has separate rights.
  if (
    phantom?.resolved === 'file:expedition-phantom.tgz' &&
    name === phantom.name &&
    version === phantom.version &&
    phantom.integrity === 'sha512-' + createHash('sha512').update(bytes).digest('base64')
  ) {
    const paths = entries
      .filter(entry => entry.data && entry.header.name.startsWith('package/assets/'))
      .map(entry => entry.header.name)
      .sort()
    review.push({ id: name + '@' + version, reason: 'media', archive: path, paths })
    const notice = await readFile(new URL('../../../LICENSE', import.meta.url), 'utf8')
    return { ...archive, projectCode: { source: 'packages/expedition/content/phantom', notice } }
  }
  return archive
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
          const review: LicenseReview[] = []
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
                archives.push(await archiveNotices(path, file.source, review))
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
          const missing = new Set<string>()
          for (const [id, pkg] of dependencies) {
            if (!Object.keys(pkg.notices).some(file => licenseName.test(file))) missing.add(id)
            if (pkg.name === 'gsap' && pkg.license?.includes('https://gsap.com/standard-license'))
              review.push({ id, reason: 'external-terms', url: 'https://gsap.com/standard-license/' })
            if (pkg.name === 'ua-parser-js' && pkg.license?.includes('AGPL'))
              review.push({
                id,
                reason: 'AGPL',
                url: 'https://github.com/faisalman/ua-parser-js/blob/' + pkg.version + '/LICENSE.md',
              })
          }
          for (const archive of archives)
            if (!archive.notices.some(file => licenseName.test(file.slice('package/'.length))))
              missing.add(archive.name + '@' + archive.version)
          for (const asset of assets) {
            missing.add(asset.path)
            review.push({ id: asset.path, reason: 'redistribution', url: asset.source })
          }
          const missingLicenseFiles = [...missing]
          if (missingLicenseFiles.length) this.warn('No bundled license file: ' + missingLicenseFiles.join(', '))
          this.emitFile({
            type: 'asset',
            fileName: `licenses/${target}.json`,
            source: JSON.stringify({ schemaVersion: 1, packages, missingLicenseFiles, archives, assets, review }),
          })
        },
      },
    }
  }
  return { worker, renderer: inventory('web'), serviceWorker: inventory('sw') }
}
