import { readFileSync } from 'node:fs'
import { expect, test } from 'playwright/test'
import { prepareLocalBattle } from './helpers/local-battle-fixture'

const dummyWidth = readFileSync(new URL('../../../packs/training-kit/dummy.png', import.meta.url)).readUInt32BE(16)

test('a roster minimum disables the dummy while leaving a legal AI team playable', async ({ page }) => {
  test.setTimeout(150_000)
  await prepareLocalBattle(page, 0, { schemaVersion: 2, team: { minSize: 2 } })
  await page.goto('/local-battle')
  const start = page.getByRole('button', { name: '开始本地对战', exact: true })
  await expect(start).toBeEnabled({ timeout: 45000 })
  await page
    .locator('.el-select')
    .filter({ has: page.getByRole('combobox', { name: '临时附加包' }) })
    .click()
  await page.getByRole('option', { name: '训练工具包' }).click()
  await page.keyboard.press('Escape')
  await expect(start).toBeEnabled({ timeout: 45000 })
  const dummy = page.getByRole('checkbox', { name: '对手使用训练沙包' })
  await expect(dummy).toBeDisabled()
  await expect(dummy).not.toBeChecked()
  await expect(page.getByText('训练沙包：队伍需要 2–6 只精灵，当前为 1 只')).toBeVisible()
  await expect(page.getByRole('combobox', { name: '玩家2队伍（AI）' })).toBeEnabled()
  await start.click()
  await page.waitForURL(/\/battle\?dev=true/)
  await expect(page.locator('[data-battle-status="right"]')).toContainText('休罗斯')
})

for (const preset of ['默认环境', '120 资质']) {
  test(`attaches the training kit for one battle without changing ${preset}`, async ({ page }) => {
    test.setTimeout(150_000)
    await prepareLocalBattle(page)
    await page.goto('/local-battle')
    const start = page.getByRole('button', { name: '开始本地对战', exact: true })
    await expect(start).toBeEnabled({ timeout: 45000 })
    if (preset === '120 资质') {
      await page
        .locator('.el-select')
        .filter({ has: page.getByRole('combobox', { name: '对战环境' }) })
        .click()
      await page.getByRole('option', { name: /^120 资质/ }).click()
      await expect(start).toBeEnabled({ timeout: 45000 })
    }
    const version = page.getByText(/^环境版本 /)
    const original = await version.textContent()
    const combo = page.getByRole('combobox', { name: '临时附加包' })
    await page.locator('.el-select').filter({ has: combo }).click()
    await page.getByRole('option', { name: '训练工具包' }).click()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('checkbox', { name: '对手使用训练沙包' })).toBeChecked()
    await expect(start).toBeEnabled({ timeout: 45000 })
    await expect(version).not.toHaveText(original!)
    await page.getByPlaceholder('留空使用随机种子').fill('208')
    await start.click()
    await page.waitForURL(/\/battle\?dev=true/)
    const opponent = page.locator('[data-battle-status="right"]')
    await expect(opponent).toContainText('训练沙包')
    await expect(opponent.getByRole('meter', { name: '生命值' })).toHaveAttribute('aria-valuemax', '100000')
    const portraits = page.getByTestId('pet-static-fallback').locator('img')
    await expect
      .poll(() => portraits.evaluateAll(nodes => nodes.map(node => (node as HTMLImageElement).naturalWidth)))
      .toContain(dummyWidth)
    const move = page.getByTestId('skill-button').filter({ hasText: '奋力突破' })
    await move.click()
    await expect
      .poll(async () => Number(await opponent.getByRole('meter', { name: '生命值' }).getAttribute('aria-valuenow')))
      .toBeLessThan(100000)
    await expect(move).toBeEnabled()
    await page.screenshot({ path: test.info().outputPath('training.png') })
    await page.getByRole('button', { name: '训练', exact: true }).click()
    await expect(page.locator('fieldset').getByRole('button', { name: '什么都不做' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await page.getByRole('button', { name: '关闭训练面板' }).click()
    await page.getByRole('button', { name: /逃跑|投降/, exact: true }).click()
    await page.getByRole('button', { name: '投降', exact: true }).click()
    await page.getByRole('button', { name: '再来一局' }).click()
    await expect(start).toBeEnabled({ timeout: 45000 })
    await expect(version).toHaveText(original!)
    await expect(page.getByRole('checkbox', { name: '对手使用训练沙包' })).toHaveCount(0)
  })
}

test('installed content can be combined for local play without saving or replacing existing packages', async ({
  page,
}) => {
  test.setTimeout(150000)
  await prepareLocalBattle(page)
  await page.goto('/local-battle')
  await page.getByText(/^环境版本 /).waitFor({ timeout: 45000 })
  const result = await page.evaluate(async () => {
    const libraryPath = '/src/features/workshop/browserPackageLibrary.ts'
    const githubPath = '/src/features/workshop/upm-browser/github.ts'
    const workspacePath = '/src/services/browserWorkshopLibrary.ts'
    const { installBrowserPackage, acquireBrowserBattlePackages } = await import(libraryPath)
    const { packPackageFiles } = await import(githubPath)
    const { listBrowserEnvironments, readBrowserInstallation } = await import(workspacePath)
    const before = await listBrowserEnvironments()
    const id = before.find((e: { id: string }) => e.id === 'workshop:builtin-server').id
    const previous = await readBrowserInstallation(id)
    const json = (x: unknown) => new TextEncoder().encode(JSON.stringify(x))
    const ids = []
    for (const namespace of ['test-extra-a', 'test-extra-b']) {
      const files = new Map([
        [
          'package.json',
          json({
            name: namespace,
            version: '1.0.0',
            engines: { arcadia: '*' },
            arcadia: { formatVersion: 1, projectId: namespace, namespace, content: 'content.json' },
          }),
        ],
        [
          'content.json',
          json({
            data: {
              skills: [{ id: 'strike', element: 'Normal', category: 'Physical', power: 45, rage: 0, accuracy: 100 }],
              species: [],
              marks: [],
              behaviors: [],
            },
          }),
        ],
      ])
      const file = new File([await packPackageFiles(files)], namespace + '.tgz')
      ids.push((await installBrowserPackage(file)).id)
    }
    const signal = new AbortController().signal
    const authorize = async () => {
      throw Error('unexpected code')
    }
    const combined = await acquireBrowserBattlePackages(id, ids, signal, authorize)
    try {
      const runtime = await combined.readRuntime()
      const unchanged = await readBrowserInstallation(id)
      const duplicate = await acquireBrowserBattlePackages(id, [ids[0], ids[0]], signal, authorize).then(
        () => '',
        (e: Error) => e.message,
      )
      return {
        displayed: combined.content.skills
          .filter((row: { id: string }) => row.id.startsWith('test-extra-'))
          .map((row: { id: string }) => row.id)
          .sort(),
        runtime: runtime.data.skills
          .filter((row: { id: string }) => row.id.startsWith('test-extra-'))
          .map((row: { id: string }) => row.id)
          .sort(),
        duplicate,
        changed: combined.environmentVersion !== previous.info.environmentVersion,
        unchanged:
          JSON.stringify(before) === JSON.stringify(await listBrowserEnvironments()) &&
          unchanged.material.lockfile === previous.material.lockfile &&
          unchanged.material.runtime.revision === previous.material.runtime.revision,
      }
    } finally {
      await combined.release()
    }
  })
  const expected = ['test-extra-a:strike', 'test-extra-b:strike']
  expect(result).toEqual({
    displayed: expected,
    runtime: expected,
    duplicate: expect.stringContaining('已存在同名'),
    changed: true,
    unchanged: true,
  })
})
