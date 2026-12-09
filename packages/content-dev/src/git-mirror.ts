import { writeFile } from 'node:fs/promises'

export function normalizeGitHubGitMirror(value: string | undefined) {
  if (value === undefined) return undefined
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new Error('INSTALL_GIT_MIRROR_INVALID')
  }
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !url.pathname.endsWith('/github.com/')
  )
    throw new Error('INSTALL_GIT_MIRROR_INVALID')
  return url.href
}

export async function writeGitMirrorConfig(file: string, value: string | undefined) {
  const mirror = normalizeGitHubGitMirror(value)
  await writeFile(file, mirror ? `[url "${mirror}"]\n\tinsteadOf = https://github.com/\n` : '', { mode: 0o600 })
  return file
}

export function gitMirrorArguments(value: string | undefined) {
  const mirror = normalizeGitHubGitMirror(value)
  return mirror ? ['-c', `url.${mirror}.insteadOf=https://github.com/`] : []
}
