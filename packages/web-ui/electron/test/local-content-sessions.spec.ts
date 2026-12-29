import { expect, it, vi } from 'vitest'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { createLocalContentSessions } from '../local-content-sessions.ts'
import { skillMarkRelationKey } from '@arcadia-eternity/const'
import { createNpmFixture } from '../../../server/test/fixtures/npm'
import { emptyNpmContentHost, prepareNpmProject } from '@arcadia-eternity/pack-loader/node'
import {
  environmentVersion,
  gameplayRevision,
  buildDisplayCatalog,
  buildDisplayLocales,
  mapPresentationResources,
} from '@arcadia-eternity/pack-loader/native'
import { createNodeBattleWorkerManager } from '@arcadia-eternity/battle/sandbox/node'

it('captures real npm display and resources, preserves prepared recipes across edits, and evaluates effects only in Workers', async () => {
  const fixture = await createNpmFixture({ presentation: true, includeCatalog: true })
  const workers = createNodeBattleWorkerManager()
  let releases = 0
  const acquired: (string | undefined)[] = []
  const sessions = createLocalContentSessions({
    library: {
      acquireProject: async (id?: string) => {
        acquired.push(id)
        return {
          directory: fixture.directory,
          document: { id: 'duel', name: '双宠对战', rules: { schemaVersion: 1, team: { maxSize: 2 } } },
          release: async () => {
            releases++
          },
        }
      },
    },
    load: async () => ({
      host: emptyNpmContentHost,
      prepareNpmProject,
      environmentVersion,
      gameplayRevision,
      buildDisplayCatalog,
      buildDisplayLocales,
      mapPresentationResources,
    }),
    assetUrl: (token: string, hash: string) => `http://localhost/local-content/${token}/${hash}`,
  })
  try {
    const music = Buffer.from('ID3 tagged background music')
    const musicHash = createHash('sha256').update(music).digest('hex')
    const manifest = join(fixture.installedDirectory, 'dist/presentation.json')
    const presentation = JSON.parse(await readFile(manifest, 'utf8'))
    presentation.resources.push({
      id: 'theme',
      kind: 'file',
      tags: ['music'],
      source: 'assets/theme.mp3',
      sha256: musicHash,
      bytes: music.length,
      mime: 'audio/mpeg',
    })
    presentation.resources.push({ ...presentation.resources.at(-1), id: 'victory', tags: ['battle-ui:ko'] })
    await writeFile(join(fixture.installedDirectory, 'assets/theme.mp3'), music)
    await writeFile(manifest, JSON.stringify(presentation))
    const packageFile = join(fixture.installedDirectory, 'package.json')
    const metadata = JSON.parse(await readFile(packageFile, 'utf8'))
    const pack = {
      format: 'arcadia.skins.v2',
      name: metadata.name,
      version: metadata.version,
      license: 'MIT',
      skins: [{ id: 'day', species: 'example-slow:pet', name: '昼', icon: 'icon' }],
      resources: [presentation.resources.find((row: { id: string }) => row.id === 'icon')],
    }
    await writeFile(packageFile, JSON.stringify({ ...metadata, license: pack.license, arcadiaSkins: 'skins.json' }))
    await writeFile(join(fixture.installedDirectory, 'skins.json'), JSON.stringify(pack))
    await mkdir(join(fixture.directory, 'skins/0'), { recursive: true })
    await writeFile(
      join(fixture.directory, 'skins/0/skins.json'),
      JSON.stringify({
        ...pack,
        name: 'recipe',
        resources: [],
        skins: [{ id: 'night', species: 'example-slow:pet', name: '夜', scale: 1.2 }],
      }),
    )
    await sessions.prepareProject({ directory: fixture.directory })
    const first = await sessions.prepare()
    expect(first).toMatchObject({ environmentId: 'duel', environmentName: '双宠对战' })
    expect(first.environmentVersion).toMatch(/^[a-f0-9]{64}$/)
    expect(first.rules).toEqual({ schemaVersion: 1, team: { maxSize: 2 } })
    expect(first.content.locales.bundles.en.species['example-slow:pet'].name).toBe('Display pet')
    expect(first.content.locales.bundles['zh-CN'].species.pet_dilan.name).toBe('迪兰')
    expect(first.content.effectMarkRelations?.[skillMarkRelationKey('skill_zhengqihuishou')]).toContainEqual({
      markId: 'mark_shuizhengqi',
      relationType: 'consumes',
      target: 'hitTarget',
    })
    const icon = first.content.species.find((row: { id: string }) => row.id === 'example-slow:pet').presentation.icon
    const hash = icon.split('/').at(-1)
    const themed = await sessions.prepare(undefined, { displayOnly: true })
    expect(first.skins).toBeUndefined()
    expect(themed.environmentVersion).toBe(first.environmentVersion)
    expect(themed.gameplayRevision).toBe(first.gameplayRevision)
    expect(themed.skins?.map(row => row.pack.name)).toEqual(['recipe', metadata.name])
    expect(themed.skins?.[1].urls[hash]).toBe('http://localhost/local-content/' + themed.token + '/' + hash)
    expect(await readFile(sessions.assetFile(themed.token, hash).file)).toEqual(fixture.asset)
    await sessions.release(themed.token)
    expect(first.resources).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'example-slow:icon',
          kind: 'file',
          source: `http://localhost/local-content/${first.token}/${hash}`,
          tags: ['test'],
        }),
        expect.objectContaining({
          id: 'example-slow:animation',
          kind: 'http',
          source: 'http://127.0.0.1:1/not-fetched.swf',
          tags: ['test'],
        }),
      ]),
    )
    expect(await readFile(sessions.assetFile(first.token, hash).file)).toEqual(fixture.asset)
    expect(sessions.assetFile('wrong-token', hash)).toBeUndefined()
    const shared = await sessions.capturePersonalEnvironment(undefined, 'duel')
    expect(acquired.at(-1)).toBe('duel')
    expect(shared.media).toContainEqual({
      id: 'example-slow:theme',
      source: 'arcadia-resource:' + musicHash,
      sha256: musicHash,
      tags: ['music'],
    })
    expect(shared.media).toContainEqual({
      id: 'example-slow:victory',
      source: 'arcadia-resource:' + musicHash,
      sha256: musicHash,
      tags: ['battle-ui:ko'],
    })
    expect(shared.assets.filter((asset: { id: string }) => asset.id === musicHash)).toHaveLength(1)
    expect(shared.assets).toContainEqual({ id: musicHash, mime: 'audio/mpeg', data: music.toString('base64') })
    expect(shared.rules).toEqual(first.rules)
    expect(shared.environment).toEqual(first.environment)
    expect(shared.runtime.contentRevision).toBe(shared.environment.revision.split('/effects:')[0])
    expect(shared.packages.some((pkg: { namespace: string }) => pkg.namespace === 'example-slow')).toBe(true)
    expect(shared.content.species.find((row: { id: string }) => row.id === 'example-slow:pet').presentation.icon).toBe(
      `arcadia-resource:${hash}`,
    )
    expect(Buffer.from(shared.assets.find((asset: { id: string }) => asset.id === hash).data, 'base64')).toEqual(
      fixture.asset,
    )
    expect(JSON.stringify(shared)).not.toContain(fixture.directory)
    expect(JSON.stringify(shared)).not.toContain('/local-content/')
    await fixture.changePower(999)
    const second = await sessions.prepare()
    expect(second.environment).toEqual(first.environment)
    expect(second.token).not.toBe(first.token)
    expect(second.content.skills.find((row: { id: string }) => row.id === 'example-slow:strike').power).not.toBe(999)
    const battle = await workers.create({
      environment: first.environment,
      players: [0, 1].map(side => ({
        id: String(side).repeat(21),
        name: `Player ${side}`,
        team: [
          {
            id: String(side + 2).repeat(21),
            name: 'Pet',
            species: 'example-slow:pet',
            level: 100,
            nature: 'Hardy',
            skills: ['example-slow:strike'],
            evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
            ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
          },
        ],
      })),
      options: { timerConfig: { enabled: false } },
    })
    await battle.ready()
    expect((await battle.getState(undefined, true)).players).toHaveLength(2)
    const initial = await battle.getState(undefined, true)
    const pending = await battle.waitForPendingDecision()
    for (const choices of pending.selections)
      await battle.submitAction(choices.find((action: { type: string }) => action.type === 'use-skill')!)
    await battle.waitForPendingDecision()
    const after = await battle.getState(undefined, true)
    expect(after.players[0].team![0].stats!.spe).toBeLessThan(initial.players[0].team![0].stats!.spe)
    await battle.cleanup()
    const capturedFile = sessions.assetFile(first.token, hash).file
    await sessions.prepareProject({ directory: fixture.directory })
    const updated = await sessions.prepare()
    expect(updated.environmentVersion).not.toBe(first.environmentVersion)
    expect(updated.content.skills.find((row: { id: string }) => row.id === 'example-slow:strike').power).toBe(999)
    await sessions.release(updated.token)
    await sessions.release(first.token)
    expect(sessions.assetFile(first.token, hash)).toBeUndefined()
    expect(sessions.assetFile(second.token, hash)).toBeDefined()
    await sessions.release(second.token)
    expect(releases).toBe(5)
    await expect(readFile(capturedFile)).rejects.toMatchObject({ code: 'ENOENT' })
  } finally {
    await sessions.close()
    await workers.dispose()
    await fixture.dispose()
  }
}, 60_000)

