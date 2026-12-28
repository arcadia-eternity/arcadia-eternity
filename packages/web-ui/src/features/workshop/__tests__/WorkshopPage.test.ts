import { afterEach, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { OFFICIAL_WORKSHOP_SITES } from '@arcadia-eternity/pack-loader/workshop'
import type { WorkshopVersion } from '@arcadia-eternity/pack-loader/workshop'
import WorkshopPage from '../WorkshopPage.vue'
import { browserCacheStore, createWorkshopSource, workshopError } from '../workshopSource'
import type { WorkshopSummary } from '@/types/workshop'

const push = vi.fn()
vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }))
afterEach(() => {
  vi.unstubAllGlobals()
  push.mockReset()
})

const commit = 'b'.repeat(40)
const summary = (overrides: Partial<WorkshopSummary> = {}): WorkshopSummary => ({
  registry: 'official',
  official: true,
  freshness: 'fresh',
  checkedAt: '2026-11-27T00:00:00.000Z',
  projects: [
    {
      id: 'demo.forest',
      kind: 'package',
      name: '@demo/forest',
      source: { type: 'git', url: 'https://github.com/demo/forest' },
      title: '森林',
      summary: '森林精灵',
      authors: ['demo'],
      tags: ['精灵'],
      official: false,
      featured: false,
    },
    {
      id: 'demo.cup',
      kind: 'environment',
      name: '@demo/environment-cup',
      source: { type: 'npm' },
      title: '杯赛',
      summary: '',
      authors: ['demo'],
      tags: [],
      official: false,
      featured: true,
    },
  ],
  revocations: [{ name: '@demo/forest', version: '1.1.0', reason: '数值错误', revokedAt: '2026-11-26T00:00:00.000Z' }],
  revokedInstalled: [],
  ...overrides,
})
const versions: Record<string, { version: string; commit?: string }[]> = {
  '@demo/forest': [{ version: '1.0.0', commit }],
  '@demo/environment-cup': [{ version: '2.0.0' }],
}

function observeCards() {
  type Notify = (entries: { target: Element; isIntersecting: boolean }[]) => void
  const observers = new Map<Element, Notify>()
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(private notify: Notify) {}
      observe(target: Element) {
        observers.set(target, this.notify)
      }
      unobserve(target: Element) {
        observers.delete(target)
      }
      disconnect() {}
    },
  )
  return (cards: { element: Element }[], isIntersecting = true) => {
    for (const { element } of cards) observers.get(element)?.([{ target: element, isIntersecting }])
  }
}

const bodyButton = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent?.trim() === label)!

function desktop(handler: (input: { action: string } & Record<string, unknown>) => unknown) {
  const workshop = vi.fn(async (input: { action: string } & Record<string, unknown>) => {
    try {
      if (input.action === 'git-status') return { result: (await handler(input)) ?? { gitAvailable: true } }
      if (input.action === 'versions') return { result: { versions: versions[String(input.name)] } }
      return { result: await handler(input) }
    } catch (error) {
      return { error: { code: (error as Error).message } }
    }
  })
  const localEnvironment = vi.fn(async (input: { action: string }) => ({
    result:
      input.action !== 'snapshot'
        ? { operationId: 'op' }
        : {
            environments: [{ document: { id: 'cup', name: '杯赛' }, revision: 'v1' }],
            operations: [{ id: 'op', status: 'succeeded', result: { environmentId: 'cup' } }],
          },
  }))
  vi.stubGlobal('arcadiaDesktop', {
    workshop,
    localEnvironment,
    contentPackageAction: vi.fn(),
    listContentPackages: async () => ({ packages: [{ id: 'pkg-1', name: '@demo/forest', version: '1.0.0' }] }),
  })
  return { workshop, localEnvironment }
}

async function chooseCup() {
  const picker = document.querySelector<HTMLSelectElement>('select[aria-label="目标环境"]')!
  picker.value = 'cup'
  picker.dispatchEvent(new Event('change'))
  await flushPromises()
}

