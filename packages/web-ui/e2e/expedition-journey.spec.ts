import { expect, test, type Page } from 'playwright/test'
import type { Run } from '@arcadia-eternity/expedition'
import { prepareLocalBattle } from './helpers/local-battle-fixture'

async function watchRoadBackground(page: Page) {
  const voyage = page.locator('main.voyage')
  await expect(voyage).toHaveCSS('background-image', /url\(/)
  const transition = await voyage.evaluateHandle(element => {
    const road = getComputedStyle(element).backgroundImage
    const changes: string[] = []
    const observer = new MutationObserver(() => {
      const background = getComputedStyle(element).backgroundImage
      if (background !== road) changes.push(background)
    })
    observer.observe(element, { attributes: true, attributeFilter: ['style'] })
    return () => {
      observer.disconnect()
      return changes
    }
  })
  return async () => {
    expect(await transition.evaluate(finish => finish())).toEqual([])
  }
}

test('standard departure renders the battlefield and skill controls', async ({ page }) => {
  test.setTimeout(90_000)
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  const media = process.env.PLAYWRIGHT_EXPEDITION_LIVE_MEDIA
  if (media === 'swf' || media === 'image') {
    await page.addInitScript(renderer => {
      localStorage.setItem('gameSetting.battleRenderer', JSON.stringify(renderer))
    }, media)
  } else await prepareLocalBattle(page)

  // Exercise the WebView fallback before any application module is evaluated.
  await page.addInitScript(() => {
    Reflect.deleteProperty(AbortSignal, 'any')
    Reflect.deleteProperty(AbortSignal, 'timeout')
    Reflect.deleteProperty(AbortSignal.prototype, 'throwIfAborted')
  })
  await page.goto('/expedition')
  await page.getByRole('button', { name: '组建队伍', exact: true }).click({ timeout: 45_000 })
  await page.getByRole('button', { name: '选择三主宠', exact: true }).click()
  await page.getByRole('button', { name: '出发', exact: true }).click()
  const next = page.getByRole('button', { name: '下一战', exact: true })
  await expect(next).toBeEnabled()
  await expect(page.locator('.battle-scene')).toHaveCount(0)
  const choice = page.locator('.path-choice')
  await expect(choice.locator('.path-opponent, .path-details b')).toHaveCount(0)
  await expect(choice).not.toContainText('Lv.')
  const scene = choice.locator('img.path-scene')
  await expect(scene).toHaveAttribute('src', /^blob:/)
  await expect.poll(() => scene.evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  const checkBackground = await watchRoadBackground(page)
  await next.click()
  await expect(page.locator('.battle-scene')).toBeVisible()
  const skill = page.locator('[data-skill-base-id="skill_paida"]')
  await expect(skill).toBeEnabled({ timeout: 45_000 })
  await checkBackground()
  const progress = page.getByRole('progressbar', { name: '远征战次' })
  await expect(progress).toHaveJSProperty('value', 1)
  await expect(progress).toHaveJSProperty('max', 60)
  const navigation = page.locator('.site-navigation')
  await expect(navigation).toBeHidden({ timeout: 1000 })
  if (media === 'swf') {
    await expect(page.locator('.battle-scene ruffle-player')).toHaveCount(2, { timeout: 60_000 })
    await expect(page.locator('.battle-scene [data-testid="pet-static-fallback"]')).toHaveCount(0)
  } else {
    await expect(page.getByAltText('精灵静态形象', { exact: true })).toHaveCount(2)
  }
  await page.goto('/')
  await expect(navigation).toBeVisible()
  expect(errors).toEqual([])
})

test('recovers a silent expedition worker from the saved battle only after confirmation', async ({ page }) => {
  test.setTimeout(150_000)
  await prepareLocalBattle(page)
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto('/expedition')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('组建队伍').click({ timeout: 45_000 })
  await button('选择三主宠').click()
  await button('出发').click()
  await button('下一战').click()
  const skill = page.locator('[data-skill-base-id="skill_paida"]')
  await expect(skill).toBeEnabled({ timeout: 45_000 })
  const workerPath = /\/(src\/features\/expedition\/worker\.ts|assets\/expedition-[^/]+\.js)$/
  const expeditionWorker = () => page.workers().find(worker => workerPath.test(new URL(worker.url()).pathname))
  const worker = expeditionWorker()
  if (!worker) throw Error('Missing expedition Worker')
  const closed = worker.waitForEvent('close')
  await worker.evaluate(() => {
    setTimeout(() => self.close(), 30)
  })
  await closed
  await skill.click()
  await expect(button('重新读取')).toBeVisible({ timeout: 30_000 })
  await button('重新读取').click()
  await expect(page.getByText('返回营地后，本场战斗需要重打。')).toBeVisible()
  await button('确认重新读取').click()
  await page.getByRole('button', { name: /继续远征.*0 \/ 60/ }).click({ timeout: 45_000 })
  await expect(skill).toBeEnabled({ timeout: 45_000 })
  expect(expeditionWorker()).toBeDefined()
  expect(expeditionWorker()).not.toBe(worker)
  await expect(page.getByRole('progressbar', { name: '远征战次' })).toHaveJSProperty('value', 1)
  await expect(button('重新读取')).toHaveCount(0)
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
  await button('远征图鉴').click({ timeout: 45000 })
  await expect(page.locator('.book-count')).toContainText('通关 2 /')
  const collection = page.getByRole('combobox', { name: '收集状态' })
  await collection.selectOption('earned')
  await expect(page.locator('.book-grid .clear-ribbon')).toHaveCount(2)
  await collection.selectOption('unearned')
  await expect(page.locator('.book-grid button')).toHaveCount(total - 2)
  await button('关闭图鉴').click()
  await button('组建队伍').click({ timeout: 45000 })
  const script = page.locator('.formation .story')
  await expect(script).toHaveText('随机剧本')
  await script.click()
  const picker = page.getByRole('dialog', { name: '选择终章首领' })
  for (const id of [1000, 496, 503]) {
    await expect(picker.locator(`.pet-icon[aria-label="Pet icon ${id}"]`)).toBeVisible()
  }
  await picker.getByRole('button', { name: /星神降临/ }).click()
  await picker.getByRole('button', { name: '确认选择' }).click()
  await button('选择三主宠').click()
  const nature = page.getByRole('combobox', { name: '性格' })
  await expect(nature).toContainText('特攻↑ 物攻↓')
  const move = button('淹没')
  const equipped = await move.getAttribute('aria-pressed')
  await move.hover()
  const detail = page.locator('.move-detail')
  await expect(detail).toContainText('怒耗')
  await button('淹没详情').click()
  await detail.getByText('溺水').hover()
  await expect(page.getByRole('tooltip')).toContainText('最大体力')
  await expect(move).toHaveAttribute('aria-pressed', equipped!)
  await button('淹没详情').click()
  await expect(detail).toHaveCount(0)
  const roster = page.getByRole('group', { name: '已收集精灵' })
  const entries = roster.getByRole('button')
  await expect(entries).toHaveCount(total)
  await expect(page.locator('.details .name').getByRole('img', { name: '雄性' })).toBeVisible()
  await expect(page.locator('.details .name')).toContainText('出发通关 2 次')
  const dilan = roster.locator('[data-family="dilan"]')
  await expect(dilan.locator('.joined')).toBeVisible()
  await expect(dilan.locator('.clear-ribbon')).toBeVisible()
  await expect(roster.locator('.clear-ribbon')).toHaveCount(2)
  await button('未获章').click()
  await expect(entries).toHaveCount(total - 2)
  await expect(dilan).toHaveCount(0)
  await button('未获章').click()
  await expect(dilan.locator('.joined')).toBeVisible()
  await button('已捕捉').click()
  await expect(roster.locator('[data-family="xiuxiu"]')).toHaveCount(0)
  await expect(roster.locator('[data-family="xiaoxiaokui"]')).toHaveCount(1)
  await button('已捕捉').click()
  const icons = roster.locator('.pet-icon')
  await expect(icons.first()).toBeVisible()
  expect(await icons.count()).toBeLessThan(total)
  await entries.last().click()
  await expect(entries.last()).toHaveAttribute('aria-pressed', 'true')
  await expect(button('出发')).toBeInViewport()
  await page.setViewportSize({ width: 390, height: 844 })
  await roster.locator('[data-family="dilan"]').click()
  const touch = await page.context().newCDPSession(page)
  const tap = async (target: ReturnType<typeof button>) => {
    await target.scrollIntoViewIfNeeded()
    const box = (await target.boundingBox())!
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }],
    })
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
  await tap(button('淹没详情'))
  await expect(detail).toBeInViewport()
  await tap(detail.getByText('溺水'))
  await expect(page.getByRole('tooltip')).toContainText('最大体力')
  await expect(move).toHaveAttribute('aria-pressed', equipped!)
  await touch.detach()
  const search = page.getByRole('searchbox', { name: '搜索精灵' })
  await search.fill('迪兰特')
  await expect(entries).toHaveCount(1)
  await expect(entries.first()).toHaveAttribute('data-family', 'dilan')
  await search.fill('小小葵')
  await entries.first().click()
  const gender = page.getByRole('combobox', { name: '性别' })
  await expect(gender).toHaveValue('Male')
  await gender.selectOption('Female')
  const swap = page.getByRole('combobox', { name: '替换队员' })
  await swap.selectOption('xiuxiu')
  await page.getByRole('combobox', { name: '调整队伍顺序' }).selectOption('0')
  await expect(button('首发 小小葵')).toBeInViewport()
  await expect(button('出发')).toBeEnabled()
  await expect(button('出发')).toBeInViewport()
  await page.getByRole('combobox', { name: '费用' }).selectOption('available')
  await button('重置筛选').click()
  await expect(entries).toHaveCount(total)
  await expect(script).toBeInViewport()
  await expect(script).toContainText('观星者')
  await expect(page.locator('.formation')).toHaveJSProperty('clientWidth', 390)
  await expect(button('首发 小小葵').getByAltText('雌性')).toBeVisible()
  await button('出发').click()
  await button('整备队伍').click()
  const prep = page.getByRole('dialog', { name: '整备队伍' })
  await expect(prep.locator('.member-header .name').getByRole('img', { name: '雌性' })).toBeVisible()
  await expect(
    prep.getByRole('group', { name: '当前队伍' }).getByRole('button').first().getByAltText('雌性'),
  ).toBeVisible()
  expect(errors).toEqual([])
})

