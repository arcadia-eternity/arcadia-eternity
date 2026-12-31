import { expect, test, type Page } from 'playwright/test'

async function visit(page: Page, seed = 'arena-15135') {
  test.setTimeout(100_000)
  await page.goto('/expedition?expeditionDev=1')
  await page.waitForFunction(() => window.expeditionDev?.status().ready, undefined, { timeout: 45_000 })
  await page.evaluate(async seed => {
    const dev = window.expeditionDev!
    await dev.start(seed, ['dilan'])
    await dev.jump(15, ['fire', 'sand'])
    await dev.cheat({ coins: 1000, sandArenaInvited: true })
    dev.forceEvent('sand-arena')
  }, seed)
}

async function checkNextMatchLayout(page: Page, actionCount: number) {
  const footer = page.locator('.arena-desk footer')
  const actions = footer.getByRole('button')
  await expect(footer.locator('.preview')).toContainText('下场')
  await expect(actions).toHaveCount(actionCount)
  const desktop = page.viewportSize()!
  for (const size of [{ width: 320, height: 568 }, { width: 375, height: 640 }, { width: 640, height: 360 }, desktop]) {
    await page.setViewportSize(size)
    await expect(footer).toBeInViewport({ ratio: 1 })
    const centers = await actions.evaluateAll(buttons =>
      buttons.map(button => {
        const { y, height } = button.getBoundingClientRect()
        return y + height / 2
      }),
    )
    expect(Math.max(...centers) - Math.min(...centers), `action row at ${size.width}px`).toBeLessThan(1)
  }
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
  await checkNextMatchLayout(page, 3)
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

async function duringExhibition(page: Page) {
  await page.addInitScript(() => {
    const wall = Date.now.bind(Date)
    const offset = Date.parse('2027-01-01T00:00:00Z') - wall()
    Date.now = () => wall() + offset
  })
}

test('keeps the regular arena independent of the open exhibition, including after three wins', async ({ page }) => {
  await duringExhibition(page)
  await visit(page, 'arena-15135')
  await page.getByRole('button', { name: /进去看看/ }).click()
  const desk = page.locator('.arena-desk')
  for (let round = 1; round <= 3; round++) {
    await expect(desk.getByRole('button', { name: '选手图鉴' })).toHaveCount(0)
    await desk.locator('.arena-pick.red').click()
    await desk.locator('.arena-confirm').click()
    await page.getByRole('button', { name: '跳到结果' }).click({ timeout: 35_000 })
    await expect(desk.locator('.verdict')).toContainText('押中', { timeout: 30_000 })
    if (round < 3) {
      await expect(desk.locator('.mascot')).toHaveCount(0)
      await desk.getByRole('button', { name: '下一场' }).click()
    }
  }
  await expect(desk.locator('.call .mascot img')).toBeVisible()
  await expect(desk.locator('.call')).toContainText('你给谁招的财？')
  await expect(desk.getByRole('button', { name: '选手图鉴' })).toHaveCount(0)
  expect(await page.evaluate(() => Object.keys(localStorage).filter(key => key.includes('expedition.arena')))).toEqual(
    [],
  )
  const run = await page.evaluate(() => window.expeditionDev!.snapshot()!.campaign.run!)
  await expect(desk.locator('.call')).toContainText(run.arena!.result!.line)
  await desk.getByRole('button', { name: '继续赶路' }).click()
  await expect(page.getByRole('button', { name: /下一战/ })).toBeEnabled()
})

test('cycles the five exhibition headliners across visits without unlocking skipped matches', async ({ page }) => {
  test.setTimeout(90000)
  await duringExhibition(page)
  await page.goto('/expedition?expeditionDev=1')
  const desk = page.locator('.arena-desk')
  const pass = page.locator('.show-pass')
  const skip = desk.getByRole('button', { name: '跳过本场' })
  const leave = desk.getByRole('button', { name: '离场清零' })
  const titles = ['狂野，震撼亚洲', '空中接力', '过时信件', '三十年河东', '吴一把']
  const acts: string[] = []
  let misses = 0
  for (let i = 0; i < 18 && acts.length < 6; i++) {
    if (i === 3) await page.reload()
    await pass.click({ timeout: 45000 })
    await expect(desk.locator('.round')).toContainText('第 1 / 3 场')
    await skip.click()
    const second = await desk.getByRole('heading').innerText()
    await skip.click()
    const third = await desk.getByRole('heading').innerText()
    const act = [second, third].find(title => titles.includes(title))
    if (act) {
      acts.push(act)
      misses = 0
    } else {
      misses++
      expect(misses).toBeLessThan(3)
    }
    await expect(desk.locator('.album-open')).toContainText('0/35')
    await leave.click()
  }
  expect(acts.slice(0, 5).sort()).toEqual(titles.sort())
  expect(acts).toHaveLength(6)
  expect(acts[5]).not.toBe(acts[4])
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

test('draws consecutive exhibition cards, keeps the ledger until leaving and never writes an expedition save', async ({
  page,
}) => {
  test.setTimeout(100_000)
  await page.addInitScript(() => {
    const wall = Date.now.bind(Date)
    const start = wall()
    Date.now = () => Number(sessionStorage.getItem('show-time') || Date.parse('2026-12-29T00:00:00Z')) + wall() - start
  })
  await page.goto('/expedition?expeditionDev=1')
  await page.waitForFunction(() => window.expeditionDev?.status().ready, undefined, { timeout: 45_000 })
  const original = await page.evaluate(() => window.expeditionDev!.snapshot())
  const pass = page.locator('.show-pass')
  await expect(pass).toHaveCount(0)
  await page.evaluate(() => sessionStorage.setItem('show-time', String(Date.parse('2027-01-01T00:00:00Z'))))
  await pass.click()
  const desk = page.locator('.arena-desk')
  await expect(desk.locator('.round')).toContainText('公演第 1 轮 · 第 1 / 3 场')
  const guide = desk.getByRole('button', { name: '选手图鉴' })
  const album = page.getByRole('dialog', { name: '选手图鉴' })
  const close = album.getByRole('button', { name: '关闭图鉴' })
  await guide.click()
  await expect(album.locator('.sealed')).toHaveCount(35)
  await expect(album.locator('img')).toHaveCount(0)
  const secret = album.locator('.sealed').filter({ hasText: '普通沙地鸡' })
  await expect(secret).toContainText('纸角有焦痕')
  await expect(secret).not.toContainText('楼兰')
  await close.click()
  await expect(desk.locator('.balance')).toContainText('1000 筹码')
  await expect(desk.locator('.punch')).toContainText('余 6 格')
  await desk.locator('.arena-pick.red').click()
  await desk.getByRole('button', { name: /正注/ }).click()
  await expect(desk.locator('.arena-confirm')).toContainText('付 100 筹码')
  await desk.locator('.arena-confirm').click()
  await page.getByRole('button', { name: '快进' }).click({ timeout: 35000 })
  const ko = page.getByAltText('KO', { exact: true })
  await expect(ko).toBeVisible({ timeout: 35000 })
  await expect(ko).toHaveCSS('opacity', '1')
  await expect(desk).toBeHidden()
  await expect(desk.locator('.arena-result')).toBeVisible({ timeout: 30000 })
  await guide.click()
  await expect(album.locator('details')).toHaveCount(2)
  const known = album.locator('details').first()
  await known.locator('summary').click()
  await expect(known.locator('.record')).toContainText('配招')
  await expect(known.locator('.record')).toContainText('交过手')
  await album.getByRole('button', { name: '已见' }).click()
  await expect(album.locator('.sealed')).toHaveCount(0)
  await close.click()
  const balance = await desk.locator('.balance').innerText()
  const net = await desk.locator('.net').innerText()
  await desk.getByRole('button', { name: '下一场' }).click()
  await checkNextMatchLayout(page, 5)
  await desk.getByRole('button', { name: '跳过本场' }).click()
  await expect(desk.locator('.round')).toContainText('第 3 / 3 场')
  await expect(guide).toContainText('2/35')
  await desk.getByRole('button', { name: '只看不押' }).click()
  await page.getByRole('button', { name: '跳到结果' }).click({ timeout: 35000 })
  await desk.getByRole('button', { name: '再来三场' }).click({ timeout: 30000 })
  await expect(desk.locator('.round')).toContainText('公演第 2 轮 · 第 1 / 3 场')
  await expect(guide).toContainText(/[34]\/35/)
  const collected = await guide.textContent()
  await expect(desk.locator('.balance')).toHaveText(balance)
  await expect(desk.locator('.net')).toHaveText(net)
  await expect(desk.locator('.punch')).toContainText('余 6 格')
  await expect(desk.locator('.receipt')).toContainText('首注抵 100')
  await page.getByRole('button', { name: '晒战绩' }).click()
  const ticket = page.getByRole('dialog', { name: '公演战绩' })
  await expect(ticket.locator('img')).toHaveAttribute('alt', /看了 2 场[\s\S]+观战 1/)
  await expect(ticket.locator('a')).toHaveAttribute('href', /^data:image\/png/)
  await ticket.getByRole('button', { name: '关闭' }).click()
  await desk.getByRole('button', { name: '离场清零' }).click()
  await pass.click()
  await expect(desk.locator('.balance')).toContainText('1000 筹码')
  await expect(desk.locator('.net')).toHaveText('累计 0 筹码')
  await expect(desk.getByRole('button', { name: '晒战绩' })).toHaveCount(0)
  await expect(guide).toHaveText(collected!)
  await guide.click()
  await page.evaluate(() => sessionStorage.setItem('show-time', String(Date.parse('2027-01-13T16:00:00Z'))))
  await expect(album).toBeHidden()
  await expect(page.getByText('本次公演已结束')).toBeVisible()
  await page.getByRole('button', { name: '返回营地' }).click()
  await expect(pass).toHaveCount(0)
  expect(await page.evaluate(() => window.expeditionDev!.snapshot())).toEqual(original)
})

test('finds the closing flight on the first Sand visit without forcing the event', async ({ page }) => {
  test.setTimeout(90_000)
  await page.goto('/expedition?expeditionDev=1')
  await page.waitForFunction(() => window.expeditionDev?.status().ready, undefined, { timeout: 45_000 })
  await page.evaluate(async () => {
    const dev = window.expeditionDev!
    await dev.start('arena-15135', ['dilan'])
    await dev.jump(11, ['fire', 'sand'])
  })
  await page.getByRole('button', { name: /进去看看/ }).click()
  const desk = page.locator('.arena-desk')
  await desk.getByRole('button', { name: /跳过/ }).click()
  await desk.getByRole('button', { name: /跳过/ }).click()
  await expect(desk.getByRole('heading')).toHaveText('空中接力')
  await expect(desk.getByRole('button', { name: /埃鲁达克/ }).locator('.partner-art img')).toBeVisible()
  await expect(desk).toContainText('第一次协作接力')
  await desk.getByRole('button', { name: '只看不押' }).click()
  await expect(page.locator('.arena-watch')).toContainText('24号航班', { timeout: 35000 })
  await expect(page.locator('.battle-status__name').filter({ hasText: '埃鲁达克' })).toBeVisible()
  await page.getByRole('button', { name: '快进' }).click()
  await expect(page.getByAltText('KO', { exact: true })).toBeVisible({ timeout: 35000 })
  await expect(desk.locator('.call')).toContainText('山提前站稳了', { timeout: 35000 })
  const save = await page.evaluate(() => window.expeditionDev!.snapshot()!)
  expect(save.campaign.profile.sandArenaInvited).toBe(true)
})
