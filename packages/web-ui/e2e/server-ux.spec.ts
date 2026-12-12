import { expect, test } from 'playwright/test'
import { createSingleProcessApp } from '../../server/src/runtime/app'

let server: ReturnType<typeof createSingleProcessApp>
let hostUrl: string

test.beforeAll(async ({}, testInfo) => {
  const origin = new URL(testInfo.project.use.baseURL!).origin
  server = createSingleProcessApp({ port: 0, host: '127.0.0.1', corsOrigins: [origin] })
  await server.start()
  hostUrl = `http://127.0.0.1:${server.address!.port}`
})
test.afterAll(async () => {
  await server?.stop()
})

test.beforeEach(async ({ page }) => {
  await page.addInitScript(hostUrl => {
    let snapshot: Record<string, unknown> = { host: { status: 'idle' }, phase: 'idle', configured: false }
    const calls: unknown[] = []
    Object.assign(window, { serverUxCalls: calls })
    const server = {
      id: 'desktop-test',
      name: '朋友联机',
      revision: 1,
      workspaceId: 'workspace',
      status: 'running',
      draining: false,
    }
    Object.defineProperty(window, 'arcadiaDesktop', {
      value: {
        getBackendConfig: async () => ({ schemaVersion: 1, backendOrigin: location.origin, autoConnect: false }),
        getLocalServerPort: async () => null,
        prepareLocalContent: async () => ({
          token: 'test-metadata',
          content: { species: [], skills: [], marks: [] },
          environment: { revision: 'test', data: { species: [], skills: [], marks: [] }, modules: [] },
        }),
        releaseLocalContent: async () => {},
        getAppVersion: async () => 'test',
        listCachedPets: async () => [],
        getLocalBattleStatus: async () => structuredClone(snapshot.host),
        openServerWebsite: async (input: unknown) => {
          calls.push({ website: input })
        },
        openRemotePlay: async (input: unknown) => {
          calls.push(input)
        },
        localServer: async (input: { action: string; configuration?: unknown }) => {
          if (input.action === 'status') return structuredClone(snapshot)
          calls.push(input)
          if (input.action === 'start') {
            snapshot = { ...snapshot, phase: 'preparing' }
            await new Promise(resolve => setTimeout(resolve, 100))
            snapshot = {
              configured: true,
              phase: 'ready',
              host: {
                status: 'running',
                url: hostUrl,
                serverId: 'desktop-test',
                projectName: 'official',
                network: {
                  host: '0.0.0.0',
                  port: 8102,
                  scope: 'network',
                  inviteUrls: ['http://192.168.1.23:8102'],
                  availableHosts: ['192.168.1.23'],
                },
              },
            }
          } else if (input.action === 'stop') snapshot = { configured: true, phase: 'idle', host: { status: 'idle' } }
          return structuredClone(snapshot)
        },
        managementRequest: async (input: { path: string }) => {
          const response =
            input.path === '/session'
              ? { principalId: 'owner', serverId: server.id, workspaceId: 'workspace' }
              : input.path === '/capabilities'
                ? {
                    serverId: server.id,
                    workspaceId: 'workspace',
                    supportedFeatures: ['server.bindings'],
                    isAdministrator: true,
                    resourceRestrictions: [],
                  }
                : input.path === '/servers'
                  ? { servers: [server] }
                  : input.path === '/workspaces'
                    ? { workspaces: [] }
                    : input.path.endsWith('/bindings')
                      ? { bindings: [] }
                      : {}
          return { status: 200, body: response }
        },
      },
    })
  }, hostUrl)
})