test('scanner reveals the finale opponent before battle', async ({ page }) => {
  test.setTimeout(90_000)
  if (!process.env.PLAYWRIGHT_EXPEDITION_LIVE_MEDIA) await prepareLocalBattle(page)
  await page.goto('/local-battle')
  await expect(page.getByRole('button', { name: '开始本地对战', exact: true })).toBeEnabled({ timeout: 30_000 })
  await page.evaluate(async () => {
    const path = '/e2e/helpers/expedition-roster.ts'
    await (await import(path)).stageFinale(true)
  })
  await page.goto('/expedition')
  await page.getByRole('button', { name: /继续远征.*59 \/ 60/ }).click({ timeout: 45_000 })
  await expect(page.locator('.path-choice .path-opponent')).toBeVisible()
  await expect(page.locator('.path-details')).toContainText('Lv.105')
  await expect(page.locator('.itinerary .warning')).toContainText('约瑟')
})

test('star invitation is an optional route beside the original wild battle', async ({ page }) => {
  test.setTimeout(90_000)
  await prepareLocalBattle(page)
  await page.goto('/local-battle')
  await expect(page.getByRole('button', { name: '开始本地对战', exact: true })).toBeEnabled({ timeout: 30_000 })
  await page.evaluate(async () => {
    const path = '/e2e/helpers/expedition-roster.ts'
    await (await import(path)).stageFinale(false, 'stargazer', 44)
  })
  await page.goto('/expedition')
  await page.getByRole('button', { name: /继续远征/ }).click({ timeout: 45_000 })
  const routes = page.getByRole('group', { name: '选择路线' })
  const next = page.getByRole('button', { name: '下一战', exact: true })
  await expect(routes.getByRole('button')).toHaveCount(2)
  await expect(page.getByTestId('expedition-event-dialogue')).toHaveCount(0)
  await expect(next).toBeDisabled()
  const invitation = routes.getByRole('button', { name: /邀战 · 星之/ })
  const species = (await invitation.locator('b').innerText()).split(' · ')[1]
  await invitation.click()
  const preview = page.locator('.path-choice')
  await expect(preview).toContainText('星海陨影')
  await expect(preview.locator('.path-details b')).toHaveText(/^「.+」$/)
  await routes.getByRole('button', { name: /野战 ·/ }).click()
  await expect(preview).not.toContainText('星海陨影')
  await expect(preview.locator('.path-opponent')).toHaveCount(0)
  await invitation.click()
  await next.click()
  await expect(page.locator('[data-skill-base-id]:enabled').first()).toBeVisible({ timeout: 45_000 })
  await expect(page.locator('.battle-status__name').last()).toHaveText(species)
})

for (const wins of [58, 59])
  test('star formation reveals the four stops before battle ' + (wins + 1), async ({ page }) => {
    test.setTimeout(90000)
    await prepareLocalBattle(page)
    await page.goto('/local-battle')
    await expect(page.getByRole('button', { name: '开始本地对战', exact: true })).toBeEnabled({ timeout: 30000 })
    await page.evaluate(async n => {
      const path = '/e2e/helpers/expedition-roster.ts'
      await (await import(path)).stageFinale(false, 'stargazer', n)
    }, wins)
    await page.goto('/expedition')
    await page.getByRole('button', { name: /继续远征/ }).click({ timeout: 45000 })
    await expect(page.locator('.finale small')).toHaveCount(4)
    await expect(page.locator('.finale')).toContainText('观星者')
    await expect(page.locator('.itinerary .vignette')).toContainText(wins === 58 ? '六道引力波' : '为何阻拦吾')
    await page.getByRole('button', { name: '下一战', exact: true }).click()
    await expect(page.locator('[data-skill-base-id]:enabled').first()).toBeVisible({ timeout: 45000 })
    await expect(page.getByRole('progressbar', { name: '远征战次' })).toHaveAttribute('value', String(wins + 1))
  })

for (const story of ['joseph', 'satan'] as const)
  test('renders the finale without revealing the next move ' + story, async ({ page }) => {
    test.setTimeout(90_000)
    if (!process.env.PLAYWRIGHT_EXPEDITION_LIVE_MEDIA) await prepareLocalBattle(page)
    await page.goto('/local-battle')
    await expect(page.getByRole('button', { name: '开始本地对战', exact: true })).toBeEnabled({ timeout: 30_000 })
    await page.evaluate(async story => {
      const path = '/e2e/helpers/expedition-roster.ts'
      await (await import(path)).stageFinale(false, story)
    }, story)
    await page.getByRole('button', { name: '远征', exact: true }).click()
    await page.getByRole('button', { name: /继续远征.*59 \/ 60/ }).click({ timeout: 45_000 })
    await expect(page.locator('.itinerary .warning, .finale small, .path-opponent')).toHaveCount(0)
    const finale = page.locator('.itinerary .vignette')
    await expect(finale).toContainText(story === 'joseph' ? '星阵在树冠展开' : '大门轰然合拢')
    await expect(finale).not.toContainText('约瑟')
    await expect(finale.locator('img.setting')).toHaveJSProperty('naturalWidth', 864)
    await page.getByRole('button', { name: '下一战', exact: true }).click()
    await expect(page.locator('[data-skill-base-id]:enabled').first()).toBeVisible({ timeout: 45_000 })
    await expect(page.locator('.boss-signal')).toHaveCount(0)
    await expect(page.getByText(/预告 ·/)).toHaveCount(0)
    await expect(page.locator('.battle-stage__backdrop')).not.toHaveCSS('background-image', 'none')
  })

