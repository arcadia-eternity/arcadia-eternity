import { createHash } from 'node:crypto'
import { afterEach, expect, it, vi } from 'vitest'
import { readEmbeddedArchives, readShippedPacks } from '@arcadia-eternity/pack-loader/node'
import { readBundledPacks as readEmbedded } from '@arcadia-eternity/pack-loader/browser-install'
import { assertArchiveDistribution, stageBundledArchives } from '../../../scripts/web-installation.mjs'
import recipe from '../../../../expedition/standard-packages.json'
import {
  loadOfficialApproval,
  matchesShippedRecipe,
  readBundledPacks,
  readShippedPacks as readStaged,
} from '../bundledPacks'
import { bundledArchiveKey } from '../installationPaths'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

it.each([
  ['production', '/', '.tgz', 'https://example.org/', 'workshop'],
  ['static', './', '.tgz', 'https://example.org/play/', 'index.html#/'],
  ['expedition-toy', './', '.bin', 'https://example.org/toy/preview/sample/', 'index.html#/'],
  ['desktop', '/', '.tgz', 'arcadia-client://app/', 'index.html'],
])('fetches and verifies the staged archive in %s', async (mode, base, suffix, root, path) => {
  vi.stubEnv('MODE', mode)
  vi.stubEnv('BASE_URL', base)
  vi.stubGlobal('location', new URL(path, root))
  const pin = recipe.extensions.find(row => row.namespace === 'expedition-phantom')!
  const { bytes } = (await readEmbeddedArchives()).find(row => row.namespace === pin.namespace)!
  const hash = createHash('sha256').update(bytes).digest('hex')
  vi.stubGlobal('__BUNDLED_ARCHIVES__', { [bundledArchiveKey(pin.namespace, pin.integrity)]: hash })
  const request = vi.fn(async () => new Response(Uint8Array.from(bytes)))
  vi.stubGlobal('fetch', request)
  await expect(readBundledPacks([{ ...pin, namespace: 'constructor' }])).rejects.toThrow('SHIPPED_DEPENDENCY_MISMATCH')
  await expect(readBundledPacks([{ ...pin, integrity: 'unlisted' }])).rejects.toThrow('SHIPPED_DEPENDENCY_MISMATCH')
  expect(request).not.toHaveBeenCalled()
  const [pack] = await readBundledPacks([pin])
  expect(request).toHaveBeenCalledWith(
    root + 'bundled-packs/' + hash + suffix,
    expect.objectContaining({ redirect: 'error', credentials: 'omit' }),
  )
  const [embedded] = await readEmbedded([pin])
  expect([...pack!.files.keys()]).toEqual([...embedded!.files.keys()])
  expect(pack!.files.get('package.json')).toEqual(embedded!.files.get('package.json'))
  request.mockResolvedValueOnce(new Response('invalid'))
  await expect(readBundledPacks([pin])).rejects.toThrow('SHIPPED_INTEGRITY_MISMATCH')
})

it('uses staged archives for official approvals, previous recipes and the independent expedition selection', async () => {
  const files = new Map<string, Buffer>()
  const hashes = await stageBundledArchives(files)
  const current = (await import('../../../../../packs/environment-default/package.json')).default
  const shipped = (await import('../../../../pack-loader/src/npm/shipped/lock.json')).default
  const base = '@arcadia-eternity/data-pack-base'
  const dependencies: Record<string, string> = {
    ...current.dependencies,
    [base]: current.dependencies[base].replace(/^workspace:/, ''),
  }
  const manifest = {
    ...current,
    version: '7.999.9',
    dependencies,
    arcadiaEnvironment: { ...current.arcadiaEnvironment, name: '新配方测试' },
  }
  const document = { ...manifest.arcadiaEnvironment, packages: manifest.dependencies }
  const registry = 'https://registry.npmjs.org/' + encodeURIComponent(manifest.name) + '/' + manifest.version
  const site = 'https://example.org/'
  const requested = new Set<string>()
  let corrupt = true
  vi.stubGlobal('__BUNDLED_ARCHIVES__', hashes)
  vi.stubGlobal('location', new URL(site))
  vi.stubEnv('BASE_URL', '/')
  vi.stubGlobal('fetch', async (url: string) => {
    if (url === registry) return Response.json(manifest)
    expect(url.startsWith(site + 'bundled-packs/')).toBe(true)
    const path = url.slice(site.length)
    const bytes = files.get(path)!
    requested.add(path)
    return new Response(corrupt ? 'damaged' : Uint8Array.from(bytes))
  })
  const approve = () => loadOfficialApproval(manifest.name, manifest.version)
  await expect(approve()).rejects.toThrow('SHIPPED_INTEGRITY_MISMATCH')
  expect(await matchesShippedRecipe(document)).toBe(false)
  corrupt = false
  await approve()
  expect(await matchesShippedRecipe(document)).toBe(true)
  expect(requested.size).toBe(Object.keys(manifest.dependencies).length - 1)
  const currentPins = await readStaged(manifest.dependencies)
  for (const pack of currentPins) expect(pack.version).toBe(dependencies[pack.name])
  const training = (await import('../../../../../packs/environment-training-120/package.json')).default
  const random = (await import('../../../../../packs/environment-random-battle/package.json')).default
  await readStaged(training.dependencies)
  await readStaged(random.dependencies)
  const previous = await readBundledPacks(shipped.packages)
  expect(previous.map(pin => pin.version)).toEqual(shipped.packages.map(pin => pin.version))
  const extensions = await readBundledPacks(recipe.extensions)
  expect(extensions.map(pin => pin.version)).toEqual(recipe.extensions.map(pin => pin.version))
  expect(requested).toEqual(new Set(files.keys()))
})

it.each([false, true])('rejects embedded archive copies in app and worker scripts (toy=%s)', async toy => {
  const files = new Map<string, Buffer>()
  const hashes = await stageBundledArchives(files, toy)
  const suffix = toy ? '.bin' : '.tgz'
  expect(new Set(files.keys())).toEqual(new Set(Object.values(hashes).map(hash => 'bundled-packs/' + hash + suffix)))
  const bundle = Object.fromEntries([...files].map(([name, source]) => [name, { type: 'asset' as const, source }]))
  assertArchiveDistribution(files, bundle)
  const encoded = [...files.values()][0]!.toString('base64')
  expect(() => assertArchiveDistribution(files, { ...bundle, 'app.js': { type: 'chunk', code: encoded } })).toThrow(
    'Embedded copy',
  )
  expect(() =>
    assertArchiveDistribution(files, { ...bundle, 'worker.js': { type: 'asset', source: Buffer.from(encoded) } }),
  ).toThrow('Embedded copy')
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
