import { expect, test, type Page } from 'playwright/test'
import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { packTar } from 'modern-tar'
import { zipSync } from 'fflate'
import { OFFICIAL_WORKSHOP_SITES } from '@arcadia-eternity/pack-loader/workshop'
import { npmProject, routeWorkshopIndex } from './helpers/workshop-index'
import { patchOfficialContent, prepareLocalBattle } from './helpers/local-battle-fixture'
import type { Release } from '../src/services/webInstallationStore'
import { inc, rcompare } from 'semver'
import { readFile } from 'node:fs/promises'
import { exportMediaCache, withMediaArchive } from '../electron/media-cache-archive'
import { ContentWorkspace } from '@arcadia-eternity/content-sdk/management-workspace'
import { inspectNpmProject } from '@arcadia-eternity/pack-loader/node'
import { fileURLToPath } from 'node:url'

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

function websiteUpgrade(release: Release) {
  const recipe = release.packages?.find(pkg => pkg.id === release.defaultEnvironment)
  if (!recipe) throw new Error('Missing default recipe')
  const versions = [release.version, ...release.packages!.map(pkg => pkg.version)]
  return { old: recipe.version, next: inc(versions.sort(rcompare)[0]!, 'patch')! }
}

async function routeShippedDefaultRecipe(page: Page) {
  const release: Release = await (await page.request.get('/official-content/release.json')).json()
  const document = release.environments?.find(doc => doc.id === release.defaultEnvironment)
  const recipe = release.packages?.find(pkg => pkg.id === release.defaultEnvironment)
  if (!document || !recipe) throw new Error('Test website is missing the shipped default environment')
  const { name, version } = recipe
  const registry = 'https://registry.npmjs.org/'
  const tarball = `${registry}${name}/-/${name.split('/').at(-1)}-${version}.tgz`
  const archive = await packageArchive({
    name,
    version,
    dependencies: document.packages,
    arcadiaEnvironment: {
      schemaVersion: 2,
      sources: document.sources,
      requires: document.requires,
      rules: document.rules,
    },
  })
  await page.addInitScript(() => localStorage.setItem('arcadia.package-sources.use-mirrors', 'false'))
  await routeWorkshopIndex(page, [
    npmProject('@arcadia-eternity/data-pack-base', 'package', '基础内容包'),
    npmProject(name, 'environment', document.name),
  ])
  await page.route(registry + '**', route => {
    const url = route.request().url()
    if (url === tarball) return route.fulfill({ body: archive })
    if (decodeURIComponent(new URL(url).pathname) === `/${name}/${version}`)
      return route.fulfill({ json: { name, version, dist: { tarball, integrity: sri(archive) } } })
    return route.abort()
  })
  return release
}

test('keeps browser library versions independent of read-only and reused environments', async ({ page }, testInfo) => {
  test.setTimeout(120000)
  await prepareLocalBattle(page)
  const name = '@demo/forest'
  const manifest = (version: string) => ({
    name,
    version,
    arcadia: { formatVersion: 1, projectId: 'forest', namespace: 'forest', content: 'content.json' },
  })
  const archive = await packageArchive(manifest('1.0.0'), { 'content.json': Buffer.from('{}') })
  const zip = zipSync({
    'forest/package.json': Buffer.from(JSON.stringify(manifest('2.0.0'))),
    'forest/content.json': Buffer.from('{}'),
  })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const image = await (await page.request.get('/favicon.png')).body()
  const digest = createHash('sha256').update(image).digest('hex')
  const transfer = testInfo.outputPath('package.tar')
  await exportMediaCache(
    {
      async *share() {
        yield { digest, bytes: image }
      },
    },
    transfer,
    { attachment: { name: 'package.tgz', bytes: archive } },
  )
  await page.goto('/environments')
  await button('浏览器包库').click()
  const dialog = page.getByRole('dialog', { name: '安装内容包' })
  for (const [filename, bytes] of [
    ['forest.tgz', archive],
    ['forest.tar', await readFile(transfer)],
    ['forest.zip', zip],
  ] as const) {
    await button('安装内容包').click()
    await dialog.getByText('仅加入包库').click()
    const picker = page.waitForEvent('filechooser')
    await dialog.getByRole('button', { name: '选择归档', exact: true }).click()
    await (await picker).setFiles({ name: filename, mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) })
    await expect(dialog).toBeHidden()
  }
  expect(
    await page.evaluate(
      async digest => !!(await caches.match('https://arcadia-media.invalid/sha256/' + digest)),
      digest,
    ),
  ).toBe(true)
  await page.reload()
  await expect(page.locator('.package-select')).toHaveCount(2)
  await page.locator('.package-select').filter({ hasText: '1.0.0' }).click()
  await button('加入环境').click()
  await dialog.getByLabel('目标环境').selectOption('workshop:builtin-server')
  await button('复制并加入').click()
  await expect(dialog).toBeHidden()
  await button('卸载此版本').click()
  await expect(page.locator('.package-select')).toHaveCount(1)
  const copy = await page.evaluate(async () => {
    const path = '/src/services/browserWorkshopLibrary.ts'
    const { listBrowserEnvironments } = await import(path)
    return listBrowserEnvironments()
  })
  expect(copy.find((entry: { id: string }) => entry.id === 'workshop:builtin-server').packages).not.toContainEqual(
    expect.objectContaining({ name }),
  )
  const created = copy.find((entry: { id: string }) => entry.id.startsWith('workshop:builtin-server-copy-'))
  expect(created.external).toBe(false)
  expect(created.packages).toContainEqual(expect.objectContaining({ name, version: '1.0.0' }))
  await button('环境').click()
  await page.getByRole('navigation', { name: '选择环境' }).getByText(created.name, { exact: true }).click()
  const forest = page.locator('.package-entry').filter({ hasText: name })
  await forest.getByRole('button', { name: '保存到包库', exact: true }).click()
  await expect(page.getByText(/forest 1.0.0 已加入包库/)).toBeVisible()
  await forest.getByRole('button', { name: '用于其他环境', exact: true }).click()
  const reuse = page.getByRole('dialog', { name: '用于其他环境' })
  await reuse.getByLabel('目标环境').selectOption('+')
  await reuse.getByLabel('新环境名称').fill('森林练习')
  await reuse.getByRole('button', { name: '创建并加入' }).click()
  await expect(reuse).toBeHidden()
  await expect(page.getByRole('heading', { name: '森林练习' })).toBeVisible()
  const result = await page.evaluate(async (source: { id: string; editRevision: string }) => {
    const path = '/src/services/browserWorkshopLibrary.ts'
    const library = await import(path)
    await library.deleteBrowserEnvironment(source.id, source.editRevision)
    const target = (await library.listBrowserEnvironments()).find((row: { name: string }) => row.name === '森林练习')
    const { material } = await library.readBrowserInstallation(target.id)
    return {
      versions: (await library.listBrowserPackages()).map((pkg: { version: string }) => pkg.version).sort(),
      paths: [...material.transferFiles.keys()],
    }
  }, created)
  expect(result.versions).toEqual(['1.0.0', '2.0.0'])
  expect(result.paths).toContain('node_modules/@demo/forest/content.json')
  expect(result.paths).toContainEqual(expect.stringMatching(/^candidates\/.+\.tgz$/))
  const detail = page.getByRole('region', { name: '浏览器环境详情' })
  await detail.getByRole('button', { name: '编辑', exact: true }).click()
  const editor = detail.getByRole('form', { name: '编辑环境' })
  await editor.getByLabel('选择已有包版本').click()
  await page.getByRole('option', { name: '@demo/forest 2.0.0' }).click()
  await editor.getByRole('button', { name: '保存并应用' }).click()
  await expect(editor).toBeHidden()
  await expect(detail.locator('.package-entry').filter({ hasText: name })).toContainText('2.0.0')
})

test('verifies browser library sources and replays a full dependency tree offline', async ({ page, context }) => {
  test.setTimeout(120000)
  await prepareLocalBattle(page)
  await page.addInitScript(() => localStorage.setItem('arcadia.package-sources.use-mirrors', 'false'))
  const npm = 'https://registry.npmjs.org/'
  const version = '1.0.0'
  const name = '@demo/forest'
  const helper = 'forest-helper'
  const helperUrl = `${npm}${helper}/-/${helper}-${version}.tgz`
  const dependency = await packageArchive({ name: helper, version })
  const helperManifest = { name: helper, version, dist: { tarball: helperUrl, integrity: sri(dependency) } }
  const tarball = `${npm}${name}/-/forest-${version}.tgz`
  const manifest = {
    name,
    version,
    arcadia: { formatVersion: 1, projectId: 'forest', namespace: 'forest', content: 'content.json' },
  }
  const archive = await packageArchive(
    { ...manifest, dependencies: { [helper]: '^1' }, scripts: { postinstall: 'exit 1' } },
    { 'content.json': Buffer.from('{}') },
  )
  await context.route(npm + '**', route => {
    const url = decodeURIComponent(route.request().url())
    if (url === helperUrl) return route.fulfill({ body: dependency })
    if (url === tarball) return route.fulfill({ body: archive })
    if (url === npm + name + '/' + version)
      return route.fulfill({ json: { name, version, dist: { tarball, integrity: sri(archive) } } })
    if (url === npm + helper)
      return route.fulfill({
        json: { name: helper, versions: { [version]: helperManifest }, 'dist-tags': { latest: version } },
      })
    return route.fulfill({ status: 404 })
  })
  const url = 'https://example.org/forest.tgz'
  const second = await packageArchive({ ...manifest, version: '2.0.0' }, { 'content.json': Buffer.from('{}') })
  await context.route(url, route => route.fulfill({ body: second }))
  const commit = 'a'.repeat(40)
  const files = {
    'dist/package.json': Buffer.from(JSON.stringify({ ...manifest, version: '3.0.0' })),
    'dist/content.json': Buffer.from('{}'),
  }
  await context.route(`https://api.github.com/repos/demo/forest/git/trees/${commit}?recursive=1`, route =>
    route.fulfill({
      json: {
        truncated: false,
        tree: Object.entries(files).map(([path, body]) => ({
          path,
          mode: '100644',
          type: 'blob',
          size: body.length,
          sha: createHash('sha1').update(`blob ${body.length}\0`).update(body).digest('hex'),
        })),
      },
    }),
  )
  for (const [path, body] of Object.entries(files))
    await context.route(`https://raw.githubusercontent.com/demo/forest/${commit}/${path}`, route =>
      route.fulfill({ body }),
    )
  await page.goto('/packages')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const dialog = page.getByRole('dialog', { name: '安装内容包' })
  for (const kind of ['npm', 'url', 'git']) {
    await button('安装内容包').click()
    await dialog.getByText('仅加入包库').click()
    await dialog.getByLabel('安装来源').selectOption(kind)
    if (kind === 'npm') await dialog.getByLabel('npm 包名与版本').fill(name + '@' + version)
    if (kind === 'url') {
      await dialog.getByLabel('发行归档地址').fill(url)
      await dialog.getByLabel('完整性校验').fill(sri(archive))
      await button('加入包库').click()
      await expect(dialog.getByRole('alert')).toContainText('完整性校验失败')
      await dialog.getByLabel('完整性校验').fill(sri(second))
    }
    if (kind === 'git') {
      await dialog.getByLabel('HTTPS 仓库地址').fill('https://github.com/demo/forest')
      await dialog.getByLabel('完整提交 SHA').fill(commit)
      await dialog.getByLabel('预构建包目录').fill('dist')
    }
    await button('加入包库').click()
    await expect(dialog).toBeHidden()
  }
  await expect(page.locator('.package-select')).toHaveCount(3)
  await page.locator('.package-select').filter({ hasText: version }).click()
  await button('加入环境').click()
  await dialog.getByLabel('目标环境').selectOption('+')
  await dialog.getByLabel('新环境名称').fill('离线森林')
  await context.setOffline(true)
  await button('创建并加入').click()
  await expect(dialog).toBeHidden()
  const lock = await page.evaluate(async () => {
    const path = '/src/services/browserWorkshopLibrary.ts'
    const library = await import(path)
    const row = (await library.listBrowserEnvironments()).find((entry: { name: string }) => entry.name === '离线森林')
    return JSON.parse((await library.readBrowserInstallation(row.id)).material.lockfile).packages
  })
  expect(lock['node_modules/' + name].resolved).toBe(tarball)
  expect(lock['node_modules/' + helper].integrity).toBe(sri(dependency))
  await context.setOffline(false)
  const conflict = await packageArchive({ ...manifest, author: 'other' }, { 'content.json': Buffer.from('{}') })
  await button('安装内容包').click()
  await dialog.getByText('仅加入包库').click()
  const picker = page.waitForEvent('filechooser')
  await dialog.getByRole('button', { name: '选择归档', exact: true }).click()
  await (await picker).setFiles({ name: 'other.tgz', mimeType: 'application/gzip', buffer: conflict })
  await expect(dialog.getByRole('alert')).toContainText('此包版本已有不同材料')
  await expect(page.locator('.package-select')).toHaveCount(3)
})