test('visits the merchant as a road event after supplies', async ({ page }) => {
  test.setTimeout(90_000)
  await prepareLocalBattle(page)
  await page.goto('/local-battle')
  await expect(page.getByRole('button', { name: '开始本地对战', exact: true })).toBeEnabled({ timeout: 30_000 })
  await page.evaluate(async () => {
    const path = '/e2e/helpers/expedition-roster.ts'
    await (await import(path)).stageOrdinaryReward({ merchant: true })
  })
  await page.goto('/expedition')
  await page.getByRole('button', { name: /继续远征/ }).click({ timeout: 45_000 })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await expect(page.locator('.market').getByRole('heading', { name: '战后补给' })).toBeVisible()
  await expect(page.locator('.market').getByRole('button', { name: /专柜|逛.*柜/ })).toHaveCount(0)
  await expect(page.getByRole('dialog', { name: '巡回商人' })).toHaveCount(0)
  await button('结束补给').click()
  const dialogue = page.getByRole('dialog', { name: '巡回商人' })
  await expect(dialogue).toBeVisible()
  const portrait = dialogue.locator('img.speaker')
  await expect(portrait).toBeVisible()
  await expect.poll(() => portrait.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
  const counter = dialogue.getByRole('button', { name: /逛.*柜/ }).first()
  const icon = counter.locator('.item-art img')
  await expect(icon).toBeVisible()
  await expect.poll(() => icon.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
  await counter.click()
  const market = page.locator('.market')
  await expect(market.getByRole('heading', { name: '巡回商人' })).toBeVisible()
  await expect(market.locator('[data-source="shop"]').first()).toBeVisible()
  await expect(market.locator('[data-source="free"], [data-source="supply"]')).toHaveCount(0)
  await button('离开商人').click()
  await expect(button('拜访巡回商人')).toHaveCount(0)
  await expect(button('下一战')).toBeVisible()
})

test('battle rewards, shop and team preparation share the next encounter screen', async ({ page }) => {
  test.setTimeout(90_000)
  await prepareLocalBattle(page)
  await page.goto('/local-battle')
  await expect(page.getByRole('button', { name: '开始本地对战', exact: true })).toBeEnabled({ timeout: 30_000 })
  const wins = await page.evaluate(async () => {
    const path = '/e2e/helpers/expedition-roster.ts'
    return (await import(path)).stageOrdinaryReward({ rageReward: true }) as Promise<number>
  })
  await page.goto('/expedition')
  await page.getByRole('button', { name: /继续远征/ }).click({ timeout: 45_000 })
  const screen = page.locator('.voyage > .exp-interlude')
  await expect(screen.getByRole('heading', { name: '战后补给' })).toBeVisible()
  await expect(screen.getByRole('heading', { name: '第 ' + (wins + 1) + ' 战 / 60' })).toBeVisible()
  await expect(screen.locator('article.path-choice')).toBeVisible()
  await expect(screen).not.toContainText('连战')
  const bounds = await screen.boundingBox()
  const viewport = await page.locator('.voyage').boundingBox()
  expect(bounds).toEqual(viewport)
  expect(bounds?.y).toBe(0)

  const market = screen.locator('.market')
  const activePotion = screen.locator('.road-tools .modifier').filter({ hasText: '高级怒气药剂' })
  await expect(activePotion).toContainText('剩余 1 场')
  await expect(activePotion).toContainText('开场怒气 +30')
  const ragePotion = market.locator('.reward-card[data-source="free"]').filter({ hasText: '高级怒气药剂' })
  const tooltip = page.getByRole('tooltip').filter({ hasText: '再次获得时刷新至 3 场' })
  const horizontalOverflow = (element: Element) => element.scrollWidth - element.clientWidth
  const expectMarketFits = async () => {
    expect(await market.evaluate(horizontalOverflow)).toBeLessThanOrEqual(1)
    expect(await market.locator('.spoils').evaluate(horizontalOverflow)).toBeLessThanOrEqual(1)
  }
  await expectMarketFits()
  await expect(ragePotion).not.toContainText('再次获得时刷新至 3 场')
  await ragePotion.hover()
  await expect(tooltip).toBeVisible()
  await market.getByRole('heading').hover()
  await expect(tooltip).toBeHidden()

  await page.setViewportSize({ width: 390, height: 844 })
  await expect(screen).toHaveJSProperty('clientWidth', 390)
  await expect(screen).toHaveJSProperty('scrollWidth', 390)

  await expect(screen.getByRole('heading', { name: '战后补给' })).toBeAttached()
  const itemIcon = ragePotion.locator('.item-icon img')
  await expectMarketFits()
  // Resizing can put the card under the desktop pointer. Only a long touch
  // should open the tooltip in the mobile part of the test.
  await page.mouse.move(0, 0)
  await ragePotion.scrollIntoViewIfNeeded()
  await expect(tooltip).toBeHidden()
  const point = (await ragePotion.boundingBox())!
  const touch = await page.context().newCDPSession(page)
  const coins = await market.locator('header strong').innerText()
  await touch.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: point.x + point.width / 2, y: point.y + point.height / 2 }],
  })
  await expect(tooltip).toBeVisible()
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(market.locator('header strong')).toHaveText(coins)
  await expect(ragePotion).toBeVisible()
  await expect(ragePotion.getByRole('button')).toBeEnabled()
  await expect(activePotion).toContainText('剩余 1 场')
  await touch.detach()
  await expect(itemIcon).toHaveJSProperty('complete', true)
  await expect(itemIcon).not.toHaveJSProperty('naturalWidth', 0)
  expect(
    await itemIcon.evaluate((image: HTMLImageElement) => {
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(image, 0, 0)
      return ctx.getImageData(0, 0, 1, 1).data[3]
    }),
  ).toBe(0)
  await ragePotion.getByRole('button').click()
  await expect(activePotion).toContainText('剩余 3 场')
  await expect(activePotion).toContainText('开场怒气 +30')
  await expect(market.locator('header strong')).toHaveText(coins)
  await expect(ragePotion.getByRole('button')).toBeDisabled()
  await expectMarketFits()
  const preview = screen.locator('article.path-choice')
  await expect(preview).toHaveAttribute('data-scene', /wreck-passage|water-battle/)
  await expect(preview.locator('.path-scene')).toHaveAttribute('src', /^blob:/)
  await expect(preview.locator('.path-scene')).not.toHaveJSProperty('naturalWidth', 0)
  await screen.getByRole('button', { name: '整备队伍', exact: true }).click()
  const preparation = screen.getByRole('dialog', { name: '整备队伍' })
  const team = preparation.getByRole('group', { name: '当前队伍' })
  const partyPortraits = team.locator('button .party-avatar')
  await expect(partyPortraits).toHaveCount(await team.getByRole('button').count())
  for (const portrait of await partyPortraits.all()) {
    await expect(portrait).toHaveCSS('width', '35px')
    await expect(portrait).toHaveCSS('height', '35px')
    await expect(portrait).toHaveCSS('background-image', /url\(".+?"\)/)
  }
  await team.getByRole('button').nth(1).click()
  const memberPortrait = preparation.locator('.member-header .portrait')
  await expect(memberPortrait).toHaveCSS('background-size', 'contain')
  await expect(memberPortrait).toHaveCSS('background-position', '50% 50%')
  await expect(memberPortrait).toHaveCSS('background-image', /url\(".+?"\)/)
  await preparation.getByRole('combobox', { name: '调整队伍顺序' }).selectOption('0')
  await expect(team.getByRole('button').first()).toContainText('首发')
  const equipped = preparation.locator('.equipped-move').filter({ hasText: '怒耗' }).first()
  await expect(equipped).toContainText('命中')
  await expect(equipped).toContainText('先制')
  await expect(preparation.getByRole('button', { name: /换技能|替换|卸下/ })).toHaveCount(0)
  await preparation.getByRole('button', { name: '返回' }).click()
  await expect(preparation).toHaveCount(0)
  await expect(activePotion).toContainText('剩余 3 场')
  await expect(screen.getByRole('heading', { name: '战后补给' })).toBeVisible()
  await expect(screen.getByRole('button', { name: '跳过奖励', exact: true })).toHaveCount(0)
  await expect(market).toBeVisible()
  await expect(screen.locator('.next-battle .path-choice')).toBeVisible()
  await expect(page.locator('.battle-scene')).toHaveCount(0)
  await page.evaluate(() => {
    const voyage = document.querySelector('.voyage')!
    const selector = '[data-testid="battle-loading-overlay"]'
    const observer = new MutationObserver(records => {
      for (const { addedNodes } of records) {
        for (const node of addedNodes) {
          if (node instanceof Element && (node.matches(selector) || node.querySelector(selector))) {
            voyage.setAttribute('data-saw-battle-loading', '')
            observer.disconnect()
            return
          }
        }
      }
    })
    observer.observe(voyage, { childList: true, subtree: true })
  })
  await screen.getByRole('button', { name: '下一战', exact: true }).click()
  await expect(screen).toHaveCount(0)
  await expect(page.locator('.battle-scene')).toBeVisible({ timeout: 45_000 })
  await expect(page.getByTestId('battle-actions-ready')).toHaveAttribute('data-ready', 'true')
  await expect(page.locator('.voyage[data-saw-battle-loading]')).toHaveCount(0)
  const entered = await page.evaluate(async () => {
    const path = '/e2e/helpers/expedition-roster.ts'
    return (await import(path)).currentExpeditionRun() as Promise<Run>
  })
  expect(entered.phase.kind).toBe('battle')
  expect(entered.modifiers['potion.rage']).toBe(3)
})

