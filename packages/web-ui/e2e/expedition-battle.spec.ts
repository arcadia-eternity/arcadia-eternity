import { expect, test } from 'playwright/test'
import { setupExpeditionBattle } from './helpers/expedition-battle'
import { prepareLocalBattle } from './helpers/local-battle-fixture'

test('expedition keeps the current knockout rules and applies both switch preferences to the next battle', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await prepareLocalBattle(page)
  await page.addInitScript(() => localStorage.setItem('gameSetting.battleMotion', '"reduced"'))
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const reward = page.getByRole('checkbox', { name: '击破奖励换宠' })
  const combined = page.getByRole('checkbox', { name: '击破后换宠时选招' })
  const attack = page.locator('[data-skill-base-id="skill_paida"]')
  const bench = page.locator('.battle-dock__pets')
  async function startTrainer() {
    await expect.poll(() => page.evaluate(() => window.expeditionDev?.status().ready), { timeout: 45_000 }).toBe(true)
    const team = await page.evaluate(async () => {
      const dev = window.expeditionDev!
      await dev.start('switch-settings')
      await dev.jump(3)
      await dev.cheat({ level: 100 })
      const battle = await dev.proceed(dev.road().offers[0].key)
      return battle.campaign.run!.team.map(m => m.name)
    })
    await expect(attack).toBeEnabled({ timeout: 30_000 })
    return team
  }

  await page.goto('/expedition?expeditionDev=1')
  const [lead, reserve] = await startTrainer()
  await button('游戏设置').click()
  await expect(reward).toBeChecked()
  await expect(combined).not.toBeChecked()
  await reward.uncheck()
  await combined.check()
  await button('关闭设置').click()
  await attack.click()
  await expect(bench.getByRole('button', { name: lead + ' · 出战中', exact: true })).toBeEnabled()
  await expect(bench.getByRole('button', { name: reserve, exact: true })).toBeEnabled()

  await page.reload()
  await startTrainer()
  await attack.click()
  await expect(page.locator('.battle-dock__waiting')).toContainText(lead + ' · 预计')
  await button('换宠').click()
  // Without a reward, choosing a reserve spends the turn instead of opening its skill list.
  await bench.getByRole('button', { name: reserve, exact: true }).click()
  await expect(page.getByTestId('battle-log-list')).toContainText(lead + ' → ' + reserve)
  await expect(page.getByTestId('battle-actions-ready')).toHaveAttribute('data-ready', 'true')
})

