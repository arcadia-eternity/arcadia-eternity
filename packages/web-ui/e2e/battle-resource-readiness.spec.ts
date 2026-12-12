import { expect, test, type Page } from 'playwright/test'
import { prepareLocalBattle } from './helpers/local-battle-fixture'

// Control the renderer callback while keeping the real battle page and preparation flow.
async function installControlledResources(page: Page) {
  await page.route(/seer2-pet-animator/, route =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `
      export const ActionState = { IDLE: '待机', PRESENT: '个性出场', ATK_PHY: '物理攻击' };
      class ControlledRenderer extends HTMLElement {
        updateComplete = Promise.resolve(true);
        callbacks = new Promise(resolve => this.addEventListener('test-ready', resolve, { once: true }));
        async getAvailableStates() { await this.callbacks; return [ActionState.IDLE]; }
        async setState() {}
        async getState() { return ActionState.IDLE; }
      }
      customElements.define('pet-render', ControlledRenderer);
    `,
    }),
  )
  await page.route(/seer2-resource\.yuuinih\.com\/png\//, route =>
    route.fulfill({
      contentType: 'image/png',
      body: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6G9sAAAAASUVORK5CYII=',
        'base64',
      ),
    }),
  )
}

async function enterLoadingBattle(page: Page) {
  await installControlledResources(page)
  await page.goto('/local-battle')
  const start = page.getByRole('button', { name: '开始本地对战' })
  await expect(start).toBeEnabled({ timeout: 30000 })
  await page.clock.install()
  await start.click()
  await page.waitForURL(/\/battle\?dev=true/)
  await expect(page.locator('pet-render')).toHaveCount(1)
  await expect(page.getByTestId('battle-loading-overlay').locator('li[data-state="loading"]')).toHaveText('首发精灵')
}

async function completeCallbacks(page: Page, index: number) {
  await page
    .locator('pet-render')
    .nth(index)
    .evaluate(renderer => renderer.dispatchEvent(new Event('test-ready')))
}

test('the loading indicator fits the battle viewport throughout its rotation', async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.addInitScript(() => localStorage.setItem('gameSetting.battleMotion', '"standard"'))
  // Keep the page in its real loading state without depending on a pet renderer.
  let releaseBackground!: () => void
  const background = new Promise<void>(resolve => (releaseBackground = resolve))
  await page.route(/\/src\/composition\/useBattlePreparation\.ts(?:\?|$)/, async route => {
    const response = await route.fetch()
    const source = await response.text()
    const startJob = 'const work = job.run();'
    expect(source).toContain(startJob)
    await route.fulfill({
      response,
      body: source.replace(
        startJob,
        `const work = job.id === 'background' ? fetch('/test-loading-background').then(() => job.run()) : job.run();`,
      ),
    })
  })
  await page.route('**/test-loading-background', async route => {
    await background
    await route.fulfill({ status: 204 })
  })
  await page.goto('/local-battle')
  await page.getByRole('button', { name: '开始本地对战' }).click()
  const overlay = page.getByTestId('battle-loading-overlay')
  try {
    await expect(overlay).toBeVisible()
    const overflow = await overlay.evaluate(root => {
      const sweep = root.querySelector('.battle-loading__gears img')!
      const [rotation] = sweep.getAnimations()
      if (!rotation) throw new Error('Loading indicator is not rotating')
      rotation.pause()
      const viewport = root.getBoundingClientRect()
      return [0, 1000, 2000, 3000].map(time => {
        rotation.currentTime = time
        const bounds = sweep.getBoundingClientRect()
        return [
          root.scrollWidth - root.clientWidth,
          root.scrollHeight - root.clientHeight,
          bounds.left >= viewport.left && bounds.right <= viewport.right,
          bounds.top >= viewport.top && bounds.bottom <= viewport.bottom,
        ]
      })
    })
    expect(overflow).toEqual(Array.from({ length: 4 }, () => [0, 0, true, true]))
    await overlay.screenshot({ path: testInfo.outputPath('battle-loading-resting.png'), animations: 'disabled' })
  } finally {
    releaseBackground()
  }
  await expect(overlay.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100')
  await expect(page.getByRole('button', { name: '战斗', exact: true })).toHaveCount(0)
  await expect(overlay).toHaveCount(0, { timeout: 30_000 })
  await expect(page.getByRole('button', { name: '战斗', exact: true })).toBeVisible()
})

test('waits for both renderer callbacks even beyond the former fallback deadline', async ({ page }) => {
  test.setTimeout(60000)
  await enterLoadingBattle(page)
  await page.clock.runFor(8000)
  await expect(page.getByTestId('battle-loading-overlay')).toBeVisible()
  await expect(page.getByRole('button', { name: '战斗', exact: true })).toHaveCount(0)
  await completeCallbacks(page, 0)
  await expect(page.locator('pet-render')).toHaveCount(2)
  await expect(page.getByTestId('battle-loading-overlay')).toBeVisible()
  await expect(page.getByRole('button', { name: '战斗', exact: true })).toHaveCount(0)
  await completeCallbacks(page, 1)
  await page.clock.runFor(1200)
  await expect(page.getByTestId('battle-loading-overlay')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '战斗', exact: true })).toBeVisible()
})