test('round-trips a browser environment and verified media without overwriting the original', async ({ page }) => {
  test.setTimeout(90000)
  await prepareLocalBattle(page)
  await page.goto('/environments')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await expect(button('导出环境')).toBeVisible()
  const fingerprint = await page.locator('.environment-fingerprint summary code').innerText()
  const digest = await page.evaluate(async () => {
    const image = await (await fetch('/favicon.png')).arrayBuffer()
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', image))]
      .map(byte => byte.toString(16).padStart(2, '0'))
      .join('')
    const cache = await caches.open('arcadia-environment-media-v1/test')
    await cache.put('https://arcadia-media.invalid/sha256/' + hash, new Response(image))
    await cache.put('https://example.invalid/alias', new Response(image))
    return hash
  })
  await button('导出环境').click()
  await page.getByText('附带已缓存的资源', { exact: true }).click()
  const download = page.waitForEvent('download')
  await button('导出').click()
  const tar = await download
  const path = await tar.path()
  const bundle = await withMediaArchive(path, async archive => {
    expect(archive.attachment?.name).toBe('environment.json')
    return JSON.parse(await readFile(archive.attachment!.file, 'utf8'))
  })
  expect(bundle.format).toBe('arcadia.environment-export/4')
  const paths = bundle.files.map((file: { path: string }) => file.path)
  expect(paths.filter((path: string) => !path.startsWith('node_modules/')).sort()).toEqual([
    'package-lock.json',
    'package.json',
  ])
  const packs = Object.keys(bundle.document.packages).filter(name => name.endsWith('-community'))
  expect(packs).toHaveLength(3)
  for (const name of packs)
    expect(
      paths.includes(`node_modules/${name}/package.json`) ||
        bundle.archives.some((row: { location: string }) => row.location === `node_modules/${name}`),
    ).toBe(true)
  await page.evaluate(() => caches.delete('arcadia-environment-media-v1/test'))
  await button('导入环境').click()
  const dialog = page.getByRole('dialog', { name: '导入环境' })
  await dialog
    .locator('input[type=file]')
    .setInputFiles({ name: 'environment.tar', mimeType: 'application/x-tar', buffer: await readFile(path) })
  await button('确认导入新环境').click()
  await expect(dialog.getByRole('alert')).toContainText('环境标识已存在')
  const hasMedia = () =>
    page.evaluate(async hash => {
      const cache = await caches.open('arcadia-environment-media-v1/shared')
      return !!(await cache.match('https://arcadia-media.invalid/sha256/' + hash))
    }, digest)
  await expect.poll(hasMedia).toBe(false)
  await dialog.getByPlaceholder(bundle.document.id).fill('imported')
  await button('确认导入新环境').click()
  await expect(dialog).toBeHidden()
  await expect.poll(hasMedia).toBe(true)
  const cacheDownload = page.waitForEvent('download')
  await button('导出资源缓存').click()
  const cacheFile = await readFile(await (await cacheDownload).path())
  await page.evaluate(() => caches.delete('arcadia-environment-media-v1/shared'))
  const picker = page.locator('input[accept=".tar"]')
  const damaged = Buffer.from(cacheFile)
  const offset = damaged.indexOf(Buffer.from('89504e470d0a1a0a', 'hex'))
  expect(offset).toBeGreaterThan(0)
  damaged[offset] = 0
  await picker.setInputFiles({ name: 'corrupt.tar', mimeType: 'application/x-tar', buffer: damaged })
  await expect(page.getByText('缓存包资源哈希不匹配')).toBeVisible()
  expect(await hasMedia()).toBe(false)
  await picker.setInputFiles({ name: 'cache.tar', mimeType: 'application/x-tar', buffer: cacheFile })
  await expect.poll(hasMedia).toBe(true)
  await expect(page.locator('.environment-fingerprint summary code')).toHaveText(fingerprint)
  await button('编辑').click()
  await page.getByLabel('名称', { exact: true }).fill('导入副本')
  await button('保存并应用').click()
  await expect(page.getByRole('heading', { name: '导入副本' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: '导入副本' })).toBeVisible()
})

for (const useBase of [true, false])
  test(`exchanges locked dependencies with the desktop workspace ${useBase ? 'with' : 'without'} base and reuses them offline`, async ({
    page,
  }, testInfo) => {
    test.setTimeout(90000)
    const base = '@arcadia-eternity/data-pack-base'
    const name = '@demo/forest'
    const version = '1.0.0'
    const manifest = {
      name,
      version,
      arcadia: { formatVersion: 1, projectId: 'forest', namespace: 'forest', content: 'content.json' },
    }
    const archive = await packageArchive(manifest, { 'content.json': Buffer.from('{}') })
    const resolved = 'https://registry.npmjs.org/@demo/forest/-/forest-1.0.0.tgz'
    const dependencies: Record<string, string> = { [name]: '^1.0.0' }
    if (useBase) dependencies[base] = '*'
    const lock = {
      lockfileVersion: 3,
      packages: {
        '': { dependencies },
        ['node_modules/' + name]: { version, resolved, integrity: sri(archive) },
      },
    }
    const file = (path: string, value: unknown) => ({
      path,
      data: Buffer.from(JSON.stringify(value)).toString('base64'),
    })
    const workspace = await ContentWorkspace.open(testInfo.outputPath('desktop'), {
      bundledPackageRoot: fileURLToPath(new URL('../../../packs/base/', import.meta.url)),
    })
    const validate = async ({ directory }: { directory: string }) => ({
      contentRevision: (await inspectNpmProject(directory)).digest,
    })
    try {
      await workspace.importEnvironment(
        {
          format: 'arcadia.environment-export/4',
          archives: [],
          contentRevision: 'source',
          document: {
            schemaVersion: 2,
            id: 'forest',
            name: '森林',
            rules: { schemaVersion: 2 },
            requires: {},
            packages: dependencies,
            sources: [],
          },
          files: [
            file('package.json', { name: 'forest-cup', version, dependencies }),
            file('package-lock.json', lock),
            file('node_modules/' + name + '/package.json', manifest),
            file('node_modules/' + name + '/content.json', {}),
          ],
        },
        {},
        validate,
      )
      const compact = await workspace.exportEnvironment('forest')
      expect(compact.archives).toHaveLength(1)
      const downloads: string[] = []
      await page.route(resolved, route => {
        downloads.push(route.request().url())
        return route.abort()
      })
      await page.goto('/environments')
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const dialog = page.getByRole('dialog', { name: '导入环境' })
      async function select(data: unknown) {
        await button('导入环境').click()
        await dialog
          .locator('input[type=file]')
          .first()
          .setInputFiles({
            name: 'forest.json',
            mimeType: 'application/json',
            buffer: Buffer.from(JSON.stringify(data)),
          })
        await expect(dialog.getByText('确认导入内容')).toBeVisible()
      }
      await select(compact)
      await expect(button('确认导入新环境')).toBeDisabled()
      await dialog.getByLabel('补充 ' + name).setInputFiles({
        name: 'wrong.tgz',
        mimeType: 'application/gzip',
        buffer: Buffer.from('invalid'),
      })
      await button('确认导入新环境').click()
      await expect(dialog.getByRole('alert')).toContainText('内容包归档与锁定摘要不符')
      await dialog
        .getByLabel('补充 ' + name)
        .setInputFiles({ name: 'forest.tgz', mimeType: 'application/gzip', buffer: archive })
      await button('确认导入新环境').click()
      await expect(dialog).toBeHidden()
      await expect(page.getByRole('heading', { name: '森林' })).toBeVisible()
      async function download(include: boolean) {
        await button('导出环境').click()
        if (include) await page.getByText(/随文件附上公共依赖/).click()
        const pending = page.waitForEvent('download')
        await button('导出').click()
        return JSON.parse(await readFile(await (await pending).path(), 'utf8'))
      }
      const shared = await download(false)
      expect(shared.archives).toEqual(compact.archives)
      await select(shared)
      await dialog.getByPlaceholder('forest').fill('offline-copy')
      await expect(dialog.getByLabel('补充 ' + name)).toHaveCount(0)
      await button('确认导入新环境').click()
      await expect(dialog).toBeHidden()
      expect(downloads).toEqual([])
      const offline = await download(true)
      expect(offline.archives).toEqual([])
      const restored = await workspace.importEnvironment(offline, {}, validate)
      expect(restored.document.packages[name]).toEqual('^1.0.0')
      expect(Object.hasOwn(restored.document.packages, base)).toBe(useBase)
    } finally {
      await workspace.close()
    }
  })

async function routeBasePatch(page: Page) {
  const base = '@arcadia-eternity/data-pack-base'
  const old = (await (await page.request.get('/official-content/release.json')).json()).version
  const next = inc(old, 'patch')!
  const { archive } = await patchOfficialContent(page, () => {}, undefined, next)
  await page.unroute('**/official-content/release.json')
  const registry = 'https://registry.npmjs.org/'
  const tarball = `${registry}${base}/-/data-pack-base-${next}.tgz`
  const manifest = { name: base, version: next, engines: { arcadia: '*' }, dist: { tarball, integrity: sri(archive) } }
  let downloads = 0
  await page.route(registry + '**', route => {
    const path = decodeURIComponent(route.request().url().slice(registry.length))
    if (path === base) return route.fulfill({ json: { versions: { [next]: manifest }, 'dist-tags': { latest: next } } })
    if (path === base + '/' + next) return route.fulfill({ json: manifest })
    if (route.request().url() === tarball) {
      downloads++
      return route.fulfill({ body: archive })
    }
    return route.fallback()
  })
  return { base, old, next, downloads: () => downloads }
}

