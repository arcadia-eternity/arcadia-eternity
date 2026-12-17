import { expect, test, type Page } from 'playwright/test'
import { prepareLocalBattle } from './helpers/local-battle-fixture'
import { config, groups } from '../../expedition/test/base'

async function setup(page: Page, missFirst = false) {
  test.setTimeout(90000)
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  let downloads = 0
  page.on('request', r => {
    if (r.url().endsWith('.tgz')) downloads++
  })
  const media = process.env.PLAYWRIGHT_EXPEDITION_LIVE_MEDIA
  if (media === 'image' || media === 'swf') {
    await page.addInitScript(renderer => {
      if (window === window.top) localStorage.setItem('gameSetting.battleRenderer', JSON.stringify(renderer))
    }, media)
  } else await prepareLocalBattle(page)
  await page.goto('/local-battle')
  await expect(page.getByRole('button', { name: '开始本地对战', exact: true })).toBeEnabled({ timeout: 30000 })
  const read = await openBattle(page, missFirst)
  return { read, media, errors, downloadCount: () => downloads }
}
async function openBattle(page: Page, missFirst: boolean) {
  return page.evaluateHandle(
    async pack => {
      const path = '/e2e/helpers/expedition-route.ts'
      return (await import(path)).start(pack)
    },
    { groups, config, missFirst },
  )
}
test('keeps the battlefield through capture, recruits and opens a fresh second battle in the same environment', async ({
  page,
}) => {
  const { read, media, errors, downloadCount } = await setup(page)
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
    return () => pool.status().map((session: { state: string; cleanup?: string }) => [session.state, session.cleanup])
  })
  await page.getByRole('button', { name: '本地战报', exact: true }).click()
  await expect(page.locator('.battle-scene')).toHaveCount(0)
  await expect(page.locator('iframe[title="精灵动画"]')).toHaveCount(0)
  await expect.poll(() => released.evaluate(read => read())).toEqual([['disposed', 'graceful']])
  await expect
    .poll(() => read.evaluate(fn => fn('sessions')))
    .toEqual(Array.from({ length: 2 }, () => ['disposed', 'graceful']))
  expect(errors).toEqual([])
})

test('retains a missed throw across reload and catches during combat exactly once', async ({ page }) => {
  const { read, errors } = await setup(page, true)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const skill = page.locator('[data-skill-base-id="skill_shuipao"]')
  await expect(skill).toBeEnabled()
  const before = await read.evaluate(fn => fn('turn'))
  await expect(button('道具')).toHaveCount(0)
  const tabs = page.locator('.battle-dock__tabs button')
  await expect(tabs).toHaveText(['战斗', '换宠', '捕捉'])
  await expect(tabs.locator('svg.battle-glyph')).toHaveCount(3)
  const style = () =>
    tabs.evaluateAll(nodes =>
      nodes.map(el => {
        const css = getComputedStyle(el)
        const { width, height } = el.getBoundingClientRect()
        return [width, height, css.font, css.color, css.background, css.border, css.boxShadow]
      }),
    )
  const [fight, swap, capture] = await style()
  expect(capture).toEqual(swap)
  await button('捕捉').click()
  await page.mouse.move(0, 0)
  await expect(button('捕捉')).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(async () => (await style())[2]).toEqual(fight)
  const ball = button('普通精灵胶囊 × 5')
  await expect(ball.locator('img.capsule-art')).toHaveJSProperty('naturalWidth', 60)
  await expect(ball.locator('img.capsule-art')).toHaveJSProperty('naturalHeight', 60)
  await expect(ball).toBeEnabled()
  await page.screenshot({ path: test.info().outputPath('tray.png') })
  await ball.hover()
  const tip = await page.getByRole('tooltip').filter({ hasText: '普通精灵胶囊' }).boundingBox()
  const toolbar = await page.locator('.battle-dock__toolbar').boundingBox()
  if (!tip || !toolbar) throw Error('Missing capture controls')
  expect(tip.y + tip.height).toBeLessThan(toolbar.y)
  await page.screenshot({ path: test.info().outputPath('throw.png') })
  await ball.click()
  await expect.poll(() => read.evaluate(fn => fn('saving'))).toBe(true)
  await expect(skill).toBeDisabled()
  expect(await read.evaluate(fn => fn('turn'))).toMatchObject({ sequence: 0, snapshot: false })
  await read.evaluate(fn => fn('persist'))
  await expect(skill).toBeEnabled()
  await expect
    .poll(() => read.evaluate(fn => fn('turn')))
    .toMatchObject({ sequence: 1, snapshot: true, turn: before.turn + 1 })
  const turn = await read.evaluate(fn => fn('turn'))
  expect(turn.hp).toBeLessThan(before.hp)
  await page.goto('/local-battle')
  await expect(button('开始本地对战')).toBeEnabled({ timeout: 30000 })
  const resumed = await openBattle(page, true)
  await expect(skill).toBeEnabled()
  expect(await resumed.evaluate(fn => fn('turn'))).toEqual(turn)
  await button('捕捉').click()
  await expect(button('普通精灵胶囊 × 4')).toBeEnabled()
  await button('无敌精灵胶囊 × 1').click()
  await expect(button('加入队伍')).toBeEnabled()
  await expect(button('放弃捕捉')).toHaveCount(0)
  expect(await resumed.evaluate(fn => fn())).toMatchObject({
    phase: 'recruit',
    sequence: 2,
    stock: 4,
    wins: 1,
    caught: 1,
  })
  expect(errors).toEqual([])
})

test.describe('touch commands', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('keeps the capsule tray across rotation and returns to skills without spending', async ({ page }) => {
    const { read, errors } = await setup(page)
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    await button('继续游戏').tap()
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
    expect(await read.evaluate(fn => fn())).toMatchObject({ stock: 4, phase: 'recruit', sequence: 1, caught: 1 })
    expect(errors).toEqual([])
  })
})