for (const width of [1280, 390]) {
  test(`home → host → manage is visible and never opens a file chooser (${width})`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 })
    let fileChoosers = 0
    page.on('filechooser', () => fileChoosers++)
    await page.goto('/')
    await page.getByRole('heading', { name: '对战大厅', exact: true }).waitFor()
    await expect(page.getByText('初始化中', { exact: true })).not.toBeVisible()
    await expect(page.getByRole('heading', { name: '私人房间', exact: true })).toBeVisible()
    await page.screenshot({ path: testInfo.outputPath('home.png'), fullPage: true })
    await page.getByRole('button', { name: '在本机开服', exact: true }).click()
    await expect(page.getByRole('button', { name: '进入本机大厅', exact: true })).toBeVisible()
    await expect(page.getByText('http://192.168.1.23:8102', { exact: true })).toBeVisible()
    await expect(page.getByTestId('current-server-address')).toHaveText(hostUrl)
    await expect(page.getByTestId('server-connection')).toContainText('已连接')
    expect(fileChoosers).toBe(0)
    expect(await page.evaluate(() => (window as unknown as { serverUxCalls: unknown[] }).serverUxCalls)).toEqual([
      { action: 'start', configuration: { name: '我的服务器', scope: 'lan', port: 8102 } },
    ])
    expect(await page.locator('main.server-page').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
    await page.screenshot({ path: testInfo.outputPath('server-running.png'), fullPage: true })
    await page.getByRole('link', { name: '管理后台', exact: true }).click()
    await expect(page.getByRole('banner')).toBeVisible()
    await expect(page.getByText('正在读取管理能力…', { exact: true })).not.toBeVisible()
    if (width < 800) await page.getByRole('button', { name: '管理菜单', exact: true }).click()
    const menu = page.getByRole('menubar', { name: '管理功能' })
    await expect(menu).toBeVisible()
    if (width < 800) await menu.getByRole('menuitem', { name: '概览', exact: true }).click()
    await expect(page.getByRole('heading', { name: '朋友联机', exact: true })).toBeVisible()
    await page.screenshot({ path: testInfo.outputPath('management.png'), fullPage: true })
    await page.getByRole('link', { name: '返回服务器页', exact: true }).click()
    await page.getByRole('button', { name: '等待对局结束后停止', exact: true }).click()
    await expect(page.getByRole('button', { name: '使用已保存配置启动', exact: true })).toBeVisible()
  })
}
test('first launch settings are editable directly on the server page', async ({ page }) => {
  await page.goto('/servers')
  await page.getByLabel('服务器名称').fill('比赛服务器')
  await page.getByRole('button', { name: '启动服务器', exact: true }).click()
  await expect(page.getByTestId('current-server-address')).toHaveText(hostUrl)
  await expect(page.getByTestId('server-connection')).toContainText('已连接')
  expect(await page.evaluate(() => (window as unknown as { serverUxCalls: unknown[] }).serverUxCalls)).toEqual([
    { action: 'start', configuration: { name: '比赛服务器', scope: 'lan', port: 8102 } },
  ])
})

test('joining and managing a remote server use separate explicit intents', async ({ page }) => {
  await page.goto('/servers')
  await page.getByLabel('服务器地址', { exact: true }).fill('https://friends.example.com')
  await page.locator('details.management-menu').first().locator('summary').click()
  await page.getByRole('button', { name: '管理员登录', exact: true }).first().click()
  expect(await page.evaluate(() => (window as unknown as { serverUxCalls: unknown[] }).serverUxCalls)).toEqual([
    { url: 'https://friends.example.com', mode: 'management' },
  ])
  await page.getByRole('button', { name: '在浏览器中打开', exact: true }).first().click()
  await page.getByLabel('服务器地址', { exact: true }).fill(hostUrl)
  await page.getByRole('button', { name: '连接并切换', exact: true }).click()
  await expect(page).toHaveURL(/\/lobby$/)
  await expect(page.getByTestId('current-server-address')).toHaveText(hostUrl)
  await expect(page.getByTestId('server-connection')).toContainText('已连接')
  await expect(page.getByTestId('server-connection')).not.toContainText('本机服务器')
  expect(await page.evaluate(() => (window as unknown as { serverUxCalls: unknown[] }).serverUxCalls)).toEqual([
    { url: 'https://friends.example.com', mode: 'management' },
    { website: { url: 'https://friends.example.com' } },
  ])
})
