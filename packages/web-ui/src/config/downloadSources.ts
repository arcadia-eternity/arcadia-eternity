import type { DesktopDownload } from '@/types/download'
import { desktopMirrorBase, desktopMirrorVersionPath } from './desktopReleaseMirror'

export const releasesUrl = 'https://github.com/arcadia-eternity/arcadia-eternity/releases'

export function getDownloadSources(version: string) {
  const tag = import.meta.env.VITE_DESKTOP_RELEASE_TAG || `arcadia-eternity-v${version}`
  const github = { name: 'GitHub Releases', base: `${releasesUrl}/download/${encodeURIComponent(tag)}` }
  const r2 = desktopMirrorBase(import.meta.env.VITE_DESKTOP_R2_BASE_URL)
  if (r2) return [{ name: 'Cloudflare R2', base: `${r2}/${desktopMirrorVersionPath(version)}` }, github]
  const cdn: string | undefined = import.meta.env.VITE_CDN_BASE_URL?.trim().replace(/\/+$/, '')
  const enabled: string[] = (import.meta.env.VITE_DOWNLOAD_SOURCES || 'github')
    .split(',')
    .map((id: string) => id.trim())
  if (!cdn || !enabled.includes('custom-cdn')) return [github]
  const mirror = { name: 'CDN', base: `${cdn}/v${encodeURIComponent(version)}` }
  return enabled.includes('github') ? [mirror, github] : [mirror]
}

const targets = [
  { platform: 'windows', architecture: 'x64', format: 'exe' },
  { platform: 'windows', architecture: 'x64', format: 'zip' },
  { platform: 'macos', architecture: 'arm64', format: 'dmg' },
  { platform: 'macos', architecture: 'x64', format: 'dmg' },
  { platform: 'linux', architecture: 'x64', format: 'AppImage' },
] as const

export function getDesktopDownloads(version: string, base: string): DesktopDownload[] {
  const os = { windows: 'win', macos: 'mac', linux: 'linux' }
  const prefix = `Arcadia-Eternity-${version.replaceAll('+', '-')}`
  return targets.map(target => ({
    ...target,
    url: `${base}/${prefix}-${os[target.platform]}-${target.architecture}.${target.format}`,
  }))
}

export function getOfflineMediaDownload(version: string, base: string) {
  return `${base}/Arcadia-Eternity-Offline-Media-${version.replaceAll('+', '-')}.tar`
}
