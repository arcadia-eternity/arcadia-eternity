import { expect, test, type Locator } from 'playwright/test'
import { prepareLocalBattle } from './helpers/local-battle-fixture'

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

async function expectControlsClear(detail: Locator) {
  const covered = await detail.evaluate(el => {
    const panel = el.getBoundingClientRect()
    return [...document.querySelectorAll('.battle-shell button')]
      .filter(button => {
        const rect = button.getBoundingClientRect()
        return rect.left < panel.right && rect.right > panel.left && rect.top < panel.bottom && rect.bottom > panel.top
      })
      .map(button => button.getAttribute('aria-label') ?? button.textContent)
  })
  expect(covered).toEqual([])
}

test.beforeEach(async ({ page }) => {
  await prepareLocalBattle(page)
  await page.goto('/local-battle')
  await page.getByRole('button', { name: '开始本地对战', exact: true }).tap()
  await page.waitForURL(/\/battle\?dev=true/)
})

test('offers fullscreen in portrait and keeps battle details visible in fullscreen', async ({ page }) => {
  await page.getByRole('button', { name: '进入全屏', exact: true }).tap()
  await expect(page.locator('.battle-viewport:fullscreen')).toBeVisible()
  await page.getByRole('button', { name: '气力详情' }).tap()
  await expect(page.locator(':fullscreen [role="tooltip"]')).toBeVisible()
})

test('skill details follow battle scale and stay above the command dock', async ({ page }) => {
  const dismiss = page.getByRole('button', { name: '继续游戏' })
  await dismiss.tap()
  const info = page.getByRole('button', { name: '烈焰绝袭击详情' })
  await info.tap()
  const tooltip = page.getByRole('tooltip').filter({ has: page.getByRole('heading', { name: '技能属性' }) })
  await expect(tooltip).toBeVisible()
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 844, height: 390 },
  ]) {
    await page.setViewportSize(viewport)
    await expect
      .poll(() =>
        tooltip.evaluate(el => {
          const shell = document.querySelector<HTMLElement>('.battle-shell')!
          const scale = shell.getBoundingClientRect().width / shell.offsetWidth
          return Math.abs(el.getBoundingClientRect().width - (el as HTMLElement).offsetWidth * scale)
        }),
      )
      .toBeLessThan(1)
    await expect(tooltip).toHaveCSS('pointer-events', 'none')
    const panel = (await tooltip.boundingBox())!
    const dock = (await page.getByTestId('battle-command-dock').boundingBox())!
    expect(panel.y + panel.height).toBeLessThan(dock.y)
  }
  const switchTab = page.getByRole('button', { name: '换宠', exact: true })
  await switchTab.tap()
  await expect(switchTab).toHaveAttribute('aria-pressed', 'true')
  await expect(tooltip).toHaveCount(0)
})

test('touch details replace each other and expire without another tap', async ({ page }) => {
  await page.getByRole('button', { name: '继续游戏' }).tap()
  const marks = page.locator('[data-battle-status="left"] .battle-mark__trigger')
  const detail = page.locator('[role="tooltip"]:not([inert])')
  await marks.first().tap()
  await expect(detail).toHaveCSS('pointer-events', 'none')
  await expectControlsClear(detail)
  await marks.nth(1).tap()
  await expect(marks.first()).toHaveAttribute('aria-expanded', 'false')
  await expect(marks.nth(1)).toHaveAttribute('aria-expanded', 'true')
  await expect(detail).toHaveCount(1)
  const opponent = (await page.locator('.battle-roster--right button').first().boundingBox())!
  await page.touchscreen.tap(opponent.x + opponent.width / 2, opponent.y + opponent.height / 2)
  await expect(detail).toContainText('休罗斯')
  await expect(detail).toHaveCSS('pointer-events', 'none')
  await expectControlsClear(detail)
  const info = page.getByRole('button', { name: '烈焰绝袭击详情' })
  await info.tap()
  await expect(detail).toContainText('技能属性')
  await expect(info).toHaveAttribute('aria-expanded', 'true')
  await expect(detail).toHaveCount(0, { timeout: 5500 })
  await expect(info).toHaveAttribute('aria-expanded', 'false')
})

test('holding a skill previews it without submitting the action on release', async ({ page }) => {
  await page.getByRole('button', { name: '继续游戏' }).tap()
  await expect(page.getByTestId('battle-actions-ready')).toHaveAttribute('data-ready', 'true')
  const skill = page.getByRole('button', { name: /^气力 ·/ })
  await expect(skill).toBeEnabled()
  const box = (await skill.boundingBox())!
  const session = await page.context().newCDPSession(page)
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  const detail = page.getByRole('tooltip')
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [center] })
  await session.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ ...center, x: center.x + 16 }],
  })
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(skill).toBeEnabled()
  await expect(detail).toHaveCount(0)
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [center] })
  await expect(detail).toContainText('技能属性', { timeout: 2000 })
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(detail).toHaveCount(0, { timeout: 2500 })
  await expect(skill).toBeEnabled()
  await expect(page.locator('.battle-hud__round')).toContainText('1')
  await skill.tap()
  await expect(skill).toBeDisabled()
  await expect(detail).toHaveCount(0)
})

test('active pet stats open toward the battlefield and stay clear of the side rosters', async ({ page }) => {
  await page.getByRole('button', { name: '继续游戏' }).tap()
  await expect(page.getByTestId('battle-actions-ready')).toHaveAttribute('data-ready', 'true')
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 844, height: 390 },
  ]) {
    await page.setViewportSize(viewport)
    for (const side of ['right', 'left'] as const) {
      const portrait = page.locator(`[data-battle-status="${side}"] .battle-status__portrait`)
      const control = page.locator(`[data-battle-status="${side}"]`).getByRole('button', { name: / 属性$/ })
      await control.tap()
      await expect(control).toHaveAttribute('aria-expanded', 'true')
      const detail = page.locator('[role="tooltip"]:not([inert])')
      await expect(detail).toContainText((await control.getAttribute('aria-label'))!)
      await expectControlsClear(detail)
      const anchor = (await portrait.boundingBox())!
      const roster = (await page.locator(`.battle-roster--${side}`).boundingBox())!
      const panel = (await detail.boundingBox())!
      const host = (await page.locator('.battle-viewport').boundingBox())!
      if (side === 'right') {
        expect(panel.x + panel.width).toBeLessThanOrEqual(Math.min(anchor.x, roster.x))
      } else {
        expect(panel.x).toBeGreaterThanOrEqual(Math.max(anchor.x + anchor.width, roster.x + roster.width))
      }
      expect(panel.y).toBeGreaterThanOrEqual(host.y)
      expect(panel.y + panel.height).toBeLessThanOrEqual(host.y + host.height)
      await control.tap()
      await expect(control).toHaveAttribute('aria-expanded', 'false')
      await expect(detail).toHaveCount(0)
    }
  }
})