it('filters projects, lists live versions, and installs a package from its Git source', async () => {
  const { workshop, localEnvironment } = desktop(input => {
    if (input.action === 'registries') return { registries: [{ id: 'official', site: 'x', official: true }] }
    if (input.action === 'view') return summary()
    if (input.action === 'install') {
      // A settings change during acquisition must not switch the registry for this offline join.
      vi.stubGlobal('localStorage', {
        getItem: (key: string) => (key === 'arcadia.package-sources.use-mirrors' ? 'false' : null),
      })
      return { packageId: 'pkg-1' }
    }
  })
  const page = mount(WorkshopPage, { props: { source: createWorkshopSource() }, attachTo: document.body })
  await flushPromises()
  const items = page.findAll('.workshop-card')
  expect(items.map(item => item.find('.card-title').text())).toEqual(['杯赛', '森林'])

  await page.get('input[aria-label="搜索工坊"]').setValue('精灵')
  expect(page.findAll('.workshop-card')).toHaveLength(1)
  await page.get('.workshop-card').trigger('click')
  await flushPromises()
  expect(workshop).toHaveBeenCalledWith({
    packageSources: {
      npmRegistry: 'https://registry.npmmirror.com/',
      githubGitMirror: 'https://gitclone.com/github.com/',
    },
    action: 'versions',
    name: '@demo/forest',
    expectedSource: 'https://github.com/demo/forest',
  })
  expect(document.body.textContent).toContain('github.com/demo/forest')
  expect(document.querySelector('a[href="https://github.com/demo/forest/commit/' + commit + '"]')).not.toBeNull()
  expect(bodyButton('加入环境').disabled).toBe(true)
  expect(document.querySelector('select[aria-label="目标环境"] option[value="+"]')).not.toBeNull()
  await chooseCup()
  bodyButton('加入环境').click()
  await flushPromises()
  expect(workshop).toHaveBeenCalledWith({
    packageSources: {
      npmRegistry: 'https://registry.npmmirror.com/',
      githubGitMirror: 'https://gitclone.com/github.com/',
    },
    action: 'install',
    name: '@demo/forest',
    version: '1.0.0',
    expectedSource: 'https://github.com/demo/forest',
  })
  expect(localEnvironment).toHaveBeenCalledWith({
    action: 'add-package',
    environmentId: 'cup',
    expectedRevision: 'v1',
    name: '@demo/forest',
    version: '1.0.0',
    allowDownload: false,
    packageSources: {
      npmRegistry: 'https://registry.npmmirror.com/',
      githubGitMirror: 'https://gitclone.com/github.com/',
    },
  })
  expect(document.body.textContent).toContain('森林 已加入本地客户端环境「杯赛」')
  bodyButton('查看环境').click()
  expect(push).toHaveBeenCalledWith({ path: '/environments', query: { target: 'local', environmentId: 'cup' } })
  page.unmount()
})

it('copies a read-only desktop environment before joining a workshop package', async () => {
  const { workshop } = desktop(input => {
    if (input.action === 'registries') return { registries: [{ id: 'official', site: 'x', official: true }] }
    if (input.action === 'view') return summary()
    if (input.action === 'install') return { packageId: 'pkg-1' }
  })
  const source = {
    readOnly: true,
    revision: 'v1',
    document: { id: 'cup', name: '杯赛', packages: { existing: '2.0.0' }, rules: { schemaVersion: 2 }, sources: [] },
  }
  const request = vi.fn(async ({ action }: Record<string, unknown>) => ({
    result:
      action === 'snapshot'
        ? { environments: [source], operations: [{ id: 'op', status: 'succeeded' }] }
        : { operationId: 'op' },
  }))
  window.arcadiaDesktop!.localEnvironment = request
  const page = mount(WorkshopPage, { props: { source: createWorkshopSource() }, attachTo: document.body })
  try {
    await flushPromises()
    await page.findAll('.workshop-card')[1]!.trigger('click')
    await flushPromises()
    await chooseCup()
    bodyButton('复制并加入').click()
    await flushPromises()
    expect(workshop).toHaveBeenCalledWith(expect.objectContaining({ action: 'install', name: '@demo/forest' }))
    expect(request).toHaveBeenCalledWith({
      action: 'apply',
      copyFrom: 'cup',
      copyFromRevision: 'v1',
      expectedRevision: null,
      allowDownload: false,
      packageSources: {
        npmRegistry: 'https://registry.npmmirror.com/',
        githubGitMirror: 'https://gitclone.com/github.com/',
      },
      document: {
        ...source.document,
        id: expect.stringMatching(/^cup-copy-/),
        name: '杯赛 副本',
        packages: { existing: '2.0.0', '@demo/forest': '1.0.0' },
      },
    })
    expect(document.body.textContent).toContain('森林 已加入本地客户端环境「杯赛 副本」')
  } finally {
    page.unmount()
  }
})

