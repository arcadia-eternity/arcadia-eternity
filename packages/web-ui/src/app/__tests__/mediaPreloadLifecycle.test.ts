import { shallowMount } from '@vue/test-utils'
import { SpeciesSchema, parseWithErrors } from '@arcadia-eternity/schema'
import { createPinia } from 'pinia'
import ElementPlus from 'element-plus'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, expect, it, vi } from 'vitest'
import App from '@/App.vue'
import { AppBootstrap } from '@/app/bootstrap'
import { mediaBudget, scheduleIdleMedia } from '@/app/mediaIdle'
import { installMediaPreload } from '@/app/mediaPreload'
import { loadDeploymentConfig } from '@/bootstrap/deployment'
import { setServerContentText } from '@/i18n/serverContent'
import {
  mediaEnvironment,
  peekMediaBytes,
  registerMediaEnvironment,
  setPackMedia,
  warmLocalMedia,
} from '@/services/mediaLoader'
import { createMediaPreloader } from '@/services/environmentMedia'
import { mediaPreloadBatches } from '@/services/mediaPreloadProgress'
import { beginMediaPriority } from '@/services/mediaPriority'
import { useBattleClientStore } from '@/stores/battleClient'
import { useGameSettingStore } from '@/stores/gameSetting'
import { useLocalBattleSetupStore } from '@/stores/localBattleSetup'
import { usePetStorageStore } from '@/stores/petStorage'
import * as player from '@/services/swf/assets'

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('uses actual transfers over cached entries and respects slow network and data saver hints', () => {
  const connection = Object.assign(new EventTarget(), { effectiveType: '4g', downlink: 10, rtt: 50, saveData: false })
  const resource = {
    name: location.origin + '/app.js',
    startTime: 10,
    requestStart: 10,
    responseStart: 50,
    responseEnd: 150,
    transferSize: 500_000,
  }
  const entries = [
    resource,
    { ...resource, transferSize: 0, responseEnd: 51 },
    { ...resource, name: 'https://other.test/movie', transferSize: 10_000_000 },
  ]
  vi.spyOn(performance, 'getEntriesByType').mockReturnValue(entries as PerformanceResourceTiming[])
  const fast = mediaBudget(connection)!
  expect(fast.fast).toBe(true)
  expect(mediaBudget()?.fast).toBe(true)
  expect(mediaBudget(connection, 11)?.fast).toBe(false)
  resource.responseEnd = 2050
  expect(mediaBudget(connection)?.fast).toBe(false)
  expect(mediaBudget(connection)!.sweepMs).toBeGreaterThan(fast.sweepMs)
  resource.responseEnd = 150
  connection.rtt = 400
  expect(mediaBudget(connection)?.fast).toBe(false)
  connection.effectiveType = 'slow-2g'
  expect(mediaBudget(connection)).toBeNull()
  connection.effectiveType = '4g'
  connection.saveData = true
  expect(mediaBudget(connection)).toBeNull()
})

it('does not infer fast internet from desktop application files', () => {
  vi.stubGlobal('location', { protocol: 'app:', origin: 'app://local' })
  vi.spyOn(performance, 'getEntriesByType').mockReturnValue([
    {
      name: 'app://local/ui.js',
      startTime: 1,
      requestStart: 1,
      responseStart: 2,
      responseEnd: 3,
      transferSize: 500_000,
    },
  ] as PerformanceResourceTiming[])
  expect(mediaBudget()?.fast).toBe(false)
})

it('does not open the personal team library in an isolated author preview', () => {
  vi.stubGlobal('arcadiaAuthorPreview', { teams: {} })
  const pinia = createPinia()
  const app = shallowMount({ render: () => null }, { global: { plugins: [pinia, [installMediaPreload, pinia]] } })
  try {
    expect(pinia.state.value).not.toHaveProperty(usePetStorageStore.$id)
  } finally {
    app.unmount()
  }
})

