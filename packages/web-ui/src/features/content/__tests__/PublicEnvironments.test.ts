import { afterEach, expect, it, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { useAuthStore } from '@/stores/auth'
import PublicEnvironments from '../PublicEnvironments.vue'
import EnvironmentWorkspace from '../../management/EnvironmentWorkspace.vue'
const { list, read, readCatalog, applyEdit } = vi.hoisted(() => ({
  applyEdit: vi.fn(),
  list: vi.fn(),
  read: vi.fn(),
  readCatalog: vi.fn(),
}))
vi.mock('@/stores/auth', async () => {
  const { reactive } = await import('vue')
  const auth = reactive({ serverUrl: 'https://paired.example', serverGeneration: 0 })
  return { useAuthStore: () => auth }
})
vi.mock('@/services/serverEnvironment', async original => ({
  ...(await original<typeof import('@/services/serverEnvironment')>()),
  listServerEnvironments: list,
  readServerEnvironmentContent: read,
}))
vi.mock('@/services/preparedWebEnvironment', () => ({
  hasPreparedWebEnvironment: () => false,
  readPreparedWebCatalog: readCatalog,
}))
vi.mock('../../workshop/workshopSource', async original => ({
  ...(await original<typeof import('../../workshop/workshopSource')>()),
  applyBrowserPackageEdit: applyEdit,
}))
let page: ReturnType<typeof mount> | undefined
afterEach(() => {
  page?.unmount()
  for (const mock of [list, read, readCatalog]) mock.mockReset()
})
it('lists published environments and shows only the selected recipe packages', async () => {
  read.mockResolvedValue({ species: [], skills: [], marks: [] })
  list.mockResolvedValue([
    { id: 'a'.repeat(64), isDefault: true, packages: [{ name: '@test/base', version: '1.0', projectId: 'base' }] },
    {
      id: 'b'.repeat(64),
      executionPolicy: 'peer',
      packages: [{ name: '@test/custom', version: '2.0', projectId: 'custom' }],
    },
  ])
  page = mount(PublicEnvironments)
  await flushPromises()
  const detail = () => page!.get('[aria-label="公开环境详情"]')
  expect(detail().text()).toContain('@test/base')
  expect(detail().text()).not.toContain('@test/custom')
  await page.get('[aria-label="选择公开环境"]').findAll('button')[1]!.trigger('click')
  expect(detail().text()).toContain('@test/custom')
  expect(detail().text()).toContain('由玩家托管')
  expect(detail().text()).not.toContain('@test/base')
  expect(detail().text()).toContain('只读')
  expect(page.findAll('button').map(button => button.text())).toEqual(['默认环境', '环境 bbbbbbbb', '刷新'])
  expect(list).toHaveBeenCalledWith('https://paired.example', expect.any(Function), expect.any(AbortSignal))
})

it('shows the portable fingerprint and keeps the preview matched to the selected publication', async () => {
  const fingerprint = 'f'.repeat(64)
  const base = { name: '@test/base', version: '1.0', projectId: 'base', namespace: 'base' }
  const custom = { name: '@test/custom', version: '2.0', projectId: 'custom', namespace: 'custom' }
  list.mockResolvedValue([
    { id: 'a'.repeat(64), environmentVersion: fingerprint, packages: [base, custom] },
    { id: 'b'.repeat(64), packages: [custom] },
  ])
  let resolveOld!: (value: unknown) => void
  read
    .mockImplementationOnce(() => new Promise(resolve => (resolveOld = resolve)))
    .mockResolvedValueOnce({
      species: [{ id: 'base_pet' }, { id: 'custom:pet' }, { id: 'custom:pet2', name: '岩灵' }],
      skills: [{ id: 'custom:skill' }],
      marks: [{ id: 'unrelated:mark' }],
      locales: {
        defaultLocale: 'zh-CN',
        bundles: { 'zh-CN': { species: { 'custom:pet': { name: '冰灵' } } } },
      },
    })
  page = mount(PublicEnvironments)
  await flushPromises()
  const detail = () => page!.get('[aria-label="公开环境详情"]')
  expect(detail().get('.environment-fingerprint summary').text()).toBe('指纹 ' + fingerprint.slice(0, 8))
  expect(detail().get('.fingerprint-value code').text()).toBe(fingerprint)
  expect(detail().text()).toContain('正在读取内容预览')
  await page.get('[aria-label="选择公开环境"]').findAll('button')[1]!.trigger('click')
  await flushPromises()
  expect(read.mock.calls[0]![3].aborted).toBe(true)
  resolveOld({ species: [{ id: 'custom:old', name: '旧精灵' }], skills: [], marks: [] })
  await flushPromises()
  expect(detail().find('.environment-fingerprint').exists()).toBe(false)
  expect(detail().findAll('.package-entry')).toHaveLength(1)
  expect(detail().get('.package-preview summary').text()).toBe('2 只精灵 · 1 个技能 · 0 个印记')
  expect(detail().get('.package-preview dl').text()).toContain('冰灵、岩灵')
  expect(detail().text()).not.toContain('旧精灵')
})

it('uses workspace material for previews and keeps package versions when the preview is unavailable', async () => {
  const library = await import('@/services/browserWorkshopLibrary')
  const info = {
    id: 'workshop:training',
    name: '训练环境',
    gameplayRevision: 'g1',
    editRevision: 'edit-1',
    direct: [],
    environmentVersion: 'f'.repeat(64),
    packages: [{ name: '@arcadia-eternity/data-pack-base', version: '4.0.0' }],
  }
  const content = { species: [{ id: 'pet', name: '精灵甲' }], skills: [], marks: [] }
  vi.spyOn(library, 'listBrowserEnvironments').mockResolvedValue([info])
  const installation = vi.spyOn(library, 'readBrowserInstallation')
  installation.mockResolvedValueOnce({
    info,
    material: { content, runtime: { revision: 'g1', data: { species: [], skills: [], marks: [] } } } as never,
  })
  try {
    page = mount(PublicEnvironments, { props: { bundled: true, selection: info.id } })
    await flushPromises()
    expect(installation).toHaveBeenCalledWith(info.id)
    expect(read).not.toHaveBeenCalled()
    expect(page.get('.package-preview dl').text()).toContain('精灵甲')
    installation.mockRejectedValueOnce(new Error('offline'))
    await page
      .findAll('button')
      .find(button => button.text() === '刷新')!
      .trigger('click')
    await flushPromises()
    expect(page.get('[role="status"]').text()).toBe('无法读取内容预览')
    expect(page.get('.package-entry').text()).toContain('4.0.0')
  } finally {
    vi.mocked(library.listBrowserEnvironments).mockRestore()
    installation.mockRestore()
  }
})
it('reloads the public catalog only when the visible tab detects a new publication', async () => {
  vi.useFakeTimers()
  const id = 'a'.repeat(64)
  const before = { id, environmentVersion: '1'.repeat(64), packages: [] }
  const after = { ...before, environmentVersion: '2'.repeat(64) }
  list.mockResolvedValueOnce([before]).mockResolvedValueOnce([after])
  const probe = vi.fn().mockImplementation(async () => Response.json([[id, before.environmentVersion]]))
  vi.stubGlobal('fetch', probe)
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
  try {
    page = mount(PublicEnvironments)
    await flushPromises()
    await vi.advanceTimersByTimeAsync(30_000)
    expect(probe).not.toHaveBeenCalled()
    hidden.mockReturnValue(false)
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()
    expect(probe.mock.calls[0]?.[0]).toBe('https://paired.example/api/v1/environments/versions')
    expect(list).toHaveBeenCalledTimes(1)
    probe.mockResolvedValueOnce(Response.json([[id, after.environmentVersion]]))
    await vi.advanceTimersByTimeAsync(30_000)
    await flushPromises()
    expect(list).toHaveBeenCalledTimes(2)
    expect(page.get('.fingerprint-value code').text()).toBe(after.environmentVersion)
  } finally {
    page?.unmount()
    page = undefined
    hidden.mockRestore()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  }
})

it('drops late listings from the previous connection and derives usage from the new summary', async () => {
  const previous = Promise.withResolvers<unknown[]>()
  const current = { id: 'a'.repeat(64), environmentId: 'ranked', resourceRevision: 'new', packages: [] }
  list.mockReturnValueOnce(previous.promise).mockResolvedValueOnce([current])
  page = mount(PublicEnvironments, { props: { selection: null } })
  useAuthStore().serverGeneration++
  await flushPromises()
  expect(list.mock.calls[0]![2].aborted).toBe(true)
  previous.resolve([{ ...current, resourceRevision: 'old' }])
  await flushPromises()
  expect(page.emitted('catalog')!.at(-1)![0]).toMatchObject([
    { mediaScope: JSON.stringify(['https://paired.example', 'ranked', 'new']) },
  ])
  expect(read).not.toHaveBeenCalled()
})

it('aborts obsolete public requests on refresh and unmount', async () => {
  const signals: AbortSignal[] = []
  const resolvers: ((value: unknown[]) => void)[] = []
  list.mockImplementation((_url, _fetch, signal) => {
    signals.push(signal)
    return new Promise(resolve => resolvers.push(resolve))
  })
  page = mount(PublicEnvironments)
  await page.get('button').trigger('click')
  expect(signals[0]!.aborted).toBe(true)
  resolvers[0]!([{ id: 'obsolete', packages: [] }])
  resolvers[1]!([])
  await flushPromises()
  expect(page.text()).not.toContain('obsolete')
  expect(page.text()).toContain('服务器暂无公开环境')
  page.unmount()
  page = undefined
  expect(signals[1]!.aborted).toBe(true)
})

it('does not substitute a new publication for a pinned selection', async () => {
  const entry = { environmentId: 'friends', environmentName: '好友环境', packages: [] }
  list.mockResolvedValueOnce([{ ...entry, id: 'a'.repeat(64) }])
  page = mount(PublicEnvironments, { props: { selection: 'publication/' + 'a'.repeat(64) } })
  await flushPromises()
  expect(page.get('article code').text()).toBe('a'.repeat(64))
  list.mockResolvedValueOnce([{ ...entry, id: 'b'.repeat(64), environmentName: '更新后的好友环境' }])
  await page.get('button').trigger('click')
  await flushPromises()
  expect(page.find('article').exists()).toBe(false)
  await page.setProps({ selection: 'publication/' + 'b'.repeat(64) })
  expect(page.get('article code').text()).toBe('b'.repeat(64))
  expect(page.get('article h3').text()).toBe('更新后的好友环境')
})

it('offers editing and uninstall for a locally installed browser environment', async () => {
  const library = await import('@/services/browserWorkshopLibrary')
  const installed = {
    id: 'workshop:practice',
    name: '练习',
    environmentVersion: 'v1',
    gameplayRevision: 'g1',
    editRevision: 'edit-1',
    direct: [],
    packages: [],
  }
  const listing = vi.spyOn(library, 'listBrowserEnvironments').mockResolvedValue([installed])
  try {
    readCatalog.mockRejectedValue(new Error('网页发行目录离线'))
    page = mount(PublicEnvironments, { props: { bundled: true, selection: installed.id } })
    await flushPromises()
    const detail = page.get('[aria-label="浏览器环境详情"]')
    expect(detail.text()).not.toContain('只读')
    expect(detail.findAll('button').map(button => button.text())).toEqual(
      expect.arrayContaining(['新建环境', '编辑', '复制环境', '删除环境']),
    )
  } finally {
    listing.mockRestore()
  }
})

it('declares an earlier browser receipt as npm ranges and updates it through the shared workspace', async () => {
  const library = await import('@/services/browserWorkshopLibrary')
  const base = { name: '@arcadia-eternity/data-pack-base', version: '6.2.0' }
  const recipe = { name: '@demo/environment', version: '1.0.0' }
  const entry = {
    id: 'workshop:custom',
    name: '自建环境',
    external: false,
    environmentVersion: 'environment-1',
    gameplayRevision: 'gameplay-1',
    editRevision: 'edit-1',
    environmentPackage: recipe,
    packages: [recipe, base],
    direct: [recipe],
  }
  const listing = vi.spyOn(library, 'listBrowserEnvironments').mockResolvedValue([entry])
  const installation = vi.spyOn(library, 'readBrowserInstallation').mockResolvedValue({
    info: entry,
    material: {
      runtime: { data: { species: [], skills: [], marks: [] } },
      content: { species: [], skills: [], marks: [] },
      rules: { schemaVersion: 2 },
    } as never,
  })
  const apply = vi.fn()
  applyEdit.mockResolvedValue({ browserEnvironmentId: entry.id, plan: { changes: [], apply } })
  try {
    page = mount(PublicEnvironments, { props: { bundled: true, selection: entry.id } })
    await flushPromises()
    const workspace = page.getComponent(EnvironmentWorkspace)
    expect(workspace.props('environments')[0].document.packages).toEqual({
      [recipe.name]: recipe.version,
      [base.name]: '^6.2.0',
    })
    const notify = vi.fn()
    const plan = await workspace.props('updateDependencies')!(
      workspace.props('environments')[0]!,
      { versions: { [base.name]: '6.2.1' } },
      notify,
    )
    expect(applyEdit).toHaveBeenCalledWith(
      expect.objectContaining({ expectedRevision: 'edit-1', versions: { [base.name]: '6.2.1' } }),
    )
    expect(apply).not.toHaveBeenCalled()
    await plan.apply(notify)
    expect(apply).toHaveBeenCalledOnce()
    const pinned = library.browserWorkspaceSnapshot({ ...entry, dependencySpecs: { [base.name]: '6.2.0' } })
    expect(pinned.environment.document.packages[base.name]).toBe('6.2.0')
  } finally {
    listing.mockRestore()
    installation.mockRestore()
  }
})
