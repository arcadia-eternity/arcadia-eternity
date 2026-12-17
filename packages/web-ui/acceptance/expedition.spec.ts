import { test, expect } from 'playwright/test'
import { prepareLocalBattle } from '../e2e/helpers/local-battle-fixture'

test('sixty uninterrupted native battles release their hosts and use one installation', async ({ page }, info) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  if (!process.env.PLAYWRIGHT_EXPEDITION_LIVE_MEDIA) await prepareLocalBattle(page)
  await page.goto('/local-battle')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await expect(button('开始本地对战')).toBeEnabled({ timeout: 60000 })
  const start = await page.evaluate(async seed => {
    const path = '/acceptance/departure.ts'
    return (await import(path)).departure(seed)
  }, process.env.EXPEDITION_SEED ?? 'voyage-0')
  const workers = new Set<string>()
  let launched = 0
  let downloads = 0
  page.on('worker', worker => {
    if (!worker.url().includes('expedition/worker')) return
    const id = String(++launched)
    workers.add(id)
    worker.on('close', () => workers.delete(id))
  })
  page.on('request', req => {
    if (req.url().endsWith('.tgz')) downloads++
  })
  await page.goto('/expedition')
  await page.getByRole('button', { name: /继续远征/ }).click({ timeout: 60000 })
  const path = page.locator('.path-choice').first()
  const moves = page.locator('[data-skill-base-id]:enabled')
  const pass = button('放弃捕捉')
  const keep = button('保留原队伍')
  const shop = button('商店')
  const next = button('返回营地')
  const errorsOnPage = page.getByRole('alert')
  const skip = button('空过').and(page.locator(':enabled'))
  const bench = page.locator('button[aria-pressed=true]').and(button('换宠'))
  const decision = moves.or(skip).or(pass).or(keep).or(shop).or(next).or(errorsOnPage).first()
  let installed = 0
  for (let i = 1; i <= 60; i++) {
    await expect(page.locator('.itinerary h2')).toContainText('第 ' + i + ' 战')
    await path.click()
    for (let turn = 1; turn <= 180; turn++) {
      await decision.waitFor({ timeout: 60000 })
      if (await errorsOnPage.count()) throw Error(await errorsOnPage.first().innerText())
      if (await pass.isVisible()) {
        await pass.click()
        await pass.waitFor({ state: 'hidden' })
        continue
      }
      if (await keep.isVisible()) {
        await keep.click()
        await keep.waitFor({ state: 'hidden' })
        continue
      }
      if ((await shop.isVisible()) || (await next.isVisible())) break
      const choice = await moves.evaluateAll(
        (nodes, powers: Record<string, number>) =>
          nodes
            .map((el, index) => ({ index, power: powers[el.getAttribute('data-skill-base-id')!] ?? 0 }))
            .sort((a, b) => b.power - a.power)[0],
        start.powers,
      )
      if (!choice && (await skip.isVisible())) {
        await skip.click()
        await expect(skip).toHaveCount(0)
        if ((await bench.isVisible()) && (await button('战斗').isEnabled())) await button('战斗').click()
        continue
      }
      if (!choice) throw Error('No legal move')
      await moves.nth(choice.index).click()
      await expect(moves).toHaveCount(0)
    }
    if (i === 1) installed = downloads
    expect(downloads).toBe(installed)
    expect(workers.size).toBeLessThanOrEqual(1)
    expect(await page.locator('.battle-scene').count()).toBe(1)
    if (i === 1 || i % 10 === 0) await page.screenshot({ path: info.outputPath('battle-' + i + '.png') })
    console.log('Expedition browser', start.story, i, { workers: workers.size, launched, downloads })
    if (i < 60) {
      await expect(shop).toBeVisible()
      await button('跳过奖励').click()
    }
  }
  await expect(page.locator('.summary')).toContainText('60 胜')
  await next.click()
  await page.getByRole('link', { name: '返回大厅' }).click()
  expect(launched).toBeGreaterThan(0)
  await expect.poll(() => workers.size).toBe(0)
  await expect(page.locator('.battle-scene')).toHaveCount(0)
  expect(errors).toEqual([])
})