test('keeps the battlefield through capture, recruits and opens a fresh second battle in the same environment', async ({
  page,
}) => {
  const { read, media, errors, downloadCount } = await setupExpeditionBattle(page)
  const location = page.url()
  const skill = page.locator('[data-skill-base-id="skill_shuipao"]')
  await expect(skill).toBeEnabled()
  const scene = await page.locator('.battle-scene').elementHandle()
  if (!scene) throw Error('Missing battle scene')
  async function expectSprites() {
    if (media === 'swf') {
      await expect(page.locator('iframe[title="精灵动画"]')).toHaveCount(2)
      await expect(page.getByTestId('pet-static-fallback')).toHaveCount(0)
    } else {
      await expect(page.getByAltText('精灵静态形象', { exact: true })).toHaveCount(2)
    }
  }
  const installed = downloadCount()
  await expectSprites()
  await skill.click()
  await expect(page.getByRole('button', { name: '普通精灵胶囊 × 5' })).toBeEnabled()
  await expect(page.getByTestId('battle-command-dock')).toHaveCount(0)
  await page.screenshot({ path: test.info().outputPath('capture.png') })
  await page.getByRole('button', { name: '普通精灵胶囊 × 5' }).click()
  await expect(page.locator('.capsule-flight[data-result=caught] .capsule-art')).toBeVisible()
  await expect(page.getByRole('button', { name: '放弃捕捉' })).toBeDisabled()
  await expect(page.getByRole('button', { name: '加入队伍' })).toBeEnabled()
  expect(await scene.evaluate(el => el.isConnected && el === document.querySelector('.battle-scene'))).toBe(true)
  expect(await read.evaluate(fn => fn())).toMatchObject({
    phase: 'recruit',
    stock: 4,
    sequence: 2,
    wins: 1,
    caught: 1,
    team: ['pet_dilan'],
  })
  await page.getByRole('button', { name: '加入队伍' }).click()
  await page.getByRole('button', { name: '下一场' }).click()
  await expect(skill).toBeEnabled()
  await expectSprites()
  await skill.click()
  await page.getByRole('button', { name: '放弃捕捉' }).click()
  await expect(page.getByRole('button', { name: '下一场' })).toBeEnabled()
  expect(await read.evaluate(fn => fn())).toEqual({
    phase: 'reward',
    stock: 4,
    sequence: 6,
    wins: 2,
    caught: 1,
    team: ['pet_dilan', 'pet_xiuxiu'],
    newHost: true,
    released: true,
    reused: true,
  })
  expect(page.url()).toBe(location)
  expect(downloadCount()).toBe(installed)
  const released = await page.evaluateHandle(async () => {
    const workerPath = '/src/services/sandboxBattleWorkers.ts'
    const pool = (await import(workerPath)).getBattleWorkers()
    return () => pool.status().filter((session: { state: string }) => session.state !== 'disposed')
  })
  await page.getByRole('button', { name: '本地战报', exact: true }).click()
  await expect(page.locator('.battle-scene')).toHaveCount(0)
  await expect(page.locator('iframe[title="精灵动画"]')).toHaveCount(0)
  await expect.poll(() => released.evaluate(read => read())).toEqual([])
  await expect
    .poll(() => read.evaluate(fn => fn('sessions')))
    .toEqual(Array.from({ length: 2 }, () => ['disposed', 'graceful']))
  expect(errors).toEqual([])
})

test('shows recruitment without a KO banner after a successful battle throw', async ({ page }) => {
  const { read, errors } = await setupExpeditionBattle(page)
  await expect(page.locator('[data-skill-base-id="skill_shuipao"]')).toBeEnabled()
  const ko = page.getByAltText('KO', { exact: true })
  await ko.evaluate(banner => {
    if (!(banner instanceof HTMLElement)) throw Error('Missing KO banner')
    const record = () => {
      if (banner.style.display !== 'none') banner.dataset.shown = 'true'
    }
    new MutationObserver(record).observe(banner, { attributes: true, attributeFilter: ['style'] })
    record()
  })
  await page.getByRole('button', { name: '捕捉', exact: true }).click()
  await page.getByRole('button', { name: '普通精灵胶囊 × 5' }).click()
  await expect(page.getByRole('button', { name: '加入队伍' })).toBeEnabled()
  await expect(ko).toBeHidden()
  await expect(page.locator('img[alt="KO"][data-shown="true"]')).toHaveCount(0)
  expect(await read.evaluate(fn => fn())).toMatchObject({ phase: 'recruit', wins: 1, caught: 1, stock: 4 })
  expect(errors).toEqual([])
})

