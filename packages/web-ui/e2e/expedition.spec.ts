import { expect, test, type Page } from 'playwright/test'
import { prepareLocalBattle } from './helpers/local-battle-fixture'

async function startExpedition(page: Page, renderer: 'image' | 'swf' = 'image') {
  await prepareLocalBattle(page, 0, undefined, renderer, renderer === 'swf')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/expedition')
  await page.getByLabel('随机种子').fill('arcadia')
  await page.getByRole('button', { name: '开始远征' }).click()
  await expect(page.locator('[data-testid=battle-actions-ready][data-ready=true]')).toBeAttached()
}

test('transparent animation frames preserve the expedition scenery', async ({ page }) => {
  const transparentPlayer = `<script>
    onmessage = ({ ports: [port] }) => {
      port.onmessage = ({ data: { instance, task, type } }) => {
        if (type === 'load') port.postMessage({ v: 1, instance, task, seq: 1, type: 'ready', states: ['待机'] })
      }
    }
  </script>`
  await page.route('**/swf-player.html?*raw*', route =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `export default ${JSON.stringify(transparentPlayer)}`,
    }),
  )
  await startExpedition(page, 'swf')
  const players = page.locator('iframe[title="精灵动画"]')
  await expect(players).toHaveCount(2)
  await expect(page.getByTestId('pet-static-fallback')).toHaveCount(0)
  const bounds = await players.first().boundingBox()
  if (!bounds) throw new Error('Missing animation bounds')
  const clip = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2, width: 16, height: 16 }
  const withPlayers = await page.screenshot({ clip })
  await players.evaluateAll(frames => frames.forEach(frame => (frame.style.visibility = 'hidden')))
  expect(withPlayers.equals(await page.screenshot({ clip }))).toBe(true)
})

async function winFirstBattle(page: Page) {
  await startExpedition(page)
  const attack = page.getByRole('button', { name: /^火焰 ·/, disabled: false })
  const loot = page.getByRole('heading', { name: /选择战利品/ })
  for (let attempt = 0; attempt < 6; attempt++) {
    await expect(attack.or(loot)).toBeVisible()
    if (await loot.isVisible()) break
    await attack.click()
    await expect(page.locator('[data-testid=battle-actions-ready][data-ready=true]')).toHaveCount(0)
  }
  await expect(loot).toBeVisible()
  const choices = page.locator('button.loot')
  const labels = await choices.allTextContents()
  expect(labels).toHaveLength(3)
  return { loot, choices, labels }
}

test('launches the chosen raid from the reward screen', async ({ page }) => {
  test.setTimeout(90000)
  const { choices } = await winFirstBattle(page)
  const stage = await page.getByTestId('battle-stage').elementHandle()
  await expect(page.locator('.battle-loading')).toHaveCount(0)
  await page.getByRole('checkbox', { name: /拦截萨伦帝国/ }).check()
  await choices.filter({ hasText: '招募' }).click()
  await expect(page.locator('.exp-strip')).toContainText('萨伦帝国突袭')
  await expect(page.locator('[data-testid=battle-actions-ready][data-ready=true]')).toBeAttached()
  expect(await stage?.evaluate(element => element.isConnected)).toBe(true)
  await expect(page.locator('.spt-fighter .spt-hp')).toBeVisible()
  await expect(page.locator('.spt-boss .spt-divider')).toHaveCount(1)
  await expect(page.locator('.exp-cue')).toContainText('阶段 1/2')
  await page.getByRole('button', { name: /^火焰 ·/ }).click()
  await expect(page.locator('.spt-boss .spt-hp')).toHaveText('22 / 45')
  await expect(page.locator('.exp-cue')).toContainText('阶段 2/2')
  await page.getByRole('button', { name: /^火焰 ·/ }).click()
  await expect(page.locator('.battle-hud__round')).toContainText('2')
  await page.getByRole('button', { name: /暂离/ }).click()
  await page.getByRole('link', { name: '返回本地对战' }).click()
  await expect(page.getByRole('button', { name: '开始本地对战', exact: true })).toBeEnabled()
})

test('plays into the second expedition battle and resumes from a local checkpoint', async ({ page }) => {
  test.setTimeout(90000)
  const { loot, choices, labels } = await winFirstBattle(page)
  await page.reload()
  await expect(loot).toBeVisible()
  expect(await choices.allTextContents()).toEqual(labels)
  await page.getByRole('checkbox', { name: '领奖后直接开战' }).uncheck()
  await choices.filter({ hasText: '招募' }).click()
  await expect(page.locator('.tiles .pet')).toHaveCount(4)
  await page.locator('.tiles .pet').last().click()
  const editor = page.getByRole('dialog', { name: '精灵整备' })
  await editor.getByRole('button', { name: /坚守/ }).click()
  await expect(editor.getByText(/回忆蘑菇 1/)).toBeVisible()
  await expect(editor.getByRole('button', { name: '回忆 · 1 朵' })).toHaveCount(0)
  await editor.getByRole('button', { name: '设为首发' }).click()
  const enter = page.getByRole('button', { name: '进入第 2 战' })
  await enter.click()
  await expect(page.getByTestId('surrender-button')).toBeEnabled()
  await page.getByRole('button', { name: /暂离/ }).click()
  await expect(enter).toBeEnabled()
  await page.reload()
  await enter.click()
  await page.getByTestId('surrender-button').click()
  await page.getByRole('button', { name: '投降', exact: true }).click()
  await expect(page.getByRole('heading', { name: '全队失利' })).toBeVisible()
  await expect(page.getByRole('heading', { name: /1 胜/ })).toBeVisible()
  await page.getByRole('button', { name: '再度启程' }).click()
  await expect(page.locator('.tiles .pet')).toHaveCount(7)
})

test.describe('portrait expedition', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  test('uses touch actions without an orientation prompt', async ({ page }) => {
    test.setTimeout(60000)
    await startExpedition(page)
    await expect(page.getByText('建议横屏游戏')).toHaveCount(0)
    const commands = page.getByRole('region', { name: '远征指令' })
    const attack = commands.getByRole('button', { name: /火焰/ })
    await expect(attack).toBeInViewport()
    expect((await attack.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await attack.tap()
    await expect(commands.locator('.exp-vitals')).toContainText(' / 27')
    await expect(commands.locator('.exp-vitals')).not.toContainText('27 / 27')
    await commands.locator('.exp-switch button').last().tap()
    await expect(commands.locator('.exp-vitals')).toContainText('拉奥')
  })
})