it('guides blocked Git installs and restores the current project when the user returns', async () => {
  let gitAvailable = false
  const { workshop } = desktop(input => {
    if (input.action === 'git-status') return { gitAvailable }
    if (input.action === 'registries') return { registries: [{ id: 'official', site: 'x', official: true }] }
    if (input.action === 'view') return summary()
    if (input.action === 'install') throw new Error('Package installation failed')
  })
  const openGuide = vi.fn(async () => {})
  window.arcadiaDesktop!.openGitInstallGuide = openGuide
  const page = mount(WorkshopPage, { props: { source: createWorkshopSource() }, attachTo: document.body })
  try {
    await flushPromises()
    const guide = 'a[href="https://git-scm.com/install/"]'
    await page.get(guide).trigger('click')
    expect(openGuide).toHaveBeenCalledOnce()
    expect(page.text()).not.toContain('重新检测')
    const [cup, forest] = page.findAll('.workshop-card')
    await cup!.trigger('click')
    await flushPromises()
    expect(document.querySelector('.install-box a')).toBeNull()
    bodyButton('安装到本地客户端').click()
    await flushPromises()
    expect(document.querySelector('.install-box')!.textContent).toContain('如果包中含有 Git 依赖')
    await forest!.trigger('click')
    await flushPromises()
    expect(workshop).not.toHaveBeenCalledWith(expect.objectContaining({ action: 'versions', name: '@demo/forest' }))
    expect(document.querySelector('.install-box .install-row')).toBeNull()
    expect(document.body.textContent).toContain('安装此项目需要 Git')
    expect(document.body.textContent).not.toContain('Package installation failed')
    bodyButton('重新检测').click()
    await flushPromises()
    expect(document.body.textContent).toContain('如果已经装好')
    gitAvailable = true
    window.dispatchEvent(new Event('focus'))
    await flushPromises()
    await chooseCup()
    expect(bodyButton('加入环境').disabled).toBe(false)
    expect(document.querySelector('.install-box a')).toBeNull()
    expect(workshop).toHaveBeenCalledWith(expect.objectContaining({ action: 'versions', name: '@demo/forest' }))
  } finally {
    page.unmount()
  }
})

it('waits for the environment operation and blocks installs from a stale index', async () => {
  let freshness: 'fresh' | 'stale' = 'stale'
  const { workshop, localEnvironment } = desktop(input => {
    if (input.action === 'registries') return { registries: [{ id: 'official', site: 'x', official: true }] }
    if (input.action === 'view' || input.action === 'refresh') return summary({ freshness })
    if (input.action === 'install') return { operationId: 'op' }
  })
  const page = mount(WorkshopPage, { props: { source: createWorkshopSource() }, attachTo: document.body })
  await flushPromises()
  expect(page.text()).toContain('离线')
  await page.findAll('.workshop-card')[0]!.trigger('click')
  await flushPromises()
  expect(bodyButton('安装到本地客户端').disabled).toBe(true)

  freshness = 'fresh'
  await page
    .findAll('button')
    .find(button => button.text() === '刷新')!
    .trigger('click')
  await flushPromises()
  const target = document.querySelector<HTMLInputElement>('input[aria-label="环境标识"]')!
  target.value = 'cup'
  target.dispatchEvent(new Event('input'))
  await flushPromises()
  expect(bodyButton('安装到本地客户端').disabled).toBe(false)
  bodyButton('安装到本地客户端').click()
  await flushPromises()
  expect(workshop).toHaveBeenCalledWith({
    packageSources: {
      npmRegistry: 'https://registry.npmmirror.com/',
      githubGitMirror: 'https://gitclone.com/github.com/',
    },
    action: 'install',
    name: '@demo/environment-cup',
    version: '2.0.0',
    expectedSource: 'npm',
    environmentId: 'cup',
  })
  expect(localEnvironment).toHaveBeenCalledWith({ action: 'snapshot' })
  expect(document.body.textContent).toContain('杯赛 2.0.0 已安装到本地客户端')
  bodyButton('查看环境').click()
  expect(push).toHaveBeenCalledWith({ path: '/environments', query: { target: 'local', environmentId: 'cup' } })
  page.unmount()
})

