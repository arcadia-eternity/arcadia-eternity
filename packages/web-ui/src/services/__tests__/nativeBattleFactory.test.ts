// @vitest-environment node
import { browserSandboxStartup } from '@arcadia-eternity/battle/sandbox'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { prepareShippedEnvironment } from '@arcadia-eternity/pack-loader/node'
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { reactive, toRaw } from 'vue'
import { createPinia } from 'pinia'
import { useBattleStore } from '@/stores/battle'
import { buildLocalBattleRecord } from '@/utils/buildLocalBattleRecord'
import { nanoid } from 'nanoid'
import { nativeBuildIdentity } from '@arcadia-eternity/data-pack-base/build'
import { createOfficialContent } from '@arcadia-eternity/data-pack-base/effects'
import { NativePackLoader } from '@arcadia-eternity/pack-loader/native'
import { patch } from 'jsondiffpatch'
import {
  selectionWindow,
  type BattleMessage,
  type BattleState,
  type MarkDurationClock,
  type MarkMessage,
} from '@arcadia-eternity/const'
import { parse } from 'yaml'
import {
  type ContentPrototypeData,
  GameRng,
  AttributeSystem,
  BattleMessageType,
  BattleStatus,
  setGlobalLogger,
  type playerId,
} from '@arcadia-eternity/battle/engine'
import { LocalBattleSystem } from '@arcadia-eternity/battle/host'
import { PlayerSchema, parseWithErrors } from '@arcadia-eternity/schema'
import type { IBattleSystem } from '@arcadia-eternity/interface'
import { InMemoryPeerTransport } from '@/p2p/inMemoryPeerTransport'
import { createP2PHostBattleSystem, P2PPeerBattleSystem } from '@/p2p/p2pBattleSystem'
import {
  createSandboxWebBattleSession,
  type NativeGameDataStoreLike,
  type NativeWebBattleConfig,
  type NativeWebPlayer,
} from '../nativeBattleFactory'
import input from '../../../../battle/test/fixtures/official-switch.input.json'
import { getBattleWorkers } from '../sandboxBattleWorkers'
vi.mock('../sandboxBattleWorkers', async () => {
  const { createNodeBattleWorkerManager } = await import('@arcadia-eternity/battle/sandbox/node')
  const { parseBattleWorkerPolicy } = await import('@/config/battleWorkers')
  const manager = createNodeBattleWorkerManager(parseBattleWorkerPolicy({}), 'browser-sandbox')
  return { getBattleWorkers: () => manager }
})

const coldWorkerTimeout = browserSandboxStartup.initializeMs + 30_000
const root = new URL('../../../../../packs/base/', import.meta.url)
const manifest = JSON.parse(readFileSync(new URL('pack.json', root), 'utf8')) as {
  paths?: { dataDir?: string }
  data: Record<'marks' | 'skills' | 'species', string[]>
}
const dataRoot = new URL(`${manifest.paths?.dataDir ?? 'data'}/`, root)
const read = (kind: keyof typeof manifest.data) =>
  manifest.data[kind].flatMap(
    file => parse(readFileSync(new URL(file, dataRoot), 'utf8'), { merge: true }) as { id: string }[],
  )
const dictionary = (rows: { id: string }[]) => ({
  allIds: rows.map(row => row.id),
  byId: Object.fromEntries(rows.map(row => [row.id, row])),
})
// Parse the shipped YAML once. Each test still owns all mutable game records.
const source = { marks: read('marks'), skills: read('skills'), species: read('species') }
function fixture() {
  const records = structuredClone(source)
  const data: NativeGameDataStoreLike = reactive({
    marks: dictionary(records.marks),
    skills: dictionary(records.skills),
    species: dictionary(records.species),
  })
  Object.defineProperty(data, 'effects', {
    get() {
      throw new Error('Legacy effect DSL must not be read')
    },
  })
  const players = input.teams.map((team, index) =>
    parseWithErrors(PlayerSchema, { ...structuredClone(team), id: String(index).repeat(21) }),
  )
  return { data, players }
}
/** Shared local/P2P construction. Metadata comes from the current store; effects come from compiled TS. */
async function createNativeWebBattleSystem(
  first: NativeWebPlayer,
  second: NativeWebPlayer,
  dataStore: NativeGameDataStoreLike,
  config: NativeWebBattleConfig = {},
): Promise<LocalBattleSystem> {
  if (config.environment) throw Error('Custom environments require the sandbox battle factory')
  return (await createNativeWebBattleSession(first, second, dataStore, config)).system
}

