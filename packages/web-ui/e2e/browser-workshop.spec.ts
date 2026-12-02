import { expect, test } from 'playwright/test'
import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { packTar } from 'modern-tar'
import { OFFICIAL_WORKSHOP_SITES } from '@arcadia-eternity/pack-loader/workshop'
import { prepareLocalBattle } from './helpers/local-battle-fixture'

test('installs an npm environment atomically, then plays it after reload without the registry', async ({ page }) => {
  test.setTimeout(90_000)
  const name = '@demo/rules'
  const version = '1.0.0'
  const manifest = {
    name,
    version,
    dependencies: { '@arcadia-eternity/data-pack-base': '*' },
    arcadiaEnvironment: {
      schemaVersion: 2,
      id: 'cup',
      name: '杯赛',
      sources: [],
      requires: {},
      rules: { schemaVersion: 1 },
    },
  }
  const json = JSON.stringify(manifest)
  const archive = gzipSync(
    await packTar([
      { header: { type: 'file', name: 'package/package.json', size: Buffer.byteLength(json) }, body: json },
    ]),
  )
  const integrity = 'sha512-' + createHash('sha512').update(archive).digest('base64')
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
  let valid = false
  let registryOffline = false
  await prepareLocalBattle(page)
  for (const site of OFFICIAL_WORKSHOP_SITES) {
    await page.route(site + 'index.json', route =>
      registryOffline
        ? route.abort()
        : route.fulfill({
            json: {
              type: 'index',
              spec: 2,
              registry: 'official',
              generatedAt: '2026-01-01T00:00:00.000Z',
              projects: [project],
              revocations: [],
            },
          }),
    )
    await page.route(site + 'previews.json', route => route.fulfill({ status: 404 }))
  }
  await page.route('https://registry.npmjs.org/**', route => {
    if (registryOffline) return route.abort()
    const url = decodeURIComponent(route.request().url())
    if (url === tarball) return route.fulfill({ body: archive })
    if (url.endsWith('/' + version))
      return route.fulfill({
        json: { name, version, dist: { tarball, integrity: valid ? integrity : 'sha512-invalid' } },
      })
    return route.fulfill({ json: { versions: { [version]: {} } } })
  })
  await page.goto('/workshop')
  await page.getByRole('button', { name: /浏览器杯赛/ }).click()
  const install = page.getByRole('button', { name: '安装', exact: true })
  await install.click()
  await expect(page.getByRole('alert').filter({ hasText: 'npm 归档校验失败' })).toBeVisible()
  const installed = () =>
    page.evaluate(async () => {
      const path = '/src/services/browserWorkshopLibrary.ts'
      return (await import(path)).listBrowserEnvironments()
    })
  expect(await installed()).toHaveLength(0)
  valid = true
  await install.click()
  await page.getByRole('button', { name: '本地对战', exact: true }).click()
  await page.waitForURL(/local-battle\?environment=/)
  registryOffline = true
  await page.reload()
  await page.getByRole('button', { name: '开始本地对战', exact: true }).click()
  await expect(page.getByRole('button', { name: /^气力 ·/ })).toBeEnabled()
  expect(await installed()).toHaveLength(1)
})
