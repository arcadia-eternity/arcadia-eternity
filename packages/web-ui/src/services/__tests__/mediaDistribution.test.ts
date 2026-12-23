import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { it, expect, vi } from 'vitest'
import { sha256Hex } from '@arcadia-eternity/const'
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