test('shows both champions on the track before choosing a fight', async ({ page }) => {
  test.setTimeout(180_000)
  await prepareLocalBattle(page)
  await page.goto('/local-battle')
  await expect(page.getByRole('button', { name: '开始本地对战', exact: true })).toBeEnabled({ timeout: 75_000 })
  await page.evaluate(async () => {
    const path = '/e2e/helpers/expedition-roster.ts'
    await (await import(path)).stageRoadEvent(false, 'track-champions')
  })
  await page.goto('/expedition')
  await page.getByRole('button', { name: /继续远征/ }).click({ timeout: 45_000 })
  const dialogue = page.getByRole('dialog', { name: '三八双雄战' })
  const images = dialogue.locator('.portraits .partner-art img')
  await expect(images).toHaveCount(2)
  await expect
    .poll(() => images.evaluateAll(imgs => imgs.every(img => (img as HTMLImageElement).naturalWidth > 0)))
    .toBe(true)
  // The offline CDN fixture uses the same square logo for every species.
  // Exercise the real portrait aspect ratios after verifying both assets loaded.
  await images.evaluateAll(async imgs => {
    const sizes = [
      [762, 925],
      [1371, 850],
    ]
    await Promise.all(
      imgs.map(async (node, i) => {
        const img = node as HTMLImageElement
        const canvas = document.createElement('canvas')
        canvas.width = sizes[i][0]
        canvas.height = sizes[i][1]
        img.src = canvas.toDataURL()
        await img.decode()
      }),
    )
  })
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 720 })
    const [bird, hammer] = await images.evaluateAll(imgs =>
      imgs.map(node => {
        const img = node as HTMLImageElement
        const rect = img.getBoundingClientRect()
        return {
          ...rect.toJSON(),
          drawnHeight: Math.min(rect.height, (rect.width * img.naturalHeight) / img.naturalWidth),
          scale: getComputedStyle(img.parentElement!).scale,
        }
      }),
    )
    expect(bird.scale).toBe('1')
    expect(hammer.scale).toBe('-1 1')
    expect(Math.abs(bird.drawnHeight - hammer.drawnHeight)).toBeLessThan(1)
    expect(bird.width).toBeGreaterThan(100)
    expect(hammer.height).toBeGreaterThan(100)
    expect(bird.right).toBeLessThanOrEqual(hammer.left)
    expect(hammer.bottom).toBeLessThanOrEqual((await dialogue.locator('.dialogue-copy').boundingBox())!.y)
  }
})

test('keeps both seahorse portraits above the choices on desktop and mobile', async ({ page }) => {
  test.setTimeout(90_000)
  await prepareLocalBattle(page)
  await page.goto('/local-battle')
  await expect(page.getByRole('button', { name: '开始本地对战', exact: true })).toBeEnabled({ timeout: 30_000 })
  await page.evaluate(async () => {
    const path = '/e2e/helpers/expedition-roster.ts'
    await (await import(path)).stageRoadEvent(false, 'seahorse')
  })
  await page.goto('/expedition')
  await page.getByRole('button', { name: /继续远征/ }).click({ timeout: 45_000 })
  const dialogue = page.getByTestId('expedition-event-dialogue')
  const portraits = dialogue.locator('.portraits img')
  await expect(portraits).toHaveCount(2)
  for (const size of [
    { width: 1280, height: 720 },
    { width: 390, height: 720 },
  ]) {
    await page.setViewportSize(size)
    await expect
      .poll(() => portraits.evaluateAll(images => images.every(img => (img as HTMLImageElement).naturalWidth > 0)))
      .toBe(true)
    const [left, right] = await portraits.evaluateAll(images => images.map(img => img.getBoundingClientRect().toJSON()))
    expect(left.width).toBeGreaterThan(100)
    expect(left.height).toBeGreaterThan(100)
    expect(left.right).toBeLessThanOrEqual(right.left)
    expect(right.bottom).toBeLessThanOrEqual((await dialogue.locator('.dialogue-copy').boundingBox())!.y)
  }
  const initial = await portraits.last().getAttribute('src')
  await dialogue.getByRole('button', { name: /听听芦苇丛/ }).click()
  await expect(dialogue).toContainText('多罗按住帽子')
  await expect(portraits).toHaveCount(2)
  await expect(portraits.last()).toHaveAttribute('src', /^blob:/)
  await expect(portraits.last()).not.toHaveAttribute('src', initial!)
})

test('road events open automatically with immediately available options', async ({ page }) => {
  test.setTimeout(90_000)
  await prepareLocalBattle(page)
  await page.setViewportSize({ width: 390, height: 720 })
  await page.goto('/local-battle')
  await expect(page.getByRole('button', { name: '开始本地对战', exact: true })).toBeEnabled({ timeout: 30_000 })
  const title = await page.evaluate(async () => {
    const path = '/e2e/helpers/expedition-roster.ts'
    return (await import(path)).stageMultiLineEvent() as Promise<string>
  })
  await page.goto('/expedition')
  await page.getByRole('button', { name: /继续远征/ }).click({ timeout: 45_000 })
  const dialogue = page.getByTestId('expedition-event-dialogue')
  await expect(page.locator('.path-choice')).toHaveCount(0)
  await expect(dialogue).toContainText(title)
  const fullscreen = page.getByRole('dialog', { name: title })
  await expect(fullscreen.getByTestId('expedition-event-dialogue')).toBeVisible()
  expect(await fullscreen.boundingBox()).toEqual({ x: 0, y: 0, width: 390, height: 720 })
  await expect(dialogue.locator('.exp-options')).toBeVisible()
  await dialogue.getByRole('button', { name: /翻过图纸/ }).click()
  await expect(dialogue).toContainText('小脚印')
  await expect(dialogue.getByRole('button', { name: /抄下足迹/ })).toBeEnabled()
  await expect(dialogue.getByRole('button', { name: /答应带阿宝/ })).toBeEnabled()
  await expect(dialogue.locator('.exp-options')).toBeVisible()
})

