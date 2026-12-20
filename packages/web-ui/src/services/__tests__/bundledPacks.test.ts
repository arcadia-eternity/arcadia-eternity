import { createHash } from 'node:crypto'
import { afterEach, expect, it, vi } from 'vitest'
import { readEmbeddedArchives } from '@arcadia-eternity/pack-loader/node'
import { readBundledPacks as readEmbedded } from '@arcadia-eternity/pack-loader/browser-install'
import recipe from '../../../../expedition/standard-packages.json'
import { readBundledPacks } from '../bundledPacks'

afterEach(() => vi.unstubAllGlobals())

it('fetches only the staged archive and verifies its original integrity before unpacking', async () => {
  const pin = recipe.extensions.find(row => row.namespace === 'expedition-phantom')!
  const { bytes } = (await readEmbeddedArchives()).find(row => row.namespace === pin.namespace)!
  const hash = createHash('sha256').update(bytes).digest('hex')
  vi.stubGlobal('__BUNDLED_ARCHIVES__', { [pin.namespace]: hash })
  const request = vi.fn(async () => new Response(Uint8Array.from(bytes)))
  vi.stubGlobal('fetch', request)
  await expect(readBundledPacks([{ ...pin, namespace: 'constructor' }])).rejects.toThrow('SHIPPED_DEPENDENCY_MISMATCH')
  expect(request).not.toHaveBeenCalled()
  const [pack] = await readBundledPacks([pin])
  expect(request).toHaveBeenCalledWith(
    new URL('/bundled-packs/' + hash + '.tgz', location.href).href,
    expect.objectContaining({ redirect: 'error', credentials: 'omit' }),
  )
  const [embedded] = await readEmbedded([pin])
  expect([...pack!.files.keys()]).toEqual([...embedded!.files.keys()])
  expect(pack!.files.get('package.json')).toEqual(embedded!.files.get('package.json'))
  request.mockResolvedValueOnce(new Response('invalid'))
  await expect(readBundledPacks([pin])).rejects.toThrow('SHIPPED_INTEGRITY_MISMATCH')
})

it('allows only content-addressed bundled archives through the desktop protocol', async () => {
  const { readResourceBytes } = await import('../resourceTransport')
  vi.stubGlobal('location', new URL('arcadia-client://app/index.html'))
  const request = vi.fn(async () => new Response('ok'))
  const path = 'arcadia-client://app/bundled-packs/' + 'a'.repeat(64) + '.tgz'
  await expect(readResourceBytes(path, { bundledEnvironment: true }, request)).resolves.toHaveLength(2)
  await expect(readResourceBytes(path, {}, request)).rejects.toThrow('资源地址无效')
  for (const url of [path + '?url=other', path.replace('//app/', '//other/'), path.replace('a'.repeat(64), 'unlisted')])
    await expect(readResourceBytes(url, { bundledEnvironment: true }, request)).rejects.toThrow('资源地址无效')
  expect(request).toHaveBeenCalledTimes(1)
})