it('shares concurrent captures, refreshes without leaks, retries failures and closes pending work', async () => {
  const gates: { resolve: () => void; promise: Promise<void> }[] = []
  const captured: { dispose: ReturnType<(typeof import('vitest'))['vi']['fn']> }[] = []
  let calls = 0,
    releases = 0,
    fail = false
  const empty = { species: [], skills: [], marks: [] }
  const runtime = {
    host: {},
    environmentVersion,
    gameplayRevision,
    buildDisplayCatalog,
    buildDisplayLocales,
    mapPresentationResources,
    prepareNpmProject: async () => {
      calls++
      let resolve!: () => void
      const promise = new Promise<void>(done => {
        resolve = done
      })
      gates.push({ resolve, promise })
      await promise
      if (fail) {
        fail = false
        throw new Error('compile failed')
      }
      const value = {
        data: empty,
        sandbox: {},
        presentation: [],
        releases: [],
        installation: { members: [] },
        build: { coreBuildId: 'core', registryBuildId: 'registry' },
        revision: 'fixture',
        dispose: vi.fn(async () => {}),
      }
      captured.push(value)
      return value
    },
  }
  const sessions = createLocalContentSessions({
    library: {
      acquireProject: async () => ({
        directory: '/fixed',
        release: async () => {
          releases++
        },
      }),
    },
    load: async () => runtime,
    assetUrl: () => '',
  })
  const tick = async () => {
    await new Promise(done => setTimeout(done, 0))
  }
  const first = sessions.prepare(),
    second = sessions.prepare(),
    hook = sessions.prepareProject({ directory: '/fixed' })
  await tick()
  expect(calls).toBe(1)
  gates[0].resolve()
  const [one, two] = await Promise.all([first, second, hook])
  expect(one.token).not.toBe(two.token)
  const refresh = sessions.prepareProject({ directory: '/fixed' })
  await tick()
  gates[1].resolve()
  await refresh
  expect(captured[0].dispose).not.toHaveBeenCalled()
  await sessions.release(one.token)
  await sessions.release(two.token)
  expect(captured[0].dispose).toHaveBeenCalledTimes(1)
  fail = true
  const failed = sessions.prepareProject({ directory: '/fixed' })
  const rejected = expect(failed).rejects.toThrow('compile failed')
  await tick()
  gates[2].resolve()
  await rejected
  const pending = sessions.prepareProject({ directory: '/fixed' })
  const rejectedClose = expect(pending).rejects.toThrow('LOCAL_CONTENT_CLOSED')
  await tick()
  expect(calls).toBe(4)
  const closed = sessions.close()
  gates[3].resolve()
  await Promise.all([closed, rejectedClose])
  expect(captured).toHaveLength(3)
  for (const item of captured) expect(item.dispose).toHaveBeenCalledTimes(1)
  expect(releases).toBe(2)
  await expect(sessions.prepare()).rejects.toThrow('LOCAL_CONTENT_CLOSED')
  await sessions.close()
})

