import * as authoringSdk from '@arcadia-eternity/battle/authoring'
import { createNodeBattleWorkerManager } from '@arcadia-eternity/battle/sandbox/node'
import { Worker } from 'node:worker_threads'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { afterEach, expect, it } from 'vitest'
import nodeEndpoint from 'comlink/dist/esm/node-adapter.mjs'
import { loadBasePrototypeData } from './base-metadata'
import { BattleWorkerManager, browserSandboxStartup } from '../../sandbox'
import officialEffectArtifact from '@arcadia-eternity/data-pack-base/effects?effect-module'
import { createCatalog, createEffects } from '@arcadia-eternity/data-pack-base/effects'
import input from '../fixtures/official-switch.input.json'
import { BattleMessageType, BattleStatus, createContentCatalog } from '../../engine'
import { environmentDigest, prepareSandboxContent } from '../../sandbox-effects'
import { LocalBattleSystem, createHostBattle, type BattleHost } from '../../host'
import type { SandboxBattleInput } from '../../src/sandbox/runtime'

const managers: Pick<BattleWorkerManager, 'dispose'>[] = []
afterEach(async () => {
  for (const manager of managers.splice(0)) await manager.dispose()
})
function manager(
  overrides: Partial<ConstructorParameters<typeof BattleWorkerManager>[1]> = {},
  workerUrl = new URL('../../dist/sandbox-node-worker.js', import.meta.url),
) {
  const result = new BattleWorkerManager(() => {
    const worker = new Worker(workerUrl)
    return {
      endpoint: nodeEndpoint(worker),
      terminate: () => worker.terminate(),
      onFailure(handler) {
        const error = (value: Error) => handler(value.message),
          exit = (code: number) => handler(`exit ${code}`)
        worker.on('error', error)
        worker.on('exit', exit)
        return () => {
          worker.off('error', error)
          worker.off('exit', exit)
        }
      },
    }
  }, overrides)
  managers.push(result)
  return result
}
// Compare the full official catalog in the browser sandbox with the bundled and
// native Node implementations. Keep the default Node policy for small guest modules.
function officialSandbox() {
  const host = createNodeBattleWorkerManager(
    { initializeMs: browserSandboxStartup.initializeMs, cleanupMs: 5000 },
    'browser-sandbox',
  )
  managers.push(host)
  return host
}
const officialTimeout = browserSandboxStartup.initializeMs + 30_000

function fixture(): SandboxBattleInput {
  expect(officialEffectArtifact).toMatchObject({
    format: 'arcadia.effect-module',
    sdkApi: authoringSdk.effectSdkApiVersion,
    packageId: '@arcadia-eternity/data-pack-base',
  })
  return {
    environment: {
      revision: 'sandbox/official-test',
      data: loadBasePrototypeData(),
      modules: [{ artifact: officialEffectArtifact, role: 'catalog', namespace: '' }],
    },
    players: structuredClone(input.teams),
    options: { rngSeed: input.seed, showHidden: true, allowFaintSwitch: true, timerConfig: { enabled: false } },
  }
}
it(
  'stacks 顺流 on consecutive physical hits in the official sandbox',
  async () => {
    const players = input.teams.map(team => ({
      ...team,
      team: [
        {
          ...team.team[0],
          species: 'pet_naiputulong',
          ability: 'mark_ability_liuzhuan',
          skills: ['skill_paida'],
          maxHp: 2000,
        },
      ],
    }))
    const battle = await officialSandbox().create({ ...fixture(), players })
    await battle.ready()
    let pending = await battle.waitForPendingDecision()
    for (const stacks of [1, 2]) {
      for (const choices of pending.selections) {
        await battle.submitAction(choices.find(action => action.type === 'use-skill')!)
      }
      pending = await battle.waitForPendingDecision()
      const state = await battle.getState(undefined, true)
      for (const player of state.players) {
        expect(player.team![0].marks.find(mark => mark.baseId === 'mark_shunliu')?.stack).toBe(stacks)
      }
    }
    await battle.cleanup()
  },
  officialTimeout,
)

