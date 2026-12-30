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
  await expect(page.locator('.battle-portrait')).toBeVisible()
  await page.getByRole('button', { name: '战斗', exact: true }).tap()
  const info = page.getByRole('button', { name: '烈焰绝袭击详情' })
  await info.tap()
  const tooltip = page.getByRole('tooltip').filter({ has: page.getByRole('heading', { name: '技能属性' }) })
  await expect(tooltip).toBeVisible()
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 844, height: 390 },
  ]) {
    await page.setViewportSize(viewport)
    // Before the resize observer runs, the shell and detail still agree on the previous scale.
    const portrait = viewport.height > viewport.width
    await expect(page.locator('.battle-shell')).toHaveClass(portrait ? /battle-portrait/ : /^(?!.*battle-portrait)/)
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
  const marks = page.locator('[data-battle-status="left"] .battle-mark__trigger')
  const detail = page.locator('[role="tooltip"]:not([inert])')
  await marks.first().tap()
  await expect(detail).toHaveCSS('pointer-events', 'none')
  await expectControlsClear(detail)
  await marks.nth(1).tap()
  await expect(marks.first()).toHaveAttribute('aria-expanded', 'false')
  await expect(marks.nth(1)).toHaveAttribute('aria-expanded', 'true')
  await expect(detail).toHaveCount(1)
  await page.getByRole('button', { name: '对方精灵' }).tap()
  const opponent = (await page.locator('.battle-dock__pets button').first().boundingBox())!
  await page.touchscreen.tap(opponent.x + opponent.width / 2, opponent.y + opponent.height / 2)
  await expect(detail).toContainText('休罗斯')
  await expect(detail).toHaveCSS('pointer-events', 'none')
  await expectControlsClear(detail)
  await page.getByRole('button', { name: '战斗', exact: true }).tap()
  const info = page.getByRole('button', { name: '烈焰绝袭击详情' })
  await info.tap()
  await expect(detail).toContainText('技能属性')
  await expect(info).toHaveAttribute('aria-expanded', 'true')
  await expect(detail).toHaveCount(0, { timeout: 5500 })
  await expect(info).toHaveAttribute('aria-expanded', 'false')
})

