import { PROTOCOL_VERSION } from '@arcadia-eternity/protocol'
import { afterEach, beforeAll, expect, it, onTestFinished, vi } from 'vitest'
import { io, type Socket } from 'socket.io-client'
import { AttributeSystem, setGlobalLogger } from '@arcadia-eternity/battle/engine'
import type {
  ServerSession,
  PrivateRoomInfo,
  ServerEnvironmentDescriptor,
  ServerEnvironmentContent,
} from '@arcadia-eternity/protocol'
import {
  BattleHistory,
  BattleMessageType,
  type BattleMessage,
  type BattleState,
  type PlayerSelection,
} from '@arcadia-eternity/const'
import { createSingleProcessApp } from '../src/runtime/app'
import input from '../../battle/test/fixtures/official-switch.input.json'
import { createNpmFixture } from './fixtures/npm'
import { createServerBattle } from '../src/runtime/native'
import { PlayerSchema, parseWithErrors } from '@arcadia-eternity/schema'

const legalTeam = input.teams[1].team.map(pet => {
  const { maxHp: _maxHp, ...draft } = pet
  return { ...draft, skills: ['skill_paida', 'skill_shuipao'] }
})
const apps: ReturnType<typeof createSingleProcessApp>[] = []
const sockets: Socket[] = []
beforeAll(() => setGlobalLogger({ debug() {}, info() {}, warn() {}, error() {} }))
afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.disconnect()
  await Promise.all(apps.splice(0).map(app => app.stop()))
})
type Reply<T> = { status: 'SUCCESS'; data: T; window?: string } | { status: 'ERROR'; code: string }
function ack<T = unknown>(socket: Socket, event: string, data?: unknown): Promise<Reply<T>> {
  return new Promise((resolve, reject) => {
    // Battle startup includes dedicated Worker/VM initialization; match the client's default action timeout.
    const timeout = event === 'startPrivateRoomBattle' ? 30000 : 5000
    const handler = (error: Error | null, response: Reply<T>) =>
      error ? reject(new Error(`${event}: ${error.message}`)) : resolve(response)
    if (data === undefined) socket.timeout(timeout).emit(event, handler)
    else socket.timeout(timeout).emit(event, data, handler)
  })
}
async function success<T = unknown>(socket: Socket, event: string, data?: unknown): Promise<T> {
  const result = await ack<T>(socket, event, data)
  expect(result.status, JSON.stringify(result)).toBe('SUCCESS')
  if (result.status !== 'SUCCESS') throw new Error(result.code)
  return result.data
}
async function connect(url: string, session: ServerSession) {
  const socket = io(url, {
    auth: { token: session.token, playerId: 'forged-player' },
    transports: ['websocket'],
    reconnection: false,
    autoConnect: false,
  })
  sockets.push(socket)
  const connected = new Promise<void>((resolve, reject) => {
    socket.once('connect', () => resolve())
    socket.once('connect_error', reject)
  })
  socket.connect()
  await connected
  return socket
}
async function setup(
  prepare?: (app: ReturnType<typeof createSingleProcessApp>) => Promise<void>,
  effectRuntime?: 'sandbox' | 'native',
) {
  const app = createSingleProcessApp({
    port: 0,
    host: '127.0.0.1',
    serverId: 'test',
    corsOrigins: [],
    reconnectGraceMs: 2000,
    effectRuntime,
  })
  apps.push(app)
  await prepare?.(app)
  await app.start()
  const url = `http://127.0.0.1:${app.address!.port}`
  const users = await Promise.all(
    ['A', 'B', 'Spectator'].map(async name => {
      const response = await fetch(`${url}/api/v1/sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profile: { id: 'same-profile-id', name } }),
      })
      expect(response.status).toBe(201)
      const session = (await response.json()) as ServerSession
      return { session, socket: await connect(url, session) }
    }),
  )
  return { app, url, users }
}

it('negotiates summaries, revalidates unchanged catalogs and invalidates them on publication', async () => {
  const { app, url } = await setup()
  const endpoint = `${url}/api/v1/environments`
  const headers = { Accept: 'application/vnd.arcadia.summary+json', 'Accept-Encoding': 'gzip' }
  const first = await fetch(endpoint, { headers })
  expect(first.headers.get('content-encoding')).toBe('gzip')
  const tag = first.headers.get('etag')!
  expect(tag).toBeTruthy()
  const {
    environments: [summary],
  } = await first.json()
  expect(summary).not.toHaveProperty('resources')
  expect(summary).not.toHaveProperty('remoteResources')
  expect(summary.resourcesSha256).toMatch(/^[a-f0-9]{64}$/)
  expect(summary.contentSha256).toMatch(/^[a-f0-9]{64}$/)
  const conditional = { headers: { ...headers, 'If-None-Match': tag } }
  expect((await fetch(endpoint, conditional)).status).toBe(304)
  expect((await (await fetch(endpoint)).json()).environments[0].resources).toBeDefined()
  const publication = { runtimeId: summary.id, enabled: true, public: true, matchmaking: false }
  app.environments.setPublication([publication], summary.id)
  const changed = await fetch(endpoint, conditional)
  expect(changed.headers.get('etag')).not.toBe(tag)
  expect((await changed.json()).environments[0].matchmakingEnabled).toBe(false)
  app.environments.setPublication([{ ...publication, rules: { schemaVersion: 1, team: { maxSize: 2 } } }], summary.id)
  const updated = await fetch(endpoint, { headers: { ...headers, 'If-None-Match': changed.headers.get('etag')! } })
  expect(updated.status).toBe(200)
  const [restricted] = (await updated.json()).environments
  expect(restricted.rules.team.maxSize).toBe(2)
  expect(restricted.gameplayRevision).not.toBe(summary.gameplayRevision)
  expect(restricted.environmentVersion).not.toBe(summary.environmentVersion)
  expect(restricted.resourcesSha256).toBe(summary.resourcesSha256)
  expect(restricted.contentSha256).toBe(summary.contentSha256)
  app.environments.setPublication([{ ...publication, public: false }], summary.id)
  expect((await (await fetch(endpoint, conditional)).json()).environments).toEqual([])
}, 20_000)

it('serves approved npm environments to code-free clients and pins rooms across updates and retirement', async () => {
  const fixture = await createNpmFixture({ presentation: true, renderer: 'flash-timeline' })
  try {
    let first!: import('@arcadia-eternity/protocol').ServerEnvironmentDescriptor
    const {
      app,
      url,
      users: [a, b, spectator],
    } = await setup(async app => {
      first = await app.environments.prepareNpm(fixture.directory)
    })
    const acceptance = (descriptor = first) => ({
      environmentId: descriptor.id,
      protocolVersion: PROTOCOL_VERSION,
      resourceRevision: descriptor.resourceRevision,
      resourcesReady: true,
    })
    const list = (await (await fetch(`${url}/api/v1/environments`)).json()) as {
      environments: ServerEnvironmentDescriptor[]
    }
    expect(list.environments).toHaveLength(2)
    expect(await (await fetch(`${url}/api/v1/environments/versions`)).json()).toEqual(
      list.environments.map(row => [row.id, row.environmentVersion]),
    )
    const display = (await (
      await fetch(`${url}/api/v1/environments/${first.id}/content`)
    ).json()) as ServerEnvironmentContent
    expect(display.skills.find(skill => skill.id === 'example-slow:strike')?.power).toBe(40)
    expect(display.species.find(row => row.id === 'example-slow:pet')?.presentation).toMatchObject({
      battle: { renderer: 'flash-timeline', source: 'animation', fallback: 'icon' },
      skills: { 'example-slow:strike': { action: 'attack' } },
    })
    const publicJson = JSON.stringify({ list, display })
    for (const privateValue of ['createEffects', 'behaviors', 'arcadia-admission', fixture.directory, 'filesDigest'])
      expect(publicJson).not.toContain(privateValue)
    const resource = await fetch(`${url}${first.resources[0].url}`)
    expect(resource.headers.get('cache-control')).toBe('no-store')
    expect(Buffer.from(await resource.arrayBuffer())).toEqual(fixture.asset)
    expect(await ack(a.socket, 'createPrivateRoom', { environmentId: 'forged', config: {} })).toMatchObject({
      code: 'ENVIRONMENT_NOT_FOUND',
    })
    expect(
      await ack(a.socket, 'createPrivateRoom', { environmentId: first.id, config: { battleMode: 'p2p' } }),
    ).toMatchObject({ code: 'ENVIRONMENT_REQUIRES_SERVER' })
    const { roomCode } = await success<{ roomCode: string }>(a.socket, 'createPrivateRoom', {
      environmentId: first.id,
      config: { battleMode: 'server', timerConfig: { enabled: false } },
    })
    await success(b.socket, 'joinPrivateRoom', { roomCode })
    await success(spectator.socket, 'joinPrivateRoomAsSpectator', { roomCode })
    const team = [
      {
        ...legalTeam[0],
        species: 'example-slow:pet',
        skills: ['example-slow:strike'],
        ability: undefined,
        emblem: undefined,
      },
    ]
    expect(await ack(b.socket, 'togglePrivateRoomReady', { team })).toMatchObject({
      code: 'CLIENT_ENVIRONMENT_REQUIRED',
    })
    expect(
      await ack(b.socket, 'togglePrivateRoomReady', { team, environment: { ...acceptance(), protocolVersion: 99 } }),
    ).toMatchObject({ code: 'CLIENT_PROTOCOL_MISMATCH' })
    expect(
      await ack(b.socket, 'togglePrivateRoomReady', { team, environment: { ...acceptance(), resourcesReady: false } }),
    ).toMatchObject({ code: 'CLIENT_RESOURCES_NOT_READY' })
    expect(
      await ack(b.socket, 'togglePrivateRoomReady', {
        team: [{ ...team[0], skills: ['skill_paida'] }],
        environment: acceptance(),
      }),
    ).toMatchObject({ code: 'INVALID_TEAM' })
    await success(b.socket, 'togglePrivateRoomReady', { team, environment: acceptance() })
    const info = await success<PrivateRoomInfo>(a.socket, 'getCurrentPrivateRoom')
    expect(info.environment?.id).toBe(first.id)
    expect(info.players[1].team).toBeUndefined()
    let effects = ''
    await fixture.editEffects(code => {
      effects = code
      return 'export const invalid = true'
    })
    // Metadata remains loadable; actual exports are checked only by a battle's Worker.
    const invalid = await app.environments.prepareNpm(fixture.directory)
    const invalidLease = app.environments.acquire(invalid.id)
    const [invalidA, invalidB] = [a, b].map(({ session }, index) =>
      parseWithErrors(PlayerSchema, { id: session.seatId, name: `Player ${index}`, team }),
    )
    try {
      await expect(
        createServerBattle(invalidA, invalidB, { timerConfig: { enabled: false } }, invalidLease.runtime),
      ).rejects.toThrow('createEffects')
    } finally {
      await invalidLease.release()
      await app.environments.retire(invalid.id)
    }
    expect(app.environments.list().map(item => item.id)).toContain(first.id)
    await fixture.editEffects(() => effects + '\n// local edit without a version bump\n')
    const codeOnly = await app.environments.prepareNpm(fixture.directory)
    expect(codeOnly.id).not.toBe(first.id)
    expect(codeOnly.runtime).toEqual(first.runtime)
    await app.environments.retire(codeOnly.id)
    await fixture.changePower(70)
    const second = await app.environments.prepareNpm(fixture.directory)
    expect(second.id).not.toBe(first.id)
    app.environments.selectDefault(second.id)
    const officialLease = app.environments.acquire(undefined, true)
    expect(officialLease.descriptor.packages).toEqual([
      expect.objectContaining({
        name: '@arcadia-eternity/data-pack-base',
        projectId: 'base',
        namespace: 'base',
        displayName: { defaultLocale: 'zh-CN', names: { 'zh-CN': '基础包', en: 'Base Pack' } },
      }),
    ])
    await expect(app.environments.retire(officialLease.descriptor.id)).rejects.toThrow('DEFAULT_ENVIRONMENT_REQUIRED')
    await officialLease.release()
    await success(spectator.socket, 'leavePrivateRoom')
    await success(spectator.socket, 'createPrivateRoom', { config: { battleMode: 'p2p' } })
    expect((await success<PrivateRoomInfo>(spectator.socket, 'getCurrentPrivateRoom')).environment?.packages).toEqual(
      officialLease.descriptor.packages,
    )
    await success(spectator.socket, 'leavePrivateRoom')
    await success(spectator.socket, 'createPrivateRoom', { config: { battleMode: 'server' } })
    expect((await success<PrivateRoomInfo>(spectator.socket, 'getCurrentPrivateRoom')).environment?.id).toBe(second.id)
    await app.environments.retire(first.id)
    expect(app.environments.list().map(item => item.id)).not.toContain(first.id)
    expect(app.environments.retainedIds()).toContain(first.id)
    expect(app.environments.descriptor(first.id).id).toBe(first.id)
    expect(
      await ack(a.socket, 'startPrivateRoomBattle', { hostTeam: team, environment: acceptance(second) }),
    ).toMatchObject({ code: 'CLIENT_ENVIRONMENT_MISMATCH' })
    await success(a.socket, 'startPrivateRoomBattle', { hostTeam: team, environment: acceptance() })
    await success(a.socket, 'ready')
    await success(b.socket, 'ready')
    const state = await success<BattleState>(a.socket, 'getState')
    expect(state.players[0].team?.[0].speciesID).toBe('example-slow:pet')
    expect(app.environments.content(first.id).skills.find(skill => skill.id === 'example-slow:strike')?.power).toBe(40)
    const authoredContent = app.environments.content(first.id)
    for (const kind of ['species', 'skills', 'marks'] as const) {
      const authored = authoredContent[kind].filter(item => item.id.startsWith('example-slow:'))
      expect(authored.length).toBeGreaterThan(0)
      for (const item of authored)
        expect(item).toMatchObject({ name: `${kind} name`, description: `${kind} description` })
    }

    expect(app.environments.content(second.id).skills.find(skill => skill.id === 'example-slow:strike')?.power).toBe(70)
    const actions = await success<PlayerSelection[]>(a.socket, 'getAvailableSelection')
    const action = actions.find(selection => selection.type === 'use-skill')!
    expect(action).toBeDefined()
    await success(a.socket, 'submitPlayerSelection', { ...action, requestId: 'ugc-a', expectedTurn: state.currentTurn })
    const other = (await success<PlayerSelection[]>(b.socket, 'getAvailableSelection')).find(
      selection => selection.type === 'use-skill',
    )!
    await success(b.socket, 'submitPlayerSelection', { ...other, requestId: 'ugc-b', expectedTurn: state.currentTurn })
    expect((await success<BattleState>(a.socket, 'getState')).currentTurn).toBeGreaterThan(state.currentTurn)
    await success(a.socket, 'leavePrivateRoom')
    expect(() => app.environments.descriptor(first.id)).toThrow('ENVIRONMENT_NOT_FOUND')
    expect((await success<PrivateRoomInfo>(spectator.socket, 'getCurrentPrivateRoom')).environment?.id).toBe(second.id)
  } finally {
    await fixture.dispose()
  }
}, 60000)
async function start(effectRuntime?: 'sandbox' | 'native') {
  const env = await setup(undefined, effectRuntime),
    [a, b, spectator] = env.users
  const { roomCode } = await success<{ roomCode: string }>(a.socket, 'createPrivateRoom', {
    config: { battleMode: 'server', timerConfig: { enabled: false } },
  })
  await success(b.socket, 'joinPrivateRoom', { roomCode })
  await success(spectator.socket, 'joinPrivateRoomAsSpectator', { roomCode })
  await success(b.socket, 'togglePrivateRoomReady', { team: legalTeam })
  await success(a.socket, 'startPrivateRoomBattle', { hostTeam: legalTeam })
  await success(a.socket, 'ready')
  await success(b.socket, 'ready')
  return { ...env, a, b, spectator, roomCode }
}
it('exposes safe live metadata and terminates only the selected battle after authorization', async () => {
  const { app, a, b, spectator, url } = await start()
  const otherSession = (await fetch(url + '/api/v1/sessions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ profile: { id: 'other', name: 'Other' } }),
  }).then(response => response.json())) as ServerSession
  const otherSocket = await connect(url, otherSession)
  await success(spectator.socket, 'leavePrivateRoom')
  const other = await success<{ roomCode: string }>(spectator.socket, 'createPrivateRoom', {
    config: { battleMode: 'server', timerConfig: { enabled: false } },
  })
  await success(otherSocket, 'joinPrivateRoom', { roomCode: other.roomCode })
  await success(otherSocket, 'togglePrivateRoomReady', { team: legalTeam })
  await success(spectator.socket, 'startPrivateRoomBattle', { hostTeam: legalTeam })
  const battles = app.rooms.managementBattles()
  expect(battles).toHaveLength(2)
  const first = battles.find(battle => battle.players.some(player => player.seatId === a.session.seatId))!
  expect(first).toMatchObject({ execution: 'server', state: 'running' })
  const json = JSON.stringify({ battles, players: app.rooms.managementPlayers() })
  for (const value of [a.session.token, b.session.token, 'same-profile-id', 'skill_paida'])
    expect(json).not.toContain(value)
  await expect(
    app.rooms.terminateManagedBattle(first.id, async () => {
      throw new Error('authorization revoked')
    }),
  ).rejects.toThrow('authorization revoked')
  expect(app.rooms.managementBattles()).toHaveLength(2)
  const closed = new Promise<unknown>(resolve => a.socket.once('privateRoomEvent', resolve))
  expect(await app.rooms.terminateManagedBattle(first.id, async () => {})).toEqual({
    terminated: true,
    status: 'terminated',
  })
  expect(await closed).toMatchObject({ type: 'roomClosed', data: { reason: 'ADMIN_TERMINATED' } })
  expect(app.rooms.managementBattles()).toHaveLength(1)
  expect(app.rooms.managementBattles()[0].roomCode).toBe(other.roomCode)
  expect(
    await app.rooms.terminateManagedBattle(first.id, async () => {
      throw new Error('must not run')
    }),
  ).toEqual({ terminated: false, status: 'already-ended' })
}, 60000)
it(
  'runs native rooms using server seats despite identical profile IDs; preserves secrecy and rejects forged actions',
  () => playRoom('sandbox'),
  20_000,
)
it('delivers the same room actions and private views with native official effects', () => playRoom('native'), 20_000)
async function playRoom(effectRuntime: 'sandbox' | 'native') {
  const baseline = AttributeSystem.getGlobalMemoryStats().totalInstances
  const { app, a, b, spectator } = await start(effectRuntime)
  const events = new BattleHistory()
  const legacy: number[] = []
  a.socket.on('battleEvent', (message: BattleMessage) => {
    if (message.type === BattleMessageType.Damage) {
      expect(message.data).not.toHaveProperty('result')
      legacy.push(message.data.damage)
    }
    events.accept(message)
  })
  expect(a.session.seatId).not.toBe(b.session.seatId)
  const info = await success<PrivateRoomInfo>(a.socket, 'getCurrentPrivateRoom')
  expect(info.players.map(p => p.playerId)).toEqual([a.session.seatId, b.session.seatId])
  expect(info.players[1].team).toBeUndefined()
  const publicJson = JSON.stringify(info)
  expect(publicJson).not.toContain(a.session.token)
  expect(publicJson).not.toContain(b.session.token)
  const aState = await success<BattleState>(a.socket, 'getState')
  expect(aState.players[0].team).toBeTruthy()
  expect(aState.players[1].team?.[1]).toMatchObject({ isUnknown: true, speciesID: '' })
  expect(aState.players[1].team?.[0].skills?.every(skill => skill.isUnknown)).toBe(true)
  const spectatorState = await success<BattleState>(spectator.socket, 'getState')
  expect(spectatorState.players.every(p => p.team?.[1].isUnknown)).toBe(true)
  expect(spectatorState.players.every(p => p.team?.[0].skills?.every(skill => skill.isUnknown))).toBe(true)
  const offered = await ack<PlayerSelection[]>(a.socket, 'getAvailableSelection')
  if (offered.status !== 'SUCCESS') throw new Error(offered.code)
  expect(offered.window).toEqual(expect.any(String))
  const action = offered.data.find(selection => selection.type === 'use-skill')!
  const payload = { ...action, requestId: 'a-one', expectedTurn: aState.currentTurn, expectedWindow: offered.window }
  expect(await ack(a.socket, 'submitPlayerSelection', { ...payload, expectedWindow: 'different' })).toMatchObject({
    status: 'ERROR',
    code: 'STALE_ACTION',
  })
  expect(await ack(spectator.socket, 'submitPlayerSelection', payload)).toMatchObject({
    status: 'ERROR',
    code: 'NOT_BATTLE_PLAYER',
  })
  expect(await ack(b.socket, 'submitPlayerSelection', payload)).toMatchObject({
    status: 'ERROR',
    code: 'FORBIDDEN_PLAYER',
  })
  expect(await ack(a.socket, 'submitPlayerSelection', { ...payload, expectedTurn: 999 })).toMatchObject({
    status: 'ERROR',
    code: 'STALE_ACTION',
  })
  await success(a.socket, 'submitPlayerSelection', payload)
  expect(await success(a.socket, 'getAvailableSelection')).toEqual([])
  expect(await ack(a.socket, 'submitPlayerSelection', { ...payload, expectedWindow: 'different' })).toMatchObject({
    status: 'ERROR',
    code: 'DUPLICATE_ACTION',
  })
  // Retried acknowledgements are idempotent, but conflicting reuse never overwrites a choice.
  await success(a.socket, 'submitPlayerSelection', payload)
  expect(
    await ack(a.socket, 'submitPlayerSelection', {
      ...payload,
      type: 'surrender',
      skill: undefined,
      target: undefined,
    }),
  ).toMatchObject({ status: 'ERROR' })
  expect(
    await ack(b.socket, 'startAnimation', { source: 'test', expectedDuration: 50, ownerId: a.session.seatId }),
  ).toMatchObject({ status: 'ERROR', code: 'FORBIDDEN_PLAYER' })
  const bActions = await success<PlayerSelection[]>(b.socket, 'getAvailableSelection')
  await success(b.socket, 'submitPlayerSelection', {
    ...bActions.find(s => s.type === 'use-skill'),
    requestId: 'b-one',
    expectedTurn: aState.currentTurn,
  })
  // A late request cannot carry over to the next decision.
  expect(await ack(a.socket, 'submitPlayerSelection', { ...payload, requestId: 'late-old-turn' })).toMatchObject({
    status: 'ERROR',
    code: 'STALE_ACTION',
  })
  const hits = events.query(BattleMessageType.Damage).all()
  expect(hits.length).toBeGreaterThan(0)
  expect(hits.map(hit => hit.data.damage)).toEqual(legacy)
  expect(hits.every(hit => Number.isSafeInteger(hit.data.hpLoss))).toBe(true)
  expect(events.findParent(hits[0].sequenceId!, BattleMessageType.SkillUse)?.data.user).toBe(hits[0].data.actorId)
  expect(
    events
      .query(BattleMessageType.RageChange)
      .where(event => event.data.reason === 'skill')
      .all()
      .map(event => event.data.spent),
  ).toEqual([expect.any(Number), expect.any(Number)])
  expect((await success<PlayerSelection[]>(a.socket, 'getAvailableSelection')).length).toBeGreaterThan(0)
  await app.stop()
  expect(app.rooms.size).toBe(0)
  expect(app.sessions.size).toBe(0)
  expect(AttributeSystem.getGlobalMemoryStats().totalInstances).toBe(baseline)
}

it('restores the authorized seat after reload and only treats the last socket disconnect as offline', async () => {
  const { url, a, b } = await start()
  const extra = await connect(url, a.session)
  a.socket.disconnect()
  const room = await success<PrivateRoomInfo>(b.socket, 'getCurrentPrivateRoom')
  expect(room.players.find(p => p.playerId === a.session.seatId)).toMatchObject({ connectionStatus: 'online' })
  extra.disconnect()
  await new Promise(resolve => setTimeout(resolve, 30))
  const resumed = io(url, {
    auth: { token: a.session.token },
    transports: ['websocket'],
    reconnection: false,
    autoConnect: false,
  })
  sockets.push(resumed)
  const restored = new Promise<{ fullBattleState: BattleState }>(resolve => resumed.once('battleReconnect', resolve))
  resumed.connect()
  expect((await restored).fullBattleState.players[0].id).toBe(a.session.seatId)
  expect((await success<PrivateRoomInfo>(resumed, 'getCurrentPrivateRoom')).players[0].playerId).toBe(a.session.seatId)
  const state = await success<BattleState>(resumed, 'getState')
  const finished = new Promise<void>(resolve =>
    b.socket.on('privateRoomEvent', event => {
      if (event.type === 'battleFinished') resolve()
    }),
  )
  await success(resumed, 'submitPlayerSelection', {
    type: 'surrender',
    player: a.session.seatId,
    requestId: 'surrender',
    expectedTurn: state.currentTurn,
  })
  await finished
  const reset = await success<PrivateRoomInfo>(b.socket, 'getCurrentPrivateRoom')
  expect(reset.status).toBe('waiting')
  expect(reset.players.every(p => !p.isReady)).toBe(true)
  expect(reset.lastBattleResult?.winner).toBe(b.session.seatId)
}, 20_000)

it.each([true, false])(
  'locks knockout actions privately through the room protocol (reward: %s)',
  async reward => {
    const output = vi.spyOn(console, 'info').mockImplementation(() => {})
    onTestFinished(() => {
      output.mockRestore()
    })
    const trace = () =>
      output.mock.calls.flatMap(([line]) =>
        typeof line === 'string' && line.startsWith('{"event":"knockout-action"') ? [JSON.parse(line)] : [],
      )
    const {
      app,
      users: [a, b],
    } = await setup()
    const runtimeId = app.environments.descriptor().id
    app.environments.setPublication(
      [
        {
          runtimeId,
          public: true,
          matchmaking: true,
          enabled: true,
          rules: { schemaVersion: 2, mechanics: { simultaneousSwitchSkills: true, allowFaintSwitch: reward } },
        },
      ],
      runtimeId,
    )
    const descriptor = app.environments.descriptor(runtimeId)
    const environment = {
      environmentId: runtimeId,
      gameplayRevision: descriptor.gameplayRevision,
      resourceRevision: descriptor.resourceRevision,
      protocolVersion: PROTOCOL_VERSION,
      resourcesReady: true,
    }
    const room = await success<{ roomCode: string }>(a.socket, 'createPrivateRoom', {
      config: { timerConfig: { enabled: true, turnTimeLimit: 60 } },
    })
    await success(b.socket, 'joinPrivateRoom', { roomCode: room.roomCode })
    const team = legalTeam.map(pet => ({ ...pet, skills: ['skill_paida'], level: 100 }))
    const away = [{ ...team[0], level: 1 }, team[1]]
    expect(
      await ack(b.socket, 'togglePrivateRoomReady', {
        team: away,
        environment: { ...environment, protocolVersion: PROTOCOL_VERSION - 1 },
      }),
    ).toMatchObject({ code: 'CLIENT_PROTOCOL_MISMATCH' })
    await success(b.socket, 'togglePrivateRoomReady', { team: away, environment })
    await success(a.socket, 'startPrivateRoomBattle', { hostTeam: team, environment })
    await success(a.socket, 'ready')
    await success(b.socket, 'ready')
    const choices = (socket: Socket) => success<PlayerSelection[]>(socket, 'getAvailableSelection')
    const submit = (socket: Socket, selection: PlayerSelection, turn: number) =>
      success(socket, 'submitPlayerSelection', {
        ...selection,
        expectedTurn: turn,
        requestId: selection.player + '-' + turn,
      })
    for (const { socket } of [a, b])
      await submit(
        socket,
        (await choices(socket)).find(option => option.type === 'use-skill')!,
        0,
      )
    await expect.poll(async () => (await choices(b.socket))[0]?.type).toBe('switch-skill')
    const state = await success<BattleState>(a.socket, 'getState')
    const options = await choices(a.socket)
    const remote = (await choices(b.socket)).find(option => option.type === 'switch-skill')!
    expect(remote).toMatchObject({ rage: expect.any(Number) })
    const lead = state.players[0].team!.find(pet => pet.id === state.players[0].activePet)!
    const skill = lead.skills![0]
    const home: PlayerSelection = reward
      ? { type: 'use-skill', player: state.players[0].id, skill: skill.id, target: skill.target }
      : options.find(action => action.type === 'switch-pet')!
    const awayOptions = await choices(b.socket)
    expect(trace().map(row => row.stage)).toEqual(['prompt'])
    await expect(
      ack(a.socket, 'submitPlayerSelection', { ...home, expectedTurn: 0, requestId: 'outdated' }),
    ).resolves.toMatchObject({ code: 'STALE_ACTION' })
    await submit(a.socket, home, 1)
    await submit(a.socket, home, 1)
    expect(await choices(a.socket)).toEqual([])
    expect(await choices(b.socket)).toEqual(awayOptions)
    expect((await success<BattleState>(b.socket, 'getState')).players.map(p => p.activePet)).toEqual(
      state.players.map(p => p.activePet),
    )
    await submit(b.socket, remote, 1)
    await expect.poll(async () => (await success<BattleState>(a.socket, 'getState')).currentTurn).toBe(2)
    const after = await success<BattleState>(a.socket, 'getState')
    await expect.poll(() => trace().at(-1)?.stage).toBe('resolution')
    const rows = trace()
    expect(rows.map(r => r.result ?? r.stage)).toEqual([
      'prompt',
      'STALE_ACTION',
      'accepted',
      'retry',
      'accepted',
      'resolution',
    ])
    expect(rows.every(r => r.afterTurn === 1 && r.battleId === rows[0].battleId)).toBe(true)
    expect(rows[2].request).toBe(rows[3].request)
    expect(rows[4]).toMatchObject({
      seat: 'B',
      action: 'switch-skill',
      offered: true,
      projectedRage: expect.any(Number),
    })
    if (reward) {
      expect(rows[2]).toMatchObject({ seat: 'A', action: 'use-skill', offered: true })
      expect(rows[5].outcomes).toContainEqual({ seat: 'A', skill: rows[2].skill, result: 'used' })
    }
    expect(rows[5].events).toContainEqual(expect.objectContaining({ type: 'PET_SWITCH', seat: 'B', to: rows[4].pet }))
    for (const privateValue of [a.session.seatId, b.session.seatId, skill.id, lead.id, 'outdated'])
      expect(JSON.stringify(rows)).not.toContain(privateValue)
    expect(after.players.map(p => p.activePet)).toEqual([
      home.type === 'switch-pet' ? home.pet : lead.id,
      remote.type === 'switch-skill' && remote.pet,
    ])
  },
  30_000,
)

it.each(['singles', 'doubles'] as const)(
  'negotiates %s and accepts all required inputs in one server decision window',
  async format => {
    const {
      app,
      url,
      users: [a, b],
    } = await setup()
    const runtimeId = app.environments.descriptor().id
    const rules = { schemaVersion: 2 as const, mechanics: { format } }
    app.environments.setPublication([{ runtimeId, enabled: true, public: true, matchmaking: true, rules }], runtimeId)
    const doubles = format === 'doubles'
    const endpoint = url + '/api/v1/environments'
    const headers = { Accept: 'application/vnd.arcadia.summary+json' }
    const legacy = await (await fetch(endpoint)).json()
    const summaries = await (await fetch(endpoint, { headers })).json()
    const updated = await (await fetch(endpoint + '?doubles=1', { headers })).json()
    expect(updated.environments[0].rules.mechanics.format).toBe(format)
    for (const { environments } of [legacy, summaries]) {
      if (doubles) expect(environments).toEqual([])
      else expect(environments[0].rules.mechanics).not.toHaveProperty('format')
    }
    // A singles client knows only the original catalog and readiness payload.
    const [entry] = doubles ? updated.environments : legacy.environments
    const acceptance = {
      environmentId: entry.id,
      protocolVersion: entry.protocolVersion,
      gameplayRevision: entry.gameplayRevision,
      resourceRevision: entry.resourceRevision,
      resourcesReady: true,
    }
    const environment = doubles ? { ...acceptance, doubles: true } : acceptance
    const { roomCode } = await success<{ roomCode: string }>(a.socket, 'createPrivateRoom', {
      environmentId: entry.id,
      config: { timerConfig: { enabled: false } },
    })
    await success(b.socket, 'joinPrivateRoom', { roomCode })
    const room = await success<PrivateRoomInfo>(b.socket, 'getCurrentPrivateRoom')
    expect(room.environment?.rules).toEqual(entry.rules)
    if (doubles) {
      expect(await ack(b.socket, 'togglePrivateRoomReady', { team: legalTeam, environment: acceptance })).toMatchObject(
        { code: 'CLIENT_PROTOCOL_MISMATCH' },
      )
      expect(await ack(b.socket, 'togglePrivateRoomReady', { team: legalTeam.slice(0, 1), environment })).toMatchObject(
        { code: 'ENVIRONMENT_TEAM_REJECTED' },
      )
    }
    await success(b.socket, 'togglePrivateRoomReady', { team: legalTeam, environment })
    await success(a.socket, 'startPrivateRoomBattle', { hostTeam: legalTeam, environment })
    await success(a.socket, 'ready')
    await success(b.socket, 'ready')
    const state = await success<BattleState>(a.socket, 'getState')
    for (const [index, { socket }] of [a, b].entries()) {
      const active = state.players[index].activePets
      if (doubles) expect(active).toHaveLength(2)
      else expect(active).toBeUndefined()
      let window: string | undefined
      for (let slot = 0; slot < (doubles ? 2 : 1); slot++) {
        const reply = await ack<PlayerSelection[]>(socket, 'getAvailableSelection')
        if (reply.status !== 'SUCCESS') throw Error(reply.code)
        if (slot === 0) window = reply.window
        expect(window).toBeTruthy()
        expect(reply.window).toBe(window)
        const move = reply.data.find(choice => choice.type === 'use-skill')!
        if (doubles) expect(move.actor).toBe(active![slot].id)
        else expect(move).not.toHaveProperty('actor')
        await success(socket, 'submitPlayerSelection', {
          ...move,
          expectedWindow: window,
          expectedTurn: state.currentTurn,
          requestId: 'action-' + slot,
        })
      }
    }
    await vi.waitFor(async () =>
      expect((await success<BattleState>(a.socket, 'getState')).currentTurn).toBeGreaterThan(state.currentTurn),
    )
  },
  30000,
)