/** Load once so local battle rules and display describe the same fixed content. */
async function createNativeWebBattleSession(
  first: NativeWebPlayer,
  second: NativeWebPlayer,
  dataStore: NativeGameDataStoreLike,
  config: NativeWebBattleConfig = {},
): Promise<{ system: LocalBattleSystem; data: ContentPrototypeData }> {
  if (config.environment) throw Error('Custom environments require the sandbox battle factory')
  const copy = <T>(value: T): T => JSON.parse(JSON.stringify(toRaw(value))) as T
  const teams = [first, second].map(player => ({
    ...copy(player),
    id: player.id ?? nanoid(),
    team: player.team.map(pet => ({ ...copy(pet), id: nanoid() })),
  }))
  if (teams[0].id === teams[1].id) throw new Error('Battle players must have distinct identities')
  const options = structuredClone(toRaw(config))
  if (options.rngSeed !== undefined) new GameRng(options.rngSeed)
  const records = (kind: keyof NativeGameDataStoreLike) =>
      dataStore[kind].allIds.map(id => copy(dataStore[kind].byId[id])),
    loader = new NativePackLoader(nativeBuildIdentity, createOfficialContent, {
      templates: [],
    }),
    metadata = { ...environment.data, marks: records('marks'), skills: records('skills'), species: records('species') },
    loaded = await loader.fromMetadata(metadata),
    aiSlots = new Set(options.ai?.enabled ? (options.ai.players ?? ['playerB']) : []),
    [a, b] = loaded.content.parsePlayers(teams, {
      aiPlayerIds: teams
        .filter((_, index) => aiSlots.has(index === 0 ? 'playerA' : 'playerB'))
        .map(player => player.id),
    }),
    battle = loaded.content.createBattle(a, b, {
      rngSeed: options.rngSeed,
      allowFaintSwitch: options.allowFaintSwitch,
      showHidden: options.showHidden,
      timerConfig: options.timerConfig,
    })
  try {
    return {
      system: new LocalBattleSystem(battle, loaded.content, { teamSelection: options.teamSelection }),
      data: metadata,
    }
  } catch (error) {
    await battle.cleanup()
    throw error
  }
}
const systems: LocalBattleSystem[] = []
const peers: IBattleSystem[] = []
let baseline = 0
let environment: Awaited<ReturnType<typeof prepareShippedEnvironment>>['sandbox']
beforeAll(async () => {
  setGlobalLogger({ debug() {}, info() {}, warn() {}, error() {} })
  const prepared = await prepareShippedEnvironment(fileURLToPath(root))
  environment = prepared.sandbox
  await prepared.dispose()
}, 60_000)
afterAll(() => getBattleWorkers().dispose())
beforeEach(() => {
  baseline = AttributeSystem.getGlobalMemoryStats().totalInstances
})
afterEach(async () => {
  for (const peer of peers.splice(0)) await peer.cleanup()
  for (const system of systems.splice(0)) await system.cleanup()
  expect(AttributeSystem.getGlobalMemoryStats().totalInstances).toBe(baseline)
  if (vi.isFakeTimers()) {
    expect(vi.getTimerCount()).toBe(0)
    vi.useRealTimers()
  }
})
function prompt(system: LocalBattleSystem) {
  return new Promise<void>(resolve => {
    const off = system.BattleEvent(message => {
      if (message.type === BattleMessageType.TurnAction) {
        off()
        resolve()
      }
    })
  })
}
it('forwards cancellation separately from cloned battle options to the Worker queue', async () => {
  const controller = new AbortController()
  const create = vi.spyOn(getBattleWorkers(), 'create').mockImplementationOnce(
    (_input, signal) =>
      new Promise((_resolve, reject) => {
        signal!.addEventListener('abort', () => reject(new Error('Battle launch cancelled')), { once: true })
      }),
  )
  try {
    const f = fixture()
    const starting = createSandboxWebBattleSession(
      f.players[0],
      f.players[1],
      f.data,
      {
        environment: { revision: 'queued', data: { marks: [], skills: [], species: [] }, modules: [] },
      },
      controller.signal,
    )
    const rejected = expect(starting).rejects.toThrow('Battle launch cancelled')
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ environment: expect.objectContaining({ revision: 'queued' }) }),
      controller.signal,
    )
    controller.abort()
    await rejected
  } finally {
    create.mockRestore()
  }
})

it(
  'maps opening pet references into the Worker without modifying the team or configuration',
  async () => {
    const { players, data } = fixture()
    const reserve = players[0].team[1]
    const id = nanoid()
    reserve.id = id
    const opening = {
      players: { [players[0].id]: { activePet: id } },
      pets: { [id]: { hp: 17 } },
    }
    const { system } = await createSandboxWebBattleSession(players[0], players[1], data, {
      environment,
      opening,
      rngSeed: 201,
      timerConfig: { enabled: false },
    })
    peers.push(system)
    await system.ready()
    const player = (await system.getState(undefined, true)).players[0]
    expect(player.activePet).toBe(player.team![1].id)
    expect(player.activePet).not.toBe(id)
    expect(player.team![1].currentHp).toBe(17)
    expect(opening.players[players[0].id].activePet).toBe(id)
    expect(reserve.id).toBe(id)
    players[0].team[0].id = id
    await expect(createSandboxWebBattleSession(players[0], players[1], data, { opening, environment })).rejects.toThrow(
      /ambiguous opening pet/,
    )
  },
  coldWorkerTimeout,
)

it('keeps startup events covered by a snapshot and saves a finished Worker battle for replay', async () => {
  const { players, data } = fixture()
  const { system } = await createSandboxWebBattleSession(players[0], players[1], data, {
    environment,
    rngSeed: 201,
    ai: { enabled: true },
    timerConfig: { enabled: false },
  })
  peers.push(system)
  const store = useBattleStore(createPinia())
  const player = players[0].id as playerId
  await store.initBattle(system, player, 'local')
  await store.ready()
  // The P2P host installs this snapshot before the page starts consuming events.
  store.installBattleSnapshot(await system.getState(player, false))
  const sub = store._messageSubject.subscribe(message => void store.applyStateDelta(message))
  const detach = store.attachBattlePage()
  try {
    const move = (await system.getAvailableSelection(player)).find(action => action.type === 'use-skill')!
    await system.submitAction(move)
    await vi.waitFor(() => expect(store.log.filter(msg => msg.type === BattleMessageType.TurnAction)).toHaveLength(2), {
      timeout: 5000,
    })
    await system.submitAction({ type: 'surrender', player })
    await vi.waitFor(() => expect(store.isBattleEnd).toBe(true))
    const record = buildLocalBattleRecord(store.log, store.battleState, 'local', player)
    expect(record).toMatchObject({ winner_id: players[1].id, end_reason: 'surrender' })
    store.initReplayMode(record!.battle_messages, record!.final_state as BattleState, record!.player_a_id)
    expect(store.replaySnapshots[0]).toMatchObject({ type: 'turnStart', turnNumber: 1 })
    expect(store.history.query(BattleMessageType.BattleEnd).exists()).toBe(false)
    store.setReplaySnapshot(store.replaySnapshots.length - 1)
    expect(store.history.query(BattleMessageType.BattleEnd).all()[0].data.winner).toBe(players[1].id)
    expect(store.replaySnapshots.at(-1)?.state).toEqual(record!.final_state)
  } finally {
    detach?.()
    sub.unsubscribe()
  }
}, 60_000)

