import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { cp, mkdir, mkdtemp, readFile, symlink, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import type { RunResult, Replay } from '../src/application/types'
import { fusionSpec } from './fusion-fixture'

// Real WASM cold starts happen per battle, including every run in a batch.
vi.setConfig({ testTimeout: 60000 })

const execute = promisify(execFile)
const root = resolve(import.meta.dirname, '../../..')
let temporary: string, cli: string, guard: string, teams: string[]
let counter = 0
async function invoke(args: string[], code = 0, extraEnv: Record<string, string> = {}) {
  let stdout: string, stderr: string
  let actual = 0
  try {
    const execution = execute(process.execPath, ['--import', guard, cli, ...args], {
      cwd: temporary,
      timeout: 60000,
      maxBuffer: 8 * 1024 * 1024,
      env: { ...process.env, ARCADIA_PACKS_DIR: '', NODE_PATH: '', NODE_OPTIONS: '', ...extraEnv },
    })
    execution.child.stdin?.end()
    ;({ stdout, stderr } = await execution)
  } catch (error) {
    const e = error as { stdout: string; stderr: string; code: number }
    stdout = e.stdout
    stderr = e.stderr
    actual = e.code
  }
  expect(actual, stderr).toBe(code)
  return { stdout, stderr, json: () => JSON.parse(stdout) }
}
function battle(...extra: string[]) {
  return [
    'battle',
    'simulate',
    '--player1',
    teams[0],
    '--player2',
    teams[1],
    '--seed',
    'command-fixture',
    '--json',
    ...extra,
  ]
}
function customSpecies(id: string, skill: string | { $ref: { projectId: string; kind: string; id: string } }) {
  return {
    id,
    num: 1,
    element: 'Normal',
    baseStats: { hp: 100, atk: 100, def: 100, spa: 100, spd: 100, spe: 100 },
    genderRatio: null,
    heightRange: [1, 2],
    weightRange: [1, 2],
    ability: [],
    emblem: [],
    learnable_skills: [{ skill_id: skill, level: 1, hidden: false }],
  }
}
const output = (name: string) => join(temporary, `${counter++}-${name}.json`)

beforeAll(async () => {
  temporary = await mkdtemp(join(tmpdir(), 'arcadia-offline-cli-'))
  const runtime = join(temporary, 'runtime')
  await cp(join(root, 'dist'), join(runtime, 'dist'), { recursive: true })
  await mkdir(join(runtime, 'packs/base/assets'), { recursive: true })
  for (const file of ['package.json', 'pack.json', 'data', 'locales', 'dist'])
    await cp(join(root, 'packs/base', file), join(runtime, 'packs/base', file), { recursive: true })
  const installedBase = join(runtime, 'node_modules/@arcadia-eternity/data-pack-base')
  await mkdir(installedBase, { recursive: true })
  for (const file of ['package.json', 'pack.json', 'dist'])
    await cp(join(root, 'packs/base', file), join(installedBase, file), { recursive: true })
  for (const name of ['environment-default', 'environment-training-120', 'environment-random-battle']) {
    const bundled = join(temporary, 'packs', name)
    await mkdir(bundled, { recursive: true })
    await cp(join(root, 'packs', name, 'package.json'), join(bundled, 'package.json'))
    const installed = join(runtime, 'node_modules/@arcadia-eternity', name)
    await mkdir(installed, { recursive: true })
    await cp(join(root, 'packs', name, 'package.json'), join(installed, 'package.json'))
  }
  await writeFile(join(runtime, 'package.json'), '{"type":"module"}')
  const contentSdk = join(runtime, 'node_modules/@arcadia-eternity/content-sdk')
  await mkdir(contentSdk, { recursive: true })
  const sdkManifest = JSON.parse(await readFile(join(root, 'packages/content-dev/package.json'), 'utf8'))
  await writeFile(join(contentSdk, 'package.json'), JSON.stringify(sdkManifest))
  await cp(join(root, 'packages/content-dev/dist'), join(contentSdk, 'dist'), { recursive: true })
  for (const name of ['battle', 'const', 'pack-loader', 'schema']) {
    const packageRoot = join(root, 'packages', name)
    const installedPackage = join(runtime, 'node_modules/@arcadia-eternity', name)
    await mkdir(installedPackage, { recursive: true })
    const manifest = JSON.parse(await readFile(join(packageRoot, 'package.json'), 'utf8'))
    await writeFile(join(installedPackage, 'package.json'), JSON.stringify(manifest))
    await cp(join(packageRoot, 'dist'), join(installedPackage, 'dist'), { recursive: true })
    for (const dependency of Object.keys(manifest.dependencies ?? {}).filter(
      dependency => !dependency.startsWith('@arcadia-eternity/'),
    )) {
      const dependencyPath = join(runtime, 'node_modules', dependency)
      await mkdir(join(dependencyPath, '..'), { recursive: true })
      await symlink(join(packageRoot, 'node_modules', dependency), dependencyPath, 'junction').catch(error => {
        if (error.code !== 'EEXIST') throw error
      })
    }
  }
  for (const name of Object.keys(sdkManifest.dependencies).filter(name => !name.startsWith('@arcadia-eternity/'))) {
    const dependencyPath = join(runtime, 'node_modules', name)
    await mkdir(join(dependencyPath, '..'), { recursive: true })
    await symlink(join(root, 'packages/content-dev/node_modules', name), dependencyPath, 'junction').catch(error => {
      if (error.code !== 'EEXIST') throw error
    })
  }
  cli = join(runtime, 'dist/cli.js')
  guard = join(temporary, 'offline.mjs')
  await writeFile(
    guard,
    `import net from 'node:net'; import http from 'node:http'; import https from 'node:https';
    import fs from 'node:fs'; import {syncBuiltinESMExports} from 'node:module';
    const fail = () => {throw new Error('NETWORK_FORBIDDEN')};
    net.Socket.prototype.connect = fail; http.request = fail; https.request = fail; globalThis.fetch = fail;
    fs.watch = fs.watchFile = () => {throw new Error('FILE_WATCH_FORBIDDEN')}; syncBuiltinESMExports();`,
  )
  const fixture = JSON.parse(
    await readFile(join(root, 'packages/battle/test/fixtures/official-switch.input.json'), 'utf8'),
  )
  teams = fixture.teams.map((_: unknown, i: number) => join(temporary, `team-${i}.json`))
  for (const [i, team] of fixture.teams.entries()) {
    for (const pet of team.team) {
      pet.skills = [pet.species === 'pet_huanli' ? 'skill_zhuangji' : 'skill_paida']
      pet.maxHp = 25
    }
    await writeFile(teams[i], JSON.stringify(team))
  }
}, 60000)
afterAll(async () => {
  if (temporary) await rm(temporary, { recursive: true, force: true })
})

it('runs complete battles offline from a relocated artifact, and repeats a finite batch deterministically', async () => {
  const first = (await invoke(battle('--runs', '2', '--team-selection'))).json()
  const second = (await invoke(battle('--runs', '2', '--team-selection'))).json()
  expect(first).toEqual(second)
  expect(first.counts).toEqual({ completed: 2, truncated: 0, failed: 0, cancelled: 0 })
  for (const result of first.results as RunResult[]) {
    expect(result.reason).toBe('all_pet_fainted')
    expect(result.turns).toBeGreaterThan(1)
    expect(result.winner).not.toBeNull()
    expect(result.actions).toBeGreaterThan(4)
  }
}, 60000)

it('draws two complete teams from the bundled random environment without team files', async () => {
  const file = output('random')
  const result = (
    await invoke(
      [
        'battle',
        'simulate',
        '--pack-ref',
        'builtin:random-battle',
        '--seed',
        '208',
        '--max-actions',
        '1',
        '--replay-out',
        file,
        '--json',
      ],
      1,
    )
  ).json()
  expect(result.counts.truncated).toBe(1)
  const replay = JSON.parse(await readFile(file, 'utf8')) as Replay
  for (const player of replay.spec.teams) {
    expect(new Set(player.team.map(pet => pet.species)).size).toBe(6)
    expect(player.team.every(pet => pet.skills.length === 5)).toBe(true)
  }
  expect(replay.inputs.some(input => input.type === 'team-selection')).toBe(false)
})

it('replays in an independent process including roster selection, skills and faint switches', async () => {
  const file = output('replay')
  const simulated = (await invoke(battle('--team-selection', '--replay-out', file))).json()
  const replay = JSON.parse(await readFile(file, 'utf8')) as Replay
  expect(replay.inputs.some(input => input.type === 'team-selection')).toBe(true)
  expect(replay.inputs.some(input => input.type === 'use-skill')).toBe(true)
  expect(replay.inputs.some(input => input.type === 'switch-pet')).toBe(true)
  expect(replay.inputs.some(input => input.phase === 'SWITCH_PHASE')).toBe(true)
  const verified = (await invoke(['battle', 'replay', file, '--verify', '--json'])).json()
  expect(verified.verified).toBe(true)
  expect(verified.result).toEqual(simulated.results[0])
})

it('reports deterministic truncation with no invented winner and verifies the limited replay', async () => {
  const file = output('truncated')
  const result = (await invoke(battle('--max-actions', '1', '--replay-out', file), 1)).json()
  expect(result.results[0]).toMatchObject({ status: 'truncated', reason: 'MAX_ACTIONS', winner: null, actions: 1 })
  expect((await invoke(['battle', 'replay', file, '--json'])).json().verified).toBe(true)
  const turn = (await invoke(battle('--max-turns', '1'), 1)).json()
  expect(turn.results[0]).toMatchObject({ status: 'truncated', reason: 'MAX_TURNS', winner: null })
})

it('validates offline content through both the new command and compatibility alias', async () => {
  const first = (await invoke(['content', 'validate', '--json'])).json()
  const second = (await invoke(['validate', '--strict', '--format', 'json'])).json()
  expect(first).toEqual(second)
  expect(first).toMatchObject({ valid: true, diagnostics: [] })
  const missing = (await invoke(['content', 'validate', '--pack-ref', '/missing/pack.json', '--json'], 2)).json()
  expect(missing.diagnostics[0].code).toBe('CONTENT_INVALID')
})

it.each(['0', '-1', '1.5', '2junk', 'Infinity', '9007199254740992'])(
  'rejects invalid run count %s as machine-readable argument failure',
  async count => {
    const result = (await invoke(battle('--runs', count), 2)).json()
    expect(result.diagnostics).toHaveLength(1)
  },
)

it('rejects missing references, ignored script switches and clobbering input paths', async () => {
  const invalid = output('invalid-team')
  const team = JSON.parse(await readFile(teams[0], 'utf8'))
  team.team[0].skills = ['skill_not_installed']
  await writeFile(invalid, JSON.stringify(team))
  await invoke(battle('--player1', invalid), 2)
  await invoke(battle('--load-scripts'), 2)
  const before = await readFile(teams[0], 'utf8')
  await invoke(battle('--out', teams[0]), 2)
  expect(await readFile(teams[0], 'utf8')).toBe(before)
  const same = output('conflicting')
  await invoke(battle('--out', same, '--replay-out', same), 2)
})

describe('replay verification', () => {
  let original: string
  beforeAll(async () => {
    const file = output('original')
    await invoke(battle('--team-selection', '--replay-out', file))
    original = await readFile(file, 'utf8')
  }, 60000)

  it('ignores build labels', async () => {
    const relabeled = JSON.parse(original) as Replay
    relabeled.environment.build = { ...relabeled.environment.build, coreBuildId: '0'.repeat(64) }
    const path = output('relabeled')
    await writeFile(path, JSON.stringify(relabeled))
    expect((await invoke(['battle', 'replay', path, '--json'])).json().verified).toBe(true)
  })

  const mutations: Record<string, (replay: Replay) => void> = {
    'an unsupported replay version': replay => {
      replay.version = 2 as 1
    },
    'missing skills': replay => {
      replay.environment.data = { ...replay.environment.data, skills: [] }
    },
    'an invalid seat': replay => {
      replay.inputs[0].seat = 9
    },
    'an input on the wrong turn': replay => {
      replay.inputs[0].turn++
    },
    'a substituted surrender': replay => {
      replay.inputs[2].type = 'surrender'
    },
    'a missing input': replay => {
      replay.inputs.pop()
    },
    'an extra input': replay => {
      replay.inputs.push(replay.inputs[0])
    },
    'an altered turn count': replay => {
      replay.expected.turns++
    },
    'altered starting HP': replay => {
      replay.spec.teams[0].team[0].maxHp = 9999
    },
    'a changed seed': replay => {
      replay.spec.seed = 'changed-seed'
    },
    'an unsupported snapshot version': replay => {
      replay.initial.version = 2
    },
  }
  it.each(Object.entries(mutations))('rejects %s', async (_, mutate) => {
    const changed = JSON.parse(original) as Replay
    mutate(changed)
    const path = output('changed')
    await writeFile(path, JSON.stringify(changed))
    expect((await invoke(['battle', 'replay', path, '--json'], 3)).json().diagnostics[0].code).toMatch(/REPLAY|INPUT/)
  })
})

it('keeps frozen replay inputs after original teams and source content are removed', async () => {
  const file = output('frozen')
  const source = output('source-team')
  await cp(teams[0], source)
  await invoke(battle('--player1', source, '--replay-out', file))
  await writeFile(source, 'broken: true')
  expect((await invoke(['battle', 'replay', file, '--json'])).json().verified).toBe(true)
})

it('validates multiple workspace packs and freezes custom content in replays', async () => {
  const recorded = output('base-input')
  await invoke(battle('--replay-out', recorded))
  const data = (JSON.parse(await readFile(recorded, 'utf8')) as Replay).environment.data
  const workspace = join(temporary, 'custom-packs')
  await mkdir(join(workspace, 'user'), { recursive: true })
  const base = join(temporary, 'runtime/packs/base/pack.json')
  const skill = {
    ...(data.skills.find(raw => (raw as { id: string }).id === 'skill_paida') as object),
    id: 'skill_cli_custom',
  }
  const manifest = {
    id: 'fixture.custom',
    version: '1.0.0',
    engine: 'seer2-v2',
    dependencies: [{ id: 'arcadia-eternity.base', path: base }],
    data: { effects: [], marks: [], skills: ['skills.json'], species: ['species.json'] },
  }
  const entry = join(workspace, 'user/pack.json'),
    source = join(workspace, 'user/skills.json')
  await writeFile(entry, JSON.stringify(manifest))
  await writeFile(source, JSON.stringify([skill]))
  await writeFile(join(workspace, 'user/species.json'), JSON.stringify([customSpecies('pet_cli_custom', skill.id)]))
  await mkdir(join(workspace, 'extra'))
  const extra = {
    ...manifest,
    id: 'fixture.extra',
    dependencies: [],
    data: { effects: [], marks: [], skills: [], species: [] },
  }
  await writeFile(join(workspace, 'extra/pack.json'), JSON.stringify(extra))
  const env = { ARCADIA_PACKS_DIR: workspace }
  const validated = (await invoke(['content', 'validate', '--json'], 0, env)).json()
  expect(validated.packs.map((pack: { id: string }) => pack.id)).toEqual([
    'arcadia-eternity.base',
    'fixture.custom',
    'fixture.extra',
  ])
  const customTeam = output('custom-team'),
    saved = output('custom-replay')
  const team = JSON.parse(await readFile(teams[0], 'utf8'))
  for (const pet of team.team) {
    pet.species = 'pet_cli_custom'
    pet.skills = ['skill_cli_custom']
  }
  await writeFile(customTeam, JSON.stringify(team))
  await invoke(battle('--player1', customTeam, '--replay-out', saved), 0, env)
  await writeFile(source, '[]')
  expect((await invoke(['battle', 'replay', saved, '--json'])).json().verified).toBe(true)
}, 60000)

it('keeps local and its alias finite without exiting before cleanup', async () => {
  const args = ['--player1', teams[0], '--player2', teams[1], '--ai', 'player1,player2', '--seed', 'local']
  expect((await invoke(['battle', 'local', ...args])).stdout).toContain('completed: all_pet_fainted')
  expect((await invoke(['local', ...args])).stdout).toContain('completed: all_pet_fainted')
  expect((await invoke(['battle', 'local', ...args, '--max-actions', '1'], 1)).stdout).toContain(
    'truncated: MAX_ACTIONS',
  )
})

it('fails cleanly on human input EOF', async () => {
  const result = await invoke(['battle', 'local', '--player1', teams[0], '--player2', teams[1]], 1)
  expect(result.stdout).toContain('failed: RUNTIME_FAILED')
  expect(result.stderr).toContain('Console input ended')
})

it.each(['limit', 'interrupt'])(
  'closes a real human prompt on %s and returns the correct exit code',
  async mode => {
    const child = spawn(
      process.execPath,
      ['--import', guard, cli, 'battle', 'local', '--player1', teams[0], '--player2', teams[1], '--max-actions', '1'],
      { cwd: temporary, stdio: ['pipe', 'pipe', 'pipe'] },
    )
    let stdout = '',
      stderr = '',
      handled = false
    child.stdout.on('data', data => {
      stdout += String(data)
      if (!handled && stdout.includes('请选择操作:')) {
        handled = true
        if (mode === 'interrupt') child.kill('SIGINT')
        else child.stdin.write('1\n')
      }
    })
    child.stderr.on('data', data => {
      stderr += String(data)
    })
    const watchdog = setTimeout(() => child.kill('SIGKILL'), 30000)
    const code = await new Promise<number | null>(resolve => child.once('exit', resolve))
    clearTimeout(watchdog)
    expect(handled).toBe(true)
    expect(code, stderr).toBe(mode === 'interrupt' ? 130 : 1)
    expect(stdout).toContain(mode === 'interrupt' ? 'cancelled: INTERRUPTED' : 'truncated: MAX_ACTIONS')
  },
  35000,
)

it('cancels a running batch with SIGINT, writes partial JSON and exits 130', async () => {
  const report = output('cancelled')
  const child = spawn(process.execPath, ['--import', guard, cli, ...battle('--runs', '10000', '--out', report)], {
    cwd: temporary,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let stdout = '',
    stderr = ''
  child.stdout.on('data', data => {
    stdout += String(data)
  })
  child.stderr.on('data', data => {
    stderr += String(data)
  })
  // Wait for initialization rather than signal during module evaluation.
  const timer = setTimeout(() => child.kill('SIGINT'), 1500)
  const watchdog = setTimeout(() => child.kill('SIGKILL'), 10000)
  const code = await new Promise<number | null>(resolve => child.once('exit', resolve))
  clearTimeout(timer)
  clearTimeout(watchdog)
  expect(code, stderr).toBe(130)
  const result = JSON.parse(stdout)
  expect(result.counts.cancelled).toBe(1)
  expect(JSON.parse(await readFile(report, 'utf8'))).toEqual(result)
}, 15000)

it('loads a namespaced work archive offline and verifies its replay in another process', async () => {
  const { createDraft, compileRelease, exportArchive, workRef } = await import('@arcadia-eternity/pack-loader/native')
  const { prepareContent } = await import('../src/application/prepare')
  const { nativeBuildIdentity } = await import('@arcadia-eternity/data-pack-base/build')
  const { createOfficialContent } = await import('@arcadia-eternity/data-pack-base/effects')
  const base = await prepareContent('builtin:base', root)
  const draft = createDraft('command-work', '命令行作品', 'cli_pack')
  const durationClock = { kind: 'petAction', bind: 'owner' }
  draft.data.marks.push({
    id: 'countdown',
    tags: ['ability'],
    config: { duration: 2, persistent: false, durationClock },
    effect: ['effect_mark_self_damage_on_expire'],
  })
  draft.data.skills.push({ id: 'wait', element: 'Normal', category: 'Status', power: 0, rage: 0, accuracy: 100 })
  draft.data.species.push({
    ...customSpecies('pet', workRef(draft.project.id, 'skill', 'wait')),
    ability: [workRef(draft.project.id, 'mark', 'countdown')],
  })
  draft.data.species.push(customSpecies('witness', workRef(draft.project.id, 'skill', 'wait')))
  const release = await compileRelease(draft, '1.0.0', {
    base: base.data,
    build: nativeBuildIdentity,
    templates: [],
    createContent: createOfficialContent,
  })
  const archiveFile = output('work'),
    replayFile = output('work-replay')
  await writeFile(archiveFile, await exportArchive({ selected: [release] }))
  const customTeams = await Promise.all(
    teams.map(async (file, index) => {
      const team = JSON.parse(await readFile(file, 'utf8'))
      for (const pet of team.team) {
        pet.species = index === 0 ? 'cli_pack:pet' : 'cli_pack:witness'
        pet.skills = ['cli_pack:wait']
        if (index === 0) pet.ability = 'cli_pack:countdown'
      }
      const path = output(`work-team-${index}`)
      await writeFile(path, JSON.stringify(team))
      return path
    }),
  )
  const result = (
    await invoke([
      'battle',
      'simulate',
      '-1',
      customTeams[0],
      '-2',
      customTeams[1],
      '--works',
      archiveFile,
      '--json',
      '--replay-out',
      replayFile,
    ])
  ).json()
  expect(result.revision).toMatch(/^arcadia.work-environment\/1:/)
  const [observed]: RunResult[] = result.results
  expect(observed).toMatchObject({ status: 'completed', winner: 1, reason: 'all_pet_fainted' })
  expect(observed.players[0].team.map(pet => pet.hp)).toEqual([0, 0])
  expect(observed.players[1].team.every(pet => pet.hp === pet.maxHp)).toBe(true)
  const replay = JSON.parse(await readFile(replayFile, 'utf8')) as Replay
  expect(replay.expected).toEqual(observed)
  const verified = (await invoke(['battle', 'replay', replayFile, '--verify', '--json'])).json()
  expect(verified).toMatchObject({ verified: true, result: observed })
  expect(replay.environment.data.marks).toContainEqual(
    expect.objectContaining({ id: 'cli_pack:countdown', config: expect.objectContaining({ durationClock }) }),
  )
  const { nodes } = JSON.parse(replay.initial.payload).battle
  expect(nodes).toContainEqual(
    expect.objectContaining({
      kind: 'MarkInstanceImpl',
      fields: expect.objectContaining({ actionClock: expect.anything() }),
    }),
  )
  replay.environment.works!.selected[0].data.skills[0].power = 999
  const tampered = output('work-tampered')
  await writeFile(tampered, JSON.stringify(replay))
  await invoke(['battle', 'replay', tampered, '--json'], 3)
}, 120_000)

describe('fusion moves in independent Workers', () => {
  let file: string, args: string[], result: RunResult
  beforeAll(async () => {
    file = output('fusion')
    const spec = fusionSpec(1500)
    const players = [output('pair'), output('target')]
    for (const [i, team] of spec.teams.entries()) await writeFile(players[i], JSON.stringify(team))
    args = battle('--pack-ref', 'builtin:base', '--seed', spec.seed, '--player1', players[0], '--player2', players[1])
    result = (await invoke([...args, '--replay-out', file])).json().results[0]
  }, 60_000)

  it('reports the same final slots and action count when recording is disabled', async () => {
    const plain = (await invoke(args)).json().results[0]
    expect(plain).toMatchObject({ status: 'completed', winner: 0 })
    expect(plain.players[0]).toMatchObject({ active: 2, team: [{ slot: 2, species: 'pet_kaiyi' }] })
    expect(plain).toEqual(result)
  })

  it('verifies the newly equipped skills from another process', async () => {
    const saved = JSON.parse(await readFile(file, 'utf8')) as Replay
    expect(saved.inputs.some(input => input.type === 'use-skill' && input.skill?.pet === 2)).toBe(true)
    const verified = (await invoke(['battle', 'replay', file, '--verify', '--json'])).json()
    expect(verified.verified).toBe(true)
    expect(verified.result).toEqual(result)
  })

  it('rejects a changed matchup before executing the original inputs', async () => {
    const saved = JSON.parse(await readFile(file, 'utf8')) as Replay
    const changed = output('matchup')
    saved.spec.rules = {
      ...saved.spec.rules,
      schemaVersion: 2,
      matchups: { adjustments: [{ attack: 'Normal', defense: 'Water', multiplier: 0 }] },
    }
    await writeFile(changed, JSON.stringify(saved))
    const invalid = (await invoke(['battle', 'replay', changed, '--verify', '--json'], 3)).json()
    expect(invalid.diagnostics[0].code).toBe('REPLAY_INITIAL')
  })
})