test('previews an isolated base update and commits exactly the prepared browser installation', async ({ page }) => {
  test.setTimeout(120_000)
  const { base, old, next, downloads } = await routeBasePatch(page)
  await page.addInitScript(() => localStorage.setItem('arcadia.package-sources.use-mirrors', 'false'))
  await routeWorkshopIndex(page, [npmProject(base, 'package', '基础内容包')])
  await page.goto('/environments')
  await page.getByRole('button', { name: '检查环境版本' }).click()
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('未能检查')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '新建环境' }).click()
  const editor = page.getByRole('form', { name: '编辑环境' })
  await editor.getByLabel('名称', { exact: true }).fill('自建练习场')
  await editor.getByLabel('标识', { exact: true }).fill('practice')
  await editor.getByRole('button', { name: '保存并应用' }).click()
  const update = page.getByRole('button', { name: '更新依赖' })
  await expect(update).toBeVisible()
  const read = () =>
    page.evaluate(async () => {
      const libraryPath = '/src/services/browserWorkshopLibrary.ts'
      const basePath = '/src/services/webInstallation.ts'
      const library = await import(libraryPath)
      const load = async (id: string) => (await library.readBrowserInstallation('workshop:' + id)).info
      return {
        current: await load('practice'),
        sibling: await load('builtin-server'),
        active: (await (await import(basePath)).readWebInstallation()).release.version,
      }
    })
  const previous = await read()
  expect(previous.active).toBe(old)
  await update.click()
  const dialog = page.getByRole('dialog', { name: /自建练习场/ })
  await expect(dialog.getByRole('checkbox')).toBeChecked()
  expect(downloads()).toBe(0)
  await dialog.getByRole('button', { name: /预览更新/ }).click()
  await expect(dialog.getByRole('button', { name: '应用更新' })).toBeVisible({ timeout: 40_000 })
  expect(await read()).toEqual(previous)
  expect(downloads()).toBe(1)
  await dialog.getByRole('button', { name: '应用更新' }).click()
  await expect(dialog.getByText('已更新所选内容包')).toBeVisible()
  const updated = await read()
  expect(updated.current.packages).toEqual([expect.objectContaining({ name: base, version: next })])
  expect(updated.current.dependencySpecs).toEqual({ [base]: '^' + old })
  expect(updated.sibling).toEqual(previous.sibling)
  expect(updated.active).toBe(old)
  expect(downloads()).toBe(1)
  await dialog.getByRole('button', { name: '重新检查' }).click()
  await expect(dialog.getByText('范围内无更新')).toBeVisible()
  expect(await read()).toEqual(updated)
})

async function installSeaside(page: Page) {
  const base = '@arcadia-eternity/data-pack-base'
  const names = ['@demo/forest', '@demo/ocean']
  await page.addInitScript(() => localStorage.setItem('arcadia.package-sources.use-mirrors', 'false'))
  await routeWorkshopIndex(
    page,
    [base, ...names].map(name => npmProject(name, 'package', name)),
  )
  const registry = 'https://registry.npmjs.org/'
  const archives = new Map<string, Buffer>()
  const manifests: Record<string, Record<string, unknown>> = {}
  for (const name of names) {
    const id = name.split('/')[1]!
    manifests[name] = {}
    for (const version of ['1.0.0', '1.1.0', '2.0.0']) {
      const pkg = {
        name,
        version,
        arcadia: { formatVersion: 1, projectId: id, namespace: id, content: 'content.json' },
      }
      const tarball = `${registry}${name}/-/${id}-${version}.tgz`
      const bytes = await packageArchive(pkg, { 'content.json': Buffer.from('{}') })
      manifests[name]![version] = { ...pkg, dist: { tarball, integrity: sri(bytes) } }
      archives.set(tarball, bytes)
    }
  }
  let unlock!: () => void
  const waiting = new Promise<void>(resolve => {
    unlock = resolve
  })
  let downloads = 0
  await page.route(registry + '**', async route => {
    const url = decodeURIComponent(route.request().url())
    const path = url.slice(registry.length)
    if (path === base) return route.fulfill({ json: { versions: {} } })
    const bytes = archives.get(url)
    if (bytes) {
      if (url.endsWith('forest-1.1.0.tgz')) {
        downloads++
        await waiting
      }
      return route.fulfill({ body: bytes })
    }
    if (manifests[path])
      return route.fulfill({ json: { name: path, versions: manifests[path], 'dist-tags': { latest: '2.0.0' } } })
    const split = path.lastIndexOf('/')
    const metadata = manifests[path.slice(0, split)]?.[path.slice(split + 1)]
    return metadata ? route.fulfill({ json: metadata }) : route.abort()
  })
  await page.goto('/environments')
  await page.evaluate(async names => {
    const path = '/src/features/workshop/workshopSource.ts'
    const library = '/src/services/browserWorkshopLibrary.ts'
    const source = (await import(path)).createWorkshopSource()
    await source.view('official', true)
    let destination: { id: string; name: string; revision: string | null } = {
      id: 'seaside',
      name: '海岸练习场',
      revision: null,
    }
    for (const name of names) {
      const result = await source.install({ action: 'install', name, version: '1.0.0' }, destination)
      const { info } = await (await import(library)).readBrowserInstallation(result.browserEnvironmentId)
      destination = { id: info.id, name: info.name, revision: info.editRevision }
    }
  }, names)
  return { unlock, downloads: () => downloads }
}

test('updates one npm dependency through UPM, retaining the other locked version and all ranges', async ({ page }) => {
  test.setTimeout(120_000)
  const { unlock, downloads } = await installSeaside(page)
  await page.reload()
  await page
    .getByRole('navigation', { name: '选择环境' })
    .getByRole('button', { name: /海岸练习场/ })
    .click()
  await page.getByRole('button', { name: '更新依赖' }).click()
  const dialog = page.getByRole('dialog', { name: /海岸练习场/ })
  await expect(dialog.getByText('2.0.0 超出范围')).toHaveCount(2)
  await page.setViewportSize({ width: 390, height: 844 })
  await expect.poll(() => dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
  await dialog.getByText('@demo/ocean', { exact: true }).click()
  await dialog.getByRole('button', { name: '预览更新（1）' }).click()
  await expect.poll(downloads, { timeout: 20000 }).toBe(1)
  await expect(dialog.getByRole('progressbar')).toBeVisible()
  await expect(dialog.getByRole('progressbar')).not.toHaveAttribute('value', /.+/)
  unlock()
  await expect(dialog.getByRole('button', { name: '应用更新' })).toBeVisible({ timeout: 20000 })
  await expect(dialog.getByText('@demo/ocean')).toHaveCount(0)
  await dialog.getByRole('button', { name: '应用更新' }).click()
  await expect(dialog.getByText('已更新所选内容包')).toBeVisible()
  const actual = await page.evaluate(async () => {
    const path = '/src/services/browserWorkshopLibrary.ts'
    const { info, material } = await (await import(path)).readBrowserInstallation('workshop:seaside')
    return { specs: info.dependencySpecs, lock: JSON.parse(material.lockfile).packages }
  })
  expect(actual.specs).toMatchObject({ '@demo/forest': '^1.0.0', '@demo/ocean': '^1.0.0' })
  expect(actual.lock['node_modules/@demo/forest'].version).toBe('1.1.0')
  expect(actual.lock['node_modules/@demo/ocean'].version).toBe('1.0.0')
  expect(downloads()).toBe(1)
})

test('moves only selected Git dependencies to the current workshop source without accessing old repositories', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const { unlock } = await installSeaside(page)
  unlock()
  const { base } = await routeBasePatch(page)
  const requests: string[] = []
  await page.route(/^https:\/\/(?:api\.github\.com|raw\.githubusercontent\.com)\//, route => {
    requests.push(route.request().url())
    return route.abort()
  })
  const original = await page.evaluate(async () => {
    const path = '/src/services/browserWorkshopLibrary.ts'
    const library = await import(path)
    const { info, material } = await library.readBrowserInstallation('workshop:seaside')
    const lock = JSON.parse(material.lockfile)
    for (const slug of ['forest', 'ocean']) {
      const name = '@demo/' + slug
      const repository = `git+https://github.com/old/${slug}.git`
      const spec = repository + '#semver:~1'
      const resolved = repository + '#' + 'a'.repeat(40)
      info.dependencySpecs[name] = spec
      lock.packages[''].dependencies[name] = spec
      lock.packages['node_modules/' + name].resolved = resolved
      for (const row of [...info.direct, ...info.packages]) if (row.name === name) row.resolved = resolved
    }
    material.lockfile = JSON.stringify(lock)
    await library.saveBrowserEnvironment(info, material, info.editRevision)
    return { specs: info.dependencySpecs, lock: lock.packages }
  })
  const read = () =>
    page.evaluate(async () => {
      const path = '/src/services/browserWorkshopLibrary.ts'
      const { info, material } = await (await import(path)).readBrowserInstallation('workshop:seaside')
      return { specs: info.dependencySpecs, lock: JSON.parse(material.lockfile).packages }
    })
  await page.reload()
  await page
    .getByRole('navigation', { name: '选择环境' })
    .getByRole('button', { name: /海岸练习场/ })
    .click()
  await page.getByRole('button', { name: '更新依赖' }).click()
  const dialog = page.getByRole('dialog', { name: /海岸练习场/ })
  await expect(dialog.getByText('切换到 npm')).toHaveCount(2)
  await dialog.getByText('@demo/ocean', { exact: true }).click()
  await dialog.getByText('@demo/forest', { exact: true }).click()
  await dialog.getByRole('button', { name: '预览更新（1）' }).click()
  const apply = dialog.getByRole('button', { name: '应用更新' })
  await expect(apply).toBeVisible({ timeout: 20000 })
  await expect(dialog.getByText(base)).toBeVisible()
  await expect(dialog.getByText('切换到 npm')).toHaveCount(0)
  expect(await read()).toEqual(original)
  await dialog.getByRole('button', { name: '返回' }).click()
  await dialog.getByText(base, { exact: true }).click()
  await dialog.getByText('@demo/forest', { exact: true }).click()
  await dialog.getByRole('button', { name: '预览更新（1）' }).click()
  await expect(apply).toBeVisible({ timeout: 20000 })
  await expect(dialog.getByText('切换到 npm')).toHaveCount(1)
  expect(await read()).toEqual(original)
  await apply.click()
  await expect(dialog.getByText('已更新所选内容包')).toBeVisible()
  const updated = await read()
  expect(updated.specs).toEqual({ ...original.specs, '@demo/forest': '~1' })
  expect(updated.lock[''].dependencies['@demo/forest']).toBe('~1')
  expect(updated.lock['node_modules/@demo/forest']).toMatchObject({
    version: '1.1.0',
    resolved: 'https://registry.npmjs.org/@demo/forest/-/forest-1.1.0.tgz',
  })
  expect(updated.lock['node_modules/@demo/ocean']).toEqual(original.lock['node_modules/@demo/ocean'])
  await dialog.getByRole('button', { name: '重新检查' }).click()
  await expect(dialog.getByText('切换到 npm')).toHaveCount(1)
  expect(requests).toEqual([])
})