async function drive(battle: BattleHost) {
  const cursors = [0, 0],
    trace = []
  const scripts = [input.actions.A, input.actions.B]
  for (let round = 0; round < 30; round++) {
    const pending = await battle.waitForPendingDecision(),
      state = await battle.getState(undefined, true)
    trace.push({
      turn: state.currentTurn,
      phase: state.currentPhase,
      status: state.status,
      players: state.players.map(player => ({
        rage: player.rage,
        team: player.team?.map(pet => ({ hp: pet.currentHp, marks: pet.marks.map(mark => [mark.baseId, mark.stack]) })),
      })),
    })
    if (state.status === BattleStatus.Ended) return trace
    for (const [seat, choices] of pending.selections.entries()) {
      if (!choices.length) continue
      const next = scripts[seat][cursors[seat]],
        player = state.players[seat],
        pet = player.team!.find(pet => pet.id === player.activePet)!
      const scripted =
        next?.type === 'use-skill'
          ? choices.find(
              action =>
                action.type === 'use-skill' &&
                (pet.skills ?? []).some(skill => skill.id === action.skill && skill.baseId === next.skill),
            )
          : choices.find(
              action =>
                action.type === 'switch-pet' &&
                player.team!.some(pet => pet.id === action.pet && pet.name === next?.pet),
            )
      const action =
        scripted ??
        choices.find(action => action.type === 'use-skill') ??
        choices.find(action => action.type !== 'surrender')
      if (!action) throw Error('No legal battle action')
      if (scripted) cursors[seat]++
      await battle.submitAction(action)
    }
  }
  throw Error('Official battle did not finish')
}
it(
  'runs the complete official catalog inside a dedicated Worker with Arena and forwards native events',
  async () => {
    const host = officialSandbox(),
      spec = fixture(),
      battle = await host.create(spec)
    expect((await battle.getState(undefined, true)).status).toBe(BattleStatus.Unstarted)
    const events: string[] = []
    battle.BattleEvent(
      message => {
        events.push(message.type)
      },
      { showHidden: true },
    )
    await battle.ready()
    const pending = await battle.waitForPendingDecision()
    expect(pending.selections[0].length).toBeGreaterThan(0)
    expect(events).toContain(BattleMessageType.TurnAction)
    const actual = await drive(battle)
    const content = createContentCatalog(spec.environment.data, spec.environment.revision, createCatalog, context => ({
      nativeExports: createEffects({ sdk: authoringSdk, marks: context.marks, id: local => local }),
    }))
    const [a, b] = content.parsePlayers(spec.players)
    const reference = new LocalBattleSystem(content.createBattle(a, b, spec.options), content)
    try {
      await reference.ready()
      expect(actual).toEqual(await drive(reference))
    } finally {
      await reference.cleanup()
    }
    expect((await battle.getState(undefined, true)).status).toBe(BattleStatus.Ended)
    await battle.cleanup()
    expect(host.status().at(-1)?.state).toBe('disposed')
    expect(host.status().at(-1)?.cleanup, host.status().at(-1)?.cleanupFault).toBe('graceful')
    await expect(battle.getState()).rejects.toThrow(/disposed/)
  },
  officialTimeout,
)

it(
  'reuses the built-in catalog across fresh battles and matches the isolated official trace',
  async () => {
    const spec = fixture()
    const { environment } = spec
    const bundle = {
      environmentSha256: environmentDigest(environment),
      factories: new Map([[officialEffectArtifact.packageId, { createCatalog, createEffects }]]),
    }
    const prepared = await prepareSandboxContent(environment, { bundle })
    try {
      expect(prepared.vmCount).toBe(0)
      const isolated = await officialSandbox().create(spec)
      await isolated.ready()
      const expected = await drive(isolated)
      await isolated.cleanup()
      for (let i = 0; i < 2; i++) {
        prepared.beginSession()
        const system = new LocalBattleSystem(createHostBattle(prepared.content, spec), prepared.content)
        try {
          await system.ready()
          expect(await drive(system)).toEqual(expected)
        } finally {
          await system.cleanup()
          prepared.endSession()
        }
      }
    } finally {
      prepared.dispose()
    }
    expect(() => prepared.beginSession()).toThrow(/disposed/)
  },
  officialTimeout,
)