it('rejects a sandbox checkpoint after captured metadata changes', async () => {
  const f = fixture(),
    first = await createSandboxWebBattleSession(f.players[0], f.players[1], f.data, { environment })
  peers.push(first.system)
  const saved = await first.system.createRuntimeSnapshot()
  await first.system.cleanup()
  const edited = structuredClone(environment)
  const skill = edited.data.skills[0] as { power: number }
  skill.power = (skill.power ?? 0) + 1
  const second = await createSandboxWebBattleSession(f.players[0], f.players[1], f.data, {
    environment: { ...edited, revision: edited.revision + '/changed-rules' },
  })
  peers.push(second.system)
  const current = await second.system.createRuntimeSnapshot()
  expect(JSON.parse(current.payload).battle.catalog).not.toBe(JSON.parse(saved.payload).battle.catalog)
  await expect(second.system.restoreRuntimeSnapshot(saved)).rejects.toThrow(/revision|content|identity/i)
  // This assertion starts two independent Workers sequentially; each startup has
  // its own production 20-second deadline before snapshot/restore calls begin.
}, 60_000)

it.each([
  { kind: 'petAction', bind: 'owner' },
  { kind: 'globalRound', start: 'nextRound' },
] satisfies MarkDurationClock[])(
  'constructs independent native local/P2P teams and preserves clock %j',
  async durationClock => {
    const f = fixture()
    const clockMark = 'mark_local_clock'
    f.data.marks.allIds.push(clockMark)
    f.data.marks.byId[clockMark] = { id: clockMark, config: { duration: 2, persistent: false, durationClock } }
    f.players[0].team[0].ability = clockMark
    f.players[1].team[0].id = f.players[0].team[0].id
    Object.assign(f.players[0].team[0], { weight: 0, height: 0, maxHp: 4321 })
    const captured = JSON.stringify(f.players)
    const system = await createNativeWebBattleSystem(f.players[0], f.players[1], f.data)
    systems.push(system)
    expect(system).toBeInstanceOf(LocalBattleSystem)
    const state = await system.getState(undefined, true),
      pets = state.players.flatMap(player => player.team ?? [])
    expect(state.status).toBe(BattleStatus.Unstarted)
    expect(state.players[0].team?.[0].maxHp).toBe(4321)
    expect(state.players[0].team?.[0].marks).toContainEqual(
      expect.objectContaining({
        baseId: clockMark,
        duration: 2,
        durationClock,
        config: expect.objectContaining({ durationClock }),
      }),
    )
    const frame = JSON.parse((await system.createRuntimeSnapshot()).payload).battle
    expect(
      frame.nodes.find(
        (node: { kind: string; fields: { maxHp?: number } }) => node.kind === 'Pet' && node.fields.maxHp === 4321,
      )?.fields,
    ).toMatchObject({ weight: 0, height: 0, maxHp: 4321 })
    expect(new Set(pets.map(pet => pet.id)).size).toBe(4)
    expect(pets.every(pet => !f.players.some(player => player.team.some(draft => draft.id === pet.id)))).toBe(true)
    expect(JSON.stringify(f.players)).toBe(captured)
    expect(f.players[0].team[0].id).toBe(f.players[1].team[0].id)
  },
)

it.each(['petAction', 'playerAction'] as const)(
  'spends a live %s window while waiting and respects the bench',
  async kind => {
    const f = fixture()
    const clockMark = 'mark_local_wait_clock'
    const waitingSkill = 'skill_local_wait_clock'
    const durationClock = { kind, bind: 'owner' } as const
    f.data.marks.allIds.push(clockMark)
    f.data.marks.byId[clockMark] = {
      id: clockMark,
      config: { duration: 4, persistent: false, keepOnSwitchOut: true, durationClock },
    }
    f.data.skills.allIds.push(waitingSkill)
    f.data.skills.byId[waitingSkill] = {
      id: waitingSkill,
      element: 'Normal',
      category: 'Status',
      power: 0,
      rage: 1000,
      accuracy: 100,
    }
    for (const pet of f.players.flatMap(player => player.team)) pet.skills = [waitingSkill]
    f.players[0].team[0].ability = clockMark
    const system = await createNativeWebBattleSystem(f.players[0], f.players[1], f.data, {
      timerConfig: { enabled: false },
    })
    systems.push(system)
    await system.ready()
    const remaining = async () =>
      (await system.getState(undefined, true)).players[0].team?.[0].marks.find(mark => mark.baseId === clockMark)
        ?.duration
    expect(await remaining()).toBe(4)
    let turnEnded = 0
    const unsubscribe = system.BattleEvent(message => {
      if (message.type === BattleMessageType.TurnEnd) turnEnded = message.data.turn
    })
    const playTurn = async (turn: number, switchHolder = false) => {
      for (const [index, player] of f.players.entries()) {
        const actionType = switchHolder && index === 0 ? 'switch-pet' : 'do-nothing'
        const selection = (await system.getAvailableSelection(player.id as playerId)).find(
          action => action.type === actionType,
        )
        expect(selection).toBeDefined()
        await system.submitAction(selection!)
      }
      await vi.waitFor(() => expect(turnEnded).toBe(turn))
    }
    try {
      await playTurn(1)
      expect(await remaining()).toBe(3)
      await playTurn(2, true)
      const { activePet, team } = (await system.getState(undefined, true)).players[0]
      expect(activePet).toBe(team?.[1].id)
      const benched = await remaining()
      expect(benched).toBeDefined()
      await playTurn(3)
      expect(await remaining()).toBe(benched! - (kind === 'playerAction' ? 1 : 0))
    } finally {
      unsubscribe()
    }
  },
)

