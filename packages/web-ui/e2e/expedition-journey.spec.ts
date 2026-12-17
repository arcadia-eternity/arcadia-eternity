import { expect, test } from 'playwright/test'
import { prepareLocalBattle } from './helpers/local-battle-fixture'

test('standard departure, battle, market, second encounter and reload stay on the player route', async ({ page }) => {
  test.setTimeout(180_000)
  const errors: string[] = []
  const swf = process.env.PLAYWRIGHT_EXPEDITION_LIVE_MEDIA === 'swf'
  if (swf) await page.addInitScript(() => localStorage.setItem('gameSetting.battleRenderer', JSON.stringify('swf')))
  const bases: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('request', r => {
    if (r.url().endsWith('.tgz')) bases.push(r.url())
  })
  if (!process.env.PLAYWRIGHT_EXPEDITION_LIVE_MEDIA) await prepareLocalBattle(page)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await page.goto('/expedition')
  await expect(button('组建队伍')).toBeVisible({ timeout: 45000 })
  await button('精元扭蛋机').click()
  await button('传说提升').click()
  await expect(page.locator('.egg-machine .partner-art')).toBeVisible()
  await button('返回').click()
  await button('组建队伍').click()
  await expect(page.getByText('费用 9 / 10')).toBeVisible()
  await button('移出队伍').click()
  await expect(page.getByText('费用 6 / 10')).toBeVisible()
  await button('加入队伍').click()
  await button('出发').click()
  await button('整备队伍').click()
  await page.getByRole('button', { name: /迪兰 Lv/ }).click()
  await button('设为首发').click()
  await expect(page.getByRole('button', { name: /首发 迪兰 Lv/ })).toBeVisible()
  await button('返回行程').click()
  const area = page.locator('.path-choice').first()
  await area.click()
  const skill = page.locator('[data-skill-base-id="skill_paida"]')
  await expect(skill).toBeEnabled({ timeout: 45000 })
  const scene = await page.locator('.battle-scene').elementHandle()
  if (!scene) throw Error('Missing battlefield')
  const installed = bases.length
  expect(installed).toBeGreaterThan(0)
  if (swf) {
    await expect(page.locator('.battle-scene ruffle-player')).toHaveCount(2, { timeout: 60000 })
    await expect(page.locator('.battle-scene iframe, .battle-scene [data-testid="pet-static-fallback"]')).toHaveCount(0)
  }
  const pass = button('放弃捕捉')
  for (let n = 0; n < 12; n++) {
    await expect(page.locator('[data-skill-base-id="skill_paida"]:enabled').or(pass)).toBeVisible()
    if (await pass.isVisible()) break
    await skill.click()
    await expect(page.locator('[data-skill-base-id="skill_paida"]:enabled')).toHaveCount(0)
  }
  await pass.click()
  await expect(page.getByRole('list', { name: '战后收获' })).toContainText('迪兰 Lv.10')
  await button('商店').click()
  await expect(page.getByRole('heading', { name: '补给商店' })).toBeVisible()
  await button('返回奖励').click()
  await expect(page.locator('.spoils button')).toHaveCount(3)
  await page.locator('.spoils button:enabled').first().click()
  if (await button('取消').isVisible()) await page.locator('.exp-dock .exp-options button:enabled').nth(1).click()
  await expect(page.getByRole('heading', { name: /第 2 战/ })).toBeVisible()
  expect(await scene.evaluate(el => el.isConnected)).toBe(true)
  const opponent = await area.locator('b').innerText()
  await area.click()
  await expect(skill).toBeEnabled({ timeout: 45000 })
  expect(await scene.evaluate(el => el.isConnected)).toBe(false)
  expect(bases.length).toBe(installed)
  await expect(page).toHaveURL(/\/expedition$/)
  await page.reload()
  await page.getByRole('button', { name: /继续远征.*1 \/ 60/ }).click({ timeout: 45000 })
  await expect(skill).toBeEnabled({ timeout: 45000 })
  await expect(page.locator('.battle-status--right .battle-status__name')).toContainText(opponent.split('　')[1])
  expect(errors).toEqual([])
})

test('a full collection keeps the team visible while finding starters on desktop and mobile', async ({ page }) => {
  test.setTimeout(100_000)
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await prepareLocalBattle(page)
  await page.goto('/local-battle')
  await expect(page.getByRole('button', { name: '开始本地对战', exact: true })).toBeEnabled({ timeout: 30000 })
  const total: number = await page.evaluate(async () => {
    const path = '/e2e/helpers/expedition-roster.ts'
    return (await import(path)).fullCollection()
  })
  expect(total).toBeGreaterThan(150)
  await page.goto('/expedition')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('组建队伍').click({ timeout: 45000 })
  const roster = page.getByRole('group', { name: '已收集精灵' })
  const entries = roster.getByRole('button')
  await expect(entries).toHaveCount(total)
  const icons = roster.locator('.pet-icon')
  await expect(icons.first()).toBeVisible()
  expect(await icons.count()).toBeLessThan(total)
  await entries.last().click()
  await expect(entries.last()).toHaveAttribute('aria-pressed', 'true')
  await expect(button('出发')).toBeInViewport()
  await page.setViewportSize({ width: 390, height: 844 })
  const search = page.getByRole('searchbox', { name: '搜索精灵' })
  await search.fill('迪兰特')
  await expect(entries).toHaveCount(1)
  await expect(entries.first()).toHaveAttribute('data-family', 'dilan')
  await search.fill('小小葵')
  await entries.first().click()
  const swap = page.getByRole('combobox', { name: '替换队员' })
  await swap.selectOption('xiuxiu')
  await button('设为首发').click()
  await expect(button('首发 小小葵')).toBeInViewport()
  await expect(button('出发')).toBeEnabled()
  await expect(button('出发')).toBeInViewport()
  await page.getByRole('combobox', { name: '费用' }).selectOption('available')
  await button('重置筛选').click()
  await expect(entries).toHaveCount(total)
  await expect(page.locator('.formation')).toHaveJSProperty('clientWidth', 390)
  expect(errors).toEqual([])
})