test('a blocked workshop upgrade releases all readers and can retry after closing the older tab', async ({
  page,
  context,
}) => {
  const old = await context.newPage()
  await context.route('**/workspace-fixture', route =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Workspace fixture</title>' }),
  )
  await Promise.all([old.goto('/workspace-fixture'), page.goto('/workspace-fixture')])
  await old.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('arcadia.workshop.environments', 2)
        open.onupgradeneeded = () => {
          const environments = open.result.createObjectStore('environments', { keyPath: 'id' })
          environments.add({ id: 'workshop:saved', editRevision: 'original' })
          open.result.createObjectStore('materials')
          open.result.createObjectStore('initialization').put(true, 'shipped')
        }
        open.onsuccess = () => {
          Reflect.set(window, 'oldLibrary', open.result)
          resolve()
        }
        open.onerror = () => reject(open.error)
      }),
  )
  const path = '/src/services/browserWorkshopLibrary.ts'
  const errors = await page.evaluate(async path => {
    // The bare fixture bypasses index.html, which normally installs the Vite defines.
    const client = '/@vite/client'
    await import(client)
    const library = await import(path)
    const results = await Promise.allSettled([
      library.listBrowserPackages(),
      library.listBrowserEnvironments(),
      library.readBrowserInstallation('workshop:saved'),
    ])
    return results.map(result => result.status === 'rejected' && result.reason.message)
  }, path)
  expect(errors).toEqual(Array(3).fill(expect.stringMatching(/关闭.*标签页.*重试/)))
  await old.close()
  await expect
    .poll(() =>
      page.evaluate(async path => {
        const library = await import(path)
        return library.listBrowserPackages().catch((error: Error) => error.message)
      }, path),
    )
    .toEqual([])
  await expect(
    page.evaluate(async path => {
      const library = await import(path)
      await library.deleteBrowserEnvironment('workshop:saved', 'stale')
    }, path),
  ).rejects.toThrow('环境已更改')
  // A late v3 success must not keep the next upgrade blocked.
  const saved = await page.evaluate(
    () =>
      new Promise<string>((resolve, reject) => {
        const open = indexedDB.open('arcadia.workshop.environments', 4)
        open.onblocked = () => reject(Error('Previous upgrade leaked a connection'))
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const row = open.result.transaction('environments').objectStore('environments').get('workshop:saved')
          row.onsuccess = () => resolve(row.result.editRevision)
          row.onerror = () => reject(row.error)
          open.result.close()
        }
      }),
  )
  expect(saved).toBe('original')
})

test('updates workspace environments from a newer website release without contacting npm', async ({ page }) => {
  test.setTimeout(180_000)
  const id = 'workshop:builtin-server'
  const trainingId = 'workshop:training-120'
  const { old, next } = websiteUpgrade(await routeShippedDefaultRecipe(page))
  const shipped = await patchOfficialContent(page, () => {}, undefined, next)
  await page.unroute('**/official-content/release.json')

  // Open an existing v1 workspace on the same origin before loading the migrated website.
  await page.route('**/workspace-fixture', route =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Workspace fixture</title>' }),
  )
  await page.goto('/workspace-fixture')
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('arcadia.workshop.environments', 1)
        open.onupgradeneeded = () => {
          open.result.createObjectStore('environments', { keyPath: 'id' })
          open.result.createObjectStore('materials')
        }
        open.onsuccess = () => {
          open.result.close()
          resolve()
        }
        open.onerror = () => reject(open.error)
      }),
  )

  const directory = page.getByRole('navigation', { name: '选择环境' })
  await page.goto('/environments')
  await expect(directory.getByRole('button', { name: /默认环境.*此浏览器/ })).toBeVisible()
  await expect(directory.getByRole('button', { name: /120 资质.*此浏览器/ })).toBeVisible()
  const read = () =>
    page.evaluate(
      async ids => {
        const path = '/src/services/browserWorkshopLibrary.ts'
        const library = await import(path)
        const rows = await library.listBrowserEnvironments()
        return Promise.all(
          rows
            .filter((info: { id: string }) => ids.includes(info.id))
            .map(async (info: { id: string }) => {
              const { material } = await library.readBrowserInstallation(info.id)
              return { info, max: material.rules.mechanics.individualValues.max, teamMax: material.rules.team?.maxSize }
            }),
        )
      },
      [id, trainingId],
    )

  await expect(page.getByText('只读', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '编辑', exact: true })).toHaveCount(0)
  const [before, trainingBefore] = await read()
  await page.getByRole('button', { name: '复制环境', exact: true }).click()
  const editor = page.getByRole('form', { name: '编辑环境' })
  await editor.getByLabel('名称', { exact: true }).fill('我的默认环境')
  await editor.getByRole('tab', { name: '基础规则' }).click()
  await editor.getByLabel('队伍最多数量').fill('2')
  await editor.getByRole('button', { name: '保存并应用' }).click()
  await expect(page.getByRole('heading', { name: '我的默认环境', exact: true })).toBeVisible()
  expect((await read())[0]).toEqual(before)
  expect(before.info.environmentPackage.version).toBe(old)
  const npmRequests: string[] = []
  await page.route(/^https:\/\/registry\.(?:npmjs\.org|npmmirror\.com)\//, route => {
    npmRequests.push(route.request().url())
    return route.abort()
  })
  for (const doc of shipped.release.environments) {
    if (doc.id === 'random-battle') continue
    const max = doc.id === shipped.release.defaultEnvironment ? 90 : 100
    doc.packages = { '@arcadia-eternity/data-pack-base': next }
    shipped.release.packages.find((entry: { id: string }) => entry.id === doc.id).dependencies = doc.packages
    doc.rules.mechanics.individualValues.max = max
  }
  await page.route('**/official-content/release.json', route => route.fulfill({ json: shipped.release }))
  await page.reload()
  await expect.poll(async () => (await read())[0]?.info.environmentPackage.version).toBe(next)
  const [updated, training] = await read()
  expect(updated.info).toMatchObject({
    id,
    name: before.info.name,
    previousEnvironmentVersions: [before.info.environmentVersion],
  })
  expect(updated.max).toBe(90)
  expect(updated.teamMax).toBe(before.teamMax)
  expect(training.info.environmentPackage.version).toBe(next)
  expect(training.info.id).toBe(trainingId)
  expect(training.max).toBe(100)
  expect(training.info.environmentVersion).not.toBe(trainingBefore.info.environmentVersion)

  await directory.getByRole('button', { name: /我的默认环境/ }).click()
  await page.getByRole('button', { name: '删除环境' }).click()
  await page.getByRole('button', { name: '确认删除环境' }).click()
  await expect(directory.getByRole('button', { name: /我的默认环境/ })).toHaveCount(0)
  await page.unroute('**/official-content/release.json')
  await page.reload()
  await expect(directory.getByRole('button', { name: /默认环境/ })).toBeVisible()
  expect(await read()).toEqual([updated, training])
  const latest = inc(next, 'patch')!
  const { release } = await patchOfficialContent(page, () => {}, undefined, latest)
  await page.reload()
  await expect.poll(async () => (await read())[0]?.info.environmentPackage.version).toBe(latest)
  const migrated = await read()
  expect(migrated.map(entry => entry.max)).toEqual([31, 120])
  const random = release.environments.find((entry: { id: string }) => entry.id === 'random-battle')
  expect(Object.keys(random.packages)).toHaveLength(4)
  for (const { info } of migrated) {
    const installed = info.packages.filter((pkg: { name: string }) => pkg.name !== info.environmentPackage.name)
    expect(
      Object.fromEntries(installed.map((pkg: { name: string; version: string }) => [pkg.name, pkg.version])),
    ).toEqual(random.packages)
  }
  expect(npmRequests).toEqual([])
})

