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
  test.setTimeout(120_000)
  await page.goto('/dex')
  const version = () =>
    page.evaluate(async () => {
      const path = '/src/services/preparedWebEnvironment.ts'
      return (await (await import(path)).readPreparedWebCatalog()).packages[0].version
    })
  const original = await version()
  const next = original + '-test.1'
  await patchOfficialContent(page, () => {}, undefined, next)
  await page.reload({ waitUntil: 'domcontentloaded' })
  expect(await version()).toBe(next)
  await patchOfficialContent(page, () => {}, undefined, original + '-test.2')
  await page.route('**/official-content/*.tgz', route => route.fulfill({ body: 'incomplete' }))
  await page.reload({ waitUntil: 'domcontentloaded' })
  expect(await version()).toBe(next)
  await page.route('**/official-content/release.json', route => route.abort())
  await page.reload({ waitUntil: 'domcontentloaded' })
  expect(await version()).toBe(next)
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