test('a combat event enters battle as soon as its option is selected', async ({ page }) => {
  test.setTimeout(90_000)
  await prepareLocalBattle(page)
  await page.goto('/local-battle')
  await expect(page.getByRole('button', { name: '开始本地对战', exact: true })).toBeEnabled({ timeout: 30_000 })
  const label = await page.evaluate(async () => {
    const path = '/e2e/helpers/expedition-roster.ts'
    return (await import(path)).stageCombatEvent() as Promise<string>
  })
  await page.goto('/expedition')
  await page.getByRole('button', { name: /继续远征/ }).click({ timeout: 45_000 })
  const dialogue = page.getByTestId('expedition-event-dialogue')
  const decision = dialogue.getByRole('button', { name: label })
  const checkBackground = await watchRoadBackground(page)
  await decision.click()
  await expect(page.locator('.battle-scene')).toBeVisible({ timeout: 45_000 })
  await checkBackground()
})

test('choosing a route updates the bottom encounter card and waits for Next Battle', async ({ page }) => {
  test.setTimeout(90_000)
  await prepareLocalBattle(page)
  await page.goto('/local-battle')
  await expect(page.getByRole('button', { name: '开始本地对战', exact: true })).toBeEnabled({ timeout: 30_000 })
  await page.evaluate(async () => {
    const path = '/e2e/helpers/expedition-roster.ts'
    await (await import(path)).stageRouteChoice()
  })
  await page.goto('/expedition')
  await page.getByRole('button', { name: /继续远征/ }).click({ timeout: 45_000 })
  const routes = page.getByRole('group', { name: '选择路线' })
  const next = page.getByRole('region', { name: '下一战' })
  const start = next.getByRole('button', { name: '下一战', exact: true })
  await expect(start).toBeDisabled()
  await expect(routes.locator('small')).toHaveCount(0)
  const selected = routes.getByRole('button').first()
  const location = await selected.locator('b').innerText()
  await selected.click()
  await expect(selected).toHaveAttribute('aria-pressed', 'true')
  await expect(next.locator('.path-choice')).toContainText(location)
  await expect(start).toBeEnabled()
  await expect(page.locator('.battle-scene')).toHaveCount(0)
  const checkBackground = await watchRoadBackground(page)
  await start.click()
  await expect(page.locator('.battle-scene')).toBeVisible({ timeout: 45_000 })
  await checkBackground()
})

test('claiming a reward keeps the supply and itinerary columns on the settlement screen', async ({ page }) => {
  test.setTimeout(90_000)
  await prepareLocalBattle(page)
  await page.goto('/local-battle')
  await expect(page.getByRole('button', { name: '开始本地对战', exact: true })).toBeEnabled({ timeout: 30_000 })
  await page.evaluate(async () => {
    const path = '/e2e/helpers/expedition-roster.ts'
    await (await import(path)).stageOrdinaryReward()
  })
  await page.goto('/expedition')
  await page.getByRole('button', { name: /继续远征/ }).click({ timeout: 45_000 })
  const screen = page.locator('.exp-interlude')
  const itinerary = screen.locator('.itinerary')
  const before = await itinerary.boundingBox()
  await screen.locator('.reward-card[data-source="free"] button:enabled').first().click()
  const targets = screen.locator('.grid-targets button:enabled')
  if (await targets.first().isVisible()) await targets.first().click()
  await expect(screen.locator('.market')).toBeVisible()
  await expect(screen.locator('.reward-card[data-source="free"]').filter({ hasText: '已领取' })).toHaveCount(1)
  await expect(screen.locator('.reward-card[data-source="free"] button:enabled')).toHaveCount(0)
  await expect(screen.locator('.reward-card[data-source="supply"]').first()).toBeVisible()
  await expect(screen.getByRole('button', { name: '下一战', exact: true })).toBeEnabled()
  expect(await itinerary.boundingBox()).toEqual(before)
  await expect(page.locator('.battle-scene')).toHaveCount(0)
})