test('updates the shipped default through both workspace and workshop while preserving the captured environment', async ({
  page,
}) => {
  test.setTimeout(180_000)
  const baseName = '@arcadia-eternity/data-pack-base'
  const recipeName = '@arcadia-eternity/environment-default'
  const addonName = '@demo/bonus'
  const addonVersion = '1.0.0'
  const id = 'workshop:builtin-server'
  const registry = 'https://registry.npmjs.org/'
  const { old, next } = websiteUpgrade(await (await page.request.get('/official-content/release.json')).json())
  const newer = inc(next, 'patch')!
  const { archive: baseArchive, release } = await patchOfficialContent(page, () => {}, undefined, next)
  await page.unroute('**/official-content/release.json')
  await page.addInitScript(() => {
    Object.defineProperty(window.crypto, 'randomUUID', { value: undefined })
    localStorage.setItem('arcadia.package-sources.use-mirrors', 'false')
  })
  const defaultDoc = release.environments.find((doc: { id: string }) => doc.id === release.defaultEnvironment)
  await routeWorkshopIndex(page, [
    npmProject(baseName, 'package', '基础内容包'),
    npmProject(recipeName, 'environment', '默认环境'),
    { ...npmProject(addonName, 'package', '社区内容'), official: false },
  ])
  const recipe = async (version: string, max: number) =>
    packageArchive({
      name: recipeName,
      version,
      engines: { arcadia: '*' },
      dependencies: { [baseName]: next },
      arcadiaEnvironment: {
        schemaVersion: 2,
        sources: [],
        rules: {
          ...defaultDoc.rules,
          mechanics: { ...defaultDoc.rules.mechanics, individualValues: { max } },
        },
      },
    })
  const archives = new Map([
    [baseName + '/' + next, baseArchive],
    [recipeName + '/' + next, await recipe(next, 90)],
    [recipeName + '/' + newer, await recipe(newer, 100)],
    [
      addonName + '/' + addonVersion,
      await packageArchive(
        {
          name: addonName,
          version: addonVersion,
          arcadia: { formatVersion: 1, projectId: 'bonus', namespace: 'bonus', content: 'content.json' },
        },
        { 'content.json': Buffer.from('{}') },
      ),
    ],
  ])
  let latest = next
  await page.route(registry + '**', route => {
    const path = decodeURIComponent(route.request().url().slice(registry.length))
    if ([recipeName, baseName, addonName].includes(path)) {
      const version = path === recipeName ? latest : path === baseName ? next : addonVersion
      const archive = archives.get(path + '/' + version)!
      const tarball = `${registry}${path}/-/${path.split('/').at(-1)}-${version}.tgz`
      return route.fulfill({
        json: {
          name: path,
          versions: {
            [version]: { name: path, version, engines: { arcadia: '*' }, dist: { tarball, integrity: sri(archive) } },
          },
          'dist-tags': { latest: version },
        },
      })
    }
    for (const [key, archive] of archives) {
      const slash = key.lastIndexOf('/')
      const name = key.slice(0, slash)
      const version = key.slice(slash + 1)
      const tarball = name + '/-/' + name.split('/')[1] + '-' + version + '.tgz'
      if (path === tarball) return route.fulfill({ body: archive })
      if (path === key)
        return route.fulfill({
          json: { name, version, dist: { tarball: registry + tarball, integrity: sri(archive) } },
        })
    }
    return route.abort()
  })
  const readInstallation = (environmentId = id) =>
    page.evaluate(async id => {
      const module = '/src/services/browserWorkshopLibrary.ts'
      const { info, material } = await (await import(module)).readBrowserInstallation(id)
      return { info, max: material.rules.mechanics?.individualValues?.max }
    }, environmentId)
  await page.goto('/environments')
  const directory = page.getByRole('navigation', { name: '选择环境' })
  await expect(directory.getByRole('button', { name: /默认环境.*此浏览器/ })).toHaveCount(1)
  const before = await readInstallation()
  const training = await readInstallation('workshop:training-120')
  expect(before.info.environmentPackage.version).toBe(old)
  await page.evaluate(async id => {
    const module = '/src/services/localContent.ts'
    Reflect.set(window, 'capturedForTest', await (await import(module)).acquireLocalContent(id))
  }, id)
  await page.getByRole('button', { name: '检查环境版本' }).click()
  const dialog = page.getByRole('dialog', { name: '环境版本更新' })
  await dialog.getByRole('button', { name: '查看变更', exact: true }).click()
  await expect(dialog.getByText('单项资质上限')).toBeVisible({ timeout: 30000 })
  expect(await readInstallation()).toEqual(before)
  await dialog.getByRole('button', { name: '应用更新', exact: true }).click()
  await expect.poll(async () => (await readInstallation()).max).toBe(90)
  expect((await readInstallation()).info.environmentPackage.version).toBe(next)
  expect(await readInstallation('workshop:training-120')).toEqual(training)
  expect(await page.evaluate(() => Reflect.get(window, 'capturedForTest').rules.mechanics.individualValues.max)).toBe(
    before.max,
  )

  latest = newer
  await page.goto('/workshop?package=' + encodeURIComponent(recipeName))
  await expect(page.getByRole('button', { name: '更新到 ' + newer, exact: true })).toBeVisible()
  await page.getByRole('button', { name: '更新到 ' + newer, exact: true }).click()
  await expect(page.getByText('单项资质上限', { exact: true })).toBeVisible({ timeout: 30000 })
  expect((await readInstallation()).max).toBe(90)
  await page.getByRole('button', { name: '应用更新', exact: true }).click()
  await expect.poll(async () => (await readInstallation()).max).toBe(100)
  await page.goto('/environments')
  await expect(directory.getByRole('button', { name: /默认环境.*此浏览器/ })).toHaveCount(1)
  expect((await readInstallation()).info.environmentPackage.version).toBe(newer)
  await expect(page.getByRole('button', { name: '删除环境' })).toHaveCount(0)
  await page.reload()
  await expect(directory.getByRole('button', { name: /120 资质/ })).toBeVisible()
  await expect(directory.getByRole('button', { name: /默认环境/ })).toHaveCount(1)

  const original = await readInstallation()
  await page.goto('/workshop?package=' + encodeURIComponent(addonName))
  await page.getByRole('combobox', { name: '目标环境' }).selectOption(id)
  await page.getByRole('button', { name: '复制并加入' }).click()
  const joined = page.getByText(`社区内容 已加入此浏览器环境「${original.info.name} 副本」`, { exact: true })
  const installError = page.getByRole('region', { name: '安装' }).getByRole('alert')
  await expect(joined.or(installError)).toBeVisible({ timeout: 90_000 })
  if (await installError.count()) throw new Error(await installError.innerText())
  const copy = await page.evaluate(async baseId => {
    const path = '/src/services/browserWorkshopLibrary.ts'
    const library = await import(path)
    return (await library.listBrowserEnvironments()).find((row: { id: string }) => row.id.startsWith(baseId + '-copy-'))
  }, id)
  expect(copy).toMatchObject({
    external: false,
    direct: expect.arrayContaining([expect.objectContaining({ name: addonName, version: addonVersion })]),
  })
  expect((await readInstallation(copy.id)).max).toBe(original.max)
  expect(await readInstallation()).toEqual(original)
})

test('installs an npm environment atomically, then plays it after reload without the registry', async ({
  page,
  context,
}) => {
  test.setTimeout(720_000)
  page.setDefaultTimeout(30_000)
  await page.addInitScript(() =>
    localStorage.setItem('arcadia.package-sources.npm-registry', 'https://registry.npmjs.org/'),
  )
  const name = '@demo/rules'
  const version = '1.0.0'
  const base = '@arcadia-eternity/data-pack-base'
  const consumer = {
    name: 'consumer',
    license: 'MIT',
    arcadiaSkins: 'skins.json',
    version,
    dependencies: { helper: '^1' },
    peerDependencies: { [base]: '*' },
    arcadia: { formatVersion: 1, projectId: 'consumer', namespace: 'consumer', content: 'content.json' },
    scripts: { postinstall: 'exit 1' },
  }
  const skinFile = (name: string, version: string) =>
    Buffer.from(
      JSON.stringify({
        name,
        version,
        license: 'MIT',
        format: 'arcadia.skins.v2',
        resources: [],
        skins: [{ id: 'cup', species: 'pet_xiuluosi', name: '杯赛外观', scale: 0.75 }],
      }),
    )
  const archives = {
    'candidates/consumer.tgz': await packageArchive(consumer, {
      'content.json': Buffer.from('{}'),
      'skins.json': skinFile('consumer', version),
    }),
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
    license: 'MIT',
    arcadiaSkins: 'skins.json',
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
    'skins.json': skinFile(name, version),
    'npm-shrinkwrap.json': Buffer.from(JSON.stringify(lock)),
  })
  const nextVersion = '1.1.0'
  const nextArchive = await packageArchive(
    { ...manifest, version: nextVersion },
    {
      ...archives,
      'skins.json': skinFile(name, nextVersion),
      'npm-shrinkwrap.json': Buffer.from(JSON.stringify(lock)),
    },
  )
  let offerUpdate = false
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
  const { version: hostVersion } = await (await page.request.get('/official-content/release.json')).json()
  const hostProject = { ...project, kind: 'package', id: 'demo.base', name: base, title: '基础内容' }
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
    if (offerUpdate && url === tarball.replace(version, nextVersion)) return route.fulfill({ body: nextArchive })
    if (offerUpdate && url.endsWith('/' + nextVersion))
      return route.fulfill({
        json: {
          name,
          version: nextVersion,
          dist: { tarball: tarball.replace(version, nextVersion), integrity: sri(nextArchive) },
        },
      })
    if (url === tarball) return route.fulfill({ body: archive })
    if (url.endsWith('/' + version))
      return route.fulfill({
        json: { name, version, dist: { tarball, integrity: valid ? integrity : 'sha512-invalid' } },
      })
    return route.fulfill({ json: { versions: { [version]: {}, ...(offerUpdate && { [nextVersion]: {} }) } } })
  })
  await page.goto('/workshop')
  expect(await page.evaluate(() => window.crossOriginIsolated)).toBe(false)
  await page.getByRole('button', { name: /浏览器杯赛/ }).click()
  const workshopNavigations: string[] = []
  page.on('framenavigated', frame => {
    if (frame === page.mainFrame()) workshopNavigations.push(frame.url())
  })
  const install = page.getByRole('button', { name: '安装到此浏览器', exact: true })
  // The workshop can install even when the browser blocks new windows.
  await page.evaluate(() => {
    window.open = () => null
  })

  await install.click()
  await expect(page.getByRole('alert').filter({ hasText: 'npm 归档校验失败' })).toBeVisible()
  const installed = () =>
    page.evaluate(async () => {
      const path = '/src/services/browserWorkshopLibrary.ts'
      const rows = await (await import(path)).listBrowserEnvironments()
      return rows.filter(
        (row: { id: string }) =>
          !['workshop:builtin-server', 'workshop:training-120', 'workshop:random-battle'].includes(row.id),
      )
    })
  expect(await installed()).toHaveLength(0)
  valid = true
  await install.click()
  await expect(page).toHaveURL(/\/workshop$/)
  const battle = page.getByRole('button', { name: '本地对战', exact: true })
  const failure = page.getByRole('alert').filter({ hasNotText: 'npm 归档校验失败' })
  // Let the installer's own three-minute timeout reach the workshop as an actionable error.
  await battle.or(failure).first().waitFor({ state: 'visible', timeout: 190_000 })
  if (await failure.count()) throw new Error(await failure.first().innerText())
  expect(workshopNavigations).toEqual([])
  await expect(page.getByText('浏览器杯赛 1.0.0 已安装到此浏览器', { exact: true })).toBeVisible()
  const [recipe] = await installed()
  // Rebuild this exact room from its workshop pins without adding another library entry.
  const rebuilt = await page.evaluate(async (id: string) => {
    const library = '/src/services/browserWorkshopLibrary.ts'
    const capture = '/src/services/browserRoomEnvironment.ts'
    const workshopSource = '/src/features/workshop/workshopSource.ts'
    const personal = '/src/services/personalEnvironment.ts'
    const { info, material } = await (await import(library)).readBrowserInstallation(id)
    const { bundle, share } = await (await import(capture)).captureBrowserRoomEnvironment(info, material)
    const prepared = await (await import(personal)).parsePersonalEnvironmentBundle(bundle)
    try {
      const { bundle: downloaded } = await (
        await import(workshopSource)
      ).prepareBrowserWorkshopRoom({
        reference: prepared.reference,
        workshop: share.workshop,
        workshopLock: share.workshopLock,
      })
      return {
        skins: material.skins.map((entry: { name: string }) => entry.name),
        original: bundle.descriptor.id,
        received: downloaded.descriptor.id,
        locked: !!share.workshopLock,
      }
    } finally {
      prepared.release()
    }
  }, recipe.id)
  expect(rebuilt).toMatchObject({ skins: [name, base, 'consumer'], received: rebuilt.original, locked: true })
  expect(await installed()).toHaveLength(1)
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
  await checkedJoin('复制并加入', '基础内容 已加入此浏览器环境「' + recipe.name + ' 副本」')
  expect((await installed()).find((row: { id: string }) => row.id === recipe.id)).toEqual(recipe)
  const edited = (await installed()).find((row: { name: string }) => row.name === recipe.name + ' 副本')
  expect(edited.id).not.toBe(recipe.id)
  expect(edited.external).toBe(false)
  expect(edited.direct.map((pkg: { name: string }) => pkg.name)).toEqual([name, base])
  expect(edited.gameplayRevision).toBe(recipe.gameplayRevision)
  await expect(
    page.evaluate(
      async ({ id, revision }) => {
        const path = '/src/services/browserWorkshopLibrary.ts'
        const library = await import(path)
        const { info, material } = await library.readBrowserInstallation(id)
        await library.saveBrowserEnvironment({ ...info, name: '过期修改' }, material, revision)
      },
      { id: recipe.id, revision: recipe.editRevision },
    ),
  ).rejects.toThrow('环境为只读')
  await battle.click()
  await page.waitForURL(/local-battle\?environment=/)
  expect(await page.evaluate(() => window.crossOriginIsolated)).toBe(false)
  registryOffline = true
  await page.reload()
  await page.getByRole('button', { name: '开始本地对战', exact: true }).click()
  await expect(page.getByRole('button', { name: /^气力 ·/ })).toBeEnabled({ timeout: 30_000 })
  const environments = await installed()
  expect(environments).toHaveLength(3)
  expect(environments.find((row: { id: string }) => row.id === recipe.id).packages).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ name: 'helper', version: '1.0.0' }),
      expect.objectContaining({ name: 'helper', version: '2.0.0' }),
      expect.objectContaining({ name: 'consumer', version, projectId: 'consumer', namespace: 'consumer' }),
    ]),
  )
  registryOffline = false
  await page.goto('/environments')
  await page
    .getByRole('navigation', { name: '选择环境' })
    .getByRole('button', { name: /^浏览器杯赛 1\.0\.0\b/ })
    .click()
  const detail = page.getByRole('region', { name: '浏览器环境详情' })
  const editor = page.getByRole('form', { name: '编辑环境' })
  // Removing the recipe also removes its transitive packages from the prepared material.
  await expect(detail.getByRole('heading', { name: edited.name, exact: true })).toBeVisible()
  await detail.getByRole('button', { name: '编辑', exact: true }).click()
  await editor.getByRole('button', { name: '移出环境' }).click()
  await editor.getByRole('button', { name: '保存并应用' }).click()
  await expect(editor).toBeHidden()
  await expect(detail).not.toContainText('consumer')
  await expect(detail).toContainText(base)
  await detail.getByRole('button', { name: '编辑', exact: true }).click()
  await editor.getByRole('button', { name: '添加内容包' }).click()
  await editor.getByPlaceholder('@author/package').fill(name)
  await editor.getByRole('textbox', { name: '版本范围' }).last().fill(version)
  await editor.getByRole('button', { name: '保存并应用' }).click()
  await expect(detail).toContainText('consumer', { timeout: 190_000 })
  const reinstalled = (await installed()).find((row: { id: string }) => row.id === edited.id)
  expect(reinstalled.direct.map((pkg: { name: string }) => pkg.name)).toEqual([base, name])
  offerUpdate = true
  await expect(detail.getByRole('button', { name: '检查环境版本' })).toHaveCount(0)
  await detail.getByRole('button', { name: '检查全部订阅' }).click({ timeout: 15_000 })
  const updates = page.getByRole('dialog', { name: '环境版本更新' })
  await updates.getByRole('button', { name: '查看变更', exact: true }).click({ timeout: 15_000 })
  await updates.getByRole('button', { name: '应用更新', exact: true }).click({ timeout: 30_000 })
  await expect(updates.getByText(`已更新至 ${nextVersion}`, { exact: false })).toBeVisible({ timeout: 30_000 })
  await page.keyboard.press('Escape')
  await expect(updates).toBeHidden()
  const updated = (await installed()).find((row: { id: string }) => row.id === recipe.id)
  expect(updated.direct).toEqual([expect.objectContaining({ name, version: nextVersion })])
  expect(updated.name).toBe(recipe.name)
  expect((await installed()).find((row: { id: string }) => row.id === edited.id)).toEqual(reinstalled)

  await detail.getByRole('button', { name: '新建环境' }).click()
  await editor.getByLabel('名称', { exact: true }).fill('独立杯赛')
  await editor.getByLabel('标识', { exact: true }).fill('custom-cup')
  await editor.getByRole('button', { name: '添加内容包' }).click()
  await editor.getByPlaceholder('@author/package').fill(name)
  await editor.getByRole('textbox', { name: '版本范围' }).last().fill(version)
  await editor.getByRole('button', { name: '保存并应用' }).click()
  await expect(detail.getByRole('heading', { name: '独立杯赛' })).toBeVisible({ timeout: 190_000 })
  const created = (await installed()).find((row: { id: string }) => row.id === 'workshop:custom-cup')
  expect(created.direct).toEqual([expect.objectContaining({ name: base }), expect.objectContaining({ name, version })])
})