it('checks all pinned material before calling any built-in factory and never evaluates supplied code', async () => {
  const { environment } = small("throw Error('dynamic evaluation')")
  const first = environment.modules[0]
  const second = { ...first, namespace: 'next', artifact: { ...first.artifact, packageId: 'next' } }
  const pinned = { ...environment, modules: [first, second] }
  let calls = 0
  const factory = {
    createEffects() {
      calls++
      return []
    },
  }
  const bundle = {
    environmentSha256: environmentDigest(pinned),
    factories: new Map([
      ['test', factory],
      ['next', factory],
    ]),
  }
  for (const altered of [
    { revision: 'forged' },
    { data: { ...environment.data, species: [] } },
    { modules: [first] },
    { modules: [second, first] },
    { modules: [first, { ...second, namespace: 'other' }] },
    { modules: [first, { ...second, role: 'catalog' as const }] },
    { modules: [first, { ...second, artifact: { ...second.artifact, source: 'export {}' } }] },
  ]) {
    await expect(prepareSandboxContent({ ...pinned, ...altered }, { bundle })).rejects.toMatchObject({
      code: 'permission',
    })
  }
  expect(calls).toBe(0)
  // The caller can reuse or change the input as soon as preparation yields.
  const request = { ...pinned, modules: [...pinned.modules] }
  const preparing = prepareSandboxContent(request, { bundle })
  request.modules.length = 0
  const prepared = await preparing
  expect(prepared.packageCount).toBe(2)
  expect(prepared.vmCount).toBe(0)
  prepared.dispose()
  await expect(prepareSandboxContent(pinned)).rejects.toThrow()
})

it(
  'matches the official Arena turn trace in a native Node worker',
  async () => {
    const host = createNodeBattleWorkerManager({ reuseWorkers: true, vmGrouping: 'environment' }, 'native')
    managers.push(host)
    const spec = fixture()
    const sandbox = await officialSandbox().create(spec)
    await sandbox.ready()
    const expected = await drive(sandbox)
    await sandbox.cleanup()
    const battle = await host.create(spec)
    await battle.ready()
    expect(await drive(battle)).toEqual(expected)
    await battle.cleanup()
  },
  officialTimeout,
)

