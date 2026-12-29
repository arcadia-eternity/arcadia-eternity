import { existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { PROTOCOL_VERSION } from '../packages/protocol/src/version.ts'
import { cp, mkdir, readFile, writeFile, rm, access, readdir } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Verify the published pack URLs before replacing the staged website. */
export async function verifyPairedWebsite(root) {
  const release = new URL('official-content/release.json', root)
  if (existsSync(release)) {
    const { schemaVersion, sha256 } = JSON.parse(await readFile(release, 'utf8'))
    if (schemaVersion !== 1 || !/^[a-f0-9]{64}$/.test(sha256)) throw Error('Invalid web content release')
    const path = 'official-content/' + sha256 + '.tgz'
    const bytes = await readFile(new URL(path, root))
    if (createHash('sha256').update(bytes).digest('hex') !== sha256) throw Error('Invalid web content archive')
    const paths = ['index.html', 'official-content/release.json', path]
    await Promise.all(paths.map(file => access(new URL(file, root))))
    return paths
  }
  const pack = JSON.parse(await readFile(new URL('pack.json', root), 'utf8'))
  const presentation = JSON.parse(await readFile(new URL(pack.presentation, root), 'utf8'))
  const paths = ['index.html', pack.presentation]
  if (pack.content)
    paths.push(pack.content, 'dist/catalog.json', 'environment/catalog.json', 'environment/runtime.json')
  for (const files of Object.values(pack.data)) {
    for (const file of files) paths.push(`${pack.paths.dataDir}/${file}`)
  }
  if (Array.isArray(pack.locales)) {
    for (const { files } of pack.locales) for (const file of files) paths.push(`${pack.paths.localesDir}/${file}`)
  } else {
    for (const [language, namespaces] of Object.entries(pack.locales)) {
      for (const namespace of namespaces) {
        paths.push(`${pack.paths.localesDir}/${language}/${namespace}.yaml`)
        paths.push(`${pack.paths.localesDir}/${language}/${namespace}.json`)
      }
    }
  }
  for (const resource of presentation.resources ?? []) if (resource.kind === 'file') paths.push(resource.source)
  await Promise.all(
    paths.map(async path => {
      try {
        await access(join(fileURLToPath(root), path))
      } catch {
        throw new Error(`Paired website is missing a required built asset: ${path}`)
      }
    }),
  )
  return paths
}

export async function stagePairedWebsite(source, root, version) {
  // Validate before replacing a previously staged distribution.
  await verifyPairedWebsite(source)
  await rm(root, { recursive: true, force: true })
  await mkdir(root, { recursive: true })
  // Desktop staging lives beneath the renderer output. Never publish its
  // backend runtime or in-progress staging directories as website assets.
  // Copy public entries individually: fs.cp rejects a directory copied into
  // itself before its filter can exclude the private staging subtree.
  const sourcePath = fileURLToPath(source)
  const targetPath = fileURLToPath(root)
  for (const entry of await readdir(sourcePath)) {
    // Also exclude maintenance tools and debug maps from previously built renderers.
    if (['arcadia-server', 'pack-lock.yaml', 'scripts'].includes(entry) || entry.startsWith('.')) continue
    await cp(join(sourcePath, entry), join(targetPath, entry), {
      recursive: true,
      filter: path => entry !== 'ruffle' || !path.endsWith('.map'),
    })
  }
  await writeFile(
    new URL('arcadia-web-manifest.json', root),
    JSON.stringify({ schemaVersion: 1, protocolVersion: PROTOCOL_VERSION, version }, null, 2),
  )
  await writeFile(new URL('arcadia-client.json', root), JSON.stringify({ schemaVersion: 1, backendOrigin: '/' }))
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const version = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')).version
  await stagePairedWebsite(
    new URL('../packages/web-ui/dist/', import.meta.url),
    new URL('../dist/web/', import.meta.url),
    version,
  )
  console.log(`Paired website ${version} staged in dist/web`)
}
