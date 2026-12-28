import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { parseWithErrors, SkillSchema, MarkSchema, SpeciesSchema } from '@arcadia-eternity/schema'
import { createPinia, setActivePinia } from 'pinia'
import type { BattleState } from '@arcadia-eternity/const'
import { useBattleStore } from '@/stores/battle'
import { useGameDataStore } from '@/stores/gameData'
import { getDefaultTeam } from '../defaultTeam'
import { LocalBattleSession } from '../localBattleSession'
import { trainingKitId, trainingOpponent } from '../trainingKit'
import type { createSandboxWebBattleSession } from '../nativeBattleFactory'
import defaultEnvironment from '../../../../../packs/environment-default/package.json'
import trainingEnvironment from '../../../../../packs/environment-training-120/package.json'

type Prepared = Awaited<ReturnType<typeof createSandboxWebBattleSession>>
const emptyData = { marks: [], skills: [], species: [] }
const player = { name: 'test', team: getDefaultTeam().pets }
const fixtureCatalog = {
  marks: player.team.flatMap(pet => [pet.ability, pet.emblem].flatMap(id => (id ? [{ id, tags: [] }] : []))),
  skills: [...new Set(player.team.flatMap(pet => pet.skills))].map(id => {
    const { effect: _effect, ...skill } = parseWithErrors(SkillSchema, { id })
    return skill
  }),
  species: player.team.map(pet =>
    parseWithErrors(SpeciesSchema, {
      id: pet.species,
      learnable_skills: pet.skills.map(skill_id => ({ skill_id, level: 1 })),
      ability: pet.ability ? [pet.ability] : [],
      emblem: pet.emblem ? [pet.emblem] : [],
    }),
  ),
}
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => {
    resolve = done
  })
  return { promise, resolve }
}
function prepared(): Prepared {
  const native = {
    getState: vi.fn(
      async () => ({ status: 'Unstarted', sequenceId: 0, players: [{ id: 'a' }, { id: 'b' }] }) as BattleState,
    ),
    getAvailableSelection: vi.fn(async () => []),
    BattleEvent: vi.fn(() => vi.fn()),
    cleanup: vi.fn(async () => {}),
    submitAction: vi.fn(async () => {}),
    ready: vi.fn(),
    isTimerEnabled: vi.fn(),
    getPlayerTimerState: vi.fn(),
    getAllPlayerTimerStates: vi.fn(),
    getTimerConfig: vi.fn(),
    startAnimation: vi.fn(),
    endAnimation: vi.fn(),
    startReconnectGraceTimer: vi.fn(),
    cancelReconnectGraceTimer: vi.fn(),
    onTimerEvent: vi.fn(),
    offTimerEvent: vi.fn(),
    createRuntimeSnapshot: vi.fn(),
    restoreRuntimeSnapshot: vi.fn(),
  } as unknown as Prepared['system']
  return { system: native, data: emptyData }
}
function destination() {
  const data = useGameDataStore(),
    battle = useBattleStore()
  data.species = data.normalizeData(fixtureCatalog.species)
  data.skills = data.normalizeData(fixtureCatalog.skills.map(skill => parseWithErrors(SkillSchema, skill)))
  data.marks = data.normalizeData(fixtureCatalog.marks.map(mark => parseWithErrors(MarkSchema, mark)))
  data.loaded = true
  return { data, battle, navigate: vi.fn(async () => {}) }
}
const sessions: LocalBattleSession[] = []
function session(factory: typeof createSandboxWebBattleSession = vi.fn(async () => prepared())) {
  const value = new LocalBattleSession(factory)
  sessions.push(value)
  return value
}
beforeEach(() => setActivePinia(createPinia()))
afterEach(async () => {
  for (const value of sessions.splice(0)) await value.dispose().catch(() => {})
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('pins desktop content from configuration through retries and battle cleanup', async () => {
  const content = fixtureCatalog
  const environment = { revision: 'fixed-local', data: emptyData, modules: [] }
  const rules = {
    schemaVersion: 2,
    mechanics: { timer: { enabled: true, turnTimeLimit: 24 }, teamSelection: { enabled: false } },
  }
  const releaseLocalContent = vi.fn(async () => {})
  const prepareLocalContent = vi.fn(async (_id?: string) => ({
    token: 'configuration',
    environmentId: 'training-120',
    environment,
    content,
    rules,
    draftRevision: 'applied-draft',
    gameplayRevision: 'applied-gameplay',
  }))
  vi.stubGlobal('window', { arcadiaDesktop: { prepareLocalContent, releaseLocalContent } })
  const native = prepared(),
    factory = vi.fn<typeof createSandboxWebBattleSession>(async () => native),
    value = session(factory)
  const target = destination(),
    original = target.data.species
  target.data.applyServerEnvironment({ species: [], skills: [], marks: [] }, { environmentId: 'training-120' })
  await expect(value.prepareContent(target.data, 'training-120')).resolves.toMatchObject({
    rules,
    draftRevision: 'applied-draft',
    gameplayRevision: 'applied-gameplay',
  })
  expect(prepareLocalContent).toHaveBeenCalledExactlyOnceWith('training-120')
  expect(target.data.species).not.toBe(original)
  // The library may change after configuration; this session keeps the captured recipe.
  prepareLocalContent.mockResolvedValue({
    token: 'later',
    environmentId: 'training-120',
    environment: { ...environment, revision: 'later' },
    content,
    rules,
    draftRevision: 'other-draft',
    gameplayRevision: 'other-gameplay',
  })
  target.navigate.mockRejectedValueOnce(new Error('route failed'))
  await expect(value.start(player, player, {}, target)).rejects.toThrow('route failed')
  expect(releaseLocalContent).not.toHaveBeenCalled()
  await value.start(player, player, { timerConfig: { enabled: false }, teamSelection: { enabled: true } }, target)
  expect(factory.mock.calls[0]?.[3]?.environment).toEqual(environment)
  expect(factory.mock.calls[1]?.[3]?.environment).toEqual(environment)
  expect(factory.mock.calls[1]?.[3]).toMatchObject({
    timerConfig: { enabled: true, turnTimeLimit: 24 },
    teamSelection: { enabled: false },
  })
  expect(prepareLocalContent).toHaveBeenCalledOnce()
  expect(releaseLocalContent).not.toHaveBeenCalled()
  const pinned = target.data.species
  const running = target.battle.battleInterface
  target.data.applyServerEnvironment(
    { species: [], skills: [], marks: [] },
    { environmentId: 'training-120', environmentVersion: 'different-version' },
  )
  expect(target.data.species).toBe(pinned)
  await target.data.clearServerEnvironment()
  expect(target.data.species).toBe(pinned)
  expect(target.data.environmentId).toBe('training-120')
  expect(target.battle.battleInterface).toBe(running)
  expect(releaseLocalContent).not.toHaveBeenCalled()
  await target.battle.resetBattleWithoutSurrender()
  expect(releaseLocalContent).toHaveBeenCalledExactlyOnceWith('configuration')
  await value.dispose()
  expect(releaseLocalContent).toHaveBeenCalledOnce()
})

it('can retry a failed desktop capture and releases the successful configuration once', async () => {
  const releaseLocalContent = vi.fn(async () => {})
  const prepareLocalContent = vi
    .fn(async () => ({
      token: 'retry',
      environment: { revision: 'retry', data: emptyData, modules: [] },
      content: { species: [], skills: [], marks: [] },
    }))
    .mockRejectedValueOnce(new Error('temporary preparation failure'))
  vi.stubGlobal('window', { arcadiaDesktop: { prepareLocalContent, releaseLocalContent } })
  const value = session(),
    target = destination()
  await expect(value.prepareContent(target.data)).rejects.toThrow('temporary preparation failure')
  await value.prepareContent(target.data)
  await value.dispose()
  expect(prepareLocalContent).toHaveBeenCalledTimes(2)
  expect(releaseLocalContent).toHaveBeenCalledExactlyOnceWith('retry')
})

it('captures player and option inputs, transfers to battle, and releases its runtime exactly once', async () => {
  const native = prepared(),
    factory = vi.fn<typeof createSandboxWebBattleSession>(async () => native)
  const value = session(factory),
    target = destination(),
    original = target.data.species
  const restore = vi.spyOn(target.data, 'useLocalBattleContent')
  const first = { name: 'Player A', team: getDefaultTeam().pets },
    second = { name: 'Player B', team: getDefaultTeam().pets }
  const config = { timerConfig: { enabled: false } }
  target.navigate.mockImplementation(async () => {
    await value.releaseConfiguration()
  })
  const starting = value.start(first, second, config, target)
  first.name = 'later edit'
  config.timerConfig.enabled = true
  await expect(starting).resolves.toBe(true)
  expect(factory.mock.calls[0]?.[0].name).toBe('Player A')
  expect(factory.mock.calls[0]?.[3]?.timerConfig?.enabled).toBe(false)
  expect(value.state).toBe('active')
  expect(native.system.cleanup).not.toHaveBeenCalled()
  expect(restore).not.toHaveBeenCalled()
  const system = target.battle.battleInterface!
  await target.battle.resetBattleWithoutSurrender()
  await system.cleanup()
  await value.dispose()
  expect(value.state).toBe('disposed')
  expect(target.data.species).toBe(original)
  expect(native.system.cleanup).toHaveBeenCalledOnce()
})

it('releases an abandoned configuration and refuses to launch it later', async () => {
  const factory = vi.fn(async () => prepared()),
    value = session(factory)
  await value.releaseConfiguration()
  await expect(value.start(player, player, {}, destination())).rejects.toThrow('重新准备')
  expect(factory).not.toHaveBeenCalled()
})

it('cancels pending creation, cleans its late runtime, and never mounts or navigates', async () => {
  const pending = deferred<Prepared>(),
    native = prepared()
  const factory = vi.fn(() => pending.promise),
    value = session(factory),
    target = destination()
  const mount = vi.spyOn(target.battle, 'initBattle'),
    project = vi.spyOn(target.data, 'useLocalBattleContent')
  const start = value.start(player, player, {}, target)
  await expect(value.start(player, player, {}, target)).rejects.toThrow('重复启动')
  await vi.waitFor(() => expect(factory).toHaveBeenCalledOnce())
  const closing = value.releaseConfiguration()
  pending.resolve(native)
  await closing
  await expect(start).resolves.toBe(false)
  expect(native.system.cleanup).toHaveBeenCalledOnce()
  expect(mount).not.toHaveBeenCalled()
  expect(project).not.toHaveBeenCalled()
  expect(target.navigate).not.toHaveBeenCalled()
})

it('cleans a failed launch and allows retry with the same configuration', async () => {
  const bad = prepared(),
    good = prepared()
  vi.mocked(bad.system.getState).mockRejectedValueOnce(new Error('bad initial state'))
  const factory = vi.fn<typeof createSandboxWebBattleSession>(async () => good).mockResolvedValueOnce(bad)
  const value = session(factory),
    target = destination(),
    original = target.data.species
  await expect(value.start(player, player, {}, target)).rejects.toThrow('bad initial state')
  expect(value.state).toBe('configuring')
  expect(target.data.species).toBe(original)
  expect(bad.system.cleanup).toHaveBeenCalledOnce()
  await expect(value.start(player, player, {}, target)).resolves.toBe(true)
  expect(factory.mock.calls[0]?.[3]).toEqual(factory.mock.calls[1]?.[3])
  expect(factory.mock.calls[0]?.[4]).not.toBe(factory.mock.calls[1]?.[4])
})

it('aborts queued creation immediately and releases its desktop content lease', async () => {
  const releaseLocalContent = vi.fn(async () => {})
  vi.stubGlobal('window', {
    arcadiaDesktop: {
      prepareLocalContent: vi.fn(async () => ({
        token: 'queued',
        environment: { revision: 'queued', data: emptyData, modules: [] },
        content: fixtureCatalog,
      })),
      releaseLocalContent,
    },
  })
  const factory = vi.fn<typeof createSandboxWebBattleSession>(
    (_first, _second, _data, _config, signal) =>
      new Promise((_resolve, reject) => {
        signal!.addEventListener('abort', () => reject(new Error('Battle launch cancelled')), { once: true })
      }),
  )
  const value = session(factory),
    target = destination()
  const mount = vi.spyOn(target.battle, 'initBattle')
  const starting = value.start(player, player, {}, target)
  await vi.waitFor(() => expect(factory).toHaveBeenCalledOnce())
  expect(factory.mock.calls[0]?.[4]?.aborted).toBe(false)
  await value.dispose()
  await expect(starting).resolves.toBe(false)
  expect(factory.mock.calls[0]?.[4]?.aborted).toBe(true)
  expect(mount).not.toHaveBeenCalled()
  expect(target.navigate).not.toHaveBeenCalled()
  expect(releaseLocalContent).toHaveBeenCalledExactlyOnceWith('queued')
})

it('does not enqueue a launch after its pending desktop content capture is cancelled', async () => {
  const capture = deferred<{
    token: string
    environment: { revision: string; data: typeof emptyData; modules: [] }
    content: typeof emptyData
  }>()
  const releaseLocalContent = vi.fn(async () => {})
  vi.stubGlobal('window', {
    arcadiaDesktop: {
      prepareLocalContent: vi.fn(() => capture.promise),
      releaseLocalContent,
    },
  })
  const factory = vi.fn(async () => prepared()),
    value = session(factory),
    target = destination()
  const starting = value.start(player, player, {}, target)
  const closing = value.dispose()
  capture.resolve({
    token: 'late-capture',
    environment: { revision: 'late', data: emptyData, modules: [] },
    content: emptyData,
  })
  await closing
  await expect(starting).resolves.toBe(false)
  expect(factory).not.toHaveBeenCalled()
  expect(releaseLocalContent).toHaveBeenCalledExactlyOnceWith('late-capture')
})

it('cancels a failed route transfer after configuration unmount without leaving a bound battle', async () => {
  const native = prepared(),
    value = session(vi.fn(async () => native)),
    target = destination()
  const original = target.data.species
  target.navigate.mockImplementation(async () => {
    await value.releaseConfiguration()
    throw new Error('navigation failed')
  })
  await expect(value.start(player, player, {}, target)).rejects.toThrow('navigation failed')
  expect(value.state).toBe('disposed')
  expect(target.battle.battleInterface).toBeNull()
  expect(target.data.species).toBe(original)
  expect(native.system.cleanup).toHaveBeenCalledOnce()
})

it('a cancelled initial-state read cannot mount over a newer session', async () => {
  const pending = deferred<BattleState>(),
    old = prepared(),
    fresh = prepared()
  vi.mocked(old.system.getState).mockReturnValue(pending.promise)
  const first = session(vi.fn(async () => old)),
    second = session(vi.fn(async () => fresh))
  const target = destination(),
    start = first.start(player, player, {}, target)
  await vi.waitFor(() => expect(old.system.getState).toHaveBeenCalled())
  await first.dispose()
  await second.start(player, player, {}, target)
  const active = target.battle.battleInterface
  pending.resolve({ status: 'Unstarted', players: [{ id: 'old' }] } as BattleState)
  await expect(start).resolves.toBe(false)
  expect(target.battle.battleInterface).toBe(active)
  expect(target.navigate).toHaveBeenCalledOnce()
  expect(old.system.cleanup).toHaveBeenCalledOnce()
})

it('detaches the store even when native cleanup fails', async () => {
  const native = prepared(),
    value = session(vi.fn(async () => native)),
    target = destination()
  const original = target.data.species
  await value.start(player, player, {}, target)
  vi.mocked(native.system.cleanup).mockRejectedValueOnce(new Error('cleanup failed'))
  await expect(value.dispose()).rejects.toThrow('cleanup failed')
  expect(value.state).toBe('disposed')
  expect(target.data.species).toBe(original)
  expect(target.battle.battleInterface).toBeNull()
  expect(native.system.cleanup).toHaveBeenCalledOnce()
})

it('checks the captured environment rules before creating a local battle', async () => {
  const release = vi.fn(async () => {})
  vi.stubGlobal('arcadiaDesktop', {
    prepareLocalContent: vi.fn(async () => ({
      token: 'rules',
      content: emptyData,
      resources: [],
      rules: { schemaVersion: 1, deny: { species: [player.team[0].species] } },
    })),
    releaseLocalContent: release,
  })
  const create = vi.fn(async () => prepared())
  const value = session(create)
  await expect(value.start(player, player, {}, destination())).rejects.toMatchObject({
    message: `玩家1队伍：${player.team[0].species}：deny.species 禁止使用 ${player.team[0].species}`,
    cause: { code: 'ENVIRONMENT_TEAM_REJECTED' },
  })
  expect(create).not.toHaveBeenCalled()
  await value.dispose()
  expect(release).toHaveBeenCalledOnce()
})

it.each([
  { rules: defaultEnvironment.arcadiaEnvironment.rules, issue: undefined },
  { rules: trainingEnvironment.arcadiaEnvironment.rules, issue: undefined },
  { rules: { schemaVersion: 2, team: { minSize: 2 } }, issue: '队伍需要 2–6 只精灵，当前为 1 只' },
  {
    rules: { schemaVersion: 2, allow: { species: player.team.map(pet => pet.species) } },
    issue: 'training-kit:dummy：allow.species 未包含 training-kit:dummy',
  },
  {
    rules: { schemaVersion: 2, mechanics: { skillSlots: { normalMax: 4, climaxMax: 1, climaxMin: 1 } } },
    issue: '必杀技能至少装备 1 个',
  },
])('preflights the attached dummy and rechecks both teams at launch (case %#)', async ({ rules, issue }) => {
  const content = {
    ...fixtureCatalog,
    skills: fixtureCatalog.skills.map(skill =>
      player.team.some(pet => pet.skills[0] === skill.id) ? { ...skill, category: 'Climax' } : skill,
    ),
  }
  vi.stubGlobal('window', {
    arcadiaDesktop: {
      prepareLocalContent: async () => ({
        token: 'training',
        environmentId: 'training',
        environment: { revision: 'training', data: emptyData, modules: [] },
        content,
        rules,
      }),
      releaseLocalContent: vi.fn(async () => {}),
    },
  })
  const factory = vi.fn<typeof createSandboxWebBattleSession>(async () => prepared())
  const value = session(factory)
  const target = destination()
  const environment = await value.prepareContent(target.data, 'training', [trainingKitId])
  expect(target.data.getSpecies('training-kit:dummy')).toBeDefined()
  expect(environment?.dummyIssue).toBe(issue && `训练沙包：${issue}`)
  const dummy = trainingOpponent()
  if (issue) {
    await expect(value.start(player, dummy, {}, target)).rejects.toThrow(`玩家2队伍：${issue}`)
    expect(factory).not.toHaveBeenCalled()
    expect(value.state).toBe('configuring')
  }
  const opponent = issue ? player : dummy
  await expect(value.start(player, opponent, {}, target)).resolves.toBe(true)
  expect(factory.mock.calls[0][1]).toEqual(opponent)
})

it.each(['singles', 'doubles', undefined] as const)(
  'honors the prepared %s mode over a conflicting launcher setting',
  async format => {
    const rules = format ? { schemaVersion: 2, mechanics: { format } } : { schemaVersion: 1 }
    vi.stubGlobal('window', {
      arcadiaDesktop: {
        prepareLocalContent: async () => ({
          token: 'mode',
          environmentId: 'cup',
          environment: { revision: 'mode', data: emptyData, modules: [] },
          content: fixtureCatalog,
          rules,
        }),
        releaseLocalContent: vi.fn(async () => {}),
      },
    })
    const factory = vi.fn<typeof createSandboxWebBattleSession>(async () => prepared())
    const value = session(factory)
    const target = destination()
    await value.prepareContent(target.data, 'cup')
    await value.start(
      player,
      player,
      { format: format === 'doubles' ? 'singles' : 'doubles', teamSelection: { enabled: true }, showHidden: true },
      target,
    )
    const config = factory.mock.calls[0][3]!
    expect(config.format).toBe(format ?? 'singles')
    expect(config.training).toBe(format !== 'doubles')
    if (format === 'doubles') {
      expect(config.teamSelection?.enabled).toBeFalsy()
      expect(config.showHidden).toBe(false)
    }
  },
)
