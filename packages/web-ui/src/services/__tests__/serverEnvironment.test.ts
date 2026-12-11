import { PROTOCOL_VERSION } from '@arcadia-eternity/protocol'
import { describe, expect, it, vi } from 'vitest'
import { SpeciesSchema, SkillSchema, parseWithErrors } from '@arcadia-eternity/schema'
import { createHash } from 'node:crypto'
import type { ServerEnvironmentDescriptor } from '@arcadia-eternity/protocol'
import { environmentServerUrl, listServerEnvironments, prepareServerEnvironment } from '../serverEnvironment'

const bytes = new Uint8Array([1, 2, 3])
const hash = createHash('sha256').update(bytes).digest('hex')
const descriptor: ServerEnvironmentDescriptor = {
  id: 'a'.repeat(64),
  protocolVersion: PROTOCOL_VERSION,
  runtime: { kind: 'native-v4', contentRevision: 'r', coreBuildId: 'c', registryBuildId: 'b' },
  packages: [{ name: 'sample', version: '1.0.0', projectId: 'sample-pack', namespace: 'sample' }],
  resourceRevision: 'b'.repeat(64),
  resources: [
    {
      id: 'icon',
      variant: 'default',
      projectId: 'sample-pack',
      sha256: hash,
      bytes: 3,
      mime: 'image/png',
      url: `/api/v1/environments/${'a'.repeat(64)}/assets/${hash}`,
    },
  ],
}
const { effect: _effect, ...skill } = parseWithErrors(SkillSchema, { id: 'sample:strike' })
const content = {
  effectIds: ['sample:strike'],
  effectMarkRelations: { 'sample:strike': [{ markId: 'sample:slow', relationType: 'adds' }] },
  species: [parseWithErrors(SpeciesSchema, { id: 'sample:pet', presentation: { icon: 'icon' } })],
  skills: [skill],
  marks: [],
}
const fake = (resource = bytes, displayed: unknown = content) =>
  vi.fn(async (input: string | URL | Request) => {
    const url = String(input)
    if (url.endsWith('/content')) return new Response(JSON.stringify(displayed), { status: 200 })
    if (url.includes('/assets/')) return new Response(resource, { status: 200 })
    return new Response(JSON.stringify({ protocolVersion: PROTOCOL_VERSION, environments: [descriptor] }), {
      status: 200,
    })
  }) as unknown as typeof fetch

describe('server environment display readiness', () => {
  it('rejects a display catalog that omits a resolved species field', async () => {
    const { ability: _ability, ...species } = content.species[0]
    await expect(
      prepareServerEnvironment('https://server-a.test', descriptor, fake(bytes, { ...content, species: [species] })),
    ).rejects.toThrow('服务器环境内容格式不正确或超过限制')
  })
  it('preserves advertised execution policy and rejects unknown policy values', async () => {
    const peer = { ...descriptor, executionPolicy: 'peer', peerRevision: 'captured-peer-materials' }
    const request = vi.fn(
      async () => new Response(JSON.stringify({ protocolVersion: PROTOCOL_VERSION, environments: [peer] })),
    )
    expect(await listServerEnvironments('https://server-a.test', request)).toEqual([peer])
    const invalidPolicy = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            protocolVersion: PROTOCOL_VERSION,
            environments: [{ ...peer, executionPolicy: 'auto-admin' }],
          }),
        ),
    )
    await expect(listServerEnvironments('https://server-a.test', invalidPolicy)).rejects.toThrow('格式不正确')
  })
  it('reads optional package display names while accepting a catalog from an older server', async () => {
    const localized = structuredClone(descriptor)
    localized.packages[0].displayName = { defaultLocale: 'zh-CN', names: { 'zh-CN': '样例包', en: 'Sample Pack' } }
    const request = vi.fn(async () =>
      Response.json({
        protocolVersion: PROTOCOL_VERSION,
        environments: [localized, descriptor].map((row, index) => ({
          ...row,
          id: index === 0 ? row.id : 'b'.repeat(64),
          resources: [],
        })),
      }),
    )
    const [current, legacy] = await listServerEnvironments('https://server-a.test', request)
    expect(current.packages[0].displayName).toEqual(localized.packages[0].displayName)
    expect(legacy.packages[0]).toEqual(descriptor.packages[0])
  })
  it('reads each server catalog independently without downloading display assets', async () => {
    const request = fake()
    expect(environmentServerUrl('wss://server-a.test/')).toBe('https://server-a.test')
    expect(await listServerEnvironments('https://server-a.test', request)).toEqual([descriptor])
    expect(await listServerEnvironments('https://server-b.test', request)).toEqual([descriptor])
    const result = await prepareServerEnvironment('https://server-a.test', descriptor, request)
    expect(result.readiness).toEqual({ catalog: 'ready', compatibility: 'compatible', media: 'on-demand' })
    expect(result.acceptance).toEqual({
      environmentId: descriptor.id,
      protocolVersion: PROTOCOL_VERSION,
      resourceRevision: descriptor.resourceRevision,
      resourcesReady: true,
    })
    expect(vi.mocked(request).mock.calls.some(([url]) => String(url).includes('/assets/'))).toBe(false)
    expect(result.content.species[0].presentation?.icon).toBe(`https://server-a.test${descriptor.resources[0].url}`)
    expect(vi.mocked(request).mock.calls.map(([url]) => String(url))).toContain(
      'https://server-b.test/api/v1/environments',
    )
  })
  it('rejects invalid file addresses, without requiring WebCrypto or downloading resources', async () => {
    const malicious = structuredClone(descriptor)
    malicious.resources[0].url = 'https://attacker.test/asset.png'
    await expect(prepareServerEnvironment('https://server-a.test', malicious, fake())).rejects.toThrow('地址无效')
    await expect(prepareServerEnvironment('http://server-a.test', descriptor, fake())).resolves.toMatchObject({
      acceptance: { resourcesReady: true },
    })
  })
  it('resolves separate image/SWF purposes and server-approved HTTP references without fetching them', async () => {
    const catalog = structuredClone(descriptor)
    catalog.remoteResources = [{ projectId: 'sample-pack', id: 'pet-animation', url: 'https://media.test/pet.swf' }]
    const displayed = {
      ...content,
      species: [
        {
          ...content.species[0],
          presentation: {
            icon: 'icon',
            portrait: 'icon',
            battle: { renderer: 'seer2-swf', source: 'pet-animation', fallback: 'icon' },
          },
        },
      ],
    }
    const request = fake(bytes, displayed as typeof content)
    const result = await prepareServerEnvironment('https://server-a.test', catalog, request)
    expect(result.content.species[0].presentation).toEqual({
      icon: `https://server-a.test${catalog.resources[0].url}`,
      portrait: `https://server-a.test${catalog.resources[0].url}`,
      battle: {
        renderer: 'seer2-swf',
        source: 'https://media.test/pet.swf',
        fallback: `https://server-a.test${catalog.resources[0].url}`,
      },
    })
    expect(vi.mocked(request).mock.calls).toHaveLength(1)
  })
  it('rejects undeclared UGC references while preserving official display references', async () => {
    for (const assetRef of ['https://external.test/image.png', '../unchecked.png', 'unknown']) {
      const displayed = { ...content, species: [{ ...content.species[0], presentation: { icon: assetRef } }] }
      await expect(
        prepareServerEnvironment('https://server-a.test', descriptor, fake(bytes, displayed)),
      ).rejects.toThrow('内容资源未在服务器目录声明')
    }
    const official = {
      ...content,
      species: [{ ...content.species[0], id: 'pet_official', presentation: { icon: 'https://official.test/pet.png' } }],
    }
    const result = await prepareServerEnvironment('https://server-a.test', descriptor, fake(bytes, official))
    expect(result.content.species[0].presentation?.icon).toBe('https://official.test/pet.png')
  })
})