test.describe('touch commands', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('can throw a capsule after a knockout in portrait mode', async ({ page }) => {
    const { read, errors } = await setupExpeditionBattle(page)
    await page.locator('[data-skill-base-id="skill_shuipao"]').tap()
    const dock = page.locator('.battle-portrait .expedition-capture')
    const ball = dock.getByRole('button', { name: '普通精灵胶囊 × 5' })
    await expect(dock.getByRole('button', { name: '放弃捕捉' })).toBeInViewport()
    await expect(ball).toBeInViewport({ ratio: 0.95 })
    await ball.tap()
    await expect(dock.getByRole('button', { name: '加入队伍' })).toBeEnabled()
    expect(await read.evaluate(fn => fn())).toMatchObject({ phase: 'recruit', stock: 4, caught: 1 })
    expect(errors).toEqual([])
  })

  test('keeps the capsule tray across rotation and returns to skills without spending', async ({ page }) => {
    const { read, errors } = await setupExpeditionBattle(page)
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    await expect(page.locator('.battle-portrait')).toBeVisible()
    await expect(page.getByRole('checkbox', { name: '皮肤' })).toHaveCount(0)
    const skill = page.locator('[data-skill-base-id="skill_shuipao"]')
    await expect(skill).toBeEnabled()
    await button('捕捉').tap()
    const ball = button('普通精灵胶囊 × 5')
    // IntersectionObserver rounds fractional coordinates after battle-shell scaling.
    // Check all four edges against every clipping ancestor, plus the actual hit target.
    async function expectFullyTappable() {
      await expect(ball).toBeEnabled()
      await expect
        .poll(() =>
          ball.evaluate(el => {
            const r = el.getBoundingClientRect()
            if (
              r.width <= 0 ||
              r.height <= 0 ||
              r.left < 0 ||
              r.top < 0 ||
              r.right > innerWidth ||
              r.bottom > innerHeight
            )
              return false
            for (let p = el.parentElement; p; p = p.parentElement) {
              const css = getComputedStyle(p),
                box = p.getBoundingClientRect()
              if (css.overflowX !== 'visible' && (r.left < box.left || r.right > box.right)) return false
              if (css.overflowY !== 'visible' && (r.top < box.top || r.bottom > box.bottom)) return false
            }
            return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
          }),
        )
        .toBe(true)
    }
    await expectFullyTappable()
    expect((await button('捕捉').boundingBox())!.width).toBeGreaterThanOrEqual(84)
    expect((await ball.boundingBox())!.width).toBeGreaterThanOrEqual(76)
    const pocket = page.locator('.pocket-page').first()
    expect(await pocket.evaluate(el => getComputedStyle(el).gridTemplateRows.split(' ').length)).toBe(3)
    const bottom = await pocket.evaluate(el => el.getBoundingClientRect().bottom)
    for (const id of ['do-nothing-button', 'surrender-button']) {
      expect((await page.getByTestId(id).boundingBox())!.y).toBeGreaterThanOrEqual(bottom)
    }
    await page.setViewportSize({ width: 320, height: 568 })
    await expectFullyTappable()
    await expect
      .poll(() => page.locator('.pocket').evaluate(el => el.scrollHeight - el.clientHeight))
      .toBeLessThanOrEqual(1)
    await page.setViewportSize({ width: 844, height: 390 })
    await expect(button('捕捉')).toHaveAttribute('aria-pressed', 'true')
    await expectFullyTappable()
    await button('战斗').tap()
    await expect(skill).toBeVisible()
    await expect(ball).toHaveCount(0)
    expect(await read.evaluate(fn => fn())).toMatchObject({ stock: 5, phase: 'battle', sequence: 0 })
    await button('捕捉').tap()
    await ball.tap()
    await expect(button('加入队伍')).toBeEnabled()
    for (const [width, height] of [
      [844, 390],
      [390, 844],
      [320, 568],
    ] as const) {
      await page.setViewportSize({ width, height })
      await expect
        .poll(async () => {
          const join = await button('加入队伍').boundingBox()
          const keep = await button('保留原队伍').boundingBox()
          return (
            !!join &&
            !!keep &&
            join.height >= 44 &&
            keep.height >= 44 &&
            Math.abs(join.width - keep.width) < 1 &&
            Math.abs(join.y - keep.y) < 1 &&
            join.x >= 0 &&
            keep.x >= join.x + join.width &&
            keep.x + keep.width <= width &&
            keep.y + keep.height <= height
          )
        })
        .toBe(true)
    }
    const target = await page.locator('.expedition-capture .target').boundingBox()
    expect(target!.x).toBeGreaterThanOrEqual(0)
    expect(target!.x + target!.width).toBeLessThanOrEqual(320)
    expect(target!.y + target!.height).toBeLessThanOrEqual((await button('加入队伍').boundingBox())!.y)
    expect(await read.evaluate(fn => fn())).toMatchObject({ stock: 4, phase: 'recruit', sequence: 1, caught: 1 })
    await button('加入队伍').tap()
    await expect.poll(() => read.evaluate(fn => fn())).toMatchObject({ team: ['pet_dilan', 'pet_xiuxiu'] })
    expect(errors).toEqual([])
  })
})

