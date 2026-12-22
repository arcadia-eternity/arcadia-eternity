import { PROTOCOL_VERSION } from '@arcadia-eternity/protocol'
import { randomUUID } from 'node:crypto'
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { openStorage } from '@arcadia-eternity/database'
import { ContentWorkspace } from '@arcadia-eternity/content-sdk/management-workspace'
import type { PrivateRoomInfo } from '@arcadia-eternity/protocol'
import { expect, it } from 'vitest'
import {
  accepted,
  administrator,
  catalog,
  command,
  directories,
  getBindings,
  guest,
  sockets,
  start,
  stop,
  type Binding,
  type Server,
} from './server-cli-fixture'

it(
  'starts a shipped random match offline and exposes only the receiving seat’s six builds',
  () => randomMatch([]),
  120000,
)
it(
  'starts a shipped random match offline with native server effects',
  () => randomMatch(['--effect-runtime', 'native']),
  120000,
)

async function randomMatch(args: string[]) {
  const directory = await mkdtemp(join(tmpdir(), 'arcadia-cli-random-match-'))
  directories.push(directory)
  const { origin } = await start(directory, ['--offline-content', ...args])
  const random = (await catalog(origin)).find(item => item.environmentId === 'random-battle')!
  expect(random.matchmakingPriority).toBeGreaterThan(0)
  expect(random.rules).toMatchObject({
    mechanics: {
      combineMultihitPower: false,
      individualValues: { max: 120 },
      simultaneousSwitchSkills: true,
      teamSelection: { enabled: false },
    },
    skillParameters: { profile: 'base:120' },
  })
  const players = await Promise.all([guest(origin), guest(origin)])
  for (const socket of players) {
    await accepted(socket, 'joinMatchmaking', {
      environmentId: random.id,
      environment: {
        environmentId: random.id,
        protocolVersion: PROTOCOL_VERSION,
        gameplayRevision: random.gameplayRevision,
        resourceRevision: random.resourceRevision,
        resourcesReady: true,
      },
    })
  }
  const seats = new Set<string>()
  for (const socket of players) {
    const current = () => accepted<PrivateRoomInfo>(socket, 'getCurrentPrivateRoom')
    await expect.poll(current, { timeout: 30000 }).toMatchObject({ matchmaking: true, status: 'started' })
    const room = await current()
    expect(room.config.showHidden).toBe(false)
    const visible = room.players.filter(player => player.team)
    expect(visible).toHaveLength(1)
    seats.add(visible[0].playerId)
    const team = visible[0].team!
    expect(team).toHaveLength(6)
    expect(new Set(team.map(pet => pet.species)).size).toBe(6)
    expect(team.every(pet => pet.skills.length === 5)).toBe(true)
    for (const pet of team) expect(pet.ivs).toEqual({ hp: 120, atk: 120, def: 120, spa: 120, spd: 120, spe: 120 })
    expect((await current()).players.find(player => player.team)?.team).toEqual(team)
  }
  expect(seats.size).toBe(2)
}