it('adds and switches to a third-party registry, refreshing its stale view before install', async () => {
  let registries = [{ id: 'official', site: 'x', official: true }]
  const { workshop } = desktop(input => {
    if (input.action === 'registries') return { registries }
    if (input.action === 'view')
      return input.registry === 'community' ? summary({ registry: 'community', freshness: 'stale' }) : summary()
    if (input.action === 'refresh') return summary({ registry: 'community' })
    if (input.action === 'preview-registry')
      return {
        id: 'community',
        site: 'https://community.example/',
        projects: 4,
        generatedAt: '2026-11-01T00:00:00.000Z',
      }
    if (input.action === 'add-registry') {
      registries = [...registries, { id: 'community', site: String(input.site), official: false }]
      return { id: 'community' }
    }
  })
  const page = mount(WorkshopPage, { props: { source: createWorkshopSource() }, attachTo: document.body })
  await flushPromises()
  await page
    .findAll('button')
    .find(button => button.text() === '工坊源')!
    .trigger('click')
  await flushPromises()
  const input = document.querySelector<HTMLInputElement>('input[aria-label="工坊源地址"]')!
  input.value = 'https://community.example'
  input.dispatchEvent(new Event('input'))
  await flushPromises()
  bodyButton('读取').click()
  await flushPromises()
  expect(document.body.textContent).toContain('community')
  bodyButton('添加').click()
  await flushPromises()
  expect(workshop).toHaveBeenCalledWith({ action: 'add-registry', site: 'https://community.example/', id: 'community' })
  expect(workshop).toHaveBeenCalledWith(expect.objectContaining({ action: 'view', registry: 'community' }))
  expect(workshop).toHaveBeenCalledWith(expect.objectContaining({ action: 'refresh', registry: 'community' }))
  await page.findAll('.workshop-card')[1]!.trigger('click')
  await flushPromises()
  await chooseCup()
  expect(bodyButton('加入环境').disabled).toBe(false)
  page.unmount()
})

it.each(['resolve', 'reject'] as const)('ignores a late registry view that will %s after switching', async outcome => {
  const pending = Promise.withResolvers<WorkshopSummary>()
  const { workshop } = desktop(input => {
    if (input.action === 'registries')
      return {
        registries: [
          { id: 'official', site: 'x', official: true },
          { id: 'community', site: 'y', official: false },
        ],
      }
    if (input.action === 'view')
      return input.registry === 'community'
        ? summary({ registry: 'community', projects: [summary().projects[1]!] })
        : pending.promise
  })
  const page = mount(WorkshopPage, { props: { source: createWorkshopSource() }, attachTo: document.body })
  try {
    await flushPromises()
    expect(workshop).toHaveBeenCalledWith(expect.objectContaining({ action: 'view' }))
    await page.getComponent({ name: 'ElSelect' }).vm.$emit('update:modelValue', 'community')
    await flushPromises()
    const assertCommunity = () => {
      expect(page.findAll('.card-title').map(card => card.text())).toEqual(['杯赛'])
      expect(page.find('[role="alert"]').exists()).toBe(false)
    }
    assertCommunity()
    if (outcome === 'resolve') pending.resolve(summary({ freshness: 'stale' }))
    else pending.reject(new Error('WORKSHOP_INDEX_UNAVAILABLE'))
    await flushPromises()
    assertCommunity()
    expect(workshop).not.toHaveBeenCalledWith(expect.objectContaining({ action: 'refresh', registry: 'community' }))
  } finally {
    page.unmount()
  }
})

it('maps workshop error codes and caches the browser index', async () => {
  expect(workshopError({ code: 'WORKSHOP_RELEASE_REVOKED' })).toBe('此版本已被撤销。')
  expect(workshopError(new Error('GIT_REQUIRED: Install Git'))).toContain('Git')
  const store = browserCacheStore(window.localStorage)
  const cache = { index: { registry: 'official' }, site: 'https://x/', checkedAt: '2026-11-01T00:00:00.000Z' }
  await store.write('official', cache as never)
  expect(await store.read('official')).toEqual(cache)
  window.localStorage.clear()
})