test('the camp mushroom opens the recall editor and returns to the route', async ({ page }) => {
  test.setTimeout(90_000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await prepareLocalBattle(page)
  await page.setViewportSize({ width: 390, height: 720 })
  await page.goto('/local-battle')
  await expect(page.getByRole('button', { name: '开始本地对战', exact: true })).toBeEnabled({ timeout: 30_000 })
  await page.evaluate(async () => {
    const path = '/e2e/helpers/expedition-roster.ts'
    await (await import(path)).stageCamp()
  })
  await page.goto('/expedition')
  await page.getByRole('button', { name: /继续远征/ }).click({ timeout: 45_000 })
  const camp = page.getByRole('dialog', { name: '篝火营地' })
  await camp
    .getByRole('button', { name: /使用回忆蘑菇/ })
    .first()
    .click()
  const editor = page.getByRole('dialog', { name: '迪兰 · 回忆招式（1 次）', exact: true })
  await expect(editor).toBeVisible()
  await editor.getByRole('button', { name: /返回/ }).first().click()
  await expect(camp).toBeVisible()
  await camp
    .getByRole('button', { name: /使用回忆蘑菇/ })
    .first()
    .click()
  await expect(editor).toBeVisible()
  await editor.locator('.candidates button').first().click()
  await editor.locator('.slots button:enabled').first().click()
  await editor.getByRole('button', { name: /确认回忆|用 .* 替换/ }).click()
  await expect(editor).toHaveCount(0)
  await expect(page.getByRole('button', { name: '结束回忆' })).toHaveCount(0)
  await expect(camp).toHaveCount(0)
  const routes = page.getByRole('group', { name: '选择路线' })
  await routes.getByRole('button').first().click()
  await expect(page.getByRole('button', { name: '下一战', exact: true })).toBeEnabled()
  expect(errors).toEqual([])
})

test('the bag cancels training without claiming and applies a gem to a legal slot', async ({ page }) => {
  test.setTimeout(90000)
  await prepareLocalBattle(page)
  await page.goto('/local-battle')
  await expect(page.getByRole('button', { name: '开始本地对战', exact: true })).toBeEnabled({ timeout: 30000 })
  await page.evaluate(async () => {
    const path = '/e2e/helpers/expedition-roster.ts'
    await (await import(path)).stageOrdinaryReward({ bagItems: true })
  })
  await page.goto('/expedition')
  await page.getByRole('button', { name: /继续远征/ }).click({ timeout: 45000 })
  const free = page.locator('.reward-card[data-source="free"] button')
  await free.filter({ hasText: '初级学习力果实' }).click()
  const bag = page.getByRole('dialog')
  await bag.locator('.training-stats button:enabled').first().click()
  await expect(bag.locator('.training-confirm')).toBeEnabled()
  await bag.locator('.party-strip button').nth(1).click()
  await expect(bag.locator('.training-confirm')).toBeDisabled()
  await bag.getByRole('button', { name: '返回' }).click()
  await expect(free.first()).toBeEnabled()
  await free.nth(1).click()
  await expect(bag.locator('.slot')).toHaveCount(5)
  await expect(bag.locator('.gem-preview').first()).toBeVisible()
  await bag.locator('.slots button:enabled').first().click()
  await expect(bag).toHaveCount(0)
  await expect(free.nth(1)).toContainText('已领取')
})

test('aptitude fruit previews and raises only the chosen stat', async ({ page }) => {
  test.setTimeout(90000)
  await prepareLocalBattle(page)
  await page.goto('/local-battle')
  await expect(page.getByRole('button', { name: '开始本地对战', exact: true })).toBeEnabled({ timeout: 30000 })
  await page.evaluate(async () => {
    const path = '/e2e/helpers/expedition-roster.ts'
    await (await import(path)).stageOrdinaryReward({ bagItems: true })
  })
  await page.goto('/expedition')
  await page.getByRole('button', { name: /继续远征/ }).click({ timeout: 45000 })
  const free = page.locator('.reward-card[data-source="free"] button')
  const fruit = free.filter({ hasText: '高级资质果实' })
  await fruit.click()
  const bag = page.getByRole('dialog', { name: '高级资质果实' })
  await expect(bag.locator('.training-total')).toHaveCount(0)
  await expect(bag.locator('.training-stats button:disabled')).toHaveCount(5)
  const atk = bag.locator('.training-stats button:enabled')
  await expect(atk).toHaveText('物攻23 → 31+8')
  await expect(bag.locator('.training-confirm')).toBeDisabled()
  await atk.click()
  await expect(bag.locator('.training-confirm')).toHaveText('使用 · 物攻 +8')
  await bag.locator('.training-confirm').click()
  await expect(fruit).toContainText('已领取')
  await page.getByRole('button', { name: '整备队伍', exact: true }).click()
  const stats = page.getByRole('row', { name: /资质/ }).locator('td')
  // Even the minimum high-grade gain caps 23 at 31.
  await expect(stats).toHaveText(['31', '31', '31', '31', '31', '31'])
})

test('portrait swipes from party portraits and skill notices scroll the interlude', async ({ page }) => {
  test.setTimeout(90000)
  await page.setViewportSize({ width: 390, height: 700 })
  await prepareLocalBattle(page)
  await page.goto('/local-battle')
  await expect(page.getByRole('button', { name: '开始本地对战', exact: true })).toBeEnabled({ timeout: 30000 })
  await page.evaluate(async () => {
    const path = '/e2e/helpers/expedition-roster.ts'
    await (await import(path)).stageOrdinaryReward({ withMoves: true })
  })
  await page.goto('/expedition')
  await page.getByRole('button', { name: /继续远征/ }).click({ timeout: 45000 })
  const screen = page.locator('.exp-interlude')
  const avatar = screen.locator('.itinerary-body .party-avatar').first()
  const notice = screen.locator('.notice-bubble').filter({ hasText: '学会新技能' }).first()
  await expect(notice).toBeVisible()
  const touch = await page.context().newCDPSession(page)
  for (const target of [avatar, notice]) {
    await target.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    const before = await screen.evaluate(el => el.scrollTop)
    const box = (await target.boundingBox())!
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    for (let i = 1; i <= 6; i++)
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + 15 * i }] })
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect.poll(() => screen.evaluate(el => el.scrollTop)).toBeLessThan(before - 20)
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }
  await touch.detach()
  await avatar.click()
  await expect(page.getByRole('dialog', { name: '整备队伍' })).toBeVisible()
})

test('Phoenix Cup restores the shared wreath before the final on mobile', async ({ page }) => {
  test.setTimeout(90_000)
  await prepareLocalBattle(page)
  await page.setViewportSize({ width: 390, height: 720 })
  await page.goto('/local-battle')
  await expect(page.getByRole('button', { name: '开始本地对战', exact: true })).toBeEnabled({ timeout: 30_000 })
  await page.evaluate(async () => {
    const path = '/e2e/helpers/expedition-roster.ts'
    await (await import(path)).stageRoadEvent(false, 'garden')
  })
  const dialogue = page.getByTestId('expedition-event-dialogue')
  async function resume() {
    await page.goto('/expedition')
    await page.getByRole('button', { name: /继续远征/ }).click({ timeout: 45_000 })
  }
  await resume()
  await dialogue.getByRole('button', { name: /合编花环/ }).click()
  await expect(dialogue).toContainText('站近点儿')
  await page.goto('/local-battle')
  await resume()
  await expect(dialogue).toContainText('站近点儿')
  await dialogue.getByRole('button', { name: /两队一起领奖/ }).click()
  await expect(dialogue).toContainText('凤凰杯决赛')
  await dialogue.getByRole('button', { name: /谢绝/ }).click()
  await expect(dialogue).toBeHidden()
})

async function openBurnDetailsFixture(page: Page) {
  await prepareLocalBattle(page)
  await page.goto('/local-battle')
  await expect(page.getByRole('button', { name: '开始本地对战', exact: true })).toBeEnabled({ timeout: 30000 })
  await page.evaluate(async () => {
    const path = '/e2e/helpers/expedition-roster.ts'
    await (await import(path)).stageOrdinaryReward({ burn: true })
  })
  await page.goto('/expedition')
  await page.getByRole('button', { name: /继续远征/ }).click({ timeout: 45000 })
  await page.getByRole('button', { name: '整备队伍', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '整备队伍' })
  const burn = dialog.locator('[data-description-kind]').filter({ hasText: '烧伤' }).first()
  return { dialog, burn }
}

test('preparation shows skill mark details inside the modal', async ({ page }) => {
  test.setTimeout(90000)
  const { dialog, burn } = await openBurnDetailsFixture(page)
  await burn.hover()
  const tooltip = dialog.getByRole('tooltip').filter({ hasText: '每回合失去最大体力的1/8' })
  await expect(tooltip).toBeVisible()
  await expect(tooltip).toBeInViewport({ ratio: 1 })
  await page.mouse.move(0, 0)
  await expect(tooltip).toBeHidden()

  await page.setViewportSize({ width: 390, height: 700 })
  await burn.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await burn.click({ trial: true })
  const point = await burn.evaluate(el => {
    const rect = el.getBoundingClientRect()
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
  })
  const touch = await page.context().newCDPSession(page)
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
  await expect(tooltip).toBeVisible({ timeout: 3000 })
  await expect(tooltip).toBeInViewport({ ratio: 1 })
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await touch.detach()
  await expect(tooltip).toBeHidden()
})

test.describe('touch preparation', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 375, height: 667 } })

  test('only the selected move stays highlighted after a tap', async ({ page }) => {
    test.setTimeout(150000)
    await prepareLocalBattle(page)
    await page.goto('/local-battle')
    await expect(page.getByRole('button', { name: '开始本地对战', exact: true })).toBeEnabled({ timeout: 75000 })
    await page.evaluate(async () => {
      const path = '/e2e/helpers/expedition-roster.ts'
      await (await import(path)).stageOrdinaryReward({ pendingMove: true })
    })
    await page.goto('/expedition')
    await page.getByRole('button', { name: /继续远征/ }).tap({ timeout: 45000 })
    await page.locator('.notice-bubble li button').first().tap()
    const dialog = page.getByRole('dialog', { name: /装备技能/ })
    const slot = dialog.locator('button.equipped-move:enabled').first()
    const name = slot.locator('strong').first()
    const background = await slot.evaluate(el => getComputedStyle(el).backgroundImage)
    const shadow = await slot.evaluate(el => getComputedStyle(el).boxShadow)
    await name.tap()
    await expect(slot).toHaveAttribute('aria-pressed', 'true')
    await expect(slot).not.toHaveCSS('background-image', background)
    await expect(dialog.locator('.confirm button')).toContainText('替换')
    await name.tap()
    await expect(slot).toHaveAttribute('aria-pressed', 'false')
    await expect(slot).toHaveCSS('background-image', background)
    await expect(slot).toHaveCSS('box-shadow', shadow)
  })

  test('tap a skill mark to read its effect', async ({ page }) => {
    test.setTimeout(90000)
    const { dialog, burn } = await openBurnDetailsFixture(page)
    const tooltip = dialog.getByRole('tooltip').filter({ hasText: '每回合失去最大体力的1/8' })
    const card = dialog
      .locator('.content-description')
      .filter({ has: page.getByText('烧伤', { exact: true }) })
      .first()
    await card.evaluate(el => el.addEventListener('click', () => el.setAttribute('data-clicked', 'true')))
    await burn.tap()
    await expect(tooltip).toBeVisible({ timeout: 3000 })
    await expect(card).not.toHaveAttribute('data-clicked', 'true')
    await expect(tooltip).toBeInViewport({ ratio: 1 })
    await burn.tap()
    await expect(tooltip).toBeHidden()
    await burn.tap()
    await expect(tooltip).toBeVisible()
    await dialog.getByRole('heading', { name: '整备队伍' }).tap()
    await expect(tooltip).toBeHidden()
  })
})