async function connectBattlePeers(transports: InMemoryPeerTransport[], players: { id: string }[]) {
  transports[0].pairWith(transports[1])
  transports[1].pairWith(transports[0])
  await transports[0].connect({ role: 'host', remotePeerId: players[1].id })
  await transports[1].connect({ role: 'peer', remotePeerId: players[0].id })
  return (transport: InMemoryPeerTransport) => ({
    transport,
    connect: async () => {},
    close: async () => {},
    handleSignal: async () => {},
    sendMessage: async (type: string, payload: unknown) => transport.send({ type, payload }),
  })
}

async function verifyDeferredPeerHit(durationClock?: MarkDurationClock) {
  const f = fixture(),
    transports = [new InMemoryPeerTransport(), new InMemoryPeerTransport()]
  for (const player of f.players)
    for (const pet of player.team) {
      pet.maxHp = 10_000
      pet.skills = ['skill_paida']
    }
  // This package is evaluated by the same QuickJS worker as ordinary environment effects.
  const delayedSkill = 'skill_p2p_future_sight'
  const delayedMark = 'mark_p2p_future_sight'
  const waitingSkill = 'skill_p2p_wait_for_future_sight'
  f.players[0].team[0].skills = [delayedSkill]
  if (durationClock) f.players[0].team[1].skills = [waitingSkill]
  const deferredEnvironment: typeof environment = {
    ...environment,
    revision: environment.revision + '/deferred-p2p',
    data: {
      ...environment.data,
      marks: [
        ...environment.data.marks,
        { id: delayedMark, config: { duration: 3, ...(durationClock ? { durationClock } : {}) } },
      ],
      skills: [
        ...environment.data.skills,
        { id: waitingSkill, element: 'Normal', category: 'Status', power: 0, rage: 1000, accuracy: 100 },
        {
          id: delayedSkill,
          element: 'Normal',
          category: 'Special',
          power: 60,
          rage: 0,
          accuracy: 100,
          sureHit: true,
          effect: ['p2p_defer'],
        },
      ],
    },
    modules: [
      ...environment.modules,
      {
        role: 'catalog',
        namespace: '',
        artifact: {
          format: 'arcadia.effect-module',
          version: 1,
          sdkApi: 6,
          packageId: 'p2p-test',
          source: `export function createCatalog(marks) {
            const effect = sdk.compileEffect({
              id: 'p2p_defer', triggers: [sdk.EffectTrigger.BeforeHit], priority: 0,
              when: sdk.conditions.selfUsesSkill,
              apply: sdk.contexts.skillUse.apply(sdk.ops.deferSkillDamage(marks.get('${delayedMark}'), {${durationClock ? 'afterActions' : 'afterTurns'}: 2})),
            });
            return {effects: new Map([[effect.id, effect]]), parameters: new Map()};
          }`,
        },
      },
    ],
  }
  const bridge = await connectBattlePeers(transports, f.players),
    a = f.players[0].id as playerId,
    b = f.players[1].id as playerId,
    host = await createP2PHostBattleSystem({
      localPlayerId: a,
      remotePlayerId: b,
      localPlayerName: 'A',
      remotePlayerName: 'B',
      localTeam: f.players[0].team,
      remoteTeam: f.players[1].team,
      dataStore: f.data,
      bridge: bridge(transports[0]),
      transport: transports[0],
      battleConfig: { rngSeed: 201, timerConfig: { enabled: false }, environment: deferredEnvironment },
    }),
    peer = new P2PPeerBattleSystem(b, bridge(transports[1]), transports[1])
  peers.push(peer, host)
  // The existing battle store consumes deltas into the peer's initialized view.
  const holder = (state: BattleState | undefined) => state?.marks.find(mark => mark.baseId === delayedMark)
  const deltaMarks: MarkMessage[] = []
  let view: BattleState | undefined,
    applied = -1
  peer.onSnapshot(({ battleState, selectionsOnly }) => {
    if (selectionsOnly) return
    view = structuredClone(battleState)
    applied = Math.max(applied, battleState.sequenceId ?? -1)
  })
  peer.BattleEvent(message => {
    if (view && (message.sequenceId ?? Infinity) > applied) {
      if (message.stateDelta) {
        patch(view, message.stateDelta)
        if (message.type === BattleMessageType.MarkApply || message.type === BattleMessageType.MarkUpdate) {
          const mark = holder(view)
          if (mark && mark.id === message.data.mark.id) deltaMarks.push(structuredClone(mark))
        }
      }
      applied = message.sequenceId ?? applied
    }
  })
  const initialized = new Promise<void>(resolve => {
    const off = peer.onSnapshot(({ availableSelections }) => {
      if (view?.status === BattleStatus.OnBattle && availableSelections.some(action => action.type === 'use-skill')) {
        off()
        resolve()
      }
    })
  })
  await host.ready()
  await peer.ready()
  await initialized
  const localHits: BattleMessage[] = []
  const remoteHits: BattleMessage[] = []
  const remoteMarks: BattleMessage[] = []
  host.BattleEvent(message => {
    if (message.type === BattleMessageType.Damage) localHits.push(message)
  })
  peer.BattleEvent(message => {
    if (message.type === BattleMessageType.Damage) remoteHits.push(message)
    if (message.type === BattleMessageType.MarkUpdate && message.data.mark.baseId === delayedMark)
      remoteMarks.push(message)
  })
  let castSkillId: string | undefined
  let targetPetId: string | undefined
  for (const turn of [1, 2, 3]) {
    const actionType = turn === 2 ? 'switch-pet' : 'use-skill'
    const localActionType = durationClock && turn === 3 ? 'do-nothing' : actionType
    const nextTurn = new Promise<void>(resolve => {
      const off = peer.onSnapshot(({ availableSelections }) => {
        if (view?.currentTurn === turn && availableSelections.some(action => action.type === 'use-skill')) {
          off()
          resolve()
        }
      })
    })
    const localAction = (await host.getAvailableSelection(a)).find(action => action.type === localActionType)!
    expect(localAction).toBeDefined()
    const remoteAction = (await peer.getAvailableSelection()).find(action => action.type === actionType)!
    if (turn === 1 && localAction.type === 'use-skill') castSkillId = localAction.skill
    if (turn === 2 && remoteAction.type === 'switch-pet') targetPetId = remoteAction.pet
    await host.submitAction(localAction)
    await peer.submitAction(remoteAction)
    await nextTurn
    const localMark = holder(await host.getState(b, true))
    expect(holder(view)).toEqual(localMark)
    const resynced = new Promise<void>(resolve => {
      const off = peer.onSnapshot(({ selectionsOnly }) => {
        if (!selectionsOnly) {
          off()
          resolve()
        }
      })
    })
    await peer.requestViewSync()
    await resynced
    expect(holder(await peer.getState())).toEqual(localMark)
    if (turn < 3) {
      expect(localMark?.duration).toBe(3 - turn)
      expect(localMark?.durationClock).toEqual(durationClock)
    } else expect(localMark).toBeUndefined()
    const delayedHits = remoteHits.filter(m => m.type === BattleMessageType.Damage && m.data.source === castSkillId)
    expect(delayedHits).toHaveLength(turn === 3 ? 1 : 0)
    if (turn === 3) {
      expect(delayedHits[0].data).toMatchObject({ target: targetPetId, damageType: 'Special' })
      expect(delayedHits[0].data).not.toHaveProperty('result')
    }
  }
  expect(remoteMarks).toContainEqual(
    expect.objectContaining({
      data: expect.objectContaining({ mark: expect.objectContaining({ baseId: delayedMark, duration: 1 }) }),
    }),
  )
  if (durationClock) {
    expect(deltaMarks).toContainEqual(expect.objectContaining({ duration: 2, durationClock }))
    expect(deltaMarks).toContainEqual(expect.objectContaining({ duration: 1, durationClock }))
    expect(remoteMarks).toContainEqual(
      expect.objectContaining({
        data: expect.objectContaining({ mark: expect.objectContaining({ durationClock }) }),
      }),
    )
  }
  expect(remoteHits.map(m => [m.sequenceId, m.data])).toEqual(localHits.map(m => [m.sequenceId, m.data]))
  const local = (await host.getState(b, true)).players.find(player => player.id === b)!,
    remote = (await peer.getState()).players.find(player => player.id === b)!
  expect(remote.rage).toBe(local.rage)
  expect(remote.team?.map(pet => ({ id: pet.id, hp: pet.currentHp }))).toEqual(
    local.team?.map(pet => ({ id: pet.id, hp: pet.currentHp })),
  )
}

