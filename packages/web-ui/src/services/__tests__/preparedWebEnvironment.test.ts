import { beforeEach, expect, it, vi } from 'vitest'
import { environmentVersion, gameplayRevision } from '@arcadia-eternity/pack-loader/native'
import { readEnvironmentJson } from '../serverEnvironment'
import { readBuiltinWebEnvironment, readPreparedWebCatalog, readPreparedWebRuntime } from '../preparedWebEnvironment'

vi.mock('../serverEnvironment', () => ({ readEnvironmentJson: vi.fn() }))
const identity = {
  kind: 'native-v4',
  contentRevision: 'revision',
  coreBuildId: 'core',
  registryBuildId: 'registry',
} as const
const material = 'revision/effects:' + 'a'.repeat(64)
const rules = { schemaVersion: 1 }
const catalog = { rules, content: { species: [], skills: [], marks: [] }, resources: [], runtimeRevision: material }
beforeEach(() => vi.mocked(readEnvironmentJson).mockReset())

it('reconstructs the same gameplay revision from a legacy paired distribution', async () => {
  vi.mocked(readEnvironmentJson)
    .mockResolvedValueOnce({ ...catalog })
    .mockResolvedValueOnce({ build: identity })
  expect((await readPreparedWebCatalog(true)).gameplayRevision).toBe(await gameplayRevision(identity, material, rules))
})

it('rejects a stale gameplay revision on the current catalog format', async () => {
  vi.mocked(readEnvironmentJson).mockResolvedValueOnce({
    ...catalog,
    runtimeIdentity: identity,
    gameplayRevision: '0'.repeat(64),
  })
  await expect(readPreparedWebCatalog(true)).rejects.toThrow('玩法版本不符')
})

it('rejects a presentation from a different version with unchanged gameplay', async () => {
  const gameplay = await gameplayRevision(identity, material, rules)
  vi.mocked(readEnvironmentJson).mockResolvedValueOnce({
    ...catalog,
    runtimeIdentity: identity,
    gameplayRevision: gameplay,
    presentationRevision: 'new-media',
    environmentVersion: environmentVersion(gameplay, 'old-media'),
  })
  await expect(readPreparedWebCatalog(true)).rejects.toThrow('展示材料与版本不符')
})

it('uses the selected definition’s own material and verifies its rules against that material', async () => {
  const otherIdentity = { ...identity, contentRevision: 'other' }
  const otherMaterial = 'other-runtime'
  const selectedRules = { schemaVersion: 2 as const, mechanics: { individualValues: { max: 90 } } }
  const selectedRevision = await gameplayRevision(otherIdentity, otherMaterial, selectedRules)
  const entry = {
    id: 'other',
    name: 'Other',
    material: 'environment/other',
    rules: selectedRules,
    gameplayRevision: selectedRevision,
  }
  vi.mocked(readEnvironmentJson)
    .mockResolvedValueOnce({
      ...catalog,
      runtimeIdentity: identity,
      gameplayRevision: await gameplayRevision(identity, material, rules),
      defaultEnvironment: 'main',
      builtins: [{ ...entry, id: 'main', material: 'environment' }, entry],
    })
    .mockResolvedValueOnce({
      ...catalog,
      runtimeIdentity: otherIdentity,
      runtimeRevision: otherMaterial,
      gameplayRevision: await gameplayRevision(otherIdentity, otherMaterial, rules),
    })
  await readPreparedWebCatalog(true)
  expect(await readBuiltinWebEnvironment('other')).toMatchObject({
    rules: selectedRules,
    gameplayRevision: selectedRevision,
    runtimeRevision: otherMaterial,
  })
  expect(vi.mocked(readEnvironmentJson).mock.calls.map(([url]) => new URL(url).pathname)).toEqual([
    '/environment/catalog.json',
    '/environment/other/catalog.json',
  ])
})

it('lets a slow local battle runtime finish and times out a stalled download', async () => {
  vi.useFakeTimers()
  vi.stubEnv('VITE_PREPARED_ENVIRONMENT', '1')
  let body!: ReadableStreamDefaultController<Uint8Array>
  const cancel = vi.fn()
  vi.stubGlobal(
    'fetch',
    async () =>
      new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            body = controller
          },
          cancel,
        }),
      ),
  )
  try {
    const runtime = { revision: 'slow-runtime', modules: [], data: { species: [], skills: [], marks: [] } }
    const bytes = new TextEncoder().encode(JSON.stringify(runtime))
    const finished = expect(readPreparedWebRuntime(undefined, 'environment', runtime.revision)).resolves.toEqual(
      runtime,
    )
    await vi.advanceTimersByTimeAsync(45_000)
    body.enqueue(bytes.subarray(0, 10))
    await vi.advanceTimersByTimeAsync(45_000)
    body.enqueue(bytes.subarray(10))
    body.close()
    await finished

    const stalled = expect(readPreparedWebRuntime(undefined, 'environment', 'next-runtime')).rejects.toThrow(
      '资源请求超时',
    )
    await vi.advanceTimersByTimeAsync(60_000)
    await stalled
    expect(cancel).toHaveBeenCalledOnce()
  } finally {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
    vi.useRealTimers()
  }
})