test('holding a skill previews it without submitting the action on release', async ({ page }) => {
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
      if (viewport.height > viewport.width) {
        await expect(page.locator('.battle-roster--left')).toBeHidden()
        if (side === 'right') expect(panel.y).toBeGreaterThan(anchor.y + anchor.height)
        else expect(panel.y + panel.height).toBeLessThan(anchor.y)
      } else if (side === 'right') {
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

test('keeps both sprites mounted while rotating during a turn, then opens the full log', async ({ page }) => {
  const ready = page.getByTestId('battle-actions-ready')
  await expect(ready).toHaveAttribute('data-ready', 'true')
  const pets = page.locator('.battle-scenery .battle-pet-fallback')
  await expect(pets).toHaveCount(2)
  const original = await pets.elementHandles()
  const commands = page.locator('.battle-dock__commands')
  expect(await commands.evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1)
  const attack = page.getByTestId('skill-button').filter({ hasText: '奋力突破' })
  await attack.tap()
  await expect(ready).toHaveAttribute('data-ready', 'false')
  for (const viewport of [
    { width: 844, height: 390 },
    { width: 320, height: 568 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport)
    await expect(page.locator('.battle-portrait')).toHaveCount(viewport.height > viewport.width ? 1 : 0)
    const scene = page.locator('.battle-scene')
    const { field, backdrop, widths } = await scene.evaluate(el => ({
      field: el.getBoundingClientRect().toJSON(),
      backdrop: el.querySelector('.battle-stage__backdrop')!.getBoundingClientRect().toJSON(),
      widths: Array.from(el.querySelectorAll('.battle-pet-fallback'), pet => pet.getBoundingClientRect().width),
    }))
    expect(field.width / field.height).toBeCloseTo(1600 / 900, 3)
    expect(backdrop.height / field.height).toBeCloseTo(1, 3)
    expect(backdrop.x + backdrop.width / 2).toBeCloseTo(field.x + field.width / 2, 1)
    for (const [i, node] of original.entries()) {
      expect(widths[i] / field.width).toBeCloseTo(310 / 1600, 3)
      expect(await pets.nth(i).evaluate((el, first) => el === first, node)).toBe(true)
    }
  }
  await expect(ready).toHaveAttribute('data-ready', 'true')
  const field = (await page.locator('.battle-scene').boundingBox())!
  const left = (await pets.first().boundingBox())!
  const right = (await pets.last().boundingBox())!
  expect(left.x + left.width).toBeLessThan(field.x + field.width / 2)
  expect(right.x).toBeGreaterThan(field.x + field.width / 2)
  await expect(attack).toBeEnabled()
  await page.locator('.battle-summary').tap()
  await expect(page.getByRole('dialog', { name: '战斗日志' })).toContainText('奋力突破')
})

test('portrait shows multiple field marks and spaces all five commands', async ({ page }) => {
  await expect(page.getByTestId('battle-actions-ready')).toHaveAttribute('data-ready', 'true')
  await page.evaluate(async () => {
    const path = '/src/stores/battle.ts'
    const { useBattleStore } = await import(/* @vite-ignore */ path)
    useBattleStore().battleState.marks = [
      {
        id: 'rain',
        baseId: 'mark_global_yutian',
        stack: 1,
        duration: -1,
        isActive: true,
        config: { stackable: false, persistent: true },
      },
      {
        id: 'star',
        baseId: 'mark_global_xingyi',
        stack: 1,
        duration: -1,
        isActive: true,
        config: { stackable: false, persistent: true },
      },
    ]
  })
  const marks = page.locator('.battle-hud__marks button')
  await expect(marks).toHaveText(['雨天', '星移'])
  const rain = marks.first()
  await expect(rain).toContainText('雨天')
  await expect(rain).toHaveAccessibleDescription(/永久/)
  const field = (await rain.boundingBox())!
  const status = (await page.locator('.battle-status--right').boundingBox())!
  expect(field.y).toBeGreaterThanOrEqual(status.y + status.height)
  const rects = await page
    .getByTestId('skill-button')
    .evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().toJSON()))
  expect(rects).toHaveLength(5)
  expect(rects[1].left - rects[0].right).toBeGreaterThanOrEqual(16)
  expect(rects[2].top - rects[0].bottom).toBeGreaterThanOrEqual(8)
  expect(rects[4].top - rects[2].bottom).toBeGreaterThanOrEqual(8)
  const wait = (await page.getByTestId('do-nothing-button').boundingBox())!
  const flee = (await page.getByTestId('surrender-button').boundingBox())!
  expect(wait.x + wait.width).toBeLessThanOrEqual(rects[4].left)
  expect(flee.x).toBeGreaterThanOrEqual(rects[4].right)
  expect(wait.y).toBeGreaterThan(rects[2].bottom)
  expect(flee.y).toBeGreaterThan(rects[2].bottom)
  await rain.tap()
  await expect(page.getByRole('tooltip')).toContainText('水系技能')
})

test('portrait keeps the opponent skill and damage clear of both status panels', async ({ page }) => {
  await expect(page.getByTestId('battle-actions-ready')).toHaveAttribute('data-ready', 'true')
  await page.getByTestId('skill-button').filter({ hasText: '奋力突破' }).tap()
  await Promise.all(
    ['.battle-skill-callout--right', '.battle-damage'].map(async selector => {
      const effect = page.locator(selector).first()
      await expect(effect).toBeVisible({ timeout: 15000 })
      const bounds = await effect.evaluate(el => {
        const box = el.getBoundingClientRect()
        const top = document.querySelector('.battle-status--right')!.getBoundingClientRect().bottom
        const bottom = document.querySelector('.battle-status--left')!.getBoundingClientRect().top
        return { top: box.top - top, bottom: bottom - box.bottom }
      })
      expect(bounds.top).toBeGreaterThanOrEqual(0)
      expect(bounds.bottom).toBeGreaterThanOrEqual(0)
    }),
  )
})

test('four skills form two rows above a separate command row', async ({ page }) => {
  await expect(page.getByTestId('battle-actions-ready')).toHaveAttribute('data-ready', 'true')
  await page.evaluate(async () => {
    const path = '/src/stores/battle.ts'
    const { useBattleStore } = await import(/* @vite-ignore */ path)
    const store = useBattleStore()
    store.getPetById(store.currentPlayer.activePet).skills.pop()
  })
  const skills = page.getByTestId('skill-button')
  await expect(skills).toHaveCount(4)
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 320, height: 568 },
  ]) {
    await page.setViewportSize(viewport)
    await expect
      .poll(() => page.locator('.battle-shell').evaluate(el => Math.round(el.getBoundingClientRect().width)))
      .toBe(viewport.width)
    const boxes = await skills.evaluateAll(nodes => nodes.map(el => el.getBoundingClientRect().toJSON()))
    expect(boxes[0].left).toBe(boxes[2].left)
    expect(boxes[1].left).toBe(boxes[3].left)
    expect(boxes[2].top).toBe(boxes[3].top)
    const actions = await page
      .locator('.command-actions button,.battle-dock__tools :is(.gear,.dock-log)')
      .evaluateAll(nodes => nodes.filter(el => el.getClientRects().length).map(el => el.getBoundingClientRect().top))
    expect(actions).toHaveLength(4)
    expect(new Set(actions).size).toBe(1)
    expect(Math.min(...actions)).toBeGreaterThan(boxes[3].bottom)
    expect(
      await page.locator('.battle-dock__commands').evaluate(el => el.scrollHeight - el.clientHeight),
    ).toBeLessThanOrEqual(1)
  }
})