it.each([undefined, { kind: 'petAction', bind: 'source' }, { kind: 'playerAction', bind: 'source' }] satisfies (
  MarkDurationClock | undefined
)[])(
  'relays a mark-held skill hit through the sandbox P2P host after both players switch (%j)',
  verifyDeferredPeerHit,
  90_000,
)

it('uses current edited metadata and captures it with team/config inputs before asynchronous creation', async () => {
  const f = fixture(),
    skill = f.data.skills.byId.skill_paida as { power: number },
    config = reactive({ rngSeed: 201, timerConfig: { enabled: false } })
  skill.power = 17
  const pending = createNativeWebBattleSystem(f.players[0], f.players[1], f.data, config)
  skill.power = 999
  f.players[1].team[0].level = 101
  config.rngSeed = 999
  const system = await pending
  systems.push(system)
  const state = await system.getState(undefined, true)
  expect(state.players[1].team?.[0].level).toBe(50)
  expect(state.players[1].team?.[0].skills?.find(skill => skill.baseId === 'skill_paida')?.power).toBe(17)
})

it('creates the built-in AI and keeps its decision timer paused', async () => {
  vi.useFakeTimers()
  const f = fixture(),
    system = await createNativeWebBattleSystem(f.players[0], f.players[1], f.data, {
      rngSeed: 201,
      ai: { enabled: true },
      timerConfig: { enabled: true, turnTimeLimit: 30, totalTimeLimit: 100 },
    })
  systems.push(system)
  await system.ready()
  expect(await system.getPlayerTimerState(f.players[0].id as playerId)).toMatchObject({ state: 'running' })
  expect(await system.getPlayerTimerState(f.players[1].id as playerId)).toMatchObject({ state: 'paused' })
  const frame = JSON.parse((await system.createRuntimeSnapshot()).payload).battle
  expect(frame.nodes[frame.nodes[frame.root.ref].fields.playerB.ref]).toMatchObject({
    kind: 'Player',
    fields: { controller: 'default' },
  })
})