it('warms only selected local teams while offline or saving data and yields between disk reads', async () => {
  vi.useFakeTimers()
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ schemaVersion: 1, backendOrigin: location.origin })))
  await loadDeploymentConfig()
  const connection = Object.assign(new EventTarget(), { downlink: 50, saveData: false })
  const network = { connection, onLine: false }
  vi.stubGlobal('navigator', network)
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  const pinia = createPinia()
  const storage = usePetStorageStore(pinia)
  const team = storage.teams[0]!
  const clips = team.pets.map(pet => `https://media.test/${pet.species}.ogg`)
  const catalog = {
    species: team.pets.map((pet, index) =>
      parseWithErrors(SpeciesSchema, {
        id: pet.species,
        presentation: { cry: clips[index] },
      }),
    ),
    skills: [],
    marks: [],
  }
  registerMediaEnvironment(catalog, 'offline-team', [
    ...clips.map((source, index) => ({ id: `cry-${index}`, source })),
    { id: 'unrelated', source: 'https://media.test/unrelated' },
  ])
  setServerContentText(catalog)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'Lobby', component: {} },
      { path: '/local-battle', name: 'LocalBattle', component: {} },
      { path: '/battle', name: 'Battle', component: {} },
    ],
  })
  await router.push('/')
  const bytes = new TextEncoder().encode('OggSoffline')
  const first = Promise.withResolvers<Uint8Array>()
  const readMediaCache = vi
    .fn(async (_scope: string, _url: string) => null as Uint8Array | null)
    .mockReturnValueOnce(first.promise)
  vi.stubGlobal('arcadiaDesktop', { readMediaCache })
  const fetcher = vi.fn()
  vi.stubGlobal('fetch', fetcher)
  const app = shallowMount(
    { render: () => null },
    { global: { plugins: [pinia, [installMediaPreload, pinia, router]] } },
  )
  const release = beginMediaPriority('critical')
  try {
    useBattleClientStore(pinia).markInitComplete()
    await vi.advanceTimersByTimeAsync(1000)
    expect(readMediaCache).not.toHaveBeenCalled()
    release()
    await vi.advanceTimersByTimeAsync(100)
    expect(readMediaCache).toHaveBeenCalledOnce()
    window.dispatchEvent(new Event('keydown'))
    first.resolve(bytes)
    await vi.advanceTimersByTimeAsync(100)
    expect(peekMediaBytes(clips[0]!, 'audio', mediaEnvironment(catalog))).toEqual(bytes)
    expect(readMediaCache).toHaveBeenCalledOnce()
    hidden.mockReturnValue(true)
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(2000)
    expect(readMediaCache).toHaveBeenCalledOnce()
    network.onLine = true
    connection.saveData = true
    window.dispatchEvent(new Event('online'))
    useLocalBattleSetupStore(pinia).playerTeamId = team.id
    await router.push('/local-battle')
    hidden.mockReturnValue(false)
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(2000)
    expect(readMediaCache.mock.calls.map(([, url]) => url)).toEqual(clips)
    await router.push('/battle')
    await vi.advanceTimersByTimeAsync(20_000)
    expect(readMediaCache).toHaveBeenCalledTimes(clips.length)
    expect(fetcher).not.toHaveBeenCalled()
  } finally {
    release()
    app.unmount()
    setServerContentText(null)
  }
})

it('keeps battle media when hidden and trims older disk-backed clips in the idle lobby', async () => {
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'Lobby', component: {} },
      { path: '/battle', name: 'Battle', component: {} },
    ],
  })
  await router.push('/battle')
  const pinia = createPinia()
  const app = shallowMount(
    { render: () => null },
    { global: { plugins: [pinia, [installMediaPreload, pinia, router]] } },
  )
  const catalog = { species: [], skills: [], marks: [] }
  const release = registerMediaEnvironment(catalog, 'trim-clips')
  const environment = mediaEnvironment(catalog)
  const first = 'https://media.test/first.ogg'
  const second = 'https://media.test/second.ogg'
  const readMediaCache = vi.fn(async (_scope: string, url: string) => {
    const bytes = new Uint8Array(9 * 1024 * 1024)
    bytes.set([79, 103, 103, 83, url === first ? 1 : 2])
    return bytes
  })
  vi.stubGlobal('arcadiaDesktop', { readMediaCache })
  try {
    for (const source of [first, second])
      expect(await warmLocalMedia(source, { environment, kind: 'audio' })).toBe(true)
    hidden.mockReturnValue(true)
    document.dispatchEvent(new Event('visibilitychange'))
    await app.vm.$nextTick()
    expect(peekMediaBytes(first, 'audio', environment)?.[4]).toBe(1)
    expect(peekMediaBytes(second, 'audio', environment)?.[4]).toBe(2)
    await router.push('/')
    await app.vm.$nextTick()
    expect(peekMediaBytes(first, 'audio', environment)).toBeUndefined()
    expect(peekMediaBytes(second, 'audio', environment)?.[4]).toBe(2)
    expect(await warmLocalMedia(first, { environment, kind: 'audio' })).toBe(true)
    expect(readMediaCache).toHaveBeenCalledTimes(3)
  } finally {
    app.unmount()
    release()
  }
})

