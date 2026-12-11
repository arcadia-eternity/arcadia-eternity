import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { lstat, readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'

// Builder 26.18.0 uses latest* for the configured GitHub provider even for
// prereleases; GitHub's release prerelease flag selects the update audience.
// Other provider/channel layouts are rejected rather than silently omitted.
export const desktopReleaseTargets = [
  // dmg.writeUpdateInfo is disabled, so the disk image is the only Mac release asset.
  { platform: 'darwin', arch: 'x64', os: 'mac', extensions: ['dmg'] },
  { platform: 'darwin', arch: 'arm64', os: 'mac', extensions: ['dmg'] },
  {
    platform: 'win32',
    arch: 'x64',
    os: 'win',
    extensions: ['exe', 'zip'],
    updateExtension: 'exe',
    manifest: 'latest.yml',
  },
  {
    platform: 'linux',
    arch: 'x64',
    os: 'linux',
    extensions: ['AppImage'],
    updateExtension: 'AppImage',
    manifest: 'latest-linux.yml',
  },
]
export const desktopReleaseTargetKey = value => `${value.platform}-${value.arch}`
const fail = message => {
  throw new Error(`Desktop release rejected: ${message}`)
}

export function releaseVersion(value) {
  const version = typeof value === 'string' ? value.replace(/^v/, '') : ''
  const match =
    /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.exec(
      version,
    )
  if (
    !match ||
    version.length > 128 ||
    match.slice(1, 4).some(part => !Number.isSafeInteger(Number(part))) ||
    match[4]?.split('.').some(part => /^\d+$/.test(part) && part.length > 1 && part.startsWith('0'))
  )
    throw new Error('Desktop release rejected: version must be a valid SemVer, optionally prefixed with v')
  return version
}

async function regularFile(file) {
  const info = await lstat(file)
  if (!info.isFile()) fail(`expected a regular file: ${file}`)
  return info
}

export function desktopReleaseAssetNames(version, target) {
  const fileVersion = version.replaceAll('+', '-')
  const prefix = `Arcadia-Eternity-${fileVersion}-${target.os}-${target.arch}`
  const binaries = target.extensions.map(extension => `${prefix}.${extension}`)
  const installer = target.updateExtension && `${prefix}.${target.updateExtension}`
  if (target.platform === 'win32') binaries.push(`${installer}.blockmap`)
  if (target.platform === 'linux') binaries.push(`Arcadia-Eternity-Offline-Media-${fileVersion}.tar`)
  return { binaries, installer, all: target.manifest ? [...binaries, target.manifest] : binaries }
}

export async function inspectDesktopReleaseAsset(directory, name) {
  const file = join(directory, name)
  const { size } = await regularFile(file)
  if (size === 0) fail(`empty release asset: ${name}`)
  const sha256 = createHash('sha256')
  const sha512 = createHash('sha512')
  const md5 = createHash('md5')
  for await (const chunk of createReadStream(file)) {
    sha256.update(chunk)
    sha512.update(chunk)
    md5.update(chunk)
  }
  return { name, size, sha256: sha256.digest('hex'), sha512: sha512.digest('base64'), md5: md5.digest('base64') }
}

export async function inspectDesktopReleaseTarget(directory, version, target) {
  if (!(await lstat(directory)).isDirectory()) fail('input must be a physical directory')
  const { all, installer } = desktopReleaseAssetNames(version, target)
  const output = (await readdir(directory)).filter(
    name => name.startsWith('Arcadia-Eternity-') || (name.endsWith('.yml') && name !== 'builder-debug.yml'),
  )
  if (output.length !== all.length || output.some(name => !all.includes(name)))
    fail(`unexpected or missing asset in ${desktopReleaseTargetKey(target)}`)
  const assets = []
  for (const name of all) assets.push(await inspectDesktopReleaseAsset(directory, name))
  if (!target.manifest) return assets

  const file = join(directory, target.manifest)
  const metadata = assets.find(asset => asset.name === target.manifest)
  if (metadata.size > 1024 * 1024) fail(`metadata is too large: ${file}`)
  const text = await readFile(file, 'utf8')
  if (createHash('sha256').update(text).digest('hex') !== metadata.sha256) fail(`manifest changed: ${file}`)
  const { default: YAML } = await import('yaml')
  const manifest = YAML.parse(text)
  if (manifest?.version !== version) fail(`manifest version does not match ${desktopReleaseTargetKey(target)}`)
  if (!Array.isArray(manifest.files) || manifest.files.length !== 1)
    fail('each native update manifest must describe one installer')
  const [entry] = manifest.files
  const asset = assets.find(asset => asset.name === installer)
  if (!entry || entry.url !== installer || entry.sha512 !== asset.sha512 || entry.size !== asset.size)
    fail(`update manifest does not match its artifact: ${desktopReleaseTargetKey(target)}`)
  if (
    target.platform === 'linux' &&
    (!Number.isSafeInteger(entry.blockMapSize) || entry.blockMapSize < 1 || entry.blockMapSize + 4 >= entry.size)
  )
    fail('missing or invalid embedded AppImage blockmap size')
  if (manifest.path !== entry.url || manifest.sha512 !== entry.sha512)
    fail('legacy update path/hash does not match the installer')
  if (typeof manifest.releaseDate !== 'string' || !Number.isFinite(Date.parse(manifest.releaseDate)))
    fail('invalid manifest release date')
  return assets
}
