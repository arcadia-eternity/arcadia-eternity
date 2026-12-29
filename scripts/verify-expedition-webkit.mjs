import { once } from 'node:events'
import { createRequire } from 'node:module'
import { devices, expect, webkit } from 'playwright/test'
import { mountPairedWebsite } from '../packages/server/src/runtime/website.ts'

// Use the paired site's actual fallback routes and worker, with no account or remote game server.
const express = createRequire(new URL('../packages/server/package.json', import.meta.url))('express')
const app = express()
app.get('/health', (_req, res) => res.json({}))
mountPairedWebsite(app, process.argv[2] ?? 'dist/web', false)

// A locator click can choose a different point on a partially covered button.
async function tap(target) {
  await expect(target).toBeEnabled({ timeout: 45_000 })
  await target.scrollIntoViewIfNeeded()
  const { x, y, width, height } = await target.boundingBox()
  await target.page().touchscreen.tap(x + width / 2, y + height / 2)
}

const browser = await webkit.launch()
const server = app.listen(0, '127.0.0.1')
try {
  await once(server, 'listening')
  const url = 'http://127.0.0.1:' + server.address().port + '/expedition'
  const context = await browser.newContext({ ...devices['iPhone 15'], locale: 'zh-CN' })
  await context.route(/^https?:\/\/(?!127\.0\.0\.1:)/, route => route.abort())
  await context.addInitScript(() => {
    if (sessionStorage.getItem('initialized')) return
    sessionStorage.setItem('initialized', '1')
    localStorage.setItem('gameSetting.battleRenderer', '"image"')
    for (const channel of ['music', 'sound']) {
      localStorage.setItem('gameSetting.' + channel + 'Volume', '0')
      localStorage.setItem('gameSetting.' + channel + 'Mute', 'false')
    }
    // Only the first document simulates a system-controlled volume. On reload
    // the native controls expose the levels actually saved by the application.
    Object.defineProperty(HTMLMediaElement.prototype, 'volume', { get: () => 1, set: () => {} })
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const button = name => page.getByRole('button', { name, exact: true })
  const settings = page.getByRole('dialog', { name: '游戏设置' })
  const mute = name => settings.getByRole('checkbox', { name, exact: true })
  const start = button('组建队伍')
  await page.goto(url)
  await expect(start).toBeVisible({ timeout: 90_000 })
  await tap(button('游戏设置'))
  await expect(settings).toBeVisible()
  await expect(settings.getByRole('slider')).toHaveCount(0)
  await expect(settings).not.toContainText('%')
  for (const name of ['音乐静音', '音效静音']) {
    await expect(mute(name)).toBeChecked()
    await tap(mute(name))
    await expect(mute(name)).not.toBeChecked()
  }
  await tap(mute('音效静音'))
  await tap(mute('全部静音'))
  await expect(mute('全部静音')).toBeChecked()
  await tap(button('关闭设置'))

  const choices = page.getByRole('group', { name: '已收集精灵' }).getByRole('button')
  const viewports = [
    [320, 568],
    [390, 844],
    [844, 390],
    [375, 667],
  ]
  for (const [index, [width, height]] of viewports.entries()) {
    if (index > 0) await tap(button('返回'))
    await page.setViewportSize({ width, height })
    await tap(start)
    await expect(choices).toHaveCount(3)
    for (const slot of [1, 0, 2]) {
      const choice = choices.nth(slot)
      await tap(choice)
      await expect(choice).toHaveAttribute('aria-pressed', 'true')
    }
  }
  await tap(button('选择三主宠'))
  await tap(button('出发'))
  await tap(button('下一战'))
  const skill = page.locator('[data-skill-base-id="skill_paida"]')
  const round = page.locator('.battle-hud__round strong')
  await tap(skill)
  await expect(round).toHaveText('2', { timeout: 30_000 })

  await page.waitForFunction(() => !!navigator.serviceWorker.controller, undefined, { timeout: 90_000 })
  server.close()
  server.closeAllConnections()
  await context.setOffline(true)
  await page.reload()
  const resume = page.getByRole('button', { name: /继续远征/ })
  await expect(resume).toBeVisible({ timeout: 90_000 })
  await tap(button('游戏设置'))
  await expect(mute('全部静音')).toBeChecked()
  await expect(mute('音乐静音')).not.toBeChecked()
  await expect(mute('音效静音')).toBeChecked()
  for (const name of ['音乐音量', '音效音量']) await expect(settings.getByRole('slider', { name })).toHaveValue('100')
  await tap(button('关闭设置'))
  await tap(resume)
  await expect(skill).toBeEnabled({ timeout: 45_000 })
  await expect(round).toHaveText('1')
  expect(errors).toEqual([])
  console.log('WebKit', browser.version(), 'mobile touch, mute settings, offline battle recovery passed')
} finally {
  server.close()
  server.closeAllConnections()
  await browser.close()
}