test('event recruitment replacement is usable on mobile portrait', async ({ page }, info) => {
  test.setTimeout(90_000)
  await prepareLocalBattle(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/local-battle')
  await expect(page.getByRole('button', { name: '开始本地对战', exact: true })).toBeEnabled({ timeout: 30_000 })
  await page.evaluate(async () => {
    const path = '/e2e/helpers/expedition-roster.ts'
    await (await import(path)).stageFullTeamEventRecruitment()
  })
  await page.goto('/expedition')
  await page.getByRole('button', { name: /继续远征/ }).click({ timeout: 45_000 })
  const dock = page.locator('.expedition-capture.recruiting')
  await expect(dock).toBeVisible()
  await expect(page.locator('.battle-shell')).toHaveClass(/battle-portrait/)
  await page.screenshot({ path: info.outputPath('event-recruitment-mobile.png') })
  await page.getByRole('button', { name: '选择离队队员' }).click()
  const dialog = page.getByRole('dialog', { name: '招募入队' })
  await expect(dialog).toBeVisible()
  await dialog.locator('.party-strip button').last().click()
  await expect(dialog.locator('.comparison')).toBeVisible()
  const confirm = dialog.getByRole('button', { name: /换下 .*，招募/ })
  await expect(confirm).toBeVisible()
  await expect(confirm).toBeInViewport()
  await page.screenshot({ path: info.outputPath('event-replacement-mobile.png') })
  await expect(confirm).toBeEnabled()
  await expect(confirm).toBeInViewport()
})

test('shows the guide and active marks without revealing the shadow trial’s next move', async ({ page }) => {
  test.setTimeout(180_000)
  await prepareLocalBattle(page)
  await page.addInitScript(() => localStorage.setItem('gameSetting.battleMotion', '"reduced"'))
  await page.goto('/local-battle')
  await expect(page.getByRole('button', { name: '开始本地对战', exact: true })).toBeEnabled({ timeout: 75_000 })
  await page.evaluate(async () => {
    const path = '/e2e/helpers/expedition-roster.ts'
    await (await import(path)).stageShadowTrial()
  })
  await page.getByRole('button', { name: '远征', exact: true }).click()
  await page.getByRole('button', { name: /继续远征.*25 \/ 60/ }).click({ timeout: 45000 })
  await expect(page.getByText(/我和它共用一个灵魂/)).toBeVisible()
  await page.getByRole('button', { name: /应战/ }).click()
  const round = page.locator('.battle-hud__round strong')
  const waterfall = page.locator('[data-skill-base-id="skill_feiliupubu"]')
  const checkDecision = async (turn: number, nextMove: RegExp) => {
    await expect(round).toHaveText(String(turn), { timeout: 45000 })
    await expect(waterfall).toBeEnabled()
    await expect(page.locator('.stage-objective')).toHaveCount(0)
    await expect(page.locator('body')).not.toContainText(nextMove)
  }
  await checkDecision(1, /勾魂掠夺/)
  await expect(page.getByRole('button', { name: '极暗领域印记详情' })).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.locator('.battle-portrait')).toBeVisible()
  await checkDecision(1, /勾魂掠夺/)
  await page.setViewportSize({ width: 1280, height: 720 })
  await waterfall.click()
  await checkDecision(2, /暗影追踪/)
  await waterfall.click()
  await checkDecision(3, /深谙七星|镜像虹膜|预计解除|预计连击/)
  await expect(page.getByRole('button', { name: '极暗守护印记详情' })).toBeVisible()
  await waterfall.click()
  await checkDecision(4, /暗影之矛/)
  await expect(page.getByRole('button', { name: '暗影追踪印记详情' })).toHaveCount(0)
  await waterfall.click()
  await expect(page.locator('.guide-farewell')).toContainText('里面还挺宽敞的')
  await page.getByRole('button', { name: '继续', exact: true }).click()
  await expect(page.getByRole('button', { name: '加入队伍' })).toBeVisible()
})