it('keeps offline discovery available with illustrated covers when version lookups fail', async () => {
  const intersect = observeCards()
  const site = OFFICIAL_WORKSHOP_SITES[0]
  const { projects, revocations } = summary()
  const checkedAt = '2026-11-01T00:00:00.000Z'
  await browserCacheStore().write('official', {
    index: { type: 'index', spec: 2, registry: 'official', projects, revocations, generatedAt: checkedAt },
    site,
    checkedAt,
  })
  const fetch = vi.fn(async (_url: URL) => {
    throw new TypeError('Offline')
  })
  vi.stubGlobal('fetch', fetch)
  const page = mount(WorkshopPage, { props: { source: createWorkshopSource() }, attachTo: document.body })
  try {
    await flushPromises()
    const cards = page.findAll('.workshop-grid > li')
    expect(cards).toHaveLength(2)
    expect(page.text()).toContain('离线')
    intersect(cards)
    await flushPromises()
    expect(fetch.mock.calls.map(([url]) => url.pathname).every(path => path.endsWith('/index.json'))).toBe(true)
    expect(page.findAll('.workshop-card .fallback')).toHaveLength(2)
    await cards[0]!.get('button').trigger('click')
    await flushPromises()
    expect(document.querySelector('.detail .fallback')).not.toBeNull()
    expect(document.querySelector('.detail img')).toBeNull()
  } finally {
    page.unmount()
    window.localStorage.clear()
  }
})

it('uses live version choices in detail even when card previews are absent', async () => {
  const intersect = observeCards()
  desktop(input => {
    if (input.action === 'registries') return { registries: [{ id: 'official', site: 'x', official: true }] }
    if (input.action === 'view') return summary()
  })
  const source = createWorkshopSource()
  const getVersions = vi
    .spyOn(source, 'versions')
    .mockImplementation(async (_registry, name) =>
      name === '@demo/forest' ? [{ version: '1.1.0' }, ...versions[name]!, { version: '0.9.0' }] : versions[name]!,
    )
  const page = mount(WorkshopPage, { props: { source }, attachTo: document.body })
  try {
    await flushPromises()
    expect(getVersions).not.toHaveBeenCalled()
    intersect(page.findAll('.workshop-grid > li'))
    await flushPromises()
    const [cup, forest] = page.findAll('.workshop-card')
    const base = 'https://cdn.jsdelivr.net/'
    const forestCover = `${base}gh/demo/forest@${commit}/workshop-cover.png`
    expect(forest!.find('.fallback').exists()).toBe(true)
    expect(cup!.find('.fallback').exists()).toBe(true)
    expect(getVersions).not.toHaveBeenCalled()
    await forest!.trigger('click')
    await flushPromises()
    expect(getVersions.mock.calls.filter(([, name]) => name === '@demo/forest')).toHaveLength(1)
    expect(document.querySelector('.detail img')?.getAttribute('src')).toBe(forestCover)
    expect(document.querySelector('.detail img')?.getAttribute('loading')).toBe('eager')
    const select = page.getComponent({ name: 'ElSelect' })
    await select.vm.$emit('update:modelValue', '0.9.0')
    const image = document.querySelector<HTMLImageElement>('.detail img')!
    expect(image.src).toBe(`${base}gh/demo/forest@v0.9.0/workshop-cover.png`)
    image.dispatchEvent(new Event('error'))
    await flushPromises()
    expect(document.querySelector('.detail img')).toBeNull()
    expect(document.querySelector('.detail .fallback')).not.toBeNull()
    expect(forest!.find('.fallback').exists()).toBe(true)
    await select.vm.$emit('update:modelValue', '1.0.0')
    expect(document.querySelector('.detail img')?.getAttribute('src')).toBe(forestCover)
  } finally {
    page.unmount()
  }
})