it('reclaims temporary reads and captured media when a document leaves during preparation', async () => {
  const fixture = await createNpmFixture({ presentation: true, prebuilt: true })
  const hash = createHash('sha256').update(fixture.asset).digest('hex')
  const reads: { directory: string; release: ReturnType<typeof vi.fn> }[] = []
  const captures: { file: string; dispose: ReturnType<typeof vi.fn> }[] = []
  let interrupt = ''
  let token = ''
  const sessions = createLocalContentSessions({
    library: {
      async acquireProject() {
        const directory = await mkdtemp(join(fixture.directory, '..', 'read-'))
        await cp(fixture.directory, directory, { recursive: true })
        const lease = { directory, release: vi.fn(() => rm(directory, { recursive: true, force: true })) }
        reads.push(lease)
        return lease
      },
    },
    load: async () => ({
      host: emptyNpmContentHost,
      async prepareNpmProject(...args) {
        const project = await prepareNpmProject(...args)
        const dispose = vi.fn(project.dispose)
        captures.push({ file: project.presentation[0].resources[0].file, dispose })
        if (interrupt === 'compile') await sessions.releaseOwner(interrupt)
        return { ...project, dispose }
      },
      environmentVersion,
      async gameplayRevision(...args) {
        if (interrupt === 'revision') await sessions.releaseOwner(interrupt)
        return gameplayRevision(...args)
      },
      buildDisplayCatalog,
      buildDisplayLocales,
      mapPresentationResources,
    }),
    assetUrl(id, sha) {
      // The second URL for the same token comes from the optional skin.
      if (interrupt === 'skins' && token === id) void sessions.releaseOwner(interrupt)
      token = id
      return 'arcadia-capture://' + id + '/' + sha
    },
  })
  try {
    const skin = join(fixture.directory, 'skins/0')
    await mkdir(join(skin, 'assets'), { recursive: true })
    await writeFile(join(skin, 'assets/icon.png'), fixture.asset)
    await writeFile(
      join(skin, 'skins.json'),
      JSON.stringify({
        format: 'arcadia.skins.v2',
        name: 'recipe',
        version: '1.0.0',
        license: 'MIT',
        skins: [{ id: 'day', species: 'example-slow:pet', name: '昼', icon: 'icon' }],
        resources: [
          {
            id: 'icon',
            kind: 'file',
            source: 'assets/icon.png',
            sha256: hash,
            bytes: fixture.asset.length,
            mime: 'image/png',
          },
        ],
      }),
    )
    const active = await sessions.prepare('other', { displayOnly: true })
    expect(active.skins?.[0].urls[hash]).toContain(active.token)
    for (const phase of ['compile', 'skins', 'revision', 'released', 'updated']) {
      interrupt = phase
      token = ''
      if (phase === 'updated') await fixture.changePower(999)
      const preparing = sessions.prepare(phase, { displayOnly: true })
      if (phase === 'released' || phase === 'updated') {
        const current = await preparing
        if (phase === 'released') expect(current.environmentVersion).toBe(active.environmentVersion)
        else expect(current.environmentVersion).not.toBe(active.environmentVersion)
        await Promise.all([sessions.releaseOwner(phase), sessions.release(current.token)])
      } else {
        await expect(preparing).rejects.toThrow('LOCAL_CONTENT_OWNER_RELEASED')
      }
      const lease = reads.at(-1)!
      const capture = captures.at(-1)!
      expect(lease.release).toHaveBeenCalledTimes(1)
      expect(capture.dispose).toHaveBeenCalledTimes(1)
      await expect(readFile(join(lease.directory, 'package.json'))).rejects.toMatchObject({ code: 'ENOENT' })
      await expect(readFile(capture.file)).rejects.toMatchObject({ code: 'ENOENT' })
      expect(sessions.assetFile(token, hash)).toBeUndefined()
      expect(() => sessions.readRuntime(token, phase)).toThrow('LOCAL_CONTENT_OWNER_RELEASED')
      expect(await readFile(sessions.assetFile(active.token, hash)!.file)).toEqual(fixture.asset)
    }
    expect(new Set(reads.map(row => row.directory)).size).toBe(6)
    expect(captures).toHaveLength(6)
    await sessions.release(active.token)
    await expect(readFile(captures[0].file)).rejects.toMatchObject({ code: 'ENOENT' })
    await sessions.close()
    for (const capture of captures) expect(capture.dispose).toHaveBeenCalledTimes(1)
  } finally {
    await sessions.close()
    await fixture.dispose()
  }
}, 60_000)