test('edits and uninstalls one browser copy without changing its identical sibling', async ({ page }) => {
  test.setTimeout(90_000)
  await prepareLocalBattle(page)
  await routeWorkshopIndex(page, [npmProject('@arcadia-eternity/data-pack-base', 'package', '基础内容包')])
  await page.goto('/environments', { waitUntil: 'domcontentloaded' })
  await page.evaluate(async () => {
    const libraryPath = '/src/services/browserWorkshopLibrary.ts'
    const preparedPath = '/src/services/preparedWebEnvironment.ts'
    const { saveBrowserEnvironment } = await import(libraryPath)
    const { readPreparedWebCatalog, readPreparedWebRuntime } = await import(preparedPath)
    const catalog = await readPreparedWebCatalog()
    const material = {
      runtime: await readPreparedWebRuntime(),
      runtimeIdentity: catalog.runtimeIdentity,
      assets: new Map(),
      content: catalog.content,
      resources: catalog.resources,
      rules: catalog.rules,
    }
    for (const id of ['one', 'two']) {
      await saveBrowserEnvironment(
        {
          id: 'workshop:' + id,
          name: id,
          editRevision: 'initial-' + id,
          direct: [],
          packages: catalog.packages,
          environmentVersion: 'e'.repeat(64),
          gameplayRevision: catalog.gameplayRevision,
        },
        material,
        null,
      )
    }
  })
  await page.reload({ waitUntil: 'domcontentloaded' })
  const detail = page.getByRole('region', { name: '浏览器环境详情' })
  await page
    .getByRole('navigation', { name: '选择环境' })
    .getByRole('button', { name: /^one\b/ })
    .click()
  await expect(detail.getByRole('heading', { name: 'one', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '编辑此浏览器副本 · two' }).click()
  const editor = page.getByRole('form', { name: '编辑环境' })
  await editor.getByLabel('名称', { exact: true }).fill('双人杯赛')
  await editor.getByRole('tab', { name: '基础规则' }).click()
  await editor.getByLabel('队伍最多数量').fill('2')
  await editor.getByRole('button', { name: '保存并应用' }).click()
  await expect(detail.getByRole('heading', { name: '双人杯赛' })).toBeVisible()
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page
    .getByRole('navigation', { name: '选择环境' })
    .getByRole('button', { name: /双人杯赛/ })
    .click()
  const stored = () =>
    page.evaluate(async () => {
      const path = '/src/services/browserWorkshopLibrary.ts'
      const { listBrowserEnvironments, acquireBrowserEnvironment } = await import(path)
      const rows = await listBrowserEnvironments()
      return Promise.all(
        rows
          .filter(({ id }: { id: string }) => ['workshop:one', 'workshop:two'].includes(id))
          .map(async ({ id }: { id: string }) => {
            const capture = await acquireBrowserEnvironment(id)
            try {
              return {
                name: capture.environmentName,
                version: capture.environmentVersion,
                maxSize: capture.rules.team?.maxSize,
              }
            } finally {
              await capture.release()
            }
          }),
      )
    })
  const [one, two] = await stored()
  expect(two).toMatchObject({ name: '双人杯赛', maxSize: 2 })
  expect(two.version).not.toBe(one.version)
  await expect(
    page.evaluate(async staleRevision => {
      const path = '/src/services/browserWorkshopLibrary.ts'
      await (await import(path)).deleteBrowserEnvironment('workshop:two', staleRevision)
    }, 'initial-two'),
  ).rejects.toThrow('环境已更改')
  await detail.getByRole('button', { name: '编辑', exact: true }).click()
  await editor.getByLabel('名称', { exact: true }).fill('双人练习')
  await editor.getByRole('button', { name: '保存并应用' }).click()
  await expect(detail.getByRole('heading', { name: '双人练习' })).toBeVisible()
  expect((await stored())[1]).toEqual({ ...two, name: '双人练习' })
  await detail.getByRole('button', { name: '删除环境' }).click()
  const dialog = page.getByRole('group', { name: '删除环境确认' })
  await dialog.getByRole('button', { name: '取消' }).click()
  expect(await stored()).toHaveLength(2)
  await detail.getByRole('button', { name: '删除环境' }).click()
  await dialog.getByRole('button', { name: '确认删除环境' }).click()
  await expect.poll(stored).toEqual([one])
  await expect(page.getByRole('navigation', { name: '选择环境' })).not.toContainText('双人练习')
})

test('creates and copies environments from the browser workspace without visiting the workshop', async ({ page }) => {
  test.setTimeout(120_000)
  await prepareLocalBattle(page)
  await routeShippedDefaultRecipe(page)
  await page.goto('/environments')
  const detail = page.getByRole('region', { name: '浏览器环境详情' })
  const editor = detail.getByRole('form', { name: '编辑环境' })
  await expect(detail.getByText('只读', { exact: true })).toBeVisible()
  await expect(detail.getByRole('button', { name: '编辑', exact: true })).toHaveCount(0)
  const shippedName = await detail.getByRole('heading', { level: 3 }).innerText()
  const shippedVersion = await detail.locator('.fingerprint-value code').textContent()
  await detail.getByRole('button', { name: '复制环境' }).click()
  await editor.getByLabel('名称', { exact: true }).fill('内置环境副本')
  await editor.getByLabel('标识', { exact: true }).fill('builtin-copy')
  await editor.getByRole('button', { name: '保存并应用' }).click()
  await expect(detail.getByRole('heading', { name: '内置环境副本' })).toBeVisible()
  const { original, copy } = await page.evaluate(async () => {
    const path = '/src/services/browserWorkshopLibrary.ts'
    const { readBrowserInstallation } = await import(path)
    const [original, copy] = await Promise.all(
      ['workshop:builtin-server', 'workshop:builtin-copy'].map(async id => {
        const { info, material } = await readBrowserInstallation(id)
        return { version: info.environmentVersion, rules: material.rules, packages: info.packages }
      }),
    )
    return { original, copy }
  })
  expect(original.version).toBe(shippedVersion)
  expect(copy.rules).toEqual(original.rules)
  expect(copy.packages.map(({ name, version }: { name: string; version: string }) => ({ name, version }))).toEqual(
    original.packages.map(({ name, version }: { name: string; version: string }) => ({ name, version })),
  )
  await expect(detail.getByRole('button', { name: '编辑', exact: true })).toBeEnabled()

  await detail.getByRole('button', { name: '新建环境' }).click()
  await editor.getByLabel('名称', { exact: true }).fill('我的双人环境')
  await editor.getByLabel('标识', { exact: true }).fill('builtin-copy')
  await editor.getByRole('button', { name: '保存并应用' }).click()
  await expect(detail.getByRole('alert')).toBeVisible()
  await editor.getByLabel('标识', { exact: true }).fill('duo')
  await editor.getByRole('tab', { name: '内容限制' }).click()
  await editor.getByRole('combobox', { name: '精灵允许名单' }).press('ArrowDown')
  await expect(page.getByRole('option').first()).toBeVisible()
  await page.keyboard.press('Escape')
  await editor.getByRole('tab', { name: '基础规则' }).click()
  await editor.getByLabel('队伍最多数量').fill('2')
  await editor.getByRole('button', { name: '保存并应用' }).click()
  await expect(detail.getByRole('heading', { name: '我的双人环境' })).toBeVisible()
  await expect(detail).toContainText('@arcadia-eternity/data-pack-base')

  await detail.getByRole('button', { name: '复制环境' }).click()
  await expect(editor.getByLabel('标识', { exact: true })).toHaveValue(/^duo-copy-/)
  await editor.getByRole('button', { name: '保存并应用' }).click()
  await expect(detail.getByRole('heading', { name: '我的双人环境 副本' })).toBeVisible()
  await page.reload()
  const directory = page.getByRole('navigation', { name: '选择环境' })
  await directory
    .getByRole('button', { name: /^我的双人环境/ })
    .first()
    .click()
  await detail.getByRole('button', { name: '编辑', exact: true }).click()
  await editor.getByRole('tab', { name: '基础规则' }).click()
  await expect(editor.getByLabel('队伍最多数量')).toHaveValue('2')
  const rows = await page.evaluate(async () => {
    const path = '/src/services/browserWorkshopLibrary.ts'
    return (await import(path)).listBrowserEnvironments()
  })
  expect(rows.map((row: { name: string }) => row.name).sort()).toEqual(
    expect.arrayContaining(['内置环境副本', '我的双人环境', '我的双人环境 副本']),
  )
  expect(rows.some((row: { name: string }) => row.name === shippedName)).toBe(true)
})

test('scopes optional skin archives to the installed environment after reload', async ({ page }) => {
  test.setTimeout(180_000)
  await page.addInitScript(() =>
    localStorage.setItem('arcadia.package-sources.npm-registry', 'https://registry.npmjs.org/'),
  )
  await prepareLocalBattle(page)
  await page.goto('/environments', { waitUntil: 'domcontentloaded' })
  const version = '1.0.0'
  const icon = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4z8DwHwAFAAH/q842AAAAAElFTkSuQmCC',
    'base64',
  )
  const resource = {
    kind: 'file',
    id: 'art',
    source: 'assets/icon.png',
    mime: 'image/png',
    bytes: icon.length,
    sha256: createHash('sha256').update(icon).digest('hex'),
  }
  async function bundle(name: string) {
    const metadata = { name, version, license: 'MIT' }
    return packageArchive(
      { ...metadata, arcadiaSkins: 'skins.json' },
      {
        'assets/icon.png': icon,
        'skins.json': Buffer.from(
          JSON.stringify({
            ...metadata,
            format: 'arcadia.skins.v2',
            resources: [resource],
            skins: [{ id: 'day', species: 'pet_xiuluosi', name: '晴日', icon: 'art', scale: 1.2 }],
          }),
        ),
      },
    )
  }
  const archive = await bundle('remote-skin')
  const tarball = 'https://registry.npmjs.org/remote-skin/-/remote-skin-1.0.0.tgz'
  await page.route('https://registry.npmjs.org/remote-skin/1.0.0', route =>
    route.fulfill({ json: { name: 'remote-skin', version, dist: { integrity: sri(archive), tarball } } }),
  )
  await page.route(tarball, route => route.fulfill({ body: archive }))
  const id = 'workshop:skin-demo'
  await page.evaluate(
    async ({ id, archive }) => {
      const library = '/src/services/browserWorkshopLibrary.ts'
      const path = '/src/features/workshop/skinMaterial.ts'
      const { captureBrowserSkins } = await import(path)
      const { saveBrowserEnvironment } = await import(library)
      const assets = new Map()
      const skins = await captureBrowserSkins(
        { index: { projects: [], revocations: [{ name: 'revoked', version: '*' }] } },
        {
          packages: new Map(),
          root: {
            arcadiaEnvironment: {},
            arcadiaSkinDependencies: {
              invalid: '^1.0.0',
              local: 'file:candidates/skin.tgz',
              'remote-skin': '1.0.0',
              revoked: '1.0.0',
              missing: 'file:candidates/missing.tgz',
            },
          },
          readRecipe: async (file: string) => {
            if (file !== 'candidates/skin.tgz') throw Error(file)
            return Uint8Array.from(archive)
          },
        },
        assets,
      )
      await saveBrowserEnvironment(
        {
          id,
          name: '杯赛',
          environmentVersion: 'base',
          gameplayRevision: 'rules',
          editRevision: 'edit',
          direct: [],
          packages: [],
        },
        { content: { species: [], marks: [], skills: [] }, rules: { schemaVersion: 2 }, assets, resources: [], skins },
        null,
      )
    },
    { id, archive: [...(await bundle('local'))] },
  )
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => '__APP_DEBUG__' in window)
  const result = await page.evaluate(async id => {
    const library = '/src/services/browserWorkshopLibrary.ts'
    const i18n = '/src/i18n/serverContent.ts'
    const path = '/src/services/skins.ts'
    const { setServerContentText } = await import(i18n)
    const { installedSkins, loadSkins, installSkins, removeSkins, selectedSkin } = await import(path)
    const { acquireBrowserEnvironment, readBrowserInstallation, deleteBrowserEnvironment } = await import(library)
    await loadSkins()
    const env = await acquireBrowserEnvironment(id)
    const current = () => installedSkins.value.map((row: { name: string }) => row.name)
    const before = current()
    const gameData = '/src/stores/gameData.ts'
    const store = (await import(gameData)).useGameDataStore()
    const releaseDisplay = store.useLocalBattleContent(env.content, { pinned: true })
    const active = current()
    const { material } = await readBrowserInstallation(id)
    const local = { pack: material.skins[0], assets: material.assets }
    const shared =
      selectedSkin('pet_xiuluosi', 'local#day')?.icon === selectedSkin('pet_xiuluosi', 'remote-skin#day')?.icon &&
      material.assets.size === 1
    const scale = () => selectedSkin('pet_xiuluosi', 'local#day')?.scale
    local.pack.skins[0].scale = 0.7
    await installSkins(local, '本地')
    const override = scale()
    await removeSkins('local')
    const restored = scale()
    const localContent = '/src/services/localContent.ts'
    const { attachRoomSkins } = await import(localContent)
    const room = { content: structuredClone(env.content), share: { installationVersion: 'base' }, release() {} }
    await attachRoomSkins(room, new AbortController().signal, id)
    releaseDisplay()
    await env.release()
    setServerContentText(room.content)
    const roomScale = scale()
    room.release()
    const after = current()
    setServerContentText(null)
    await deleteBrowserEnvironment(id, 'edit')
    return { shared, before, active, override, restored, roomScale, after }
  }, id)
  const base = '@arcadia-eternity/data-pack-base'
  expect(result).toEqual({
    shared: true,
    before: [base],
    active: ['local', 'remote-skin', base],
    override: 0.7,
    restored: 1.2,
    roomScale: 1.2,
    after: [base],
  })
})