it('waits for idle time, postpones after input and cancels a queued idle callback', async () => {
  vi.useFakeTimers()
  const pending = new Map<number, () => void>()
  let next = 0
  vi.stubGlobal('requestIdleCallback', (run: () => void) => {
    pending.set(++next, run)
    return next
  })
  vi.stubGlobal('cancelIdleCallback', (id: number) => pending.delete(id))
  const controller = new AbortController()
  const start = vi.fn()
  scheduleIdleMedia(controller.signal, 300, start)
  await vi.advanceTimersByTimeAsync(350)
  expect(start).not.toHaveBeenCalled()
  window.dispatchEvent(new Event('pointerdown'))
  pending.get(1)!()
  await vi.advanceTimersByTimeAsync(299)
  expect(start).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  expect(pending.has(2)).toBe(true)
  controller.abort()
  await vi.advanceTimersByTimeAsync(1000)
  expect(pending.size).toBe(0)
  expect(start).not.toHaveBeenCalled()
})

it('pauses between downloads during interaction and cancels pending work when hidden', async () => {
  vi.useFakeTimers()
  const catalog = { species: [], skills: [], marks: [] }
  const resources = Array.from({ length: 40 }, (_, index) => ({
    id: `item-${index}`,
    source: `https://assets.test/interactive-${index}`,
  }))
  registerMediaEnvironment(catalog, 'interactive', resources)
  setServerContentText(catalog)
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  const first = Promise.withResolvers<Response>()
  const fetcher = vi.fn(async (url: string) => (url === resources[0]!.source ? first.promise : new Response('media')))
  vi.stubGlobal('fetch', fetcher)
  const pinia = createPinia()
  const app = shallowMount({ render: () => null }, { global: { plugins: [pinia, [installMediaPreload, pinia]] } })
  try {
    const delay = mediaBudget()!.sweepMs
    await vi.advanceTimersByTimeAsync(delay + 100)
    expect(fetcher).toHaveBeenCalledExactlyOnceWith(resources[0]!.source, expect.anything())
    window.dispatchEvent(new Event('keydown'))
    first.resolve(new Response('media'))
    await vi.advanceTimersByTimeAsync(delay - 1)
    expect(fetcher).toHaveBeenCalledOnce()
    hidden.mockReturnValue(true)
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(delay * 2)
    expect(fetcher).toHaveBeenCalledOnce()
    expect(mediaPreloadBatches.value[0]?.state).toBe('cancelled')
    hidden.mockReturnValue(false)
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(delay + 100)
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual(resources.map(item => item.source))
  } finally {
    app.unmount()
    setServerContentText(null)
  }
})

it('previews only team visuals at low priority without warming cries, audio or effects', async () => {
  const movie = 'https://assets.test/preferred.swf'
  const catalog = {
    species: [
      parseWithErrors(SpeciesSchema, {
        id: 'test:pet',
        presentation: {
          battle: { renderer: 'seer2-swf', source: movie },
          cry: 'https://assets.test/cry.mp3',
          skills: { hit: { sfx: 'https://assets.test/hit.mp3', vfx: 'https://assets.test/hit.swf' } },
        },
      }),
    ],
    skills: [],
    marks: [],
  }
  registerMediaEnvironment(catalog, 'preview', [
    { id: 'track', source: 'https://assets.test/music.mp3', tags: ['music'] },
  ])
  const fetcher = vi.fn(async () => new Response(Uint8Array.of(70, 87, 83, 9, 8, 0, 0, 0)))
  vi.stubGlobal('fetch', fetcher)
  const preview = createMediaPreloader('大厅队伍', 'preview')
  try {
    preview.update(catalog, [{ species: 'test:pet', skills: ['hit'] }], {
      battleRenderer: 'swf',
      background: 'random',
      battleMusic: 'random',
    })
    expect(await preview.ready).toBe(0)
    expect(fetcher).toHaveBeenCalledExactlyOnceWith(movie, expect.objectContaining({ priority: 'low' }))
  } finally {
    preview.stop()
  }
})