it('keeps in-flight readers across refresh and disposes each capture once on concurrent release and close', async () => {
  const reached = Promise.withResolvers<void>()
  const resume = Promise.withResolvers<void>()
  const disposals: ReturnType<typeof vi.fn>[] = []
  const release = vi.fn(async () => {})
  const sessions = createLocalContentSessions({
    library: {
      acquireProject: async id => ({ directory: '/' + id, release }),
    },
    load: async () => ({
      host: emptyNpmContentHost,
      environmentVersion,
      async gameplayRevision(...args) {
        if (args[0].contentRevision === 'revision-1') {
          reached.resolve()
          await resume.promise
        }
        return gameplayRevision(...args)
      },
      buildDisplayCatalog,
      buildDisplayLocales,
      mapPresentationResources,
      async prepareNpmProject() {
        const dispose = vi.fn(async () => {})
        disposals.push(dispose)
        const revision = 'revision-' + disposals.length
        return {
          data: { species: [], skills: [], marks: [] },
          sandbox: { revision },
          presentation: [],
          releases: [],
          installation: { members: [] },
          build: { coreBuildId: 'core', registryBuildId: 'registry' },
          revision,
          dispose,
        }
      },
    }),
    assetUrl: () => '',
  })
  const old = sessions.prepare('first', { environmentId: 'fixed' })
  await reached.promise
  await sessions.prepareProject({ directory: '/fixed' })
  const current = await sessions.prepare('second', { environmentId: 'fixed' })
  expect(disposals[0]).not.toHaveBeenCalled()
  resume.resolve()
  const previous = await old
  expect(sessions.readRuntime(previous.token, 'first').revision).toBe('revision-1')
  expect(sessions.readRuntime(current.token, 'second').revision).toBe('revision-2')
  await sessions.releaseOwner('first')
  expect(disposals[0]).toHaveBeenCalledTimes(1)
  expect(disposals[1]).not.toHaveBeenCalled()
  await Promise.all(Array.from({ length: 8 }, (_, i) => sessions.prepare('batch', { environmentId: String(i) })))
  await Promise.all([sessions.releaseOwner('batch'), sessions.close(), sessions.release(current.token)])
  expect(release).toHaveBeenCalledTimes(10)
  expect(disposals).toHaveLength(10)
  for (const dispose of disposals) expect(dispose).toHaveBeenCalledTimes(1)
})