it('bootstraps playable builtin content once and preserves administrator removal across restarts', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'arcadia-cli-first-publication-'))
  directories.push(directory)
  let running = await start(directory, ['--offline-content'])
  let request = await administrator(running.origin, directory)
  let server = (await request<{ servers: Server[] }>('/servers')).servers[0]
  let binding = (await getBindings(request, server)).find(item => item.id === server.defaultBindingId)!
  expect(binding).toMatchObject({
    enabled: true,
    visibility: 'public',
    matchmakingEnabled: true,
    condition: 'available',
  })
  expect(binding.environmentId).toBeTruthy()
  expect(server.defaultBindingId).toBe(binding.id)
  const initial = {
    serverId: server.id,
    workspaceId: server.workspaceId,
    bindingId: binding.id,
    installationId: binding.environmentId,
  }
  const environments = await catalog(running.origin)
  expect(environments).toHaveLength(3)
  expect(environments.find(item => item.environmentId === 'random-battle')?.rules).toMatchObject({
    team: {
      minSize: 6,
      maxSize: 6,
      randomPool: expect.arrayContaining([expect.objectContaining({ sets: expect.any(Array) })]),
    },
  })
  const base = '@arcadia-eternity/data-pack-base'
  // Check the candidate shipped recipes, independently of the live main channel.
  const recipes = new Map<string, Record<string, string>>()
  for (const suffix of ['default', 'training-120', 'random-battle']) {
    const recipe = JSON.parse(await readFile(resolve('packs/environment-' + suffix + '/package.json'), 'utf8'))
    delete recipe.dependencies[base]
    recipes.set(recipe.arcadiaEnvironment.id, recipe.dependencies)
  }
  const draftsPath = `/workspaces/${server.workspaceId}/environments`
  const { environments: drafts } = await request<{
    environments: {
      document: { id: string; packages: Record<string, string> }
      revision: string
      requiredPackages: string[]
      builtin?: boolean
    }[]
  }>(draftsPath)
  const draft = drafts.find(item => item.document.id === binding.environmentId)!
  for (const published of environments) {
    const builtin = drafts.find(item => item.builtin && item.document.id === published.environmentId)!
    const community = recipes.get(builtin.document.id)!
    expect(community).toBeDefined()
    const required = [base, ...Object.keys(community)].sort()
    expect([...builtin.requiredPackages].sort()).toEqual(required)
    expect(published.packages.map(pkg => pkg.name).sort()).toEqual(required)
    expect(Object.fromEntries(published.packages.map(pkg => [pkg.name, pkg.version]))).toMatchObject(community)
  }
  const extended = drafts.find(item => item.builtin && item.document.id === 'training-120')!
  const published120 = environments.find(item => item.environmentId === extended.document.id)
  expect(published120?.environmentId).toBe('training-120')
  expect(extended.document).toMatchObject({
    id: 'training-120',
    name: '120 资质 · 原作复刻',
  })
  await request(draftsPath + '/' + extended.document.id, 'DELETE', undefined, extended.revision, 409)
  const draftPath = `${draftsPath}/${draft.document.id}`
  await request(
    draftPath + '/packages/remove',
    'POST',
    { name: base, cascade: true, expectedRevision: draft.revision },
    undefined,
    409,
  )
  await request(
    draftsPath + '/apply',
    'POST',
    { document: { ...draft.document, packages: {} }, expectedRevision: draft.revision },
    undefined,
    409,
  )
  const socket = await guest(running.origin)
  const room = await accepted<{ roomCode: string }>(socket, 'createPrivateRoom', { config: { battleMode: 'server' } })
  expect(room.roomCode).toBeTruthy()
  await accepted(socket, 'leavePrivateRoom')
  const input = JSON.parse(
    await readFile(resolve('packages/battle/test/fixtures/official-switch.input.json'), 'utf8'),
  ) as {
    teams: { team: Record<string, unknown>[] }[]
  }
  const team = input.teams[1].team.map(({ maxHp: _maxHp, ...pet }) => ({
    ...pet,
    skills: ['skill_paida', 'skill_shuipao'],
  }))
  const environment = environments.find(item => item.isDefault)!
  await accepted(socket, 'joinMatchmaking', {
    playerSchema: { team },
    environmentId: environment.id,
    environment: {
      environmentId: environment.id,
      protocolVersion: PROTOCOL_VERSION,
      gameplayRevision: environment.gameplayRevision,
      resourceRevision: environment.resourceRevision,
      resourcesReady: true,
    },
  })
  expect(await accepted(socket, 'getServerState')).toMatchObject({ matchmakingQueue: 1 })
  await accepted(socket, 'cancelMatchmaking')
  expect(await accepted(socket, 'getServerState')).toMatchObject({ matchmakingQueue: 0 })
  socket.disconnect()
  sockets.delete(socket)
  await stop(running.child)

  running = await start(directory, ['--offline-content'])
  request = await administrator(running.origin, directory)
  server = (await request<{ servers: Server[] }>('/servers')).servers[0]
  binding = (await getBindings(request, server)).find(item => item.id === server.defaultBindingId)!
  expect({
    serverId: server.id,
    workspaceId: server.workspaceId,
    bindingId: binding.id,
    installationId: binding.environmentId,
  }).toEqual(initial)
  expect(server.defaultBindingId).toBe(binding.id)
  const restartedEnvironments = await catalog(running.origin)
  expect(restartedEnvironments).toHaveLength(3)
  expect(restartedEnvironments.find(item => item.isDefault)).toMatchObject({
    runtime: environment.runtime,
    packages: environment.packages,
    resourceRevision: environment.resourceRevision,
    executionPolicy: environment.executionPolicy,
  })

  const extra = (await getBindings(request, server)).find(item => item.environmentId === extended.document.id)!
  expect(restartedEnvironments.find(item => item.environmentId === extra.environmentId)).toMatchObject({
    matchmakingEnabled: true,
  })
  expect(restartedEnvironments.find(item => item.environmentId === extra.environmentId)?.rules).toEqual(
    published120?.rules,
  )
  await request(`/servers/${server.id}/bindings/${extra.id}`, 'DELETE', undefined, extra.revision)
  const random = (await getBindings(request, server)).find(item => item.environmentId === 'random-battle')!
  await request(`/servers/${server.id}/bindings/${random.id}`, 'DELETE', undefined, random.revision)
  await request(`/servers/${server.id}`, 'PATCH', { defaultBindingId: null }, server.revision)
  await stop(running.child)
  running = await start(directory, ['--offline-content'])
  request = await administrator(running.origin, directory)
  server = (await request<{ servers: Server[] }>('/servers')).servers[0]
  expect(server.defaultBindingId).toBeUndefined()
  binding = (await getBindings(request, server)).find(item => item.id === initial.bindingId)!
  await request(`/servers/${server.id}/bindings/${binding.id}`, 'PATCH', { enabled: false }, binding.revision)
  await stop(running.child)

  running = await start(directory, ['--offline-content'])
  request = await administrator(running.origin, directory)
  server = (await request<{ servers: Server[] }>('/servers')).servers[0]
  binding = (await getBindings(request, server)).find(item => item.id === initial.bindingId)!
  expect(server.defaultBindingId).toBeUndefined()
  expect(binding.enabled).toBe(false)
  expect(await catalog(running.origin)).toEqual([])
  const denied = await guest(running.origin)
  expect(await denied.timeout(10_000).emitWithAck('createPrivateRoom', { config: {} })).toMatchObject({
    status: 'ERROR',
    code: 'ENVIRONMENT_NOT_PUBLISHED',
  })
  denied.disconnect()
  sockets.delete(denied)
  await request(`/servers/${server.id}/bindings/${binding.id}`, 'DELETE', undefined, binding.revision)
  await stop(running.child)

  running = await start(directory, ['--offline-content'])
  request = await administrator(running.origin, directory)
  server = (await request<{ servers: Server[] }>('/servers')).servers[0]
  expect(server.defaultBindingId).toBeUndefined()
  expect((await request<{ bindings: Binding[] }>(`/servers/${server.id}/bindings`)).bindings).toEqual([])
  expect(await catalog(running.origin)).toEqual([])
}, 120_000)