it('prewarms only the playback pair after initialization and cancels it outside play routes', async () => {
  vi.useFakeTimers()
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ schemaVersion: 1, backendOrigin: location.origin })))
  await loadDeploymentConfig()
  const connection = Object.assign(new EventTarget(), { downlink: 30, saveData: true })
  vi.stubGlobal('navigator', { connection, onLine: true })
  const runtime = vi.spyOn(player, 'readSwfRuntime').mockResolvedValue({})
  const complete = vi.spyOn(player, 'preloadSwfPlayer').mockResolvedValue()
  const catalog = {
    species: [
      parseWithErrors(SpeciesSchema, {
        id: 'test:pet',
        presentation: { battle: { renderer: 'seer2-swf', source: 'https://assets.test/movie.swf' } },
      }),
    ],
    skills: [],
    marks: [],
  }
  registerMediaEnvironment(
    catalog,
    'player',
    Array.from({ length: 40 }, (_, index) => ({
      id: `entry-${index}`,
      source: `https://assets.test/player-${index}`,
    })),
  )
  setServerContentText(catalog)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/local-battle', name: 'LocalBattle', component: {} },
      { path: '/team-builder', name: 'TeamBuilder', component: {} },
    ],
  })
  await router.push('/local-battle')
  const pinia = createPinia()
  useGameSettingStore(pinia).battleRenderer = 'swf'
  const fetcher = vi.fn()
  vi.stubGlobal('fetch', fetcher)
  const app = shallowMount(
    { render: () => null },
    { global: { plugins: [pinia, [installMediaPreload, pinia, router]] } },
  )
  try {
    await vi.advanceTimersByTimeAsync(5000)
    expect(runtime).not.toHaveBeenCalled()
    useBattleClientStore(pinia).markInitComplete()
    await vi.advanceTimersByTimeAsync(5000)
    expect(runtime).not.toHaveBeenCalled()
    connection.saveData = false
    connection.dispatchEvent(new Event('change'))
    await vi.advanceTimersByTimeAsync(5000)
    expect(runtime).toHaveBeenCalledExactlyOnceWith(expect.any(AbortSignal), 'playback')
    expect(complete).not.toHaveBeenCalled()
    expect(fetcher).not.toHaveBeenCalled()
    const signal = runtime.mock.calls[0]![0]
    expect(signal.aborted).toBe(false)
    await router.push('/team-builder')
    expect(signal.aborted).toBe(true)
    useGameSettingStore(pinia).battleRenderer = 'image'
    await router.push('/local-battle')
    await vi.advanceTimersByTimeAsync(5000)
    expect(runtime).toHaveBeenCalledOnce()
  } finally {
    app.unmount()
    setServerContentText(null)
  }
})

it('yields a large sweep to foreground work, pauses offline and isolates failed origins', async () => {
  vi.useFakeTimers()
  const catalog = { species: [], skills: [], marks: [] }
  const resources = Array.from({ length: 40 }, (_, index) => ({
    id: `entry-${index}`,
    source: `https://unavailable.test/${index}`,
  }))
  const reachable = 'https://available.test/last'
  registerMediaEnvironment(catalog, 'large', [...resources, { id: 'last', source: reachable }])
  setServerContentText(catalog)
  const attempts: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    attempts.push(url)
    return url === reachable ? new Response('media') : new Response(null, { status: 504 })
  })
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  const pinia = createPinia()
  const app = shallowMount({ render: () => null }, { global: { plugins: [pinia, [installMediaPreload, pinia]] } })
  const release = beginMediaPriority('critical')
  try {
    await vi.advanceTimersByTimeAsync(20_000)
    expect(attempts).toEqual([])
    online.mockReturnValue(true)
    window.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(20_000)
    expect(attempts).toEqual([])
    release()
    await vi.advanceTimersByTimeAsync(100)
    expect(attempts).toEqual([...resources.slice(0, 6).map(item => item.source), reachable])
    const batch = mediaPreloadBatches.value[0]!
    expect(batch).toMatchObject({ state: 'active', total: 41, completed: 7, failed: 6 })
    await vi.advanceTimersByTimeAsync(10_000)
    expect(mediaPreloadBatches.value[0]).toBe(batch)
    expect(batch).toMatchObject({ state: 'finished', total: 41, completed: 25, failed: 24 })
    expect(attempts).toHaveLength(25)
  } finally {
    release()
    app.unmount()
    setServerContentText(null)
  }
})

