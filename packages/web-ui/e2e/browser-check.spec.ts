import { expect, test } from 'playwright/test'

test.use({
  userAgent:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 15_4 like Mac OS X) AppleWebKit/605.1.15 Version/15.4 Mobile/15E148 Safari/604.1',
})

for (const path of ['/', '/toy.html']) {
  test(`upgrade before starting ${path}`, async ({ page }) => {
    await page.route('**/toy-sdk.js', route => route.abort())
    await page.setViewportSize({ width: 375, height: 667 })
    await page.goto(path)
    await expect(page.getByRole('heading', { name: '当前浏览器版本过低' })).toBeVisible()
    await expect(page.getByText('Safari 15.4 / iOS 15.4')).toBeVisible()
    await expect(page.getByText('iOS 16.4', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: '查看升级指南' }).click()
    await expect(page.getByText(/接入电源/)).toBeVisible()
    await expect(page.locator('#app')).toBeEmpty()
    await page.setViewportSize({ width: 667, height: 320 })
    await page.getByRole('button', { name: '仍然尝试进入' }).click()
    await expect(page.locator('#app[data-v-app]')).toBeAttached()
    await expect(page.locator('#browser-check')).toHaveCount(0)
    await page.reload()
    await expect(page.getByRole('button', { name: '仍然尝试进入' })).toBeVisible()
  })
}