it('refreshes stale builtin content after a release without changing administrator policy', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'arcadia-cli-builtin-refresh-'))
  directories.push(directory)
  let running = await start(directory)
  let request = await administrator(running.origin, directory)
  let server = (await request<{ servers: Server[] }>('/servers')).servers[0]
  let binding = (await getBindings(request, server)).find(item => item.id === server.defaultBindingId)!
  expect(binding.condition).toBe('available')
  const previousVersionId = binding.environmentId
  const previousRules = (await catalog(running.origin)).find(item => item.isDefault)!.rules
  await stop(running.child)

  const baseName = '@arcadia-eternity/data-pack-base'
  const originalManifests = []
  for (const id of [binding.environmentId, 'training-120']) {
    const project = join(directory, 'workspace', 'environments', id)
    const file = join(project, 'package.json')
    const manifest = JSON.parse(await readFile(file, 'utf8'))
    originalManifests.push({
      file,
      rules: manifest.arcadiaEnvironment.rules,
      baseVersion: manifest.dependencies[baseName],
    })
    const receipt = JSON.parse(await readFile(join(project, '.arcadia-prepared.json'), 'utf8'))
    manifest.arcadiaEnvironment.rules = receipt.document.rules = { schemaVersion: 2, include: ['base:classic'] }
    manifest.dependencies[baseName] = '0.0.0-stale'
    await writeFile(file, JSON.stringify(manifest, null, 2) + '\n')
    await writeFile(join(project, '.arcadia-prepared.json'), JSON.stringify(receipt))
  }

  running = await start(directory)
  const environments = await catalog(running.origin)
  expect(environments).toHaveLength(3)
  const info = (await (await fetch(running.origin + '/api/v1/server-info')).json()) as {
    runtime: { contentRevision: string }
  }
  const published = environments.find(item => item.isDefault)!
  expect(published.runtime.contentRevision).toBe(info.runtime.contentRevision)
  expect(published.rules).toEqual(previousRules)
  for (const { file, rules, baseVersion } of originalManifests) {
    const manifest = JSON.parse(await readFile(file, 'utf8'))
    expect(manifest.arcadiaEnvironment.rules, file).toEqual(rules)
    expect(manifest.dependencies[baseName], file).toBe(baseVersion)
  }

  request = await administrator(running.origin, directory)
  server = (await request<{ servers: Server[] }>('/servers')).servers[0]
  binding = (await getBindings(request, server)).find(item => item.id === server.defaultBindingId)!
  expect(binding).toMatchObject({
    enabled: true,
    visibility: 'public',
    matchmakingEnabled: true,
    condition: 'available',
  })
  expect(binding.environmentId).toBe(previousVersionId)
  expect(server.defaultBindingId).toBe(binding.id)
}, 120_000)

