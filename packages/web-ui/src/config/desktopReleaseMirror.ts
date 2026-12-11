import { gt, prerelease, valid } from 'semver'

export const desktopMirrorIndexFile = 'desktop-releases.json'
export const desktopMirrorIndexFormat = 'arcadia.desktop-releases/1'

export function desktopMirrorBase(value?: string) {
  if (!value?.trim()) return undefined
  const url = new URL(value.trim())
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
    throw new Error('Desktop release mirror must be a public HTTPS URL')
  return url.href.replace(/\/+$/, '')
}

export function desktopMirrorVersionPath(version: string) {
  return `v${encodeURIComponent(version)}`
}

export function readDesktopMirrorIndex(value: unknown) {
  if (!value || typeof value !== 'object') throw new Error('Invalid desktop release index')
  const { format, stable, preview } = value as Record<string, unknown>
  const isVersion = (entry: unknown): entry is string =>
    typeof entry === 'string' && /^\d/.test(entry) && !!valid(entry)
  if (
    format !== desktopMirrorIndexFormat ||
    (stable !== null && (!isVersion(stable) || prerelease(stable))) ||
    (preview !== null && !isVersion(preview))
  )
    throw new Error('Invalid desktop release index')
  return { format, stable, preview }
}

/**
 * @public Used by the R2 publisher, which imports this module from the release source checkout.
 */
export function advanceDesktopMirrorIndex(
  index: ReturnType<typeof readDesktopMirrorIndex>,
  version: string,
  preview: boolean,
) {
  const channel = preview || prerelease(version) ? 'preview' : 'stable'
  const previous = index[channel]
  return previous && !gt(version, previous) ? index : { ...index, [channel]: version }
}
