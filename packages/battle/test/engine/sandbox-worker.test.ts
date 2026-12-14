import * as authoringSdk from '@arcadia-eternity/battle/authoring'
import { Worker } from 'node:worker_threads'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { afterEach, expect, it } from 'vitest'
import nodeEndpoint from 'comlink/dist/esm/node-adapter.mjs'
import { loadBasePrototypeData } from './base-metadata'
import { BattleWorkerManager } from '../../sandbox'
import officialEffectArtifact from '@arcadia-eternity/data-pack-base/effects?effect-module'
import { createCatalog, createEffects } from '@arcadia-eternity/data-pack-base/effects'
import input from '../fixtures/official-switch.input.json'
import { BattleMessageType, BattleStatus, createContentCatalog } from '../../engine'
import { LocalBattleSystem, type BattleHost } from '../../host'
import type { SandboxBattleInput } from '../../src/sandbox/runtime'
import { crossBossSegments } from '../../src/engine/boss'

const managers: BattleWorkerManager[] = []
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
it('runs the complete official catalog inside a dedicated Worker with Arena and forwards native events', async () => {
  const host = manager({ cleanupMs: 5000 }),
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
}, 30_000)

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
it('breaks shields once, carries overflow across segments and never restores a shield by healing', () => {
  const boss = { phase: 0, actions: 3, phases: [['first'], ['second'], ['last']] }
  expect(crossBossSegments(boss, 300, 300, 90)).toBe(90)
  expect(boss).toMatchObject({ phase: 0, actions: 3 })
  expect(crossBossSegments(boss, 210, 300, 30)).toBe(17)
  expect(boss).toMatchObject({ phase: 1, actions: 0 })
  expect(crossBossSegments(boss, 300, 300, 110)).toBe(110)
  expect(crossBossSegments(boss, 190, 300, 90)).toBe(90)
  expect(boss.phase).toBe(2)
  expect(crossBossSegments({ ...boss, phase: 0 }, 300, 300, 500)).toBe(214)
})
it('restricts custom openings to AI matches and restores the expanded AI loadout', async () => {
  const host = manager({ cleanupMs: 5000 })
  const base = small()
  const extra = ['jab', 'tap', 'rush', 'climax1', 'climax2']
  const skills = ['strike', ...extra].map(id => ({
    id,
    element: 'Normal',
    category: id.startsWith('climax') ? 'Climax' : 'Physical',
    power: 50,
    rage: 10,
    accuracy: 100,
  }))
  const spec = { ...base, environment: { ...base.environment, data: { ...base.environment.data, skills } } }
  const opening = {
    health: [0.5],
    rage: 45,
    opponentRage: 55,
    tactical: true,
    extraSkills: [extra],
    phases: [
      ['jab', 'tap'],
      ['climax2', 'rush'],
    ],
  }
  await expect(host.create({ ...spec, opening })).rejects.toThrow(/Invalid local battle opening/)
  const normal = { ...spec, aiPlayerIds: ['1'.repeat(21)] }
  await expect(host.create({ ...normal, opening: { ...opening, phases: [['unknown'], ['jab']] } })).rejects.toThrow(
    /Invalid boss pattern/,
  )
  const match = { ...normal, opening }
  const battle = await host.create(match)
  const before = await battle.getState(undefined, true)
  expect(before.players.map(player => player.rage)).toEqual([45, 55])
  expect(before.players[0].team![0].currentHp).toBe(155)
  expect(before.players[1].team![0].skills!.map(move => move.baseId)).toEqual(['strike', ...extra])
  expect(before.players[1].team![0].skills!.filter(move => move.category === 'Climax')).toHaveLength(2)
  const snapshot = await battle.createRuntimeSnapshot()
  await battle.cleanup()
  const restored = await host.create(match)
  await restored.restoreRuntimeSnapshot(snapshot)
  expect(await restored.getState(undefined, true)).toEqual(before)
  const casts: string[] = []
  restored.BattleEvent(message => {
    if (message.type === BattleMessageType.SkillUse && message.data.user === before.players[1].activePet)
      casts.push(message.data.baseSkill)
  })
  await restored.ready()
  const { selections } = await restored.waitForPendingDecision()
  await restored.submitAction(selections[0].find(action => action.type === 'use-skill')!)
  await restored.waitForPendingDecision()
  expect(casts).toEqual(['jab'])
  await restored.cleanup()
  const plain = await host.create(normal)
  const regular = await plain.getState(undefined, true)
  const baseline = await plain.createRuntimeSnapshot()
  await plain.cleanup()
  const ordinary = await host.create(normal)
  await ordinary.restoreRuntimeSnapshot(baseline)
  expect(await ordinary.getState(undefined, true)).toEqual(regular)
  expect(regular.players[0].team![0].currentHp).toBe(310)
  expect(regular.players[1].team![0].skills).toHaveLength(1)
  await ordinary.cleanup()
}, 20_000)
it('reconstructs an official waiting checkpoint in a fresh Worker and continues identically', async () => {
  const host = manager({ cleanupMs: 5000 }),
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
}, 45_000)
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
