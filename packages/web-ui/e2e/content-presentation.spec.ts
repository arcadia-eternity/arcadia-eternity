import { createHash } from 'node:crypto'
import { inc } from 'semver'
import { OFFICIAL_WORKSHOP_SITES } from '@arcadia-eternity/pack-loader/workshop'
import { expect, test } from 'playwright/test'
import { patchOfficialContent } from './helpers/local-battle-fixture'
import { mkdir, writeFile, rm } from 'node:fs/promises'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createSingleProcessApp } from '../../server/src/runtime/app'
import { createNpmFixture } from '../../server/test/fixtures/npm'

test('the encyclopedia loads the official installation archive once without Web Crypto on LAN HTTP', async ({
  page,
  baseURL,
}) => {
  await page.addInitScript(() => Object.defineProperty(window.crypto, 'subtle', { value: undefined }))
  const origin = new URL(baseURL!).origin
  await page.route('**/arcadia-client.json', route =>
    route.fulfill({ json: { schemaVersion: 1, backendOrigin: '/', autoConnect: false } }),
  )
  const requests: string[] = []
  page.on('request', request => {
    const url = new URL(request.url())
    if (
      url.origin === origin &&
      /^(?:\/official-content\/|\/environment\/|\/data\/|\/pack(?:\.json|-lock\.yaml))/.test(url.pathname)
    )
      requests.push(url.pathname)
  })
  await page.goto('/dex', { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { name: '图鉴', exact: true })).toBeVisible()
  await expect(page.getByText(/共 [1-9][0-9]* 个/)).toBeVisible()
  await expect(page.getByRole('alert').filter({ hasText: '查看个人资料' })).toHaveCount(0)
  expect(requests).toEqual([
    '/official-content/release.json',
    expect.stringMatching(/^\/official-content\/[0-9a-f]{64}\.tgz$/),
  ])
  requests.length = 0
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page.getByText(/共 [1-9][0-9]* 个/)).toBeVisible()
  expect(requests).toEqual(['/official-content/release.json'])
})

test('upgrades the installed base and keeps the last valid release through a failed update', async ({ page }) => {
  test.setTimeout(300_000)
  const registry = 'https://packages.example.test/npm/'
  const name = '@arcadia-eternity/data-pack-base'
  await page.addInitScript(registry => localStorage.setItem('arcadia.package-sources.npm-registry', registry), registry)
  let publicRequests = 0
  await page.route('https://registry.npmjs.org/**', route => {
    publicRequests++
    return route.abort()
  })
  await page.route('**/installation-test', route =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Environment installation</title>' }),
  )
  await page.goto('/installation-test', { waitUntil: 'domcontentloaded' })
  const version = () =>
    page.evaluate(async () => {
      const client = '/@vite/client'
      await import(client)
      const path = '/src/services/preparedWebEnvironment.ts'
      return (await (await import(path)).readPreparedWebCatalog()).packages[0].version
    })
  const original = await version()
  const next = inc(original, 'patch')!
  const { archive, release } = await patchOfficialContent(page, () => {}, undefined, next)
  await page.unroute('**/official-content/release.json')
  const project = {
    name,
    id: 'demo.base',
    title: '基础包',
    kind: 'package',
    source: { type: 'npm' },
    official: true,
    featured: false,
    tags: [],
    authors: [],
    summary: '',
  }
  for (const site of OFFICIAL_WORKSHOP_SITES)
    await page.route(site + 'index.json', route =>
      route.fulfill({
        json: {
          type: 'index',
          spec: 2,
          registry: 'official',
          generatedAt: new Date().toISOString(),
          projects: [project],
          revocations: [],
        },
      }),
    )
  const tarball = registry + name + '/-/data-pack-base-' + next + '.tgz'
  const integrity = 'sha512-' + createHash('sha512').update(archive).digest('base64')
  let damaged = true
  let invalidPreset = false
  await page.route(registry + '**', route => {
    const url = decodeURIComponent(route.request().url())
    if (url === tarball) return route.fulfill({ body: damaged ? Buffer.from('incomplete') : archive })
    if (url === registry + name)
      return route.fulfill({
        json: { name, versions: { [next]: { engines: { arcadia: '*' } } }, 'dist-tags': { latest: next } },
      })
    if (url === registry + name + '/' + next)
      return route.fulfill({ json: { name, version: next, dist: { tarball, integrity } } })
    const recipeName = url.slice(registry.length, -(next.length + 1))
    const id = recipeName.endsWith('environment-default') ? 'builtin-server' : 'training-120'
    const { packages, ...arcadiaEnvironment } = release.environments.find((doc: { id: string }) => doc.id === id)
    return route.fulfill({
      json: {
        name: recipeName,
        version: invalidPreset && id === 'training-120' ? original : next,
        dependencies: packages,
        arcadiaEnvironment,
      },
    })
  })
  const update = () =>
    page.evaluate(
      async ({ project, next }) => {
        const path = '/src/services/webInstallation.ts'
        await (await import(path)).activateWebCatalog({ registry: 'official', project, version: next })
      },
      { project, next },
    )
  await expect(update()).rejects.toThrow(/校验/)
  expect(await version()).toBe(original)
  damaged = false
  invalidPreset = true
  await expect(update()).rejects.toThrow(/OFFICIAL_ENVIRONMENT_PACKAGE_MISMATCH/)
  expect(await version()).toBe(original)
  invalidPreset = false
  await update()
  expect(await version()).toBe(next)
  await page.reload({ waitUntil: 'domcontentloaded' })
  expect(await version()).toBe(next)
  await page.route('**/official-content/release.json', route => route.abort())
  await page.reload({ waitUntil: 'domcontentloaded' })
  expect(await version()).toBe(next)
  expect(publicRequests).toBe(0)
})

