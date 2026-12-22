import { createHash } from 'node:crypto'
import { afterEach, expect, it, vi } from 'vitest'
import { readEmbeddedArchives, readShippedPacks } from '@arcadia-eternity/pack-loader/node'
import { readBundledPacks as readEmbedded } from '@arcadia-eternity/pack-loader/browser-install'
import recipe from '../../../../expedition/standard-packages.json'
import { readBundledPacks } from '../bundledPacks'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

it.each([
  ['production', '/', '.tgz'],
  ['expedition-toy', './', '.bin'],
])('fetches and verifies the staged archive in %s', async (mode, base, suffix) => {
  vi.stubEnv('MODE', mode)
  vi.stubEnv('BASE_URL', base)
  vi.stubGlobal('location', new URL('https://example.org/toy/preview/sample/index.html#/'))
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
    new URL(
      (mode === 'expedition-toy' ? '/toy/preview/sample/' : '/') + 'bundled-packs/' + hash + suffix,
      location.href,
    ).href,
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

it('loads the exact Seven Purgatories archive for expedition and each official recipe', async () => {
  const pin = recipe.extensions.find(row => row.namespace === 'seven-purgatories-community')!
  const shipped = (await import('../../../../pack-loader/src/npm/shipped/lock.json')).default
  const current = (await import('../../../../../packs/environment-default/package.json')).default
  const version = current.dependencies['@arcadia-eternity/seven-purgatories-community']
  const currentPacks = await readShippedPacks(current.dependencies)
  expect(currentPacks.find(row => row.name === pin.name)?.version).toBe(version)
  const selection = shipped.packages.find(row => row.namespace === pin.namespace)!
  const [archive] = await readEmbedded([selection])
  const manifest = JSON.parse(new TextDecoder().decode(archive!.files.get('package.json')))
  expect(manifest.version).toBe(selection.version)
  expect(manifest.name).toBe(pin.name)
  const archives = (await readEmbeddedArchives()).filter(row => row.namespace.startsWith(pin.namespace))
  expect(archives).toHaveLength(1)
  expect('sha512-' + createHash('sha512').update(archives[0]!.bytes).digest('base64')).toBe(pin.integrity)
  const [pack] = await readEmbedded([pin])
  const groups = JSON.parse(new TextDecoder().decode(pack!.files.get('dist/content-groups.json')))
  expect(groups.relations).toHaveLength(14)
  expect(pack!.files.has('content-groups.yaml')).toBe(false)
})
