import { readFile } from 'node:fs/promises'
import { buildDisplayCatalog } from '@arcadia-eternity/pack-loader/native'
import { expect, test, type Page } from 'playwright/test'

async function installFixture(page: Page) {
  const { data } = JSON.parse(await readFile(new URL('../../../packs/base/dist/content.json', import.meta.url), 'utf8'))
  const base = buildDisplayCatalog(data)
  const basePackage = {
    name: '@arcadia-eternity/data-pack-base',
    namespace: 'base',
    projectId: 'base',
    version: '1.0.0',
    displayName: { defaultLocale: 'zh-CN', names: { 'zh-CN': '基础包' } },
  }
  const community = {
    name: '@arcadia-eternity/joseph-community',
    namespace: 'joseph-community',
    projectId: 'joseph-community',
    version: '1.0.0',
    displayName: { defaultLocale: 'zh-CN', names: { 'zh-CN': '精灵王约瑟', en: 'Elf King Joseph' } },
  }
  const petId = 'joseph-community:pet_joseph'
  const skillId = 'joseph-community:skill_example'
  const markId = 'joseph-community:mark_ability_wangzhe'
  const content = {
    ...base,
    species: [
      ...base.species,
      {
        ...base.species[0],
        id: petId,
        name: '约瑟',
        battleOnly: false,
        ability: [markId],
        emblem: [],
        inheritance: undefined,
        learnable_skills: [
          { skill_id: 'skill_qili', level: 1, hidden: false },
          { skill_id: skillId, level: 2, hidden: false },
        ],
      },
    ],
    skills: [...base.skills, { ...base.skills[0], id: skillId, name: '约瑟的技能' }],
    marks: [...base.marks, { id: markId, tags: ['ability'] }],
    locales: {
      defaultLocale: 'zh-CN',
      bundles: {
        'zh-CN': {
          mark: { [markId]: { name: '王者' } },
          skill: { skill_qili: { name: '气力' } },
        },
      },
    },
  }
  await page.addInitScript(
    ({ content, base, basePackage, community }) => {
      Object.defineProperty(window, 'arcadiaDesktop', {
        value: {
          getBackendConfig: async () => ({ schemaVersion: 1, backendOrigin: location.origin, autoConnect: false }),
          getAppVersion: async () => 'test',
          localEnvironment: async () => ({
            result: {
              workspaceId: 'test',
              installations: [
                { status: 'ready', environmentId: 'community', document: { name: '复刻测试环境' } },
                { status: 'draft', environmentId: 'draft', document: { name: '未准备环境' } },
              ],
            },
          }),
          prepareLocalContent: async (id?: string) => ({
            token: id ?? 'default',
            environmentId: id,
            content: id === 'community' ? content : base,
            packages: id === 'community' ? [basePackage, community] : [basePackage],
            resources: [],
          }),
          releaseLocalContent: async () => {},
        },
      })
    },
    { content, base, basePackage, community },
  )
}

async function openPicker(page: Page, name: string) {
  await page
    .locator('.el-select')
    .filter({ has: page.getByRole('combobox', { name, exact: true }) })
    .click()
}

test('dex lists the shipped browser environments with no desktop bridge', async ({ page }) => {
  await page.goto('/dex')
  await expect(page.getByRole('heading', { name: '图鉴', exact: true })).toBeVisible()
  await openPicker(page, '对战环境')
  await page.getByRole('option', { name: /120 资质 · 原作复刻/ }).click()
  await expect(page.getByRole('button', { name: /精灵图鉴/ })).toBeVisible()
  await openPicker(page, '内容包')
  await expect(page.getByRole('option', { name: /^基础包 · / })).toBeVisible()
})

test('dex filters installed environments and packages and keeps the selection across details', async ({ page }) => {
  await installFixture(page)
  await page.goto('/dex')
  await expect(page.getByRole('heading', { name: '图鉴', exact: true })).toBeVisible()
  await openPicker(page, '对战环境')
  await expect(page.getByRole('option', { name: /未准备环境/ })).toHaveCount(0)
  await page.getByRole('option', { name: /复刻测试环境/ }).click()
  await openPicker(page, '内容包')
  await page.getByRole('option', { name: /精灵王约瑟/ }).click()
  await expect(page.getByRole('status').filter({ hasText: '共 1 个' })).toBeVisible()
  await page.getByRole('button', { name: /技能图鉴/ }).click()
  await expect(page.getByRole('link', { name: '约瑟的技能' })).toBeVisible()
  await page.getByRole('button', { name: /印记图鉴/ }).click()
  await expect(page.getByRole('link', { name: '王者' })).toBeVisible()
  await page.getByRole('button', { name: /精灵图鉴/ }).click()
  await page.getByRole('link', { name: '约瑟' }).click()
  await expect(page.getByRole('heading', { name: '约瑟' })).toBeVisible()
  await page.getByRole('link', { name: /气力/ }).click()
  await expect(page.getByRole('heading', { name: '气力' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: '气力' })).toBeVisible()
  await page.getByRole('link', { name: '返回图鉴' }).click()
  await expect(page.getByRole('link', { name: '约瑟' })).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: '共 1 个' })).toBeVisible()
  await openPicker(page, '对战环境')
  await page.getByRole('option', { name: '默认环境', exact: true }).click()
  await expect(
    page.locator('.el-select').filter({ has: page.getByRole('combobox', { name: '内容包', exact: true }) }),
  ).toContainText('全部内容包')
  await expect(page.getByRole('link', { name: '约瑟' })).toHaveCount(0)
})

test('team builder shows the package-owned name and a namespaced ability from the mark locale', async ({ page }) => {
  await installFixture(page)
  await page.goto('/team-builder')
  await openPicker(page, '对战环境')
  await page.getByRole('option', { name: /复刻测试环境/ }).click()
  const packages = page.getByRole('combobox', { name: '内容包', exact: true })
  await expect(packages.getByRole('option', { name: '精灵王约瑟', exact: true })).toHaveCount(1)
  await packages.selectOption('joseph-community')
  await expect(page.getByRole('heading', { name: '约瑟' })).toBeVisible()
  await expect(page.getByText('王者', { exact: true })).toBeVisible()
})
