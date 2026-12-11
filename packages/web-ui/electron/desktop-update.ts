import { compare, gt, prerelease, valid } from 'semver'

const releases = 'https://github.com/arcadia-eternity/arcadia-eternity/releases'
const api = 'https://api.github.com/repos/arcadia-eternity/arcadia-eternity/releases?per_page=30'

export function desktopUpdateTarget(platform: NodeJS.Platform, arch: string, offline: boolean) {
  const os = platform === 'win32' ? 'win' : platform === 'darwin' ? 'mac' : platform === 'linux' ? 'linux' : undefined
  if (!os || (os === 'mac' ? !['arm64', 'x64'].includes(arch) : arch !== 'x64'))
    throw new Error('Unsupported desktop update target')
  const extension = os === 'win' ? 'exe' : os === 'mac' ? 'dmg' : 'AppImage'
  const channel = offline ? 'offline' : 'latest'
  const manifest = os === 'mac' ? undefined : `${channel}${os === 'linux' ? '-linux' : ''}.yml`
  return {
    channel,
    manifest,
    artifact: (version: string) =>
      `Arcadia-Eternity-${offline ? 'Offline-' : ''}${version.replaceAll('+', '-')}-${os}-${arch}.${extension}`,
  }
}

export function selectDesktopRelease(
  releasesData: unknown,
  current: string,
  target: ReturnType<typeof desktopUpdateTarget>,
) {
  if (!valid(current) || !Array.isArray(releasesData)) throw new Error('Invalid desktop release metadata')
  const candidates = releasesData.flatMap(item => {
    if (!item || item.draft !== false || typeof item.tag_name !== 'string' || !Array.isArray(item.assets)) return []
    const tag = item.tag_name as string
    const version = tag.replace(/^(?:arcadia-eternity-)?v/, '')
    if (!valid(version) || ![`v${version}`, `arcadia-eternity-v${version}`].includes(tag)) return []
    if (!prerelease(current) && (item.prerelease || prerelease(version))) return []
    const name = target.artifact(version)
    const names = new Set(item.assets.map((asset: { name?: unknown }) => asset?.name))
    if (!names.has(name) || (target.manifest && !names.has(target.manifest))) return []
    if (name.endsWith('.exe') && !names.has(name + '.blockmap')) return []
    return [{ version, name, base: `${releases}/download/${encodeURIComponent(tag)}` }]
  }).sort((a, b) => compare(b.version, a.version))
  if (!candidates.length) throw new Error('No compatible desktop release artifacts found')
  const latest = candidates[0]
  const previous = candidates.find(candidate => candidate.version === current)
  return gt(latest.version, current) ? { ...latest, previousBase: previous?.base ?? null } : undefined
}

export async function findDesktopUpdate(
  current: string,
  target: ReturnType<typeof desktopUpdateTarget>,
  request: (url: string, options: RequestInit) => Promise<Response> = fetch,
) {
  const response = await request(api, {
    headers: { Accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(15000),
  })
  if (!response.ok) throw new Error(`Desktop release lookup failed: ${response.status}`)
  return selectDesktopRelease(await response.json(), current, target)
}