it('starts optional team selection and restores the selected native roster without repeating it', async () => {
  const f = fixture(),
    config = {
      rngSeed: 201,
      ai: { enabled: true },
      teamSelection: { enabled: true, config: { maxTeamSize: 1 } },
      timerConfig: { enabled: false },
    }
  const system = await createNativeWebBattleSystem(f.players[0], f.players[1], f.data, config)
  systems.push(system)
  await system.ready()
  const selection = (await system.getAvailableSelection(f.players[0].id as playerId)).find(
    action => action.type === 'team-selection',
  )!
  const ready = prompt(system)
  await system.submitAction(selection)
  await ready
  const before = await system.getState(undefined, true),
    saved = await system.createRuntimeSnapshot()
  expect(before.players.map(player => player.team?.length)).toEqual([1, 1])
  await system.cleanup()
  const target = await createNativeWebBattleSystem(f.players[0], f.players[1], f.data, config)
  systems.push(target)
  const repeated = vi.fn()
  target.BattleEvent(message => {
    if (message.type === BattleMessageType.TeamSelectionStart) repeated()
  })
  await target.restoreRuntimeSnapshot(saved)
  await target.ready()
  expect(await target.getState(undefined, true)).toEqual(before)
  expect(repeated).not.toHaveBeenCalled()
})

for (const invalid of ['schema', 'reference', 'same-player', 'team-config', 'rng'] as const)
  it(`rejects invalid creation without leaking native instances: ${invalid}`, async () => {
    const f = fixture()
    if (invalid === 'schema') f.players[1].team[0].level = 101
    if (invalid === 'reference') f.players[1].team[0].skills[0] = 'skill_unknown'
    if (invalid === 'same-player') f.players[1].id = f.players[0].id
    await expect(
      createNativeWebBattleSystem(
        f.players[0],
        f.players[1],
        f.data,
        invalid === 'team-config'
          ? { teamSelection: { enabled: true, config: { minTeamSize: 0 } } }
          : invalid === 'rng'
            ? { rngSeed: NaN }
            : {},
      ),
    ).rejects.toThrow()
  })

it.each(['stay', 'switch', 'paid switch', 'surrender'] as const)(
  'handles a private %s from the P2P peer after a knockout',
  async mode => {
    const f = fixture()
    for (const player of f.players) for (const pet of player.team) pet.skills = ['skill_paida']
    f.players[0].team[0].maxHp = mode === 'switch' ? 300 : 1
    f.players[1].team[0].maxHp = mode === 'switch' ? 1 : 300
    const transports = [new InMemoryPeerTransport(), new InMemoryPeerTransport()]
    const bridge = await connectBattlePeers(transports, f.players)
    const [a, b] = f.players.map(player => player.id as playerId)
    const host = await createP2PHostBattleSystem({
      localPlayerId: a,
      remotePlayerId: b,
      localPlayerName: 'A',
      remotePlayerName: 'B',
      localTeam: f.players[0].team,
      remoteTeam: f.players[1].team,
      dataStore: f.data,
      transport: transports[0],
      bridge: bridge(transports[0]),
      battleConfig: {
        environment,
        simultaneousSwitchSkills: true,
        allowFaintSwitch: mode !== 'paid switch',
        rngSeed: 201,
        timerConfig: { enabled: false },
      },
    })
    const peer = new P2PPeerBattleSystem(b, bridge(transports[1]), transports[1])
    peers.push(peer, host)
    const events: BattleMessage[] = []
    peer.BattleEvent(message => events.push(message))
    await host.ready()
    await peer.ready()
    await vi.waitFor(async () => expect((await peer.getAvailableSelection())[0]?.type).toBe('use-skill'))
    const direct = (await peer.getAvailableSelection()).find(action => action.type === 'use-skill')!
    await peer.submitAction(direct)
    await host.submitAction((await host.getAvailableSelection(a))[0])
    await vi.waitFor(async () => expect((await peer.getAvailableSelection())[0]?.type).toBe('switch-skill'), {
      timeout: 15000,
    })
    const initialLead = (await host.getState(a)).players[0].activePet
    const choices = await peer.getAvailableSelection()
    const remote =
      mode === 'stay' ? direct : mode === 'paid switch' ? choices.find(o => o.type === 'switch-pet')! : choices[0]
    const home = (await host.getAvailableSelection(a)).find(
      option => option.type === 'switch-skill' && option.pet !== initialLead,
    )!
    if (mode === 'stay') {
      // The same skill can be chosen again as a stay, but the previous prompt has expired.
      await expect(peer.submitAction(direct)).rejects.toThrow('Stale battle decision')
      expect(await host.getAvailableSelection(b)).toEqual(choices)
      await peer.submitAction({ ...direct }, selectionWindow(choices[0]))
    } else await peer.submitAction(remote)
    await vi.waitFor(async () => expect(await host.getAvailableSelection(b)).toEqual([]))
    expect(events.filter(message => message.type === BattleMessageType.PetSwitch)).toHaveLength(0)
    if (mode === 'surrender') {
      await peer.submitAction({ type: 'surrender', player: b })
      await vi.waitFor(() =>
        expect(events.filter(message => message.type === BattleMessageType.BattleEnd)).toMatchObject([
          { data: { winner: a, reason: 'surrender' } },
        ]),
      )
      expect((await host.getState(a)).players[0].activePet).toBe(initialLead)
      return
    }
    await host.submitAction(home)
    await vi.waitFor(() =>
      expect(events.filter(message => message.type === BattleMessageType.PetSwitch)).toHaveLength(
        mode === 'stay' ? 1 : 2,
      ),
    )
    const casting = mode === 'paid switch' ? home : remote
    await vi.waitFor(() =>
      expect(
        events
          .slice(events.findIndex(m => m.type === BattleMessageType.PetSwitch))
          .some(
            m =>
              m.type === BattleMessageType.SkillUse &&
              (casting.type === 'switch-skill' || casting.type === 'use-skill') &&
              m.data.skill === casting.skill,
          ),
      ).toBe(true),
    )
  },
  30000,
)