for (const [seed, signal] of [
  ['voyage-0', '幻空圣斩'],
  ['voyage-1', '狂暴之翼'],
] as const) {
  test('keeps the final telegraph after resuming ' + seed, async ({ page }, info) => {
    test.setTimeout(150000)
    const errors: string[] = []
    page.on('pageerror', e => errors.push(e.message))
    if (!process.env.PLAYWRIGHT_EXPEDITION_LIVE_MEDIA) await prepareLocalBattle(page)
    await page.goto('/local-battle')
    await expect(page.getByRole('button', { name: '开始本地对战', exact: true })).toBeEnabled({ timeout: 30000 })
    await page.evaluate(async seed => {
      const path = '/e2e/helpers/expedition-roster.ts'
      await (await import(path)).stageJourney(59, seed)
    }, seed)
    await page.goto('/expedition')
    const resume = page.getByRole('button', { name: /继续远征.*59 \/ 60/ })
    await resume.click({ timeout: 45000 })
    await page.getByText('终章机制').click()
    await expect(page.locator('.warning li').first()).toBeVisible()
    await page.locator('.path-choice').click()
    const mark = page.locator('.boss-signal')
    await expect(mark).toContainText(signal, { timeout: 45000 })
    const skill = page.locator('[data-skill-base-id="skill_paida"]')
    await expect(skill).toBeEnabled({ timeout: 45000 })
    await expect(mark).toBeInViewport()
    await page.mouse.move(0, 0)
    await expect(page.locator('.battle-stage__backdrop')).not.toHaveCSS('background-image', 'none')
    await page.screenshot({ path: info.outputPath('final.png') })
    await skill.click()
    await expect(skill).toBeDisabled()
    await expect(skill).toBeEnabled({ timeout: 30000 })
    const text = await mark.innerText()
    if (seed === 'voyage-1') expect(text).toContain('欲望之翼')
    await page.reload()
    await resume.click({ timeout: 45000 })
    await expect(skill).toBeEnabled({ timeout: 45000 })
    await expect(mark).toHaveText(text, { useInnerText: true })
    expect(errors).toEqual([])
  })
}

test('camp emblem survives a reload without consuming a battle or reopening the camp', async ({ page }) => {
  test.setTimeout(125000)
  await prepareLocalBattle(page)
  await page.goto('/local-battle')
  await expect(page.getByRole('button', { name: '开始本地对战', exact: true })).toBeEnabled({ timeout: 30000 })
  await page.evaluate(async () => {
    const path = '/e2e/helpers/expedition-roster.ts'
    await (await import(path)).stageJourney(10, 'voyage-0')
  })
  await page.goto('/expedition')
  const resume = page.getByRole('button', { name: /继续远征.*10 \/ 60/ })
  await resume.click({ timeout: 45000 })
  const option = page.locator('.event button').filter({ hasText: '装备纹章' }).first()
  const emblem = await option.locator('small').first().innerText()
  expect(emblem).not.toContain('mark_')
  await option.click()
  await expect(page.locator('.event')).toHaveCount(0)
  await page.reload()
  await resume.click({ timeout: 45000 })
  await expect(page.getByRole('heading', { name: /第 11 战/ })).toBeVisible()
  await expect(page.locator('.event')).toHaveCount(0)
  await page.getByRole('button', { name: '整备队伍' }).click()
  await expect(page.locator('.traits')).toContainText(emblem)
})

test('a partner gem stays on the offered recipient after selection and reload', async ({ page }, info) => {
  test.setTimeout(120000)
  if (!process.env.PLAYWRIGHT_EXPEDITION_LIVE_MEDIA) await prepareLocalBattle(page)
  await page.goto('/local-battle')
  await expect(page.getByRole('button', { name: '开始本地对战', exact: true })).toBeEnabled({ timeout: 30000 })
  const offer = await page.evaluate(async () => {
    const path = '/e2e/helpers/expedition-roster.ts'
    return (await import(path)).stagePartnerReward()
  })
  await page.goto('/expedition')
  const resume = page.getByRole('button', { name: /继续远征.*1 \/ 60/ })
  await resume.click({ timeout: 45000 })
  const reward = page.locator('.spoils button').filter({ hasText: offer.title })
  await expect(reward).toContainText(offer.member)
  await expect(reward).toContainText(offer.detail)
  await reward.click()
  const manage = page.getByRole('button', { name: '整备队伍' })
  await expect(manage).toBeVisible()
  await page.reload()
  await resume.click({ timeout: 45000 })
  await manage.click()
  const party = page.getByRole('group', { name: '队员' })
  await party.getByRole('button').filter({ hasText: offer.member }).click()
  const gems = page.locator('.traits').filter({ hasText: offer.title })
  await expect(gems).toContainText('× 1')
  await expect(gems).toContainText(offer.detail)
  await expect
    .poll(() =>
      party.locator('.pet-icon').evaluateAll(
        nodes =>
          nodes.filter(node => {
            const url = getComputedStyle(node).backgroundImage
            return url !== 'none' && url !== 'url("")' && !node.querySelector('svg')
          }).length,
      ),
    )
    .toBe(3)
  await expect
    .poll(() => page.locator('.identity img').evaluate(node => (node as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0)
  await gems.scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('partner.png') })
  await party.getByRole('button').filter({ hasNotText: offer.member }).first().click()
  await expect(gems).toHaveCount(0)
})