test('a story ally keeps its own turn and stays on the field when the player switches', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/expedition?expeditionDev=1')
  await expect.poll(() => page.evaluate(() => window.expeditionDev?.status().ready), { timeout: 45_000 }).toBe(true)
  const before = await page.evaluate(async () => {
    const dev = window.expeditionDev!
    await dev.start('lantern-fight')
    const current = await dev.jump(2)
    dev.forceEvent('lantern-watch')
    return current.campaign.run!
  })
  await page.getByRole('button', { name: /和荧光蝶并肩作战/ }).click()
  const party = page.getByRole('region', { name: '本场出战顺序' })
  await expect(party.locator('em')).toHaveText(before.team.map((_, i) => (i ? '替补' : '首发')))
  await party.getByRole('combobox').nth(1).selectOption('0')
  await party.getByRole('button', { name: '返回' }).click()
  await page.getByRole('button', { name: /和荧光蝶并肩作战/ }).click()
  await expect(party.locator('b').first()).toHaveText(before.team[0].name)
  await party.getByRole('combobox').nth(1).selectOption('0')
  await party.getByRole('button', { name: '确认出战' }).click()
  const acting = page.locator('.doubles-status.left [aria-current="true"]')
  await expect(acting).toHaveAttribute('data-fighter', before.team[1].name, { timeout: 45_000 })
  await expect(page.locator('.stage-objective.ally')).toContainText('保护荧光蝶')
  const ally = page.locator('.doubles-status.left [data-fighter="荧光蝶"]')
  await expect(ally).toContainText('友军')
  await page.getByRole('button', { name: '换宠', exact: true }).click()
  const bench = page.locator('.battle-dock__pets')
  await expect(bench.getByRole('button', { name: '荧光蝶 · 出战中', exact: true })).toBeDisabled()
  await bench.getByRole('button', { name: before.team[0].name, exact: true }).click()
  await expect(acting).toHaveAttribute('data-fighter', before.team[0].name, { timeout: 30_000 })
  await expect(ally).toContainText('友军')
  await page.getByTestId('surrender-button').click()
  await page.getByRole('button', { name: '投降', exact: true }).click()
  await expect(page.locator('.ally-loss')).toContainText('远征继续')
  const after = await page.evaluate(() => window.expeditionDev!.snapshot()!.campaign.run!)
  expect(after.phase.kind).toBe('road')
  expect(after.team).toEqual(before.team)
  expect(after.wins).toBe(before.wins)
})

test('six party members can fight alongside a fixed escort ally', async ({ page }) => {
  test.setTimeout(120_000)
  await prepareLocalBattle(page)
  await page.goto('/local-battle')
  await expect(page.getByRole('button', { name: '开始本地对战', exact: true })).toBeEnabled({ timeout: 30_000 })
  const last = await page.evaluate(
    async path => (await import(path)).stageFullEscort(),
    '/e2e/helpers/expedition-roster.ts',
  )
  await page.goto('/expedition')
  await page.getByRole('button', { name: /继续远征/ }).click({ timeout: 45_000 })
  await page.getByRole('button', { name: '换宠', exact: true }).click({ timeout: 45_000 })
  const bench = page.locator('.battle-dock__pets')
  await expect(bench.getByRole('button')).toHaveCount(7)
  await expect(bench.getByRole('button', { name: '荧光蝶 · 出战中', exact: true })).toBeDisabled()
  const reserve = bench.getByRole('button', { name: last, exact: true })
  await expect(reserve).toBeInViewport({ ratio: 0.999999 })
  await reserve.click()
  await expect(page.locator('.doubles-status.left [aria-current="true"]')).toHaveAttribute('data-fighter', last, {
    timeout: 30_000,
  })
})