test('degrades a timed-out sprite and restores it without restarting the battle UI', async ({ page }) => {
  test.setTimeout(60000)
  await enterLoadingBattle(page)
  await page.clock.runFor(13000)
  await expect(page.locator('pet-render')).toHaveCount(2)
  await completeCallbacks(page, 1)
  await page.clock.runFor(1500)
  await expect(page.getByTestId('battle-loading-overlay')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '战斗', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '换宠', exact: true }).click()
  const fallback = page.getByTestId('pet-static-fallback')
  await expect(fallback).toHaveCount(1)
  await completeCallbacks(page, 0)
  await expect(fallback).toHaveCount(0)
  await expect(page.getByTestId('battle-loading-overlay')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '换宠', exact: true })).toHaveAttribute('aria-pressed', 'true')
})

test('image mode plays status glow and attack waves without mounting an SWF player', async ({ page }) => {
  test.setTimeout(60000)
  await prepareLocalBattle(page)
  await page.goto('/local-battle')
  const swfPlayer = await page.evaluateHandle(() => {
    const selector = 'iframe[title="精灵动画"]'
    let mounted = !!document.querySelector(selector)
    const observer = new MutationObserver(records => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node instanceof Element && (node.matches(selector) || node.querySelector(selector))) mounted = true
        }
      }
    })
    observer.observe(document.body, { childList: true, subtree: true })
    return () => {
      observer.disconnect()
      return mounted
    }
  })
  await page.getByRole('button', { name: '开始本地对战' }).click()
  await page.waitForURL(/\/battle\?dev=true/)
  await expect(page.getByRole('button', { name: '战斗', exact: true })).toBeVisible()
  const portraits = page.getByTestId('pet-static-fallback').getByRole('img', { name: '精灵静态形象' })
  await expect(portraits).toHaveCount(2)
  const status = page.locator('[data-skill-base-id="skill_qili"]')
  await expect(status).toBeEnabled()
  await status.click()
  await expect(page.locator('[data-battle-effect="skill-glow"] svg')).toBeVisible()
  await expect(status).toBeEnabled({ timeout: 30000 })
  await page.getByTestId('skill-button').filter({ hasText: '奋力突破' }).click()
  await expect(page.locator('[data-battle-effect="skill-wave"] svg').first()).toBeVisible()
  await expect(page.locator('[data-battle-effect="damage"]').first()).toBeAttached()
  await expect(status).toBeEnabled({ timeout: 30000 })
  await expect(portraits).toHaveCount(2)
  expect(await swfPlayer.evaluate(wasMounted => wasMounted())).toBe(false)
})

test('disconnect during an image attack releases the old task and keeps the real page queue usable', async ({
  page,
}) => {
  test.setTimeout(60000)
  await installControlledResources(page)
  await page.unroute(/seer2-pet-animator/)
  await page.addInitScript(() => localStorage.setItem('gameSetting.battleRenderer', '"image"'))
  await page.goto('/local-battle')
  await page.getByRole('button', { name: '开始本地对战' }).click()
  await page.waitForURL(/\/battle\?dev=true/)
  const status = page.locator('[data-skill-base-id="skill_qili"]')
  await expect(status).toBeEnabled()
  // Inject connection events around the real local battle interface and real page watcher.
  // No animation/controller/queue implementation is replaced.
  await page.evaluate(async () => {
    const path = '/src/stores/battleClient.ts'
    const { useBattleClientStore } = await import(/* @vite-ignore */ path)
    useBattleClientStore()._instance = { currentState: { status: 'connected', matchmaking: 'idle', battle: 'active' } }
  })
  await expect(status).toBeEnabled()
  await page.getByTestId('skill-button').filter({ hasText: '奋力突破' }).click()
  await expect(page.locator('[data-battle-effect="skill-wave"] svg').first()).toBeVisible()
  await page.evaluate(async () => {
    const path = '/src/stores/battleClient.ts'
    const { useBattleClientStore } = await import(/* @vite-ignore */ path)
    useBattleClientStore()._instance.currentState.status = 'disconnected'
  })
  await expect(page.locator('[data-battle-effect="skill-wave"]')).toHaveCount(0)
  await page.evaluate(async () => {
    const path = '/src/stores/battleClient.ts'
    const { useBattleClientStore } = await import(/* @vite-ignore */ path)
    useBattleClientStore()._instance.currentState.status = 'connected'
  })
  await expect(status).toBeEnabled({ timeout: 30000 })
  await status.click()
  await expect(page.locator('[data-battle-effect="skill-glow"] svg')).toBeVisible()
  await expect(status).toBeEnabled({ timeout: 30000 })
  await expect(page.getByTestId('pet-static-fallback')).toHaveCount(2)
})