test('prepares an unlocked npm workshop environment through UPM in a browser worker', async ({ page, context }) => {
  test.setTimeout(120_000)
  const base = '@arcadia-eternity/data-pack-base'
  const name = '@demo/upm-cup'
  const version = '1.0.0'
  const consumer = 'upm-cup-consumer'
  const helper = 'upm-cup-helper'
  const helperArchive = await packageArchive({ name: helper, version })
  const npm = 'https://registry.npmmirror.com/'
  const tarball = `${npm}${name}/-/upm-cup-${version}.tgz`
  const helperUrl = `${npm}${helper}/-/${helper}-${version}.tgz`
  const lockedHelper = `https://registry.npmjs.org/${helper}/-/${helper}-${version}.tgz`
  const cdn = 'https://cdn.npmmirror.com/packages/'
  const helperManifest = { name: helper, version, dist: { tarball: helperUrl, integrity: sri(helperArchive) } }
  const consumerArchive = await packageArchive(
    {
      name: consumer,
      version,
      license: 'MIT',
      dependencies: { [helper]: '^1' },
      peerDependencies: { [base]: '*' },
      scripts: { postinstall: 'exit 1' },
      arcadia: { formatVersion: 1, projectId: consumer, namespace: consumer, content: 'content.json' },
      arcadiaSkins: 'skins.json',
    },
    {
      'content.json': Buffer.from('{}'),
      'skins.json': Buffer.from(
        JSON.stringify({
          name: consumer,
          version,
          license: 'MIT',
          format: 'arcadia.skins.v2',
          resources: [],
          skins: [{ id: 'cup', species: 'pet_xiuluosi', name: 'UPM 杯赛外观', scale: 0.75 }],
        }),
      ),
    },
  )
  const archive = await packageArchive(
    {
      name,
      version,
      dependencies: { [base]: '*', [consumer]: 'file:candidates/consumer.tgz' },
      arcadiaEnvironment: {
        schemaVersion: 2,
        id: 'upm-cup',
        name: 'UPM 杯赛',
        sources: [],
        requires: {},
        rules: { schemaVersion: 1 },
      },
    },
    { 'candidates/consumer.tgz': consumerArchive },
  )
  const project = {
    id: 'demo.upm-cup',
    kind: 'environment',
    title: 'UPM 杯赛',
    name,
    source: { type: 'npm' },
    summary: '',
    authors: ['demo'],
    tags: [],
    official: false,
    featured: false,
  }
  await prepareLocalBattle(page)
  for (const site of OFFICIAL_WORKSHOP_SITES) {
    await context.route(site + 'index.json', route =>
      route.fulfill({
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
    await context.route(site + 'previews.json', route => route.fulfill({ status: 404 }))
  }
  let registryOffline = false
  let helperDownloads = 0
  await context.route(`${cdn}**`, route => {
    if (registryOffline) return route.abort()
    const url = route.request().url()
    if (url === `${cdn}%40demo/upm-cup/${version}/upm-cup-${version}.tgz`) return route.fulfill({ body: archive })
    if (url === `${cdn}${helper}/${version}/${helper}-${version}.tgz`) {
      helperDownloads++
      return route.fulfill({ body: helperArchive })
    }
    return route.fulfill({ status: 404 })
  })
  await context.route(`${npm}**`, route => {
    if (registryOffline) return route.abort()
    const url = decodeURIComponent(route.request().url())
    if (url === npm + name + '/' + version)
      return route.fulfill({ json: { name, version, dist: { tarball, integrity: sri(archive) } } })
    if (url === npm + helper + '/' + version) return route.fulfill({ json: helperManifest })
    if (url === npm + helper)
      return route.fulfill({
        json: {
          name: helper,
          'dist-tags': { latest: version },
          versions: { [version]: helperManifest },
        },
      })
    if (url === npm + name) return route.fulfill({ json: { versions: { [version]: {} } } })
    return route.fulfill({ status: 404 })
  })
  const webContainerRequests: string[] = []
  await context.route(/workshop-runtime[^/]*\.bin\.gz/, route => {
    webContainerRequests.push(route.request().url())
    return route.abort()
  })
  await page.goto('/workshop')
  await expect(page.getByRole('heading', { name: '创意工坊' })).toBeVisible()
  const install = () =>
    page.evaluate(
      async ({ project, version }) => {
        const workshopSource = '/src/features/workshop/workshopSource.ts'
        const { createWorkshopSource, installSelectedBrowserProject } = await import(workshopSource)
        const source = createWorkshopSource()
        return installSelectedBrowserProject(
          {
            input: { action: 'install', name: project.name, version },
            project,
          },
          target => source.versions('official', target.name),
        )
      },
      { project, version },
    )
  const first = await install()
  const installed = await page.evaluate(async (id: string) => {
    const path = '/src/services/browserWorkshopLibrary.ts'
    const { info, material } = await (await import(path)).readBrowserInstallation(id)
    return { packages: info.packages, skins: material.skins, lockfile: JSON.parse(material.lockfile) }
  }, first.browserEnvironmentId)
  expect(installed.packages).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        name: consumer,
        version,
        resolved: 'file:candidates/consumer.tgz',
        projectId: consumer,
      }),
      expect.objectContaining({ name: helper, version, resolved: lockedHelper }),
    ]),
  )
  expect(installed.lockfile).toMatchObject({
    lockfileVersion: 3,
    packages: {
      ['node_modules/' + consumer]: { resolved: 'file:candidates/consumer.tgz', integrity: sri(consumerArchive) },
      ['node_modules/' + helper]: { resolved: lockedHelper, integrity: sri(helperArchive) },
    },
  })
  expect(installed.skins.map((skin: { name: string }) => skin.name).sort()).toEqual([base, consumer].sort())
  expect(webContainerRequests).toEqual([])
  expect(helperDownloads).toBe(1)
  const second = await install()
  expect(helperDownloads).toBe(1)
  const rebuilt = await page.evaluate(async (id: string) => {
    const library = '/src/services/browserWorkshopLibrary.ts'
    const capture = '/src/services/browserRoomEnvironment.ts'
    const workshopSource = '/src/features/workshop/workshopSource.ts'
    const personal = '/src/services/personalEnvironment.ts'
    const { info, material } = await (await import(library)).readBrowserInstallation(id)
    const { bundle, share } = await (await import(capture)).captureBrowserRoomEnvironment(info, material)
    const prepared = await (await import(personal)).parsePersonalEnvironmentBundle(bundle)
    try {
      const { bundle: restored } = await (
        await import(workshopSource)
      ).prepareBrowserWorkshopRoom({
        reference: prepared.reference,
        workshop: share.workshop,
        workshopLock: share.workshopLock,
      })
      return { same: bundle.descriptor.id === restored.descriptor.id, lock: !!share.workshopLock }
    } finally {
      prepared.release()
    }
  }, second.browserEnvironmentId)
  expect(rebuilt).toEqual({ same: true, lock: true })
  expect(helperDownloads).toBe(2)
  registryOffline = true
  await page.goto('/local-battle?environment=' + encodeURIComponent(second.browserEnvironmentId))
  await page.getByRole('button', { name: '开始本地对战', exact: true }).click()
  await expect(page.getByRole('button', { name: /^气力 ·/ })).toBeEnabled({ timeout: 30_000 })
})

