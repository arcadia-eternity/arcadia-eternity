import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { isDeepStrictEqual, promisify } from 'node:util'
import { desktopReleaseAssetNames, desktopReleaseTargets, releaseVersion } from './desktop-release-assets.mjs'
import { desktopR2Publisher } from './publish-desktop-r2.mjs'
import {
  desktopMirrorBase,
  desktopMirrorIndexFile,
  desktopMirrorVersionPath,
  readDesktopMirrorIndex,
} from '../packages/web-ui/src/config/desktopReleaseMirror.ts'

const { rcompare } = createRequire(new URL('../packages/web-ui/package.json', import.meta.url))('semver')
const run = promisify(execFile)
const provenance = 'desktop-release-provenance.json'

export function desktopPruneCandidates(objects, { stable, preview, website, publishing }) {
  const directories = new Map()
  for (const { key, size } of objects) {
    const match = /^v([^/]+)\/([^/]+)$/.exec(key)
    if (!match || !Number.isSafeInteger(size) || size <= 0) continue
    const [, version, name] = match
    if (!directories.has(version)) directories.set(version, new Map())
    directories.get(version).set(name, size)
  }
  const complete = []
  for (const [version, files] of directories) {
    if (!files.has(provenance)) continue
    try {
      if (releaseVersion(version) !== version) continue
    } catch {
      continue
    }
    const names = desktopReleaseTargets.flatMap(target => desktopReleaseAssetNames(version, target).all)
    names.push(provenance)
    if (names.every(name => files.has(name)))
      complete.push({ version, assets: names.map(name => ({ name, size: files.get(name) })) })
  }
  const channels = [stable, preview].filter(Boolean)
  if (!channels.length || channels.some(channel => !complete.some(item => item.version === channel)))
    throw new Error('R2 release index has no complete target for an active channel')
  const protectedVersions = new Set([...channels, website, publishing])
  return complete
    .sort((left, right) => rcompare(left.version, right.version))
    .slice(3)
    .filter(item => !protectedVersions.has(item.version))
}

async function github(path) {
  const { stdout } = await run('gh', ['api', `repos/${process.env.GITHUB_REPOSITORY}/${path}`])
  return JSON.parse(stdout)
}

async function publishedRelease(version) {
  for (const tag of [`arcadia-eternity-v${version}`, `v${version}`]) {
    try {
      return await github(`releases/tags/${encodeURIComponent(tag)}`)
    } catch (error) {
      if (!error.stderr?.includes('HTTP 404')) throw error
    }
  }
}

async function download(url) {
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(15000) })
  if (!response.ok) throw new Error(`Cannot verify ${url}: ${response.status}`)
  return response
}

const mirrorBase = () => desktopMirrorBase(process.env.DESKTOP_R2_PUBLIC_URL)

async function readInventory(version) {
  const response = await download(`${mirrorBase()}/${desktopMirrorVersionPath(version)}/${provenance}`)
  return Buffer.from(await response.arrayBuffer())
}

async function verifiedBackup({ version, assets }, backup, inventory) {
  if (backup?.draft !== false || ![`arcadia-eternity-v${version}`, `v${version}`].includes(backup.tag_name))
    return false
  const copies = new Map(backup.assets.filter(asset => asset.state === 'uploaded').map(asset => [asset.name, asset]))
  if (!assets.every(({ name, size }) => copies.get(name)?.size === size)) return false
  const bytes = await inventory(version)
  const digest = createHash('sha256').update(bytes).digest('hex')
  if (copies.get(provenance).digest !== `sha256:${digest}`) return false
  const manifest = JSON.parse(bytes)
  if (manifest.format !== 'arcadia.desktop-release/1' || manifest.version !== version) return false
  return assets.every(({ name, size }) => {
    if (name === provenance) return true
    const file = manifest.files.find(entry => entry.name === name)
    return file?.size === size && (file.sha256 === undefined || copies.get(name).digest === `sha256:${file.sha256}`)
  })
}

async function protection(storage) {
  const [index, mirror, web, runs] = await Promise.all([
    storage.index(),
    download(`${mirrorBase()}/${desktopMirrorIndexFile}`).then(response => response.json()),
    download('https://battle.yuuinih.com/arcadia-web-manifest.json').then(response => response.json()),
    github('actions/workflows/release.yaml/runs?status=in_progress&per_page=100'),
  ])
  const { stable, preview } = readDesktopMirrorIndex(mirror)
  if (stable !== index.stable || preview !== index.preview || web.schemaVersion !== 1)
    throw new Error('Cannot confirm active desktop and website versions')
  if (runs.workflow_runs.some(item => String(item.id) !== process.env.GITHUB_RUN_ID)) return null
  return { stable, preview, website: releaseVersion(web.version), publishing: process.env.DESKTOP_RELEASE_VERSION }
}

export async function pruneDesktopR2(
  storage,
  { apply = false, protect = protection, release = publishedRelease, inventory = readInventory } = {},
) {
  const active = await protect(storage)
  if (!active) return console.log('Skipping R2 cleanup during another desktop release')
  const candidates = desktopPruneCandidates(await storage.list(), active)
  for (const candidate of candidates) {
    const { version, assets } = candidate
    if (!(await verifiedBackup(candidate, await release(version), inventory))) {
      console.warn(`::warning::Keeping v${version} because its GitHub release is missing or differs from R2`)
      continue
    }
    const remove = assets.filter(asset => !asset.name.endsWith('.blockmap'))
    const keys = remove.map(asset => `v${version}/${asset.name}`)
    const bytes = remove.reduce((sum, asset) => sum + asset.size, 0)
    console.log(`${apply ? 'Remove' : 'Would remove'} ${bytes} bytes`, keys)
    if (!apply) continue
    if (!isDeepStrictEqual(await protect(storage), active)) throw new Error('Active releases changed during R2 cleanup')
    await storage.remove(keys)
  }
}

if (import.meta.main) {
  if (!process.env.GITHUB_REPOSITORY) throw new Error('Missing GITHUB_REPOSITORY')
  await pruneDesktopR2(await desktopR2Publisher(), { apply: process.argv[2] === '--apply' })
}
