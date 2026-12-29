import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { it, expect, vi } from 'vitest'
import { sha256Hex } from '@arcadia-eternity/const'
import { zipSync } from 'fflate'
import { buildMediaDistribution } from '../../../scripts/media-distribution.mjs'
import { distribution } from '../mediaDistribution'
import { createMediaPreloader } from '../environmentMedia'
import { mediaEnvironment, readMediaBytes, registerMediaEnvironment } from '../mediaLoader'
import { mediaPreloadBatches } from '../mediaPreloadProgress'

it('preloads only eager chunks and remote files, then reads lazy assets from their configured sources', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'distribution-'))
  const content = { species: [], skills: [], marks: [] }
  const bytes = (id: string) => new TextEncoder().encode(id)
  const rows = ['pack/a', 'pack/b', 'pack/lazy', 'remote', 'lazy', 'excluded'].map(id => ({
    id,
    kind: 'http',
    source: 'https://assets.test/' + id,
    sha256: sha256Hex(bytes(id)),
  }))
  const release = registerMediaEnvironment(content, 'mixed', rows)
  const preloader = createMediaPreloader('mixed', 'environment')
  const requests: string[] = []
  try {
    const manifest = await buildMediaDistribution(
      dir,
      rows,
      {
        defaults: { delivery: 'remote', preload: false },
        rules: [
          { match: { pathPrefix: '/pack/' }, delivery: 'bundled', preload: true },
          { match: { id: 'pack/lazy' }, preload: false },
          { match: { id: 'remote' }, preload: true },
          { match: { id: 'excluded' }, delivery: 'excluded' },
        ],
      },
      async row => bytes('converted-' + row.id),
    )
    Object.assign(distribution, manifest)
    const { entries: index } = JSON.parse(await readFile(join(dir, 'index.json'), 'utf8'))
    const chunk = (id: string) => '/media/' + index[sha256Hex(bytes(id))] + '.bin'
    expect(chunk('pack/a')).toBe(chunk('pack/b'))
    expect(chunk('pack/a')).not.toBe(chunk('pack/lazy'))
    vi.stubGlobal('fetch', async (url: string) => {
      const { pathname } = new URL(url)
      requests.push(pathname)
      if (pathname.startsWith('/media/')) return new Response(await readFile(join(dir, pathname.slice(7))))
      return new Response(bytes(pathname.slice(1)))
    })
    preloader.update(content, [], { battleRenderer: 'image', background: 'random', battleMusic: null })
    expect(await preloader.ready).toBe(0)
    expect(mediaPreloadBatches.value[0]).toMatchObject({ completed: 2, total: 2, failed: 0 })
    expect(requests.sort()).toEqual(['/media/index.json', chunk('pack/a'), '/remote'].sort())
    const read = (id: string) => readMediaBytes('https://assets.test/' + id, { environment: mediaEnvironment(content) })
    expect([...(await read('pack/b'))]).toEqual([...bytes('converted-pack/b')])
    expect([...(await read('pack/lazy'))]).toEqual([...bytes('converted-pack/lazy')])
    expect([...(await read('lazy'))]).toEqual([...bytes('lazy')])
    await expect(read('excluded')).rejects.toThrow('不提供')
    expect(requests.slice(3)).toEqual([chunk('pack/lazy'), '/lazy'])
  } finally {
    preloader.stop()
    release()
    for (const key of Object.keys(distribution)) Reflect.deleteProperty(distribution, key)
    vi.unstubAllGlobals()
    await rm(dir, { recursive: true, force: true })
  }
})

it.each(['fresh', 'stale', 'offline', 'mismatch'])('checks a %s Toy index with a bounded shared retry', async mode => {
  vi.resetModules()
  const { distribution } = await import('../mediaDistribution')
  const { readArchivedMedia, preloadArchive } = await import('../mediaArchives')
  const bytes = new TextEncoder().encode('bundled audio')
  const digest = sha256Hex(bytes)
  const chunk = zipSync({ [digest]: bytes })
  const id = sha256Hex(chunk)
  const index = JSON.stringify({ entries: { [digest]: id } })
  distribution.indexDigest = sha256Hex(index)
  const requests: RequestCache[] = []
  const request = vi.fn(async (url: string, options: RequestInit) => {
    if (url.endsWith(id + '.bin')) return new Response(chunk)
    requests.push(options.cache!)
    if (mode === 'offline') throw new TypeError('offline')
    if (mode === 'fresh' || (mode === 'stale' && options.cache === 'reload')) return new Response(index)
    return new Response('{"entries":{}}')
  })
  vi.stubGlobal('fetch', request)
  try {
    const reads = await Promise.allSettled([readArchivedMedia(digest), preloadArchive(id)])
    expect(requests).toEqual(mode === 'fresh' || mode === 'offline' ? ['default'] : ['default', 'reload'])
    if (mode === 'offline' || mode === 'mismatch') {
      expect(reads.map(row => row.status)).toEqual(['rejected', 'rejected'])
      expect(request).toHaveBeenCalledTimes(requests.length)
    } else {
      expect(reads[0]).toMatchObject({ status: 'fulfilled', value: { hash: digest } })
      if (reads[0].status === 'fulfilled') expect([...reads[0].value.bytes]).toEqual([...bytes])
      expect(reads[1].status).toBe('fulfilled')
      expect(request).toHaveBeenCalledTimes(requests.length + 1)
    }
  } finally {
    delete distribution.indexDigest
    vi.unstubAllGlobals()
  }
})