function small(source = 'export function createEffects(){return []}'): SandboxBattleInput {
  const skill = { id: 'strike', element: 'Normal', category: 'Physical', power: 20, rage: 0, accuracy: 100 }
  return {
    environment: {
      revision: 'small',
      data: {
        marks: [],
        skills: [skill],
        species: [
          {
            id: 'pet',
            num: 1,
            element: 'Normal',
            baseStats: { hp: 200, atk: 100, def: 100, spa: 100, spd: 100, spe: 100 },
            genderRatio: null,
            heightRange: [1, 2],
            weightRange: [1, 2],
            ability: [],
            emblem: [],
            learnable_skills: [{ skill_id: 'strike', level: 1, hidden: false }],
          },
        ],
      },
      modules: [
        {
          namespace: 'test',
          role: 'behaviors',
          artifact: {
            format: 'arcadia.effect-module',
            version: 1,
            sdkApi: authoringSdk.effectSdkApiVersion,
            packageId: 'test',
            source,
          },
        },
      ],
    },
    players: input.teams.map((player, index) => ({
      ...structuredClone(player),
      id: String(index).repeat(21),
      team: [
        {
          ...structuredClone(player.team[0]),
          id: String(index + 2).repeat(21),
          species: 'pet',
          skills: ['strike'],
          ability: undefined,
          emblem: undefined,
        },
      ],
    })),
    options: { rngSeed: 'small', timerConfig: { enabled: false }, showHidden: true },
  }
}
it('runs native behaviors from two packages with independent namespaces and restores their result', async () => {
  const host = createNodeBattleWorkerManager({ reuseWorkers: true, vmGrouping: 'environment' }, 'native')
  managers.push(host)
  const spec = small(`export function createEffects({sdk, id}) {
    if (typeof process !== 'object') throw Error('expected native factory')
    return [sdk.defineCodeEffect({id:id('rally'), sourceKind:'petMark', triggers:[sdk.EffectTrigger.OnMarkCreated],
      apply(ctx){ sdk.targets.selfPlayer.apply(sdk.ops.addRage(7))(ctx) }
    })]
  }`)
  const template = spec.environment.modules[0]
  const namespaces = ['one', 'two']
  const side = '0'.repeat(21)
  const request = {
    ...spec,
    environment: {
      ...spec.environment,
      modules: namespaces.map(namespace => ({
        ...template,
        namespace,
        artifact: { ...template.artifact, packageId: namespace },
      })),
      data: {
        ...spec.environment.data,
        behaviors: namespaces.map(ns => ({
          formatVersion: 1,
          id: ns + ':rally',
          sourceKind: 'petMark',
          parameters: {},
          implementation: { kind: 'native', exportId: ns + ':rally' },
        })),
        marks: namespaces.map(ns => ({
          id: ns,
          scope: 'player',
          behaviors: [{ useId: 'rally', definitionId: ns + ':rally' }],
        })),
      },
    },
    options: {
      ...spec.options,
      opening: { players: { [side]: { rage: 20, marks: namespaces.map(baseId => ({ baseId })) } } },
    },
  }
  const otherRequest = structuredClone(request)
  otherRequest.options.opening.players[side].rage = 10
  const [first, other] = await Promise.all([host.create(request), host.create(otherRequest)])
  expect(host.poolStatus()).toMatchObject({ active: 2, workers: 1 })
  await Promise.all([first.ready(), other.ready()])
  await Promise.all([first.waitForPendingDecision(), other.waitForPendingDecision()])
  const state = await first.getState(undefined, true)
  expect(state.players[0].rage).toBe(34)
  const saved = await first.createRuntimeSnapshot()
  await first.cleanup()
  expect((await other.getState(undefined, true)).players[0].rage).toBe(24)
  await other.cleanup()
  const next = await host.create(request)
  await next.restoreRuntimeSnapshot(saved)
  await next.ready()
  expect(await next.getState(undefined, true)).toEqual(state)
  await next.cleanup()
}, 30_000)

it('restores pending and applied openings in new Workers without replaying the opening', async () => {
  const host = manager({ cleanupMs: 5000 })
  const input = small(`export function createEffects({sdk,id}){
    return [sdk.defineCodeEffect({id:id('rally'),sourceKind:'petMark',triggers:[sdk.EffectTrigger.OnMarkCreated],
      apply(ctx){
        if(ctx.read(sdk.targets.ownerPet.first())) throw Error('Expected a side mark')
        if(ctx.read(sdk.targets.selfActive.first()).currentHp!==39) throw Error('Expected the opening HP')
        sdk.targets.selfPlayer.apply(sdk.ops.addRage(7))(ctx)
      }
    })]
  }`)
  const side = '0'.repeat(21)
  const pet = '2'.repeat(21)
  const spec = {
    ...input,
    environment: {
      ...input.environment,
      data: {
        ...input.environment.data,
        behaviors: [
          {
            formatVersion: 1,
            id: 'test:rally',
            sourceKind: 'petMark',
            parameters: {},
            implementation: { kind: 'native', exportId: 'test:rally' },
          },
        ],
        marks: [{ id: 'banner', scope: 'player', behaviors: [{ useId: 'rally', definitionId: 'test:rally' }] }],
      },
    },
    options: {
      ...input.options,
      opening: { players: { [side]: { rage: 43, marks: [{ baseId: 'banner' }] } }, pets: { [pet]: { hp: 39 } } },
    },
  }
  const original = await host.create(spec)
  const initial = await original.createRuntimeSnapshot()
  const fingerprint = await original.getInitialFingerprint()
  await original.cleanup()
  const started = await host.create(spec)
  await started.restoreRuntimeSnapshot(initial)
  expect(await started.getInitialFingerprint()).toEqual(fingerprint)
  await started.ready()
  const state = await started.getState(undefined, true)
  expect(state.players[0]).toMatchObject({ rage: 50, marks: [{ baseId: 'banner' }], team: [{ currentHp: 39 }] })
  expect(state.players[1].marks).toBeUndefined()
  const { selections } = await started.waitForPendingDecision()
  for (const choices of selections) await started.submitAction(choices.find(action => action.type === 'use-skill')!)
  await started.waitForPendingDecision()
  const before = await started.getState(undefined, true)
  expect(before.players[0].team![0].currentHp).toBeLessThan(39)
  const saved = await started.createRuntimeSnapshot()
  await started.cleanup()
  const restored = await host.create(spec)
  await restored.restoreRuntimeSnapshot(saved)
  await restored.ready()
  expect(await restored.getState(undefined, true)).toEqual(before)
  await restored.cleanup()
}, 30_000)