test('a real npm environment reuses verified image bytes and renders reactive bilingual rich text', async ({
  page,
  baseURL,
}) => {
  test.setTimeout(60_000)
  const fixture = await createNpmFixture({ presentation: true, includeCatalog: true })
  const server = createSingleProcessApp({ port: 0, host: '127.0.0.1', corsOrigins: [new URL(baseURL!).origin] })
  const harness = fileURLToPath(new URL('../test-results/content-presentation.html', import.meta.url))
  try {
    const environment = await server.environments.prepareNpm(fixture.directory)
    await server.start()
    const serverUrl = `http://127.0.0.1:${server.address!.port}`
    await mkdir(dirname(harness), { recursive: true })
    await writeFile(
      harness,
      `<!doctype html><html><body><div id="app"></div><script type="module">
      import { createApp, h, ref } from 'vue';
      import '/src/styles.css';
      import { createPinia } from 'pinia';
      import i18next from 'i18next';
      import I18NextVue from 'i18next-vue';
      import { serverContentText } from '/src/i18n/serverContent.ts';
      import { prepareServerEnvironment } from '/src/services/serverEnvironment.ts';
      import { useGameDataStore } from '/src/stores/gameData.ts';
      import ContentDescription from '/src/components/ContentDescription.ts';
      import PetIcon from '/src/components/PetIcon.vue';
      import PetSprite from '/src/components/battle/PetSprite.vue';
      await i18next.use(serverContentText).init({ lng: 'zh-CN', resources: {}, postProcess: ['serverContentText'] });
      const prepared = await prepareServerEnvironment(${JSON.stringify(serverUrl)}, ${JSON.stringify(environment)});
      const pinia = createPinia();
      const data = useGameDataStore(pinia); data.applyServerEnvironment(prepared.content);
      const species = data.getSpecies('example-slow:pet');
      const stack = ref(35), show = ref(true);
      createApp({ setup: () => () => h('main', [
        h(ContentDescription, { namespace: 'skill', contentId: 'example-slow:strike', context: { skill: { power: 40 } }, id: 'skill-description' }),
        h(ContentDescription, { namespace: 'mark', contentId: 'example-slow:slow', context: { mark: { stack: stack.value } }, id: 'description' }),
        h(ContentDescription, { namespace: 'skill', contentId: 'skill_ruodiangongji', id: 'official-skill-description' }),
        h(ContentDescription, { namespace: 'skill', contentId: 'skill_tahuochongzhuang', id: 'official-status-description' }),
        h(ContentDescription, { namespace: 'mark', contentId: 'mark_liuxie', context: { mark: { stack: stack.value } }, id: 'official-mark-description' }),
        show.value ? h(PetIcon, { species, id: species.num, style: 'width:64px;height:64px', 'data-testid': 'custom-icon' }) : null,
        h(PetSprite, { presentation: species.presentation, imageOnly: true, class: 'pointer-events-none' }),
        h('button', { onClick: () => stack.value = 12 }, 'change stack'),
        h('button', { onClick: () => i18next.changeLanguage('en') }, 'English'),
        h('button', { onClick: () => show.value = !show.value }, 'toggle icon'),
        h('button', { onClick: () => data.clearServerEnvironment() }, 'leave'),
        h('p', { id: 'name' }, i18next.t('example-slow:pet.name', { ns: 'species', nsSeparator: false, defaultValue: 'unloaded' })),
      ]) }).use(pinia).use(I18NextVue, { i18next }).mount('#app');
    </script></body></html>`,
    )
    const icon = environment.resources.find(row => row.projectId === 'example-slow' && row.id === 'icon')
    expect(icon).toBeDefined()
    const iconUrl = new URL(icon!.url, serverUrl).href
    let iconReads = 0
    const swfRequests: string[] = []
    page.on('request', request => {
      if (request.method() === 'GET' && request.url() === iconUrl) iconReads++
      if (request.url().includes('not-fetched.swf')) swfRequests.push(request.url())
    })
    await page.goto('/test-results/content-presentation.html')
    await expect(page.locator('#description')).toHaveText('剩余 35 层')
    await expect(page.locator('#official-skill-description')).toHaveText('暴击率增加5% 使对手获得1个弱点记号')
    await expect(page.locator('#official-skill-description [data-description-kind="markName"]')).toHaveText('弱点记号')
    const ordinary = page.locator('#official-skill-description [data-description-kind="markName"]')
    const status = page.locator('#official-status-description [data-description-kind="status"]')
    await expect(status).toHaveText('烧伤')
    await page.emulateMedia({ colorScheme: 'light' })
    const ordinaryLight = await ordinary.evaluate(element => getComputedStyle(element).color)
    const statusLight = await status.evaluate(element => getComputedStyle(element).color)
    expect(ordinaryLight).not.toBe(statusLight)
    await page.emulateMedia({ colorScheme: 'dark' })
    await expect.poll(() => ordinary.evaluate(element => getComputedStyle(element).color)).not.toBe(ordinaryLight)
    await expect.poll(() => status.evaluate(element => getComputedStyle(element).color)).not.toBe(statusLight)
    expect(await ordinary.evaluate(element => getComputedStyle(element).color)).not.toBe(
      await status.evaluate(element => getComputedStyle(element).color),
    )
    await expect(page.locator('#official-mark-description')).toHaveText('回合结束时受到35点伤害')
    await expect(page.locator('[data-format-error]')).toHaveCount(0)
    await expect(page.locator('#name')).toHaveText('展示精灵')
    await expect
      .poll(() =>
        page
          .locator('[data-testid="pet-static-fallback"] img')
          .evaluate((image: HTMLImageElement) => image.naturalWidth),
      )
      .toBe(1)
    await expect.poll(() => page.getByTestId('custom-icon').getAttribute('style')).toContain('blob:')
    expect(swfRequests).toEqual([])
    await expect(page.locator('#skill-description')).toContainText('造成 40 点伤害')
    await page.locator('#skill-description').getByText('减速', { exact: true }).hover()
    await expect(page.getByRole('tooltip')).toContainText('减速')
    await page.getByRole('button', { name: 'change stack' }).hover()
    await page.getByRole('button', { name: 'change stack' }).click()
    await expect(page.locator('#description')).toHaveText('剩余 12 层')
    await expect(page.locator('#official-mark-description')).toHaveText('回合结束时受到12点伤害')
    await page.getByRole('button', { name: 'English', exact: true }).click()
    await expect(page.locator('#name')).toHaveText('Display pet')
    await expect(page.locator('#official-mark-description')).toHaveText('回合结束时受到12点伤害')
    await expect(page.locator('[data-format-error]')).toHaveCount(0)
    expect(iconReads).toBe(1)
    await page.getByRole('button', { name: 'toggle icon' }).click()
    await expect(page.getByTestId('custom-icon')).toHaveCount(0)
    await page.getByRole('button', { name: 'toggle icon' }).click()
    await expect.poll(() => page.getByTestId('custom-icon').getAttribute('style')).toContain('blob:')
    expect(iconReads).toBe(1)
    // A fresh document has no in-memory media. Its saved content must survive an unreachable asset origin.
    await page.route(iconUrl, route => route.abort())
    await page.reload()
    await expect.poll(() => page.getByTestId('custom-icon').getAttribute('style')).toContain('blob:')
    expect(iconReads).toBe(1)
    await page.getByRole('button', { name: 'leave', exact: true }).click()
    await expect(page.locator('#name')).toHaveText('unloaded')
    await expect(page.locator('#description')).toBeEmpty()
  } finally {
    await server.stop()
    await fixture.dispose()
    await rm(harness, { force: true })
  }
})
