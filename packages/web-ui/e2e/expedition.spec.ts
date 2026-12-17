import { expect, test } from 'playwright/test'
import { browserSandboxStartup } from '@arcadia-eternity/battle/sandbox'

test('open a local expedition from the lobby and leave without a room', async ({ page }) => {
  test.setTimeout(browserSandboxStartup.initializeMs + 45_000)
  await page.route('https://**/*', route => route.abort())
  await page.goto('/')
  await page.getByRole('link', { name: '阿卡迪亚远征' }).click()
  await expect(page).toHaveURL(/\/expedition$/)
  await page.getByRole('button', { name: '开始远征' }).click()
  const move = page.getByRole('button', { name: /水泡/ })
  await expect(move).toBeEnabled({ timeout: browserSandboxStartup.initializeMs })
  await move.click()
  await expect(page.getByText('第 2 回合')).toBeVisible()
  await page.getByRole('button', { name: '返回', exact: true }).click()
  await page.getByRole('button', { name: '返回大厅' }).click()
  await expect(page.getByRole('heading', { name: '对战大厅' })).toBeVisible()
})