it('selects a named controller in the Worker and resumes the pending action without a second decision', async () => {
  const host = manager({ cleanupMs: 5000 })
  const spec = { ...small(), controllers: { ['0'.repeat(21)]: 'offensive' } }
  const original = await host.create(spec)
  expect(await original.getInitialFingerprint()).toMatchObject({ players: [{ controller: 'offensive' }, {}] })
  await original.ready()
  const pending = await original.waitForPendingDecision()
  expect(pending.selections[0]).toEqual([])
  const saved = await original.createRuntimeSnapshot()
  await original.cleanup()
  const restored = await host.create(small())
  await restored.restoreRuntimeSnapshot(saved)
  await restored.ready()
  expect(await restored.waitForPendingDecision()).toEqual(pending)
  await restored.submitAction(pending.selections[1].find(action => action.type === 'use-skill')!)
  expect(await restored.waitForPendingDecision()).toMatchObject({ turn: 1, selections: [[], expect.any(Array)] })
  await restored.cleanup()
}, 30_000)

it('delivers filtered history to the local host and resumes the cursor in a new Worker', async () => {
  const host = manager({ cleanupMs: 5000 })
  const input = small()
  const spec = { ...input, options: { ...input.options, history: true } }
  const original = await host.create(spec)
  async function advance(system: BattleHost) {
    const { selections } = await system.waitForPendingDecision()
    for (const choices of selections) await system.submitAction(choices.find(action => action.type === 'use-skill')!)
    await system.waitForPendingDecision()
  }
  await original.ready()
  await advance(original)
  const page = await original.getHistory()
  expect(page?.messages.filter(event => event.type === BattleMessageType.Damage)).toHaveLength(2)
  const saved = await original.createRuntimeSnapshot()
  await original.cleanup()
  const restored = await host.create(spec)
  const seen: number[] = []
  const stop = restored.BattleEvent(message => {
    if (message.type === BattleMessageType.Damage) seen.push(message.sequenceId!)
  })
  await restored.restoreRuntimeSnapshot(saved)
  expect(await restored.getHistory()).toEqual(page)
  await restored.ready()
  await advance(restored)
  const damages = await restored.getHistory({ after: page!.latestSequenceId, type: BattleMessageType.Damage })
  expect(damages?.messages).toHaveLength(2)
  expect(seen).toEqual(damages!.messages.map(message => message.sequenceId))
  stop()
  await advance(restored)
  expect(seen).toHaveLength(2)
  await restored.cleanup()
  const ordinary = await host.create(input)
  const streamed: number[] = []
  ordinary.BattleEvent(message => {
    if (message.type === BattleMessageType.Damage) streamed.push(message.sequenceId!)
  })
  await ordinary.ready()
  await advance(ordinary)
  expect(streamed).toHaveLength(2)
  expect(await ordinary.getHistory()).toBeUndefined()
  await ordinary.cleanup()
}, 20000)