test('凯伊合体配招存档后进入战斗', async ({ page }) => {
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await prepareLocalBattle(page)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const resume = () => page.getByRole('button', { name: /继续远征/ }).click({ timeout: 45_000 })
  await page.goto('/local-battle')
  await expect(button('开始本地对战')).toBeEnabled({ timeout: 30_000 })
  await page.evaluate(async path => (await import(path)).stageKaiyi(), '/e2e/helpers/expedition-roster.ts')
  await page.goto('/expedition')
  await resume()
  await button('整备队伍').click({ timeout: 5000 })
  await button('合体为凯伊').click({ timeout: 5000 })
  await expect(page.getByText('必杀 · 雷鸣炎破斩', { exact: true })).toBeVisible()
  const marks = ['雷炎交织', '觉醒', '阳炎', '瞬杀']
  await expect(page.locator('.loadout aside .traits .seer-mark-reference')).toHaveText(marks)
  const choices = page.locator('.loadout section > button')
  await expect(choices.locator('.skill-facts > strong')).toHaveText(['风驰电掣', '惊雷切', '闪光击', '火拳', '荒火'])
  // Apply the ring after the move's own gem, both in the editor and on the field.
  await expect(choices.filter({ hasText: '风驰电掣' }).locator('.skill-metrics')).toContainText('怒耗 8')
  await expect(choices.filter({ hasText: '惊雷切' }).locator('.skill-metrics')).toContainText('怒耗 12')
  await expect(page.locator('.loadout button[aria-pressed=true]')).toHaveCount(4)
  const flash = choices.filter({ hasText: '闪光击' })
  await expect(flash).toBeDisabled()
  await choices.filter({ hasText: '惊雷切' }).click()
  await expect(flash).toBeEnabled()
  await flash.click()
  await choices.filter({ hasText: '荒火' }).click()
  await expect(page.locator('.loadout aside ol li')).toHaveText(['风驰电掣', '火拳', '闪光击'])
  await expect(button('合体')).toBeInViewport({ ratio: 1 })
  await button('合体').click()
  await expect(button('凯伊 · 配招与解体')).toBeVisible()
  const bag = page.getByRole('dialog', { name: '整备队伍' })
  const profile = bag.locator('.profile')
  const party = bag.locator('.party-strip button')
  await expect(party).toHaveCount(2)
  await expect(party.first()).toContainText(/首发.*凯伊/)
  await expect(party.first().locator('.party-avatar')).toHaveAttribute('aria-label', 'Pet icon 2999')
  await expect(profile.locator('.member-header strong')).toHaveText('凯伊')
  await expect(profile.locator('.traits .seer-mark-reference')).toHaveText(marks)
  await expect(bag.locator('.slots .skill-facts > strong')).toHaveText(['风驰电掣', '火拳', '闪光击', '雷鸣炎破斩'])
  await expect(bag.locator('.slots .skill-metrics').first()).toContainText('怒耗 8')
  await button('宝石与遗物').click()
  const gems = bag.locator('.sheet')
  const relics = gems.getByRole('region', { name: '队伍遗物' })
  await expect(relics).toContainText('无限星环 × 1')
  await expect(relics).toContainText('所有招式怒耗降至原来的 75%')
  await expect(gems).toContainText('省力宝石')
  await expect(gems).not.toContainText('惊雷切')
  await expect(gems).toContainText('不屈宝石 × 2')
  await button('雷伊').click()
  await expect(gems).toContainText('惊雷切')
  await expect(gems).toContainText('不屈宝石 × 1')
  await button('凯萨').click()
  await expect(profile.locator('.member-header strong')).toHaveText('凯萨')
  await button('凯伊').click()
  await button('凯伊 · 配招与解体').click()
  await button('解体').click()
  await expect(party).toHaveCount(3)
  await button('合体为凯伊').click()
  await expect(page.locator('.loadout aside ol li')).toHaveText(['风驰电掣', '火拳', '闪光击'])
  await button('合体').click()
  await expect(party).toHaveCount(2)
  await page.reload()
  await resume()
  const deployed = page.locator('.itinerary-body .party-strip button')
  await expect(deployed).toHaveCount(2)
  await expect(deployed.first()).toContainText(/首发.*凯伊/)
  await expect(deployed.first().locator('.party-avatar')).toHaveAttribute('aria-label', 'Pet icon 2999')
  await page.locator('[data-source="shop"] button').filter({ hasText: '回忆蘑菇' }).click()
  await page.locator('.grid-targets button').filter({ hasText: '雷伊' }).click()
  await page.locator('.candidates button').filter({ hasText: '白光刃' }).click()
  await page.locator('.slots button').filter({ hasText: '闪光击' }).click()
  await button('用 白光刃 替换 闪光击').click()
  await deployed.first().click()
  await expect(bag.locator('.slots .skill-facts > strong')).toHaveText(['风驰电掣', '火拳', '白光刃', '雷鸣炎破斩'])
  await bag.getByRole('button', { name: /返回/ }).click()
  await page.getByRole('button', { name: /香甜花蜜/ }).click()
  await button('下一战').click()
  await expect(page.locator('[data-skill-base-id="skill_fengchidianche"]')).toBeEnabled({ timeout: 30000 })
  await expect(page.locator('[data-skill-base-id="skill_fengchidianche"]')).toHaveAttribute('aria-label', /怒气 8 ·/)
  await expect(page.locator('[data-skill-base-id="skill_baiguangren"]')).toBeEnabled()
  await expect(page.locator('[data-skill-base-id="skill_shanguangji"]')).toHaveCount(0)
  await expect(page.locator('[data-skill-base-id="skill_huoquan"]')).toBeEnabled()
  await expect(page.locator('[data-skill-base-id="expedition:skill_leimingyanpozhan"]')).toBeVisible()
  const trait = button('雷炎交织印记详情')
  for (const mark of marks) await expect(button(mark + '印记详情')).toBeVisible()
  await trait.hover()
  await expect(page.getByText(/怒气超过 50 点时免疫异常/).first()).toBeVisible()
  expect(errors).toEqual([])
})

async function openEffortEvent(page: Page, event: string) {
  await prepareLocalBattle(page)
  await page.goto('/local-battle')
  await expect(page.getByRole('button', { name: '开始本地对战', exact: true })).toBeEnabled({ timeout: 30_000 })
  const path = '/e2e/helpers/expedition-roster.ts'
  await page.evaluate(async ([url, id]) => (await import(url)).stageRoadEvent(false, id), [path, event])
  await page.goto('/expedition')
  await page.getByRole('button', { name: /继续远征/ }).click({ timeout: 45_000 })
  const saved = () => page.evaluate(async url => (await import(url)).currentExpeditionRun() as Promise<Run>, path)
  const before = await saved()
  const panel = page.getByRole('region', { name: '分配学习力' })
  const members = panel.getByRole('group', { name: '选择队员' }).getByRole('button')
  const confirm = panel.getByRole('button', { name: /确认分配/ })
  const checkGains = async (target: number, gains: Partial<Run['team'][number]['evs']>) => {
    await expect.poll(async () => (await saved()).visit?.id).toBe(event)
    const after = await saved()
    expect(after.team).toEqual(
      before.team.map((member, index) => (index === target ? { ...member, evs: { ...member.evs, ...gains } } : member)),
    )
  }
  return { panel, members, confirm, before, saved, checkGains }
}

test('Phoenix Cup lets players review both effort fruits and change the recipient before committing', async ({
  page,
}) => {
  test.setTimeout(90_000)
  const { panel, members, confirm, before, saved, checkGains } = await openEffortEvent(page, 'garden')
  const solo = page.getByRole('button', { name: /单独交花参评/ })
  await solo.click()
  await members.nth(1).click()
  await expect(panel).toContainText(/物攻\s*\+60\s*0\s*变为\s*60\s*\/\s*255/)
  await expect(panel).toContainText(/特攻\s*\+60\s*0\s*变为\s*60\s*\/\s*255/)
  await expect(panel).toContainText(/总学习力\s*0\s*增加至\s*120\s*\/\s*510/)
  await panel.getByRole('button', { name: '返回', exact: true }).click()
  await expect(solo).toBeVisible()
  expect(await saved()).toEqual(before)
  await solo.click()
  await members.nth(2).click()
  await expect(confirm).toContainText(before.team[2].name)
  await confirm.click()
  await checkGains(2, { atk: 60, spa: 60 })
})

test.describe('touch effort allocation', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 375, height: 667 } })

  test('changing members at the kiln clears the selected stat before confirming', async ({ page }) => {
    test.setTimeout(90_000)
    const { panel, members, confirm, before, saved, checkGains } = await openEffortEvent(page, 'fire-kiln')
    await expect(confirm).toBeDisabled()
    await panel.getByRole('button', { name: /物攻\s*\+10\s*0\s*变为\s*10\s*\/\s*255/ }).tap()
    await expect(confirm).toBeEnabled()
    await members.nth(1).tap()
    await expect(confirm).toBeDisabled()
    await panel.getByRole('button', { name: /特攻\s*\+10\s*0\s*变为\s*10\s*\/\s*255/ }).tap()
    await expect(panel).toContainText(/总学习力\s*0\s*增加至\s*10\s*\/\s*510/)
    await expect(confirm).toContainText(before.team[1].name)
    await expect(confirm).toBeInViewport({ ratio: 1 })
    expect(await saved()).toEqual(before)
    await confirm.tap()
    await checkGains(1, { spa: 10 })
  })

  test('going back from pollen preserves the encounter and lets players switch colors', async ({ page }) => {
    test.setTimeout(90_000)
    const { panel, members, confirm, before, saved, checkGains } = await openEffortEvent(page, 'friendship')
    await page.getByRole('button', { name: /调出绿色花粉/ }).tap()
    await members.nth(1).tap()
    await expect(panel).toContainText(/速度\s*\+10\s*0\s*变为\s*10\s*\/\s*255/)
    await panel.getByRole('button', { name: '返回', exact: true }).tap()
    const orange = page.getByRole('button', { name: /调出橙色花粉/ })
    await expect(orange).toBeVisible()
    expect((await saved()).team).toEqual(before.team)
    await orange.tap()
    await page.setViewportSize({ width: 844, height: 390 })
    await members.nth(2).tap()
    await expect(panel).toContainText(/体力\s*\+10\s*0\s*变为\s*10\s*\/\s*255/)
    await expect(confirm).toBeInViewport({ ratio: 1 })
    await confirm.tap()
    await checkGains(2, { hp: 10 })
  })
})