it('migrates a legacy 120 binding in place and keeps a removed default unpublished', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'arcadia-cli-legacy-120-'))
  directories.push(directory)
  await command(['db', 'migrate', '--data-dir', directory])
  const { serverId } = JSON.parse(await readFile(join(directory, 'identity.json'), 'utf8'))
  const root = join(directory, 'workspace')
  const workspace = await ContentWorkspace.open(root)
  const oldId = 'builtin-' + randomUUID()
  const bindingId = randomUUID()
  const scope = 'server:' + serverId
  const storage = openStorage({ driver: 'sqlite', filename: join(directory, 'server.sqlite') })
  try {
    const { workspaceId } = workspace
    const metadata = JSON.parse(await readFile(join(root, 'workspace.json'), 'utf8'))
    await writeFile(
      join(root, 'workspace.json'),
      JSON.stringify({
        ...metadata,
        builtinEnvironmentIds: { 'builtin-server': 'builtin-server', 'training-120': oldId },
      }),
    )
    await storage.create('servers', {
      id: serverId,
      scope,
      value: {
        name: 'Legacy',
        workspaceId,
        defaultBindingId: bindingId,
        initialization: { kind: 'builtin', environmentId: 'builtin-server', state: 'completed' },
        initializedBuiltinEnvironmentIds: ['builtin-server', oldId],
      },
    })
    await storage.create('bindings', {
      id: bindingId,
      scope,
      value: {
        serverId,
        workspaceId,
        environmentId: oldId,
        enabled: true,
        visibility: 'public',
        executionPolicy: 'server',
        matchmakingEnabled: false,
      },
    })
    await storage.create('retentions', {
      id: 'workspace:' + workspaceId + ':binding:' + bindingId,
      scope: 'workspace:' + workspaceId,
      value: { installationId: oldId, retentionId: 'binding:' + bindingId },
    })
  } finally {
    await workspace.close()
    await storage.close()
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    const running = await start(directory)
    const request = await administrator(running.origin, directory)
    const [server] = (await request<{ servers: Server[] }>('/servers')).servers
    expect(server.defaultBindingId).toBe(bindingId)
    expect(await getBindings(request, server)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: bindingId,
          environmentId: 'training-120',
          matchmakingEnabled: false,
          condition: 'available',
        }),
        expect.objectContaining({ environmentId: 'random-battle', condition: 'available' }),
      ]),
    )
    expect(await catalog(running.origin)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ environmentId: 'training-120', previousEnvironmentIds: [oldId], isDefault: true }),
        expect.objectContaining({ environmentId: 'random-battle' }),
      ]),
    )
    expect((await catalog(running.origin)).map(item => item.environmentId)).not.toContain('builtin-server')
    await stop(running.child)
  }
}, 90_000)

it('publishes shipped environments on upgrade without resetting the server default', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'arcadia-cli-existing-publication-'))
  directories.push(directory)
  await command(['db', 'migrate', '--data-dir', directory])
  const identity = JSON.parse(await readFile(join(directory, 'identity.json'), 'utf8')) as { serverId: string }
  const storage = openStorage({ driver: 'sqlite', filename: join(directory, 'server.sqlite') })
  const workspace = await ContentWorkspace.open(join(directory, 'workspace'))
  try {
    // This is the durable shape written before one-time host initialization existed.
    await storage.create('servers', {
      id: identity.serverId,
      scope: 'server:' + identity.serverId,
      value: { name: 'Existing managed server', workspaceId: workspace.workspaceId },
    })
  } finally {
    await workspace.close()
    await storage.close()
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    const running = await start(directory)
    const request = await administrator(running.origin, directory)
    const server = (await request<{ servers: Server[] }>('/servers')).servers[0]
    expect(server.id).toBe(identity.serverId)
    expect(server.defaultBindingId).toBeUndefined()
    expect(await getBindings(request, server)).toHaveLength(3)
    expect(await catalog(running.origin)).toHaveLength(3)
    await stop(running.child)
  }
}, 60_000)
