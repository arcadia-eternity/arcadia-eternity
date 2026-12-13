import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, _electron as electron } from 'playwright'

const port = process.argv[2] ?? '5173'
if (!/^\d{1,5}$/.test(port)) throw Error('Usage: node scripts/measure-media-memory.mjs [vite-port] [--electron]')

async function measure(page, mode, desktop) {
  const session = await page.context().newCDPSession(page)
  async function retainedBytes() {
    await session.send('HeapProfiler.collectGarbage')
    return (await session.send('Runtime.getHeapUsage')).backingStorageSize
  }
  await page.route('**/media-probe', route =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><title>Media probe</title><script type="module" src="/@vite/client"></script>',
    }),
  )
  await page.goto(`http://127.0.0.1:${port}/media-probe`)
  await page.evaluate(async desktop => {
    if (!!window.arcadiaDesktop !== desktop) throw Error('Unexpected storage backend')
    const media = await import('/src/services/mediaLoader.ts')
    const { preloadMedia } = await import('/src/services/environmentMedia.ts')
    const loaders = performance
      .getEntriesByType('resource')
      .filter(row => row.name.includes('/src/services/mediaLoader.ts'))
    if (loaders.length !== 1) throw Error('Restart Vite to measure a single instance of the media loader')
    const items = Array.from({ length: 101 }, (_, index) => ({
      url: `${location.origin}/asset/${index}`,
      kind: 'audio',
    }))
    const environment = { scope: 'probe', hashes: new Map(), resources: [] }
    const counters = { requests: 0, matches: 0 }
    const match = caches.match.bind(caches)
    caches.match = (...args) => {
      counters.matches++
      return match(...args)
    }
    window.fetch = async address => {
      counters.requests++
      const bytes = new Uint8Array(1024 * 1024)
      bytes.set([79, 103, 103, 83, Number(address.split('/').pop())])
      return new Response(bytes)
    }
    const options = { environment, kind: 'audio' }
    await media.warmMedia(items[0].url, options)
    window.probe = { media, preloadMedia, items, environment, counters, options }
  }, desktop)
  const before = await retainedBytes()
  await page.evaluate(async mode => {
    const { preloadMedia, items, environment } = window.probe
    const batch = mode === 'background' ? { background: true } : { save: () => {} }
    const failed = await preloadMedia(items.slice(1), environment, new AbortController().signal, batch)
    if (failed) throw Error(`Failed to cache ${failed} items`)
  }, mode)
  const additionalMiB = ((await retainedBytes()) - before) / 1024 ** 2
  const stats = await page.evaluate(async () => {
    const { media, items, environment, counters, options } = window.probe
    const inMemory = item => !!media.peekMediaBytes(item.url, 'audio', environment)
    const teamHit = inMemory(items[0])
    const bulkHits = items.slice(1).filter(inMemory).length
    counters.matches = 0
    await media.warmMedia(items[0].url, options)
    const lookups = window.arcadiaDesktop ? {} : { teamCacheLookups: counters.matches }
    const restored = await media.readMediaBytes(items[1].url, options)
    if (restored[4] !== 1) throw Error('Wrong restored clip')
    const { files } = await media.mediaCacheUsage(environment.scope)
    return { teamHit, bulkHits, ...lookups, requests: counters.requests, files }
  })
  if (stats.files !== 101 || stats.requests !== 101) throw Error(`Unexpected cache result ${JSON.stringify(stats)}`)
  return { backend: desktop ? 'electron' : 'web', mode, additionalMiB, ...stats }
}

async function measureDesktop(mode) {
  const root = await mkdtemp(join(tmpdir(), 'media-probe-'))
  const entry = fileURLToPath(new URL('./media-memory-window.mjs', import.meta.url))
  let application
  try {
    application = await electron.launch({
      args: [entry, `--user-data-dir=${root}`, `--probe-port=${port}`],
      timeout: 30000,
    })
    return await measure(await application.firstWindow(), mode, true)
  } finally {
    await application?.close()
    await rm(root, { recursive: true, force: true })
  }
}

for (const mode of ['background', 'manual']) {
  if (process.argv.includes('--electron')) {
    console.log(await measureDesktop(mode))
  } else {
    const browser = await chromium.launch()
    try {
      console.log(await measure(await browser.newPage(), mode, false))
    } finally {
      await browser.close()
    }
  }
}