it('retries only failed environment assets with exponential delays without a router', async () => {
  vi.useFakeTimers()
  const catalog = { species: [], skills: [], marks: [] }
  const available = 'https://assets.test/available'
  const transient = 'https://assets.test/transient'
  registerMediaEnvironment(catalog, 'retry', [
    { id: 'available', source: available },
    { id: 'transient', source: transient },
  ])
  setServerContentText(catalog)
  let availableReads = 0
  const retries: number[] = []
  const start = Date.now()
  vi.stubGlobal('fetch', async (url: string) => {
    if (url === available) availableReads++
    if (url === transient) {
      retries.push(Date.now() - start)
      if (retries.length <= 3) return new Response(null, { status: 503 })
    }
    return new Response('media')
  })
  const pinia = createPinia()
  const app = shallowMount({ render: () => null }, { global: { plugins: [pinia, [installMediaPreload, pinia]] } })
  try {
    const batch = mediaPreloadBatches.value[0]!
    await vi.advanceTimersByTimeAsync(15_000)
    expect(mediaPreloadBatches.value[0]).toBe(batch)
    expect(retries).toEqual([0, 1000, 3000, 7000])
    expect(availableReads).toBe(1)
    expect(mediaPreloadBatches.value[0]).toMatchObject({ state: 'finished', total: 2, completed: 2, failed: 0 })
  } finally {
    app.unmount()
    setServerContentText(null)
  }
})

it('replaces pending retries on a resource revision change and cancels them on app unmount', async () => {
  vi.useFakeTimers()
  const catalog = { species: [], skills: [], marks: [] }
  const oldUrl = 'https://assets.test/old-revision'
  const newUrl = 'https://assets.test/new-revision'
  registerMediaEnvironment(catalog, 'revision-1', [{ id: 'icon', source: oldUrl }])
  setServerContentText(catalog)
  const attempts: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    attempts.push(url)
    return new Response(null, { status: 503 })
  })
  const pinia = createPinia()
  const app = shallowMount({ render: () => null }, { global: { plugins: [pinia, [installMediaPreload, pinia]] } })
  try {
    await vi.advanceTimersByTimeAsync(500)
    registerMediaEnvironment(catalog, 'revision-2', [{ id: 'icon', source: newUrl }])
    await vi.advanceTimersByTimeAsync(1200)
    expect(attempts).toEqual([oldUrl, newUrl, newUrl])
  } finally {
    app.unmount()
    setServerContentText(null)
  }
  await vi.advanceTimersByTimeAsync(15_000)
  expect(attempts).toEqual([oldUrl, newUrl, newUrl])
})

it('starts the environment sweep on a direct local battle visit and keeps it running across navigation', async () => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/local-battle', name: 'LocalBattle', component: {} },
      { path: '/team-builder', name: 'TeamBuilder', component: {} },
    ],
  })
  await router.push('/local-battle')
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ schemaVersion: 1, backendOrigin: location.origin })))
  await loadDeploymentConfig()
  vi.spyOn(AppBootstrap.prototype, 'runAll').mockResolvedValue([])
  const read = Promise.withResolvers<Response>()
  const fetchMedia = vi.fn(() => read.promise)
  vi.stubGlobal('fetch', fetchMedia)
  const pinia = createPinia()
  const app = shallowMount(App, { global: { plugins: [router, pinia, [installMediaPreload, pinia], ElementPlus] } })
  try {
    const source = 'https://assets.test/unused-by-current-team'
    setPackMedia('local', [{ id: 'unused', source }], { species: [], skills: [], marks: [] })
    await vi.waitFor(() => expect(fetchMedia).toHaveBeenCalledWith(source, expect.anything()))
    const batch = mediaPreloadBatches.value.find(row => row.label === '环境全量预载')!
    expect(batch.state).toBe('active')
    await router.push('/team-builder')
    expect(batch.state).toBe('active')
    read.resolve(new Response('media'))
    await vi.waitFor(() => expect(batch.state).toBe('finished'))
    expect(batch.failed).toBe(0)
    expect(fetchMedia).toHaveBeenCalledOnce()
  } finally {
    app.unmount()
  }
})
