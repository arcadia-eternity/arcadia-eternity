import { expect, test, type Page } from 'playwright/test'

async function visit(page: Page, seed = 'arena-15135') {
  test.setTimeout(100_000)
  await page.goto('/expedition?expeditionDev=1')
  await page.waitForFunction(() => window.expeditionDev?.status().ready, undefined, { timeout: 45_000 })
  await page.evaluate(async seed => {
    const dev = window.expeditionDev!
    await dev.start(seed, ['dilan'])
    await dev.jump(15, ['fire', 'sand'])
    await dev.cheat({ coins: 1000 })
    dev.forceEvent('sand-arena')
  }, seed)
}

test('walks past the arena without buying or watching a match', async ({ page }) => {
  await visit(page)
  const before = await page.evaluate(() => window.expeditionDev!.snapshot()!.campaign)
  await page.getByRole('button', { name: /继续赶路/ }).click()
  await expect(page.getByText('看来你俩顺路。')).toBeVisible()
  await expect(page.getByRole('button', { name: /下一战/ })).toBeEnabled()
  const after = await page.evaluate(() => window.expeditionDev!.snapshot()!.campaign)
  expect(after.profile).toEqual(before.profile)
  expect(after.run).toMatchObject({ coins: 1000, wins: 15, team: before.run!.team, phase: { kind: 'road' } })
  expect(after.run!.arena).toBeUndefined()
})

test('uses the AI battle result for the ticket and returns to the same road after watching', async ({ page }) => {
  await visit(page)
  await page.getByRole('button', { name: /进去看看/ }).click()
  const desk = page.locator('.arena-desk')
  await desk.getByRole('button', { name: /险胜/ }).click()
  await desk.getByRole('button', { name: /正注/ }).click()
  await desk.getByRole('button', { name: /付 120 豆/ }).click()
  const watch = page.locator('.arena-watch')
  await expect(watch).toContainText('险胜', { timeout: 35_000 })
  await expect(page.locator('.battle-status__name')).toHaveText(['过路的', '快刀'])
  await watch.getByRole('button', { name: '跳到结果' }).click()
  const result = desk.locator('.arena-result')
  await expect(result).toContainText('普通扭蛋券 +2', { timeout: 30_000 })
  const paid = await page.evaluate(() => window.expeditionDev!.snapshot()!.campaign)
  const receipt = paid.run!.arena!.result!
  expect(receipt).toMatchObject({ pick: 'prop', paid: 120, outcome: 'won' })
  expect(paid.run!.coins).toBe(880 + receipt.returned)
  await result.getByRole('button', { name: '下一场' }).click()
  await expect(desk).toContainText('练习生')
  await desk.getByRole('button', { name: '只看不押' }).click()
  await watch.getByRole('button', { name: '快进' }).click()
  await expect(result).toContainText('观战', { timeout: 35_000 })
  await desk.getByRole('button', { name: '离开' }).click()
  await expect(page.getByRole('button', { name: /下一战/ })).toBeEnabled()
  const after = await page.evaluate(() => window.expeditionDev!.snapshot()!.campaign)
  expect(after.profile.tickets.regular).toBe(2)
  expect(after.run!.coins).toBe(paid.run!.coins)
  expect(after.run!.wins).toBe(15)
  expect(after.run!.arena).toBeUndefined()
})

test('calls the third punch on stage and pays for the second shot from the red corner', async ({ page }) => {
  await visit(page, 'arena-430')
  await page.getByRole('button', { name: /进去看看/ }).click()
  const desk = page.locator('.arena-desk')
  await desk.getByRole('button', { name: /跳过/ }).click()
  await expect(desk.getByRole('heading')).toHaveText('狂野，震撼亚洲')
  await desk.getByRole('button', { name: /再投一个/ }).click()
  await desk.locator('.arena-confirm').click()
  const watch = page.locator('.arena-watch')
  await expect(watch).toContainText('再投一个', { timeout: 35_000 })
  await expect(watch.getByRole('status')).toContainText(/第三下回放.*−\d+.*一、二、肘！/, { timeout: 30_000 })
  await watch.getByRole('button', { name: '跳到结果' }).click()
  await expect(desk.locator('.call')).toContainText('走步三次', { timeout: 30_000 })
  const result = await page.evaluate(() => window.expeditionDev!.snapshot()!.campaign.run!.arena!.result)
  expect(result).toMatchObject({ pick: 'prop', propHit: true, outcome: 'won', winner: 'red' })
})

test('refunds the ticket when the grill owner stops the hissing contest', async ({ page }) => {
  await visit(page, 'arena-291')
  await page.getByRole('button', { name: /进去看看/ }).click()
  const desk = page.locator('.arena-desk')
  await desk.getByRole('button', { name: /跳过/ }).click()
  await expect(desk.getByRole('heading')).toHaveText('吴一把')
  await desk.getByRole('button', { name: /异口同声/ }).click()
  await desk.getByRole('button', { name: /正注/ }).click()
  await desk.locator('.arena-confirm').click()
  await expect(page.locator('.courtyard .grill')).toBeVisible({ timeout: 35_000 })
  await expect(page.getByText('别哈了！我还得烤串呢！')).toBeVisible({ timeout: 30_000 })
  await expect(desk.locator('.call')).toContainText('退钱', { timeout: 30_000 })
  await expect(desk.locator('.verdict')).toContainText(/平局.*退票/)
  await expect(desk.locator('.win-flag')).toHaveCount(0)
  const run = await page.evaluate(() => window.expeditionDev!.snapshot()!.campaign.run!)
  expect(run.coins).toBe(1000)
  expect(run.arena).toMatchObject({
    remaining: 6,
    net: 0,
    tickets: 0,
    result: { winner: 'draw', turns: 4, outcome: 'void', paid: 120, returned: 120 },
  })
})