it('rejects missing definitions, server effect payloads, unsupported renderers and UI locale overrides', async () => {
  for (const invalid of [
    { ...content, species: [{ ...content.species[0], baseStats: undefined }] },
    { ...content, species: [content.species[0], content.species[0]] },
    { ...content, skills: [{ ...skill, effect: ['remote-code'] }] },
    {
      ...content,
      species: [{ ...content.species[0], learnable_skills: [{ skill_id: 'missing', level: 1, hidden: false }] }],
    },
    {
      ...content,
      species: [{ ...content.species[0], presentation: { battle: { renderer: 'third-party-js', source: 'icon' } } }],
    },
    {
      ...content,
      locales: { defaultLocale: 'zh-CN', bundles: { 'zh-CN': { webui: { login: { name: 'Override' } } } } },
    },
  ]) {
    await expect(prepareServerEnvironment('https://server.test', descriptor, fake(bytes, invalid))).rejects.toThrow()
  }
})

it('rejects non-HTTP core references and excessive metadata nesting before readiness', async () => {
  for (const assetRef of ['javascript:alert(1)', 'file:///tmp/a.png', '/local-workspace.png']) {
    const invalid = {
      ...content,
      species: [{ ...content.species[0], id: 'pet_core', presentation: { icon: assetRef } }],
    }
    await expect(prepareServerEnvironment('https://server.test', descriptor, fake(bytes, invalid))).rejects.toThrow()
  }
  let nested: unknown = 'value'
  for (let index = 0; index < 18; index++) nested = { next: nested }
  const invalid = { ...content, extra: nested }
  await expect(prepareServerEnvironment('https://server.test', descriptor, fake(bytes, invalid))).rejects.toThrow()
})

it('resolves default species models, shared materials and skill media from the server catalog', async () => {
  const remoteResources = ['mesh', 'atlas', 'movie', 'sound'].map(id => ({
    id,
    projectId: 'sample-pack',
    url: 'https://cdn.test/' + id,
  }))
  const species = [
    {
      ...content.species[0],
      presentation: {
        battle: { renderer: 'unity-mesh', source: 'mesh', materials: 'atlas' },
        skills: { 'sample:strike': { action: 'attack', sfx: 'sound' } },
      },
    },
    {
      ...content.species[0],
      id: 'sample:second',
      presentation: {
        battle: { renderer: 'flash-timeline', source: 'movie', fallback: 'icon' },
        actions: { 待机: 'rest' },
      },
    },
  ]
  const result = await prepareServerEnvironment(
    'https://server.test',
    { ...descriptor, remoteResources },
    fake(bytes, { ...content, species }),
  )
  expect(result.content.species[0].presentation).toMatchObject({
    battle: { source: 'https://cdn.test/mesh', materials: 'https://cdn.test/atlas' },
    skills: { 'sample:strike': { action: 'attack', sfx: 'https://cdn.test/sound' } },
  })
  expect(result.content.species[1].presentation).toMatchObject({
    battle: { renderer: 'flash-timeline', source: 'https://cdn.test/movie' },
    actions: { 待机: 'rest' },
  })
})

it('rejects a previous-protocol server before loading its presentation catalog', async () => {
  const request = fake()
  await expect(
    prepareServerEnvironment(
      'https://server.test',
      { ...descriptor, protocolVersion: PROTOCOL_VERSION - 1 } as ServerEnvironmentDescriptor,
      request,
    ),
  ).rejects.toThrow()
  expect(request).not.toHaveBeenCalled()
})
