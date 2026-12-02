import { expect, test } from 'playwright/test'
import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { packTar } from 'modern-tar'
import { OFFICIAL_WORKSHOP_SITES } from '@arcadia-eternity/pack-loader/workshop'
import { prepareLocalBattle } from './helpers/local-battle-fixture'

async function packageArchive(manifest: Record<string, unknown>, extra: Record<string, Uint8Array> = {}) {
  const entries = Object.entries({ 'package.json': Buffer.from(JSON.stringify(manifest)), ...extra })
  return gzipSync(
    await packTar(
      entries.map(([path, body]) => ({
        header: { type: 'file', name: 'package/' + path, size: body.byteLength },
        body,
      })),
    ),
  )
}

const sri = (bytes: Uint8Array) => 'sha512-' + createHash('sha512').update(bytes).digest('base64')

test('installs an npm environment atomically, then plays it after reload without the registry', async ({
  page,
  context,
}) => {
  test.setTimeout(540_000)
  const name = '@demo/rules'
  const version = '1.0.0'
  const base = '@arcadia-eternity/data-pack-base'
  const consumer = {
    name: 'consumer',
    version,
    dependencies: { helper: '^1' },
    peerDependencies: { [base]: '*' },
    arcadia: { formatVersion: 1, projectId: 'consumer', namespace: 'consumer', content: 'content.json' },
    scripts: { postinstall: 'exit 1' },
  }
  const archives = {
    'candidates/consumer.tgz': await packageArchive(consumer, { 'content.json': Buffer.from('{}') }),
    'candidates/old.tgz': await packageArchive({ name: 'helper', version }),
    'candidates/new.tgz': await packageArchive({ name: 'helper', version: '2.0.0' }),
  }
  const pin = (version: string, path: keyof typeof archives) => ({
    version,
    resolved: 'file:' + path,
    integrity: sri(archives[path]),
  })
  const dependencies = { [base]: '*', consumer: 'file:candidates/consumer.tgz' }
  const optionalDependencies = { helper: 'file:candidates/new.tgz' }
  const lock = {
    lockfileVersion: 3,
    packages: {
      '': { dependencies, optionalDependencies },
      'node_modules/consumer': {
        ...pin(version, 'candidates/consumer.tgz'),
        dependencies: consumer.dependencies,
        peerDependencies: consumer.peerDependencies,
        hasInstallScript: true,
      },
      'node_modules/helper': { ...pin('2.0.0', 'candidates/new.tgz'), optional: true },
      'node_modules/consumer/node_modules/helper': pin(version, 'candidates/old.tgz'),
    },
  }
  const manifest = {
    name,
    version,
    dependencies,
    optionalDependencies,
    arcadiaEnvironment: {
      schemaVersion: 2,
      id: 'cup',
      name: '杯赛',
      sources: [],
      requires: {},
      rules: { schemaVersion: 1 },
    },
  }
  const archive = await packageArchive(manifest, {
    ...archives,
    'npm-shrinkwrap.json': Buffer.from(JSON.stringify(lock)),
  })
  const integrity = sri(archive)
  const tarball = 'https://registry.npmjs.org/@demo/rules/-/rules-1.0.0.tgz'
  const project = {
    id: 'demo.rules',
    kind: 'environment',
    title: '浏览器杯赛',
    name,
    source: { type: 'npm' },
    summary: '',
    authors: ['demo'],
    tags: [],
    official: false,
    featured: false,
  }
  const catalog = await (await page.request.get('/environment/catalog.json')).json()
  const hostVersion: string = catalog.packages.find((pkg: { name: string }) => pkg.name === base).version
  const hostProject = { ...project, kind: 'package', id: 'demo.base', name: base, title: '基础内容' }
  let cancelFirst = true
  let valid = false
  let registryOffline = false
  await prepareLocalBattle(page)
  for (const site of OFFICIAL_WORKSHOP_SITES) {
    await context.route(site + 'index.json', route =>
      registryOffline
        ? route.abort()
        : route.fulfill({
            json: {
              type: 'index',
              spec: 2,
              registry: 'official',
              generatedAt: '2026-01-01T00:00:00.000Z',
              projects: [project, hostProject],
              revocations: [],
            },
          }),
    )
    await context.route(site + 'previews.json', route => route.fulfill({ status: 404 }))
  }
  await context.route('https://registry.npmjs.org/**', route => {
    if (registryOffline) return route.abort()
    const url = decodeURIComponent(route.request().url())
    if (url.includes(base)) return route.fulfill({ json: { versions: { [hostVersion]: {} } } })
    if (url === tarball) {
      if (cancelFirst) return
      return route.fulfill({ body: archive })
    }
    if (url.endsWith('/' + version))
      return route.fulfill({
        json: { name, version, dist: { tarball, integrity: valid ? integrity : 'sha512-invalid' } },
      })
    return route.fulfill({ json: { versions: { [version]: {} } } })
  })
  await page.goto('/workshop')
  expect(await page.evaluate(() => window.crossOriginIsolated)).toBe(false)
  await page.getByRole('button', { name: /浏览器杯赛/ }).click()
  const workshopNavigations: string[] = []
  page.on('framenavigated', frame => {
    if (frame === page.mainFrame()) workshopNavigations.push(frame.url())
  })
  const install = page.getByRole('button', { name: '安装到此浏览器', exact: true })
  // Browsers may block a popup or open it in a new tab. Neither should navigate the workshop.
  await page.evaluate(() => {
    const original = window.open
    window.open = () => {
      window.open = original
      return null
    }
  })
  await install.click()
  await expect(page.getByRole('alert').filter({ hasText: '允许此站点打开弹出窗口' })).toBeVisible()

  const openPopup = async () => {
    const [popup] = await Promise.all([context.waitForEvent('page'), install.click()])
    await popup.waitForURL(/workshop-install/)
    return popup
  }
  const canceled = await openPopup()
  await expect(canceled.getByRole('status').first()).toContainText('浏览器杯赛')
  await canceled.close()
  cancelFirst = false
  await expect(page.getByRole('alert').filter({ hasText: '安装窗口已关闭' })).toBeVisible()

  await install.click()
  await expect(page.getByRole('alert').filter({ hasText: 'npm 归档校验失败' })).toBeVisible()
  const installed = () =>
    page.evaluate(async () => {
      const path = '/src/services/browserWorkshopLibrary.ts'
      return (await import(path)).listBrowserEnvironments()
    })
  expect(await installed()).toHaveLength(0)
  valid = true
  const popup = await openPopup()
  expect(await popup.evaluate(() => window.crossOriginIsolated && window.opener === null)).toBe(true)
  await expect(page).toHaveURL(/\/workshop$/)
  const battle = page.getByRole('button', { name: '本地对战', exact: true })
  const failure = page.getByRole('alert').filter({ hasNotText: 'npm 归档校验失败' })
  // Let the installer's own three-minute timeout reach the workshop as an actionable error.
  await battle.or(failure).first().waitFor({ state: 'visible', timeout: 190_000 })
  if (await failure.count()) throw new Error(await failure.first().innerText())
  await expect.poll(() => popup.isClosed()).toBe(true)
  expect(workshopNavigations).toEqual([])
  await expect(page.getByText('浏览器杯赛 1.0.0 已安装到此浏览器', { exact: true })).toBeVisible()
  const [recipe] = await installed()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: /基础内容/ }).click()
  const select = page.getByRole('combobox', { name: '目标环境' })
  await select.selectOption('+')
  await page.getByRole('textbox', { name: '新环境名称' }).fill('练习')
  const checkedJoin = async (button: string, message: string) => {
    await page.getByRole('button', { name: button, exact: true }).click()
    const success = page.getByText(message, { exact: true })
    const error = page.getByRole('alert')
    await success.or(error).first().waitFor({ timeout: 190_000 })
    if (await error.count()) throw new Error(await error.first().innerText())
    await expect(success).toBeVisible()
  }
  await checkedJoin('创建并加入', '基础内容 已加入此浏览器环境「练习」')
  expect(await installed()).toHaveLength(2)
  await select.selectOption(recipe.id)
  await checkedJoin('加入环境', '基础内容 已加入此浏览器环境「' + recipe.name + '」')
  const edited = (await installed()).find((row: { id: string }) => row.id === recipe.id)
  expect(edited.editRevision).not.toBe(recipe.editRevision)
  expect(edited.direct.map((pkg: { name: string }) => pkg.name)).toEqual([name, base])
  expect(edited.gameplayRevision).toBe(recipe.gameplayRevision)
  await expect(
    page.evaluate(
      async ({ id, revision }) => {
        const path = '/src/services/browserWorkshopLibrary.ts'
        const library = await import(path)
        const current = (await library.listBrowserEnvironments()).find((row: { id: string }) => row.id === id)
        await library.saveBrowserEnvironment({ ...current, name: '过期修改' }, {}, revision)
      },
      { id: recipe.id, revision: recipe.editRevision },
    ),
  ).rejects.toThrow('环境已更改')
  await battle.click()
  await page.waitForURL(/local-battle\?environment=/)
  expect(await page.evaluate(() => window.crossOriginIsolated)).toBe(false)
  registryOffline = true
  await page.reload()
  await page.getByRole('button', { name: '开始本地对战', exact: true }).click()
  await expect(page.getByRole('button', { name: /^气力 ·/ })).toBeEnabled({ timeout: 30_000 })
  const environments = await installed()
  expect(environments).toHaveLength(2)
  expect(environments.find((row: { id: string }) => row.id === recipe.id).packages).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ name: 'helper', version: '1.0.0' }),
      expect.objectContaining({ name: 'helper', version: '2.0.0' }),
      expect.objectContaining({ name: 'consumer', version, projectId: 'consumer', namespace: 'consumer' }),
    ]),
  )
})
