import { afterEach, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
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

const bodyButton = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent?.trim() === label)!

function desktop(handler: (input: { action: string } & Record<string, unknown>) => unknown) {
  const workshop = vi.fn(async (input: { action: string } & Record<string, unknown>) => {
    try {
      if (input.action === 'versions') return { result: { versions: versions[String(input.name)] } }
      return { result: await handler(input) }
    } catch (error) {
      return { error: { code: (error as Error).message } }
    }
  })
  const localEnvironment = vi.fn(async () => ({
    result: { operations: [{ id: 'op', status: 'succeeded', result: { environmentId: 'cup' } }] },
  }))
  vi.stubGlobal('arcadiaDesktop', { workshop, localEnvironment })
  return { workshop, localEnvironment }
}

it('filters projects, lists live versions, and installs a package from its Git source', async () => {
  const { workshop } = desktop(input => {
    if (input.action === 'registries') return { registries: [{ id: 'official', site: 'x', official: true }] }
    if (input.action === 'view') return summary()
    if (input.action === 'install') return { packageId: 'pkg-1' }
  })
  const page = mount(WorkshopPage, { props: { source: createWorkshopSource() }, attachTo: document.body })
  await flushPromises()
  const items = page.findAll('.workshop-card')
  expect(items.map(item => item.find('.card-title').text())).toEqual(['杯赛', '森林'])

  await page.get('input[aria-label="搜索工坊"]').setValue('精灵')
  expect(page.findAll('.workshop-card')).toHaveLength(1)
  await page.get('.workshop-card').trigger('click')
  await flushPromises()
  expect(workshop).toHaveBeenCalledWith({ action: 'versions', name: '@demo/forest' })
  expect(document.body.textContent).toContain('github.com/demo/forest')
  expect(document.querySelector('a[href="https://github.com/demo/forest/commit/' + commit + '"]')).not.toBeNull()
  bodyButton('安装').click()
  await flushPromises()
  expect(workshop).toHaveBeenCalledWith({ action: 'install', name: '@demo/forest', version: '1.0.0' })
  expect(document.body.textContent).toContain('已安装 森林 1.0.0')
  bodyButton('加入环境').click()
  expect(push).toHaveBeenCalledWith({ path: '/environments', query: { target: 'local', packageId: 'pkg-1' } })
  page.unmount()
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
  expect(bodyButton('安装').disabled).toBe(true)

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
  expect(bodyButton('安装').disabled).toBe(false)
  bodyButton('安装').click()
  await flushPromises()
  expect(workshop).toHaveBeenCalledWith({
    action: 'install',
    name: '@demo/environment-cup',
    version: '2.0.0',
    environmentId: 'cup',
  })
  expect(localEnvironment).toHaveBeenCalledWith({ action: 'snapshot' })
  expect(document.body.textContent).toContain('已安装 杯赛 2.0.0')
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
  expect(workshop).toHaveBeenCalledWith({ action: 'view', registry: 'community' })
  expect(workshop).toHaveBeenCalledWith({ action: 'refresh', registry: 'community' })
  await page.findAll('.workshop-card')[1]!.trigger('click')
  await flushPromises()
  expect(bodyButton('安装').disabled).toBe(false)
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
    expect(workshop).toHaveBeenCalledWith({ action: 'view' })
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
    expect(workshop).not.toHaveBeenCalledWith({ action: 'refresh', registry: 'community' })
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
