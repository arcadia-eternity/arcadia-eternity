import { createHash } from 'node:crypto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { readWebInstallation } from '../webInstallation'
import * as storage from '../webInstallationStore'

const root = 'https://game.test/official-content/'
const stable = root + 'release.json'
const digest = (text: string) => createHash('sha256').update(text).digest('hex')

beforeEach(() => {
  vi.stubGlobal('location', new URL('https://game.test/expedition'))
  vi.stubEnv('BASE_URL', '/')
  vi.spyOn(storage, 'historyVersions').mockResolvedValue([])
  vi.spyOn(storage, 'readArchiveRecord').mockResolvedValue(undefined)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

it('selects the page manifest for same-version repacks without splitting the installation history', async () => {
  for (const hash of ['1'.repeat(64), '2'.repeat(64)]) {
    const manifest = JSON.stringify({ schemaVersion: 1, version: '1.2.3', sha256: hash })
    const revision = digest(manifest)
    const pinned = root + 'release-' + revision + '.json'
    vi.stubEnv('VITE_WEB_RELEASE_SHA256', revision)
    const fetch = vi.fn(async (url: string) => {
      if (url === stable) return Response.json({ schemaVersion: 1, version: '1.2.2', sha256: '0'.repeat(64) })
      return new Response(url === pinned ? manifest : 'corrupt archive')
    })
    vi.stubGlobal('fetch', fetch)
    await expect(readWebInstallation()).rejects.toThrow('基础包归档校验失败')
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([pinned, root + hash + '.tgz'])
    expect(storage.readArchiveRecord).toHaveBeenLastCalledWith(stable)
    expect(storage.historyVersions).toHaveBeenLastCalledWith(stable)
  }
})

it('rejects stale bytes even at the build-specific URL before requesting an archive', async () => {
  const manifest = JSON.stringify({ schemaVersion: 1, version: '1.2.3', sha256: '1'.repeat(64) })
  vi.stubEnv('VITE_WEB_RELEASE_SHA256', digest(manifest))
  const fetch = vi.fn(async () => new Response(manifest.replace('1.2.3', '1.2.2')))
  vi.stubGlobal('fetch', fetch)
  await expect(readWebInstallation()).rejects.toThrow('网页内容发行清单校验失败')
  expect(fetch).toHaveBeenCalledOnce()
})

it('keeps the relocatable Toy manifest URL for builds without online navigation', async () => {
  vi.stubGlobal('location', new URL('https://game.test/preview/index.html'))
  vi.stubEnv('BASE_URL', './')
  vi.stubEnv('MODE', 'expedition-toy')
  vi.stubEnv('VITE_WEB_RELEASE_SHA256', '')
  const hash = '3'.repeat(64)
  const fetch = vi.fn(async (url: string) =>
    url.endsWith('.json') ? Response.json({ schemaVersion: 1, version: '1.2.3', sha256: hash }) : new Response('bad'),
  )
  vi.stubGlobal('fetch', fetch)
  await expect(readWebInstallation()).rejects.toThrow('基础包归档校验失败')
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    'https://game.test/preview/official-content/release.json',
    'https://game.test/preview/official-content/' + hash + '.bin',
  ])
})