for (const mirror of [true, false])
  test(`installs and rebuilds a locked GitHub package via ${mirror ? 'mirrors' : 'GitHub directly'}`, async ({
    page,
    context,
  }) => {
    test.setTimeout(120_000)
    const name = 'github-workshop-fixture'
    const version = '1.0.0'
    const repository = 'demo/workshop-fixture'
    const commit = 'a'.repeat(40)
    const source = `https://github.com/${repository}`
    const project = {
      id: 'demo.github-fixture',
      kind: 'package',
      title: 'GitHub 工坊包',
      name,
      source: { type: 'git', url: source },
      summary: '',
      authors: ['demo'],
      tags: [],
      official: false,
      featured: false,
    }
    const files = {
      'package.json': Buffer.from(
        JSON.stringify({
          name,
          version,
          arcadia: {
            formatVersion: 1,
            projectId: name,
            namespace: name,
            content: 'content.json',
          },
        }),
      ),
      'content.json': Buffer.from('{}'),
    }
    for (const site of OFFICIAL_WORKSHOP_SITES) {
      await context.route(site + 'index.json', route =>
        route.fulfill({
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
    }
    const unexpected: string[] = []
    let tagRequests = 0
    let versionRequests = 0
    let rawRequests = 0
    const blocked = mirror
      ? /^https:\/\/(?:api\.github\.com|github\.com|raw\.githubusercontent\.com|arcadia-eternity\.github\.io)\//
      : /^https:\/\/(?:data\.jsdelivr\.com|cdn\.jsdelivr\.net|gh-proxy\.org)\//
    const versionList = `https://data.jsdelivr.com/v1/packages/gh/${repository}`
    await context.route(versionList, route => route.fulfill({ json: { versions: [{ version }] } }))
    if (mirror) {
      await context.route(`${versionList}/resolved?specifier=${encodeURIComponent('^' + version)}`, route => {
        versionRequests++
        return route.fulfill({ json: { version } })
      })
    } else {
      const api = `https://api.github.com/repos/${repository}`
      await context.route(`${api}/git/ref/tags/v${version}`, route => {
        tagRequests++
        return route.fulfill({ json: { object: { type: 'commit', sha: commit } } })
      })
      await context.route(`${api}/tags?per_page=100&page=1`, route => {
        versionRequests++
        return route.fulfill({ json: [{ name: version, commit: { sha: commit } }] })
      })
      await context.route(`${api}/git/trees/${commit}?recursive=1`, route =>
        route.fulfill({
          json: {
            truncated: false,
            tree: Object.entries(files).map(([path, body]) => ({
              path,
              mode: '100644',
              type: 'blob',
              size: body.length,
              sha: createHash('sha1').update(`blob ${body.length}\0`).update(body).digest('hex'),
            })),
          },
        }),
      )
      for (const [path, body] of Object.entries(files))
        await context.route(`https://raw.githubusercontent.com/${repository}/${commit}/${path}`, route => {
          rawRequests++
          return route.fulfill({ body })
        })
    }
    const comment = `52 comment=${commit}\n`
    const tagArchive = gzipSync(
      await packTar([
        { header: { name: 'pax_global_header', type: 'pax-global-header', size: comment.length }, body: comment },
        { header: { name: 'workshop-fixture-1.0.0/', type: 'directory', size: 0 } },
      ]),
    )
    await context.route(`https://gh-proxy.org/${source}/archive/refs/tags/v${version}.tar.gz`, route => {
      tagRequests++
      return route.fulfill({ body: tagArchive })
    })
    await context.route(`https://data.jsdelivr.com/v1/packages/gh/${repository}@${commit}?structure=flat`, route =>
      route.fulfill({
        json: {
          version: commit,
          files: Object.entries(files).map(([path, bytes]) => ({
            name: '/' + path,
            size: bytes.length,
            hash: createHash('sha256').update(bytes).digest('base64'),
          })),
        },
      }),
    )
    for (const [path, body] of Object.entries(files))
      await context.route(`https://cdn.jsdelivr.net/gh/${repository}@${commit}/${path}`, route =>
        path === 'content.json' ? route.abort() : route.fulfill({ body }),
      )
    await context.route(
      `https://gh-proxy.org/https://raw.githubusercontent.com/${repository}/${commit}/content.json`,
      route => route.fulfill({ body: files['content.json'] }),
    )
    await prepareLocalBattle(page)
    if (!mirror) {
      await page.goto('/environments')
      await page.getByRole('button', { name: '设置', exact: true }).click()
      await page.getByRole('tab', { name: '下载源' }).click()
      const toggle = page.getByRole('checkbox', { name: '使用镜像源' })
      await expect(toggle).toBeChecked()
      await toggle.press('Space')
      await expect(page.getByRole('textbox', { name: 'npm 源' })).toBeHidden()
      await page.getByRole('button', { name: '保存更改' }).click()
      await page.reload()
    }
    await context.route(blocked, route => {
      unexpected.push(route.request().url())
      return route.abort()
    })
    await page.goto('/workshop')
    await expect(page.getByRole('heading', { name: '创意工坊' })).toBeVisible()
    const result = await page.evaluate(
      async ({ project, version }) => {
        const workshopSource = '/src/features/workshop/workshopSource.ts'
        const library = '/src/services/browserWorkshopLibrary.ts'
        const capture = '/src/services/browserRoomEnvironment.ts'
        const personal = '/src/services/personalEnvironment.ts'
        const { createWorkshopSource, installSelectedBrowserProject, prepareBrowserWorkshopRoom } = await import(
          workshopSource
        )
        const versions = await createWorkshopSource().versions('official', project.name)
        const result = await installSelectedBrowserProject(
          {
            input: { action: 'install', name: project.name, version },
            project,
            destination: { id: 'github-fixture', name: project.title, revision: null },
          },
          async () => versions,
        )
        const { info, material } = await (await import(library)).readBrowserInstallation(result.browserEnvironmentId)
        const { bundle, share } = await (await import(capture)).captureBrowserRoomEnvironment(info, material)
        const prepared = await (await import(personal)).parsePersonalEnvironmentBundle(bundle)
        try {
          const request = {
            reference: prepared.reference,
            workshop: share.workshop,
            workshopLock: share.workshopLock,
          }
          const { bundle: rebuilt } = await prepareBrowserWorkshopRoom(request)
          const lock = JSON.parse(share.workshopLock)
          const root = lock.packages[''].dependencies
          const declared = root[project.name]
          root[project.name] = declared.replace('#semver:^', '#semver:')
          const { bundle: rebuiltExact } = await prepareBrowserWorkshopRoom({
            ...request,
            workshopLock: JSON.stringify(lock),
          })
          return {
            versions,
            pin: JSON.parse(material.lockfile).packages['node_modules/' + project.name],
            declared,
            sameRoom: rebuilt.descriptor.id === bundle.descriptor.id,
            sameExactRoom: rebuiltExact.descriptor.id === bundle.descriptor.id,
          }
        } finally {
          prepared.release()
        }
      },
      { project, version },
    )
    expect(result).toMatchObject({
      versions: [{ version }],
      pin: { version, resolved: `git+${source}.git#${commit}` },
      declared: `git+${source}.git#semver:^${version}`,
      sameRoom: true,
      sameExactRoom: true,
    })
    // Joining an explicitly selected version resolves its exact tag once. Replaying the lock needs neither lookup.
    expect(versionRequests).toBe(mirror ? 0 : 1)
    expect(tagRequests).toBe(1)
    expect(unexpected).toEqual([])
    if (!mirror) expect(rawRequests).toBeGreaterThan(0)
    const saved = await page.evaluate(
      async ({ project, version }) => {
        const sourcePath = '/src/features/workshop/workshopSource.ts'
        const storagePath = '/src/services/browserWorkshopLibrary.ts'
        const { installSelectedBrowserProject } = await import(sourcePath)
        const { listBrowserPackages, listBrowserEnvironments } = await import(storagePath)
        const before = await listBrowserEnvironments()
        const { packageId } = await installSelectedBrowserProject(
          { input: { action: 'install', name: project.name, version }, project },
          async () => [{ version }],
        )
        const stored = (await listBrowserPackages()).find((pkg: { id: string }) => pkg.id === packageId)
        return {
          source: stored.source.spec,
          unchanged: JSON.stringify(before) === JSON.stringify(await listBrowserEnvironments()),
        }
      },
      { project, version },
    )
    expect(saved).toEqual({ source: `${name}@git+${source}.git#semver:${version}`, unchanged: true })
  })