it('terminates a stuck startup and preserves another active battle', async () => {
  // Allow a real cold WASM startup; the stuck module still hits the Worker
  // deadline before its own VM preparation budget.
  const host = manager({ initializeMs: 5000 }),
    healthy = await host.create(small())
  const before = await healthy.getState(undefined, true)
  await expect(host.create(small('for(;;){}'))).rejects.toThrow(/deadline/)
  expect(await healthy.getState(undefined, true)).toEqual(before)
  expect(host.status().filter(value => value.state === 'faulted')).toHaveLength(1)
  await healthy.ready()
  expect((await healthy.waitForPendingDecision()).selections[0].length).toBeGreaterThan(0)
}, 20_000)
it(
  'reconstructs an official waiting checkpoint in a fresh Worker and continues identically',
  async () => {
    const host = officialSandbox(),
      spec = fixture(),
      original = await host.create(spec)
    await original.ready()
    await original.waitForPendingDecision()
    const saved = await original.createRuntimeSnapshot(),
      before = await original.getState(undefined, true)
    const restored = await host.create(spec)
    await restored.restoreRuntimeSnapshot(saved)
    await restored.ready()
    expect(await restored.getState(undefined, true)).toEqual(before)
    expect(await drive(restored)).toEqual(await drive(original))
    await restored.cleanup()
    await original.cleanup()
    expect(host.status().every(value => value.cleanup === 'graceful')).toBe(true)
  },
  2 * officialTimeout,
)
it('restores a UGC initial checkpoint in a new Worker without a package-specific opt-in', async () => {
  const host = manager(),
    spec = small(),
    original = await host.create(spec)
  const saved = await original.createRuntimeSnapshot(),
    fingerprint = await original.getInitialFingerprint()
  await original.cleanup()
  const restored = await host.create(spec)
  await restored.restoreRuntimeSnapshot(saved)
  expect(await restored.getInitialFingerprint()).toEqual(fingerprint)
  await restored.ready()
  expect((await restored.waitForPendingDecision()).selections[0].length).toBeGreaterThan(0)
})
it.each([
  { trigger: 'OnHit', code: 'ctx.read(sdk.targets.ownerPet.first()).currentHp=0', expected: /Use SDK operations/ },
  {
    trigger: 'OnBeforeCalculateDamage',
    code: 'sdk.targets.ownerPet.apply(sdk.ops.heal(1))(ctx)',
    expected: /heal during damage evaluation/,
  },
])(
  'stops a battle after a caught SDK permission fault at $trigger',
  async ({ trigger, code, expected }) => {
    const host = manager(),
      spec = small(`export function createEffects({sdk,id}){
    return [sdk.defineCodeEffect({id:id('fault'),sourceKind:'skill',triggers:[sdk.EffectTrigger.${trigger}],
      apply(ctx){try{${code}}catch{}}
    })]
  }`)
    Object.assign(spec.environment.data, {
      behaviors: [
        {
          formatVersion: 1,
          id: 'test:fault',
          sourceKind: 'skill',
          parameters: {},
          implementation: { kind: 'native', exportId: 'test:fault' },
        },
      ],
      skills: spec.environment.data.skills.map(skill => ({
        ...(skill as object),
        behaviors: [{ useId: 'fault', definitionId: 'test:fault' }],
      })),
    })
    const battle = await host.create(spec)
    const events: string[] = []
    battle.BattleEvent(
      message => {
        events.push(message.type)
      },
      { showHidden: true },
    )
    await expect(
      (async () => {
        await battle.ready()
        const pending = await battle.waitForPendingDecision()
        for (const choices of pending.selections)
          await battle.submitAction(choices.find(action => action.type === 'use-skill')!)
        await battle.waitForPendingDecision()
      })(),
    ).rejects.toThrow(expected)
    await expect(battle.getState()).rejects.toThrow()
    await battle.cleanup()
    expect(events).not.toContain(BattleMessageType.BattleEnd)
    expect(host.status().at(-1)?.state).toBe('faulted')
  },
  10_000,
)
it('projects damage results and preserves native healing after production minification', async () => {
  const { rolldown } = await import('rolldown'),
    directory = await mkdtemp(join(tmpdir(), 'arcadia-minified-worker-'))
  const build = await rolldown({
    input: new URL('../../src/sandbox/node-worker.ts', import.meta.url).pathname,
    plugins: [
      {
        name: 'installed-runtime-dependencies',
        resolveId(id) {
          if (id.startsWith('node:')) return { id, external: true }
          if (!id.startsWith('.') && !id.startsWith('/') && !id.startsWith('\0'))
            return { id: import.meta.resolve(id), external: true }
        },
      },
    ],
  })
  let battle: Awaited<ReturnType<BattleWorkerManager['create']>> | undefined
  try {
    const file = join(directory, 'worker.mjs')
    await build.write({ file, format: 'esm', minify: true })
    const spec = small(`export function createEffects({sdk,id}){
      new sdk.ParameterCatalog([]);
      return [sdk.defineCodeEffect({id:id('heal'),sourceKind:'skill',triggers:[sdk.EffectTrigger.OnDamage,sdk.EffectTrigger.SkillUseEnd],apply(ctx){
        const pet=ctx.read(sdk.targets.ownerPet.first());if(!(pet instanceof sdk.Pet))throw Error('domain class identity');
        if(ctx.trigger===sdk.EffectTrigger.SkillUseEnd){
          if(ctx.read(sdk.targets.skillActor.first())?.id!==ctx.parent.pet.id ||
             ctx.read(sdk.targets.skillTarget.first())?.id!==ctx.parent.actualTarget.id ||
             ctx.read(sdk.targets.hitTarget.first())?.id!==ctx.parent.hitTarget.id)
            throw Error('inconsistent skill targets');
          const summary=ctx.parent.damageSummary;
          if(summary.hits.length!==1 || summary.hits[0].hpLoss!==summary.totalHpLoss || summary.totalHpLoss<=0)
            throw Error('invalid skill damage summary');
          sdk.ops.heal(2)(ctx,[pet]);
          return;
        }
        const result=ctx.parent.result;
        if (result.status!=='committed' || result.hpBefore-result.hpAfter!==result.hpLoss ||
            result.origin.skillId!=='strike' || result.intent.targetId!==result.targetId) throw Error('invalid damage receipt');
        sdk.ops.heal(sdk.values.randomInt(1,1))(ctx,[pet]);
      }})]
    }`)
    Object.assign(spec.environment.data, {
      behaviors: [
        {
          formatVersion: 1,
          id: 'test:heal',
          sourceKind: 'skill',
          parameters: {},
          implementation: { kind: 'native', exportId: 'test:heal' },
        },
      ],
      skills: spec.environment.data.skills.map(skill => ({
        ...(skill as object),
        behaviors: [{ useId: 'heal', definitionId: 'test:heal' }],
      })),
    })
    battle = await manager({}, pathToFileURL(file)).create(spec)
    const heals: number[] = []
    battle.BattleEvent(
      message => {
        if (message.type === BattleMessageType.Heal) heals.push(message.data.amount)
      },
      { showHidden: true },
    )
    await battle.ready()
    const pending = await battle.waitForPendingDecision()
    for (const choices of pending.selections)
      await battle.submitAction(choices.find(action => action.type === 'use-skill')!)
    await battle.waitForPendingDecision()
    expect(heals).toContain(1)
    expect(heals).toContain(2)
  } finally {
    await battle?.cleanup()
    await build.close()
    await rm(directory, { recursive: true, force: true })
  }
}, 20_000)
it('releases cancellation and admission slots without reusing a Worker', async () => {
  const host = manager({ maxBattles: 1 }),
    signal = new AbortController(),
    battle = await host.create(small(), signal.signal)
  await expect(host.create(small())).rejects.toThrow(/Concurrent/)
  signal.abort()
  await battle.cleanup()
  const next = await host.create(small())
  expect(next.id).not.toBe(battle.id)
  expect(host.status().filter(value => value.state === 'active')).toHaveLength(1)
}, 10_000)
