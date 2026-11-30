import { afterEach, expect, it, vi } from 'vitest'
import { WORKSHOP_COVER_THUMB_MAX_BYTES } from '@arcadia-eternity/pack-loader/workshop'
import { fetchWorkshopPreviews, fetchWorkshopThumbnail } from '../workshopPreviews'

afterEach(() => vi.unstubAllGlobals())

const thumbnail = 'https://cdn.jsdelivr.net/npm/@demo/forest@1.0.0/workshop-cover-thumb.png'

it('cancels a stream that exceeds the 64 KiB thumbnail budget without a content length', async () => {
  const cancel = vi.fn()
  let transferred = 0
  const max = WORKSHOP_COVER_THUMB_MAX_BYTES + 1024
  const body = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        const chunk = new Uint8Array(1024)
        transferred += chunk.length
        controller.enqueue(chunk)
      },
      cancel,
    },
    { highWaterMark: 0 },
  )
  const fetch = vi.fn(async () => new Response(body))
  vi.stubGlobal('fetch', fetch)
  expect(await fetchWorkshopThumbnail(thumbnail, new AbortController().signal)).toBeUndefined()
  expect(transferred).toBe(max)
  expect(cancel).toHaveBeenCalledOnce()
})

it('rejects oversize headers, invalid or large PNGs, and thumbnail URLs outside the CDN', async () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  const signal = new AbortController().signal
  expect(await fetchWorkshopThumbnail('https://example.com/a/workshop-cover-thumb.png', signal)).toBeUndefined()
  expect(fetch).not.toHaveBeenCalled()
  fetch.mockResolvedValueOnce(
    new Response('large', { headers: { 'Content-Length': String(WORKSHOP_COVER_THUMB_MAX_BYTES + 1) } }),
  )
  expect(await fetchWorkshopThumbnail(thumbnail, signal)).toBeUndefined()
  fetch.mockResolvedValueOnce(new Response('not a PNG'))
  expect(await fetchWorkshopThumbnail(thumbnail, signal)).toBeUndefined()
  const png = Uint8Array.from(
    Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP43xH6HwAHQgLcG8PlNAAAAABJRU5ErkJggg==',
      'base64',
    ),
  )
  new DataView(png.buffer).setUint32(16, 481)
  fetch.mockResolvedValueOnce(new Response(png))
  expect(await fetchWorkshopThumbnail(thumbnail, signal)).toBeUndefined()
})

it('accepts preview documents through 2 MiB, including 10,000 projects and more than 512 KiB', async () => {
  const projects = Object.fromEntries(
    Array.from({ length: 10_000 }, (_, i) => [
      `demo.item-${i}`,
      { name: `@demo/item-${i}`, source: { type: 'npm' }, version: '1.0.0' },
    ]),
  )
  const json = JSON.stringify({ version: 1, projects })
  expect(json.length).toBeGreaterThan(512 * 1024)
  const boundary = 2 * 1024 * 1024
  const atLimit = json.padEnd(boundary)
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(json))
    .mockResolvedValueOnce(new Response(atLimit))
    .mockResolvedValueOnce(new Response(atLimit + ' '))
    .mockResolvedValueOnce(
      Response.json({ version: 1, projects: { ...projects, 'demo.excess': projects['demo.item-0'] } }),
    )
  vi.stubGlobal('fetch', fetch)
  const load = () => fetchWorkshopPreviews(['https://registry.example/'], new AbortController().signal)
  expect((await load())?.size).toBe(10_000)
  expect((await load())?.size).toBe(10_000)
  expect(await load()).toBeUndefined()
  expect(await load()).toBeUndefined()
})

it('accepts Git preview rows only when they pin a 40-digit commit', async () => {
  const source = { type: 'git', url: 'https://github.com/demo/repo' }
  const row = { name: '@demo/repo', version: '1.0.0', source }
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        version: 1,
        projects: {
          'demo.missing': row,
          'demo.short': { ...row, commit: 'abc' },
          'demo.invalid': { ...row, commit: 'g'.repeat(40) },
          'demo.pinned': { ...row, commit: 'A'.repeat(40) },
        },
      }),
    ),
  )
  const previews = await fetchWorkshopPreviews(['https://registry.example/'], new AbortController().signal)
  expect([...previews!.keys()]).toEqual(['demo.pinned'])
})

it('uses a valid configured mirror when the primary preview document is corrupt', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response('broken'))
    .mockResolvedValueOnce(
      Response.json({
        version: 1,
        projects: {
          'demo.good': { name: '@demo/good', source: { type: 'npm' }, version: '1.0.0' },
          'demo.bad': { name: '@demo/bad', source: { type: 'npm' }, version: '1.0.0', commit: 'a'.repeat(40) },
        },
      }),
    )
  vi.stubGlobal('fetch', fetch)
  const previews = await fetchWorkshopPreviews(
    ['https://primary.example/a/', 'https://mirror.example/a/'],
    new AbortController().signal,
  )
  expect([...previews!.keys()]).toEqual(['demo.good'])
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    'https://primary.example/a/previews.json',
    'https://mirror.example/a/previews.json',
  ])
})