it('releases document owners and rejects late preparation after document retirement', async () => {
  let resume!: () => void
  let releases = 0
  const gate = new Promise<void>(done => {
    resume = done
  })
  const empty = { species: [], skills: [], marks: [] }
  const runtime = {
    host: {},
    environmentVersion,
    gameplayRevision,
    buildDisplayCatalog,
    buildDisplayLocales,
    mapPresentationResources,
    prepareNpmProject: async () => {
      await gate
      return {
        data: empty,
        sandbox: {},
        presentation: [],
        releases: [],
        installation: { members: [] },
        build: { coreBuildId: 'core', registryBuildId: 'registry' },
        revision: 'fixture',
        dispose: async () => {},
      }
    },
  }
  const sessions = createLocalContentSessions({
    library: {
      acquireProject: async () => ({
        directory: '/owner',
        release: async () => {
          releases++
        },
      }),
    },
    load: async () => runtime,
    assetUrl: () => '',
  })
  const late = sessions.prepare('old-document')
  const rejected = expect(late).rejects.toThrow('LOCAL_CONTENT_OWNER_RELEASED')
  await sessions.releaseOwner('old-document')
  resume()
  await rejected
  expect(releases).toBe(1)
  const current = await sessions.prepare('new-document')
  await sessions.releaseOwner('new-document')
  await sessions.release(current.token)
  expect(releases).toBe(2)
  await expect(sessions.prepare('old-document')).rejects.toThrow('LOCAL_CONTENT_OWNER_RELEASED')
  await sessions.close()
})