it.each([30, 700])(
  'delivers partial misses and the landed count to a P2P peer with %i HP',
  async maxHp => {
    const { players, data } = fixture()
    players[0].team[0].skills = ['skill_yinbofeidan']
    players[1].team[0].skills = ['skill_qili']
    players[1].team[0].maxHp = maxHp
    const transports = [new InMemoryPeerTransport(), new InMemoryPeerTransport()]
    const bridge = await connectBattlePeers(transports, players)
    const [local, remote] = players.map(player => player.id as playerId)
    const host = await createP2PHostBattleSystem({
      localPlayerId: local,
      remotePlayerId: remote,
      localPlayerName: 'A',
      remotePlayerName: 'B',
      localTeam: players[0].team,
      remoteTeam: players[1].team,
      dataStore: data,
      transport: transports[0],
      bridge: bridge(transports[0]),
      battleConfig: { environment, rngSeed: 'official-mechanics', baseEvasion: 50, timerConfig: { enabled: false } },
    })
    const peer = new P2PPeerBattleSystem(remote, bridge(transports[1]), transports[1])
    peers.push(peer, host)
    const events: BattleMessage[] = []
    peer.BattleEvent(message => events.push(message))
    await host.ready()
    await peer.ready()
    await vi.waitFor(async () => expect((await peer.getAvailableSelection())[0]?.type).toBe('use-skill'))
    await peer.submitAction((await peer.getAvailableSelection())[0])
    await host.submitAction((await host.getAvailableSelection(local))[0])
    await vi.waitFor(() => expect(events.some(message => message.type === BattleMessageType.TurnEnd)).toBe(true))
    const cast = events.find(
      message => message.type === BattleMessageType.SkillUse && message.data.baseSkill === 'skill_yinbofeidan',
    )
    if (cast?.type !== BattleMessageType.SkillUse) throw Error('Missing 音波飞弹')
    const misses = events.filter(
      message => message.type === BattleMessageType.SkillMiss && message.data.skill === cast.data.skill,
    )
    const hits = events.filter(
      message => message.type === BattleMessageType.Damage && message.data.source === cast.data.skill,
    )
    expect(misses.length).toBeGreaterThan(0)
    expect(hits.length).toBeGreaterThan(0)
    expect(misses.length + hits.length).toBe(maxHp === 30 ? 3 : 4)
    expect(events.some(event => event.type === BattleMessageType.PetDefeated)).toBe(maxHp === 30)
    expect(events).toContainEqual(
      expect.objectContaining({
        type: BattleMessageType.SkillUseEnd,
        data: { user: cast.data.user, landedHitCount: hits.length },
      }),
    )
    await vi.waitFor(async () =>
      expect((await peer.getAvailableSelection())[0]?.type).toBe(maxHp === 30 ? 'switch-pet' : 'use-skill'),
    )
  },
  30_000,
)

it('projects base evasion and resolves a single combined 音波飞弹 in the Worker', async () => {
  const { players, data } = fixture()
  players[0].team[0].skills = ['skill_yinbofeidan']
  players[1].team[0].skills = ['skill_qili']
  const { system } = await createSandboxWebBattleSession(players[0], players[1], data, {
    environment,
    rngSeed: 201,
    baseEvasion: 5,
    combineMultihitPower: true,
    timerConfig: { enabled: false },
  })
  peers.push(system)
  const messages: BattleMessage[] = []
  const off = system.BattleEvent(message => messages.push(message))
  try {
    await system.ready()
    const state = await system.getState(undefined, true)
    expect(state.players.flatMap(player => player.team?.map(pet => pet.stats?.evasion) ?? [])).toEqual([5, 5, 5, 5])
    for (const player of players) {
      const actions = await system.getAvailableSelection(player.id as playerId)
      const selection = actions.find(action => action.type === 'use-skill')
      expect(selection).toBeDefined()
      await system.submitAction(selection!)
    }
    await vi.waitFor(() => expect(messages.some(m => m.type === BattleMessageType.TurnEnd)).toBe(true))
    expect(messages.filter(m => m.type === BattleMessageType.Damage)).toHaveLength(1)
    const after = await system.getState(undefined, true)
    expect(after.players[1].team?.[0].marks.find(mark => mark.baseId === 'mark_yinbo')?.stack).toBe(50)
  } finally {
    off()
  }
}, 30_000)

it('sends the second doubles decision to the P2P peer without waiting for a new turn', async () => {
  const f = fixture()
  const transports = [new InMemoryPeerTransport(), new InMemoryPeerTransport()]
  const bridge = await connectBattlePeers(transports, f.players)
  const [a, b] = f.players.map(player => player.id as playerId)
  const host = await createP2PHostBattleSystem({
    localPlayerId: a,
    remotePlayerId: b,
    localPlayerName: 'A',
    remotePlayerName: 'B',
    localTeam: f.players[0].team,
    remoteTeam: f.players[1].team,
    dataStore: f.data,
    transport: transports[0],
    bridge: bridge(transports[0]),
    battleConfig: { environment, format: 'doubles', rngSeed: 201, timerConfig: { enabled: false } },
  })
  const peer = new P2PPeerBattleSystem(b, bridge(transports[1]), transports[1])
  peers.push(peer, host)
  await host.ready()
  await peer.ready()
  const active = (await host.getState(b)).players[1].activePets!
  expect(active).toHaveLength(2)
  const move = async () => (await peer.getAvailableSelection()).find(choice => choice.type === 'use-skill')
  for (const pet of active) {
    await vi.waitFor(async () => expect((await move())?.actor).toBe(pet.id))
    await peer.submitAction((await move())!)
  }
  await vi.waitFor(async () => expect(await peer.getAvailableSelection()).toEqual([]))
  expect(await host.getAvailableSelection(b)).toEqual([])
}, 30000)

