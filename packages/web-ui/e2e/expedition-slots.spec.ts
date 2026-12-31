import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { expect, test, type Locator, type Page } from 'playwright/test'
import type { CloudRecord, CloudSlot } from '../src/features/expedition/cloud'
import type { ExpeditionContent } from '@arcadia-eternity/expedition'
import { openBattle, setupExpeditionBattle } from './helpers/expedition-battle'
import { prepareLocalBattle } from './helpers/local-battle-fixture'

for (const platform of ['lamp', 'toy'] as const) {
  test(`${platform} keeps the pending expedition merge across tabs and a browser reload`, async ({
    page,
    context,
    browser,
    baseURL,
  }) => {
    test.setTimeout(90_000)
    let remote: CloudRecord | null = null
    const account = 'sync-account'
    function publish(previous: CloudRecord | null, payload: string, extend: boolean) {
      if (previous?.revision !== remote?.revision) throw Error('Stale cloud revision')
      const ancestors =
        platform === 'toy' && extend && previous
          ? [createHash('sha256').update(previous.payload).digest('hex'), ...(previous.ancestors ?? [])]
          : undefined
      remote = { payload, revision: (previous?.revision ?? 0) + 1, updatedAt: Date.now(), ancestors }
    }
    async function open(tab: Page) {
      // Only the remote slot is shared between browser contexts. Same-context tabs also share IndexedDB.
      await tab.route('**/sync-test', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
      await tab.exposeFunction('readCloud', () => remote)
      await tab.exposeFunction('publishCloud', publish)
      await tab.goto('/sync-test')
      return connect(tab)
    }
    function connect(tab: Page) {
      const api = '/@fs/' + fileURLToPath(new URL('../../expedition/src/', import.meta.url))
      return tab.evaluateHandle(
        async ({ platform, account, api }) => {
          const sync = '/src/features/expedition/cloudSync.ts'
          const { newProfile, readCheckpoint, commitCheckpoint }: typeof import('@arcadia-eternity/expedition') =
            await import(api + 'index.ts')
          const { lampLocalStore, toyLocalStore }: typeof import('@arcadia-eternity/expedition/browser') = await import(
            api + 'browser.ts'
          )
          const { inspectSync }: typeof import('../src/features/expedition/cloudSync') = await import(sync)
          const host = window as typeof window & {
            readCloud(): Promise<CloudRecord | null>
            publishCloud(record: CloudRecord | null, payload: string, extend: boolean): Promise<void>
          }
          const store = platform === 'toy' ? toyLocalStore(account) : lampLocalStore('local-player')
          const content = { revision: 'sync-test' } as ExpeditionContent
          if (!(await store.read()))
            await commitCheckpoint(store, content, null, { profile: newProfile('test'), attempts: 0, run: null })
          const load = async () => readCheckpoint(content, store.owner, await store.read()).save
          async function inspect(user = account) {
            const slot: CloudSlot = {
              owner: { platform, account: user },
              verifyLineage: platform === 'toy',
              check() {},
              read: () => (user === account ? host.readCloud() : Promise.resolve(null)),
              write: (record, payload, _, extend) => host.publishCloud(record, payload, !!extend),
            }
            return inspectSync(content, store, await load(), slot)
          }
          async function discover(item: string) {
            const local = await load()
            const { profile } = local.campaign
            return commitCheckpoint(store, content, local, {
              ...local.campaign,
              profile: { ...profile, itemDiscoveries: [...(profile.itemDiscoveries ?? []), item] },
            })
          }
          return { inspect, discover }
        },
        { platform, account, api },
      )
    }

    const first = await open(page)
    await first.evaluate(device => device.discover('base'))
    await first.evaluate(async device => (await device.inspect()).upload())
    const peerPage = await browser.newPage({ baseURL })
    const peer = await open(peerPage)
    await peer.evaluate(async device => (await device.inspect()).download())
    const otherTab = await open(await context.newPage())
    const stale = await otherTab.evaluateHandle(device => device.inspect())
    await first.evaluate(device => device.discover('local'))
    await expect(stale.evaluate(preview => preview.upload())).rejects.toThrow('Stale expedition save')
    if (platform === 'lamp')
      expect(await otherTab.evaluate(async device => (await device.inspect('bob')).decision)).toBe('conflict')
    else await expect(otherTab.evaluate(device => device.inspect('bob'))).rejects.toThrow('Wrong save owner')
    await peer.evaluate(device => device.discover('remote'))
    await peer.evaluate(async device => (await device.inspect()).upload())
    await peerPage.close()
    // The confirmed base must survive independently of legacy localStorage metadata.
    await page.evaluate(() => localStorage.clear())
    const branch = await first.evaluateHandle(device => device.inspect())
    expect(await branch.evaluate(preview => preview.decision)).toBe('merge')
    await branch.evaluate(preview => preview.merge())
    expect(remote).toMatchObject({ revision: 2 })
    await page.reload()
    const reopened = await connect(page)
    const pending = await reopened.evaluateHandle(device => device.inspect())
    expect(await pending.evaluate(preview => preview.decision)).toBe('upload')
    await pending.evaluate(preview => preview.upload())
    const confirmed = await reopened.evaluateHandle(device => device.inspect())
    expect(await confirmed.evaluate(preview => preview.decision)).toBe('idle')
    expect(remote).toMatchObject({ revision: 3 })
    expect(await confirmed.evaluate(preview => preview.remote?.campaign.profile.itemDiscoveries?.sort())).toEqual([
      'base',
      'local',
      'remote',
    ])
  })
}

test('can select each starter and depart on phones without container queries', async ({ page }) => {
  test.setTimeout(90_000)
  await prepareLocalBattle(page)
  await page.goto('/expedition')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const start = button('组建队伍')
  await expect(start).toBeEnabled({ timeout: 45_000 })
  // In the Vite fixture, invalidate the same CSS tokens that Chromium 100 ignores.
  // A WebView user agent alone would still exercise the modern layout.
  await page.evaluate(() => {
    for (const style of document.querySelectorAll('style')) {
      const css = style.textContent ?? ''
      if (!/\.voyage|\.formation|\.interlude-layout/.test(css)) continue
      style.textContent = css
        .replace(/container-type\s*:/g, 'unsupported-container-type:')
        .replace(/@container\b/g, '@unsupported-container')
        .replace(/cq[wh]\b/g, 'unsupported-unit')
        .replace(/:has\(/g, ':unsupported-has(')
    }
  })
  await expect(page.locator('.camp-tools')).toHaveCSS('top', '12px')
  async function clickCenter(target: Locator) {
    await target.scrollIntoViewIfNeeded()
    const box = (await target.boundingBox())!
    expect(box.width).toBeGreaterThanOrEqual(44)
    expect(box.height).toBeGreaterThanOrEqual(44)
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  }
  const choices = page.getByRole('group', { name: '已收集精灵' }).getByRole('button')
  for (const [width, height] of [
    [320, 640],
    [390, 844],
    [812, 375],
    [375, 812],
  ] as const) {
    await page.setViewportSize({ width, height })
    await clickCenter(start)
    await expect(choices).toHaveCount(3)
    await expect(button('出发')).toBeDisabled()
    await expect(page.getByLabel('出发阵容').getByRole('button')).toHaveCount(0)
    for (const index of [1, 0, 2]) {
      const choice = choices.nth(index)
      await clickCenter(choice)
      await expect(choice).toHaveAttribute('aria-pressed', 'true')
    }
    await clickCenter(button('选择三主宠'))
    await expect(page.getByLabel('出发阵容').getByRole('button')).toHaveCount(3)
    await expect(button('首发 迪兰')).toBeInViewport()
    if (width !== 375) await button('返回').click()
  }
  await clickCenter(button('出发'))
  await expect(button('下一战')).toBeEnabled()
  await clickCenter(button('下一战'))
  await expect(page.locator('[data-skill-base-id="skill_paida"]')).toBeEnabled({ timeout: 45_000 })
})

test('creates, resumes and abandons individual exploration saves', async ({ page }) => {
  test.setTimeout(90_000)
  await prepareLocalBattle(page)
  await page.goto('/expedition')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const saves = page.getByRole('list', { name: '探索存档' })
  for (let i = 0; i < 3; i++) {
    await button('组建队伍').click({ timeout: 45_000 })
    await button(i === 0 ? '选择三主宠' : '沿用上次队伍').click()
    await button('出发').click()
    await button('返回营地').click()
  }
  await expect(saves.getByRole('listitem')).toHaveCount(3)
  // The exhibition pass has its own mascot, independent of the saved teams.
  await expect(page.locator('.voyage-home .partner-art:not(.show-pass *)')).toHaveCount(0)
  await expect(button('组建队伍')).toHaveCount(0)
  await expect(button('精元扭蛋机')).toBeVisible()

  await page.reload()
  await expect(saves.getByRole('listitem')).toHaveCount(3)
  await button('放弃远征 2').click()
  await button('取消').click()
  await expect(saves.getByRole('listitem')).toHaveCount(3)
  await button('放弃远征 2').click()
  await page.getByRole('dialog').getByRole('button', { name: '放弃远征', exact: true }).click()
  await expect(saves.getByRole('listitem')).toHaveCount(2)
  await expect(button('组建队伍')).toBeVisible()
  await page.reload()
  await expect(saves.getByRole('listitem')).toHaveCount(2)
  await expect(button('放弃远征 2')).toHaveCount(0)
  await saves
    .getByRole('button', { name: /继续远征/ })
    .first()
    .click()
  await expect(button('下一战')).toBeEnabled()
  await button('返回营地').click()
  await expect(button('放弃远征 3')).toBeVisible()
})

test('reuses only the last departure lineup in its original order after abandoning the run', async ({ page }) => {
  test.setTimeout(90_000)
  await prepareLocalBattle(page)
  await page.goto('/expedition')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const team = page.getByLabel('出发阵容').getByRole('button')
  await button('组建队伍').click({ timeout: 45_000 })
  for (const family of ['laao', 'xiuxiu']) {
    await page.locator(`[data-family="${family}"]`).click()
    await button('加入队伍').click()
  }
  await button('出发').click()
  await button('返回营地').click()
  await button('放弃远征 1').click()
  await page.getByRole('dialog').getByRole('button', { name: '放弃远征', exact: true }).click()
  await expect(button('放弃远征 1')).toHaveCount(0)
  await page.reload()
  await button('组建队伍').click({ timeout: 45_000 })
  await expect(team).toHaveCount(0)
  await expect(button('出发')).toBeDisabled()
  await button('加入队伍').click()
  await button('沿用上次队伍').click()
  await expect(team).toHaveCount(2)
  await expect(team.first()).toHaveAccessibleName('首发 拉奥')
  await expect(team.last()).toHaveAccessibleName('休咻')
  await expect(button('出发')).toBeEnabled()
})

test('restarts an interrupted battle with the pre-battle inventory and turn', async ({ page }) => {
  const { read, errors } = await setupExpeditionBattle(page, true)
  const capture = page.getByRole('button', { name: '捕捉', exact: true })
  await expect(capture).toBeEnabled()
  const initial = await read.evaluate(fn => fn('turn'))
  expect(initial).toMatchObject({ sequence: 0, stock: 5, rage: expect.any(Number) })
  await page.getByRole('button', { name: '属性克制表' }).click()
  await expect(page.getByRole('heading', { name: /· 防守/ })).toBeVisible()
  await page.getByRole('button', { name: '返回战斗' }).click()
  await expect(capture).toBeEnabled()
  await capture.click()
  await page.getByRole('button', { name: '普通精灵胶囊 × 5' }).click()
  await expect(capture).toBeEnabled()
  await capture.click()
  await expect(page.getByRole('button', { name: '普通精灵胶囊 × 4' })).toBeEnabled()
  const interrupted = await read.evaluate(fn => fn('turn'))
  expect(interrupted).toMatchObject({ sequence: 0, stock: 5 })
  expect(interrupted.turn).toBeGreaterThan(initial.turn)
  const resumed = await openBattle(page, true)
  await expect(capture).toBeEnabled()
  expect(await resumed.evaluate(fn => fn('turn'))).toStrictEqual(initial)
  await capture.click()
  await expect(page.getByRole('button', { name: '普通精灵胶囊 × 5' })).toBeEnabled()
  expect(errors).toEqual([])
})