it('scrolls a cold 100-project registry with one preview document, bounded thumbnails, and zero version or original requests', async () => {
  const intersect = observeCards()
  const fixture = summary()
  const npm = fixture.projects[1]!
  const site = 'https://registry.example.org/'
  fixture.projects = Array.from({ length: 100 }, (_, i) => {
    const id = `item-${String(i).padStart(3, '0')}`
    return { ...npm, id: `demo.${id}`, name: `@demo/${id}`, title: id }
  })
  fixture.revocations = [{ name: '@demo/item-003', version: '*', reason: 'broken', revokedAt: fixture.checkedAt! }]
  const { workshop } = desktop(input => {
    if (input.action === 'registries') return { registries: [{ id: 'official', site, official: true }] }
    if (input.action === 'view') return fixture
  })
  const source = createWorkshopSource()
  const getVersions = vi.spyOn(source, 'versions')
  const previews = Object.fromEntries(
    fixture.projects.map(({ id, name, source }) => [id, { name, source, version: '1.0.0' }]),
  )
  previews['demo.item-004']!.name = '@demo/unrelated'
  const manifest = JSON.stringify({ version: 1, projects: previews })
  const held = new Map<string, ReturnType<typeof Promise.withResolvers<Response>>>()
  const fetch = vi.fn((url: string, options: RequestInit) => {
    if (url === site + 'previews.json') return Promise.resolve(new Response(manifest))
    const pending = Promise.withResolvers<Response>()
    held.set(url, pending)
    options.signal?.addEventListener('abort', () => pending.reject(new DOMException('Aborted', 'AbortError')), {
      once: true,
    })
    return pending.promise
  })
  vi.stubGlobal('fetch', fetch)
  const png = Uint8Array.from(
    Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP43xH6HwAHQgLcG8PlNAAAAABJRU5ErkJggg==',
      'base64',
    ),
  )
  const create = vi.fn(() => 'blob:workshop-thumbnail')
  const revoke = vi.fn()
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = create
      static revokeObjectURL = revoke
    },
  )
  const page = mount(WorkshopPage, { props: { source } })
  try {
    await flushPromises()
    const cards = page.findAll('.workshop-grid > li')
    expect(cards).toHaveLength(100)
    expect(fetch).toHaveBeenCalledTimes(1)
    const visible = cards.slice(0, 6)
    intersect(visible)
    intersect(visible)
    await flushPromises()
    expect(fetch).toHaveBeenCalledTimes(4)
    const first = [...held.values()][0]!
    first.resolve(new Response(png))
    await flushPromises()
    expect(cards[0]!.get('img').attributes('src')).toBe('blob:workshop-thumbnail')
    expect(create.mock.calls).toHaveLength(1)
    intersect(visible, false)
    intersect(cards.slice(20, 23))
    await flushPromises()
    expect(revoke).toHaveBeenCalledWith('blob:workshop-thumbnail')
    const urls = fetch.mock.calls.map(([url]) => url)
    expect(urls.filter(url => url.endsWith('/previews.json'))).toHaveLength(1)
    expect(urls.some(url => url.includes('item-020@'))).toBe(true)
    expect(urls.some(url => /item-00[34]@/.test(url))).toBe(false)
    expect(urls.slice(1).every(url => url.endsWith('/workshop-cover-thumb.png'))).toBe(true)
    expect(urls.some(url => url.endsWith('/workshop-cover.png'))).toBe(false)
    expect(getVersions).not.toHaveBeenCalled()
    expect(workshop.mock.calls.filter(([input]) => input.action === 'view')).toHaveLength(1)
    expect(
      fetch.mock.calls.every(
        ([, options]) =>
          options.credentials === 'omit' && options.referrerPolicy === 'no-referrer' && options.redirect === 'error',
      ),
    ).toBe(true)
  } finally {
    page.unmount()
  }
})

it('retries an expired missing preview on Refresh without switching registries', async () => {
  const intersect = observeCards()
  const site = 'https://registry.example.org/'
  desktop(input => {
    if (input.action === 'registries') return { registries: [{ id: 'official', site, official: true }] }
    if (input.action === 'view' || input.action === 'refresh') return summary()
  })
  const project = summary().projects[1]!
  const thumbnail = 'https://cdn.jsdelivr.net/npm/@demo/environment-cup@2.0.0/workshop-cover-thumb.png'
  let now = Date.now()
  const clock = vi.spyOn(Date, 'now').mockImplementation(() => now)
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(
      Response.json({
        version: 1,
        projects: {
          [project.id]: {
            name: project.name,
            source: project.source,
            version: '2.0.0',
          },
        },
      }),
    )
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
  vi.stubGlobal('fetch', fetch)
  const page = mount(WorkshopPage, { props: { source: createWorkshopSource() } })
  try {
    await flushPromises()
    intersect(page.findAll('.workshop-grid > li'))
    await page.get('button[aria-label="刷新"]').trigger('click')
    await flushPromises()
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([site + 'previews.json'])

    now += 30_001
    await page.get('button[aria-label="刷新"]').trigger('click')
    await flushPromises()
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([site + 'previews.json', site + 'previews.json', thumbnail])
  } finally {
    page.unmount()
    clock.mockRestore()
  }
})