it.each(['singles', 'doubles'] as const)(
  'dual-only fusion in the sandbox Worker (%s)',
  async format => {
    const { players, data } = fixture()
    const skill = 'test_merge'
    const result = 'test_joined'
    players[0].team[0].skills = [skill]
    players[0].team[1].skills = ['skill_qili']
    for (const pet of players[1].team) pet.skills = ['skill_qili']
    const custom = {
      ...environment,
      revision: environment.revision + '/fusion',
      modules: [
        ...environment.modules,
        {
          role: 'catalog' as const,
          namespace: '',
          artifact: {
            format: 'arcadia.effect-module' as const,
            version: 1 as const,
            sdkApi: 6 as const,
            packageId: 'test-fusion',
            source: `export function createCatalog() {
          const partner=sdk.targets.selfTeam.where(p=>p.isAlive&&p.base.id==='pet_dilan').first()
          const guard=sdk.compileEffect({
            id:'test_guard',triggers:[sdk.EffectTrigger.OnDetermineSelections, sdk.EffectTrigger.BeforeUseSkillCheck],
            apply:sdk.targets.sourceSkill.apply(sdk.ops.requireFusionPartner(partner)),
          })
          const effect=sdk.compileEffect({
            id:'test_fuse',triggers:[sdk.EffectTrigger.SkillUseEnd],
            when:sdk.conditions.selfUsesSkill,
            apply:sdk.targets.ownerPet.apply(sdk.ops.fuse(partner,(first,second)=>({
              species:'test_joined',skills:['skill_paida'],currentHp:first.level+second.level,marks:['test_split'],
            }))),
          })
          const split=sdk.compileEffect({
            id:'test_separate',triggers:[sdk.EffectTrigger.OnMarkDurationEnd],
            apply:sdk.targets.ownerPet.apply(sdk.ops.separate((joined,first,second)=>({
              first:{hp:first.level},second:{hp:second.level},active:'second',
            }))),
          })
          return {effects:new Map([[effect.id,effect],[guard.id,guard],[split.id,split]]),parameters:new Map()}
        }`,
          },
        },
      ],
      data: {
        ...environment.data,
        marks: [
          ...environment.data.marks,
          {
            id: 'test_split',
            effect: ['test_separate'],
            config: { duration: 1, persistent: false, durationClock: { kind: 'globalRound', start: 'nextRound' } },
          },
        ],
        species: [
          ...environment.data.species,
          {
            id: result,
            battleOnly: true,
            num: 0,
            elements: ['Fire', 'Electric'],
            genderRatio: 'Fusion',
            baseStats: { hp: 100, atk: 100, def: 100, spa: 100, spd: 100, spe: 100 },
            weightRange: [1, 2],
            heightRange: [1, 2],
            ability: [],
            emblem: [],
            learnable_skills: [],
          },
        ],
        skills: [
          ...environment.data.skills,
          {
            id: skill,
            element: 'Normal',
            category: 'Status',
            power: 0,
            rage: 0,
            accuracy: 100,
            sureHit: true,
            effect: ['test_guard', 'test_fuse'],
          },
        ],
      },
    }
    const { system } = await createSandboxWebBattleSession(players[0], players[1], data, {
      format,
      environment: custom,
      dualElements: true,
      rngSeed: 201,
      timerConfig: { enabled: false },
    })
    peers.push(system)
    await system.ready()
    const team = (await system.getState(undefined, true)).players[0].team!
    const commands = format === 'doubles' ? [...players, players[1]] : players
    for (const player of format === 'doubles' ? [players[0], ...commands] : commands) {
      const actions = await system.getAvailableSelection(player.id as playerId)
      const move = actions.find(choice => choice.type === 'use-skill')
      expect(move).toBeDefined()
      await system.submitAction(move!)
    }
    await vi.waitFor(async () => {
      const side = (await system.getState(undefined, true)).players[0]
      expect(side.team).toHaveLength(1)
      if (format === 'doubles') expect(side.activePets).toHaveLength(1)
      expect(side.team![0]).toMatchObject({
        id: side.activePet,
        speciesID: result,
        element: 'Fire',
        elements: ['Fire', 'Electric'],
        fusion: { members: team.map(pet => pet.id) },
        currentHp: team[0].level + team[1].level,
      })
    })
    for (const player of commands) {
      const actions = await system.getAvailableSelection(player.id as playerId)
      await system.submitAction(actions.find(choice => choice.type === 'use-skill')!)
    }
    await vi.waitFor(async () => {
      const side = (await system.getState(undefined, true)).players[0]
      expect(side.team!.map(p => p.id)).toEqual(team.map(p => p.id))
      expect(side.activePet).toBe(team[1].id)
      if (format === 'doubles') expect(side.activePets).toHaveLength(2)
      expect(side.team!.map(p => p.currentHp)).toEqual(team.map(p => p.level))
    })
  },
  // The fusion catalog has a distinct environment and needs a fresh Worker.
  coldWorkerTimeout,
)
