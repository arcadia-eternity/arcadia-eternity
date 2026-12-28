import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from 'playwright/test'
import { prepareLocalBattle } from './helpers/local-battle-fixture'

async function exportReport(page: Page) {
  await page.getByRole('button', { name: '导出调试信息' }).click()
  const dialog = page.getByRole('dialog', { name: '调试信息', exact: true })
  const preview = dialog.getByRole('textbox')
  await expect(preview).toHaveValue(/灯泡 v/)
  await dialog.getByRole('button', { name: 'JSON', exact: true }).click()
  const text = await preview.inputValue()
  const download = page.waitForEvent('download')
  await dialog.getByRole('button', { name: '下载 JSON' }).click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/^arcadia-debug-.*\.json$/)
  expect(await readFile(await file.path(), 'utf8')).toBe(text)
  return { dialog, preview, report: JSON.parse(text), text }
}

test('exports the current expedition from fullscreen and supports manual copy without clipboard permission', async ({
  page,
}) => {
  test.setTimeout(90000)
  await prepareLocalBattle(page)
  await page.setViewportSize({ width: 390, height: 760 })
  await page.goto('/expedition?token=secret-query')
  await expect(page.getByRole('button', { name: '组建队伍' })).toBeVisible({ timeout: 45000 })
  await page.locator('.voyage').evaluate(el => el.requestFullscreen())
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined })
    window.dispatchEvent(new ErrorEvent('error', { error: new TypeError('secret-email@example.org') }))
  })
  await page.getByRole('button', { name: '游戏设置', exact: true }).click()
  const { dialog, preview, report, text } = await exportReport(page)
  expect(report.runtime.fullscreen).toBe(true)
  expect(report.expedition).toMatchObject({
    view: 'home',
    sequence: expect.any(Number),
    revision: expect.stringMatching(/^[0-9a-f]{64}$/),
  })
  expect(report.errors).toContainEqual(expect.objectContaining({ source: 'window', kind: 'TypeError' }))
  expect(text).not.toMatch(/secret-|owner|account|campaign|payload/)
  await dialog.getByRole('button', { name: '复制 JSON' }).click()
  await expect(dialog.getByRole('status')).toHaveText('请手动复制选中的文本')
  expect(await preview.evaluate((el: HTMLTextAreaElement) => el.value.slice(el.selectionStart, el.selectionEnd))).toBe(
    text,
  )
  await dialog.getByRole('button', { name: '关闭' }).click()
  await expect(page.getByRole('dialog', { name: '游戏设置' })).toBeVisible()
})

test('exports the main client and a live turn without command payloads', async ({ page }) => {
  test.setTimeout(90000)
  await prepareLocalBattle(page)
  await page.goto('/local-battle')
  await page.locator('.site-navigation').getByRole('button', { name: '设置', exact: true }).click()
  const first = await exportReport(page)
  expect(first.report.client.page).toBe('LocalBattle')
  expect(first.report.battle).toBeUndefined()
  await first.dialog.getByRole('button', { name: '关闭' }).click()
  await page.getByRole('button', { name: '取消', exact: true }).click()
  await page.getByPlaceholder('留空使用随机种子').fill('208')
  await page.getByRole('button', { name: '开始本地对战', exact: true }).click()
  const attack = page.getByTestId('skill-button').filter({ hasText: '奋力突破' })
  await attack.click()
  await expect(attack).toBeDisabled()
  await expect(attack).toBeEnabled()
  await page.getByTestId('battle-command-dock').getByRole('button', { name: '游戏设置' }).click()
  const { report, text } = await exportReport(page)
  expect(report.battle).toMatchObject({ source: 'local', turn: 1, phase: 'SELECTION_PHASE', waiting: false })
  expect(report.events).toContainEqual(
    expect.objectContaining({ event: 'submitted', action: 'use-skill', turnAtSubmit: 0 }),
  )
  for (const side of ['left', 'right']) {
    expect(report.events).toContainEqual(
      expect.objectContaining({ event: 'SKILL_USE', turn: 1, side, sequence: expect.any(Number) }),
    )
  }
  expect(text).not.toMatch(/playerId|stateDelta|skill_|team|payload/)
})