it('ignores late previews from the previous registry and never probes old registries without previews', async () => {
  const intersect = observeCards()
  const official = 'https://registry.example.org/'
  const community = 'https://registry.example.net/'
  desktop(input => {
    if (input.action === 'registries')
      return {
        registries: [
          { id: 'official', site: official, official: true },
          { id: 'community', site: community, official: false },
        ],
      }
    if (input.action === 'view') return input.registry === 'community' ? summary({ registry: 'community' }) : summary()
  })
  const pending = Promise.withResolvers<Response>()
  const fetch = vi.fn((url: string, _options: RequestInit) =>
    url === official + 'previews.json' ? pending.promise : Promise.resolve(new Response(null, { status: 404 })),
  )
  vi.stubGlobal('fetch', fetch)
  const source = createWorkshopSource()
  const getVersions = vi.spyOn(source, 'versions')
  const page = mount(WorkshopPage, { props: { source } })
  try {
    await flushPromises()
    intersect(page.findAll('.workshop-grid > li'))
    await page.getComponent({ name: 'ElSelect' }).vm.$emit('update:modelValue', 'community')
    await flushPromises()
    intersect(page.findAll('.workshop-grid > li'))
    const project = summary().projects[1]!
    pending.resolve(
      Response.json({
        version: 1,
        projects: {
          [project.id]: {
            name: project.name,
            source: project.source,
            version: '2.0.0',
          },
        },
      }),
    )
    await flushPromises()
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([official + 'previews.json', community + 'previews.json'])
    expect(fetch.mock.calls[0]![1].signal?.aborted).toBe(true)
    expect(page.findAll('.workshop-card .fallback')).toHaveLength(2)
    expect(getVersions).not.toHaveBeenCalled()
  } finally {
    page.unmount()
  }
})

it('ignores a version lookup after switching to a project with a different source', async () => {
  desktop(input => {
    if (input.action === 'registries') return { registries: [{ id: 'official', site: 'x', official: true }] }
    if (input.action === 'view') return summary()
  })
  const source = createWorkshopSource()
  const pending = Promise.withResolvers<WorkshopVersion[]>()
  vi.spyOn(source, 'versions').mockImplementation(async (_registry, name) =>
    name === '@demo/forest' ? pending.promise : [{ version: '2.0.0' }],
  )
  const page = mount(WorkshopPage, { props: { source }, attachTo: document.body })
  try {
    await flushPromises()
    const [cup, forest] = page.findAll('.workshop-card')
    await forest!.trigger('click')
    expect(document.querySelector('.detail img')).toBeNull()
    await cup!.trigger('click')
    await flushPromises()
    const cupCover = 'https://cdn.jsdelivr.net/npm/@demo/environment-cup@2.0.0/workshop-cover.png'
    expect(document.querySelector('.detail img')?.getAttribute('src')).toBe(cupCover)
    pending.resolve([{ version: '1.0.0', commit }])
    await flushPromises()
    expect(document.querySelector('.detail img')?.getAttribute('src')).toBe(cupCover)
  } finally {
    page.unmount()
  }
})

it('shows the fallback when desktop rejects a stale project source', async () => {
  const intersect = observeCards()
  const workshop = vi.fn(async (input: { action: string }) => {
    if (input.action === 'registries')
      return { result: { registries: [{ id: 'official', site: 'x', official: true }] } }
    if (input.action === 'view') return { result: summary({ projects: [summary().projects[0]!] }) }
    return { error: { code: 'WORKSHOP_VERSION_SOURCE_CHANGED' } }
  })
  vi.stubGlobal('arcadiaDesktop', { workshop })
  const page = mount(WorkshopPage, { props: { source: createWorkshopSource() }, attachTo: document.body })
  try {
    await flushPromises()
    intersect(page.findAll('.workshop-grid > li'))
    await flushPromises()
    expect(page.find('.workshop-card .fallback').exists()).toBe(true)
    await page.get('.workshop-card').trigger('click')
    await flushPromises()
    expect(document.querySelector('.detail .fallback')).not.toBeNull()
    expect(document.querySelector('.detail img')).toBeNull()
    expect(document.body.textContent).toContain('项目来源已更改，请刷新后重试。')
  } finally {
    page.unmount()
  }
})
