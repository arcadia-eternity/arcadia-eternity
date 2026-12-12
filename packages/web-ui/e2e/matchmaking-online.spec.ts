import { expect, test, type Page } from 'playwright/test'

test.setTimeout(180_000)
async function lobby(page: Page, name: string) {
  await page.addInitScript(name => {
    const profile = { id: 'same-local-profile', name }
    localStorage.setItem('player', JSON.stringify(profile))
    localStorage.setItem('player-data', JSON.stringify(profile))
    localStorage.setItem('gameSetting.battleRenderer', '"image"')
  }, name)
  await page.goto('/')
  await expect(page.getByTestId('start-matchmaking-button')).toBeEnabled({ timeout: 30_000 })
}
async function queue(page: Page, firstVisit: boolean) {
  await expect(page.getByRole('heading', { name: '对战大厅' })).toBeVisible()
  const environment = page.getByTestId('matchmaking-environment-select')
  if (firstVisit) {
    await expect(environment).toContainText('随机对战', { timeout: 30_000 })
    await expect(page.getByTestId('start-matchmaking-button')).toBeEnabled({ timeout: 30_000 })
    await expect(page.getByTestId('matchmaking-team-selector')).toHaveCount(0)
    await environment.click()
    await expect(page.getByRole('option').first()).toHaveText('随机对战')
    await page.getByRole('option', { name: '默认环境', exact: true }).click()
  }
  await expect(environment).toContainText('默认环境')
  await expect(page.getByTestId('matchmaking-team-selector').getByTestId('team-option-0')).toBeVisible({
    timeout: 30_000,
  })
  await page.getByTestId('matchmaking-team-selector').getByTestId('team-option-0').click()
  await expect(page.getByTestId('start-matchmaking-button')).toBeEnabled()
  await page.getByTestId('start-matchmaking-button').click()
}

test('two fresh guests cancel, automatically match, play, reconnect, finish and match again', async ({ browser }) => {
  const contexts = await Promise.all([browser.newContext(), browser.newContext()])
  const pages = await Promise.all(contexts.map(context => context.newPage()))
  try {
    await Promise.all(pages.map((page, index) => lobby(page, `Player ${index}`)))
    const [a, b] = pages
    await queue(a, true)
    await expect(a.getByTestId('matchmaking-waiting')).toContainText('寻找对手')
    await a.getByRole('link', { name: '队伍编辑', exact: true }).click()
    const background = a.getByTestId('background-matchmaking')
    await expect(background).toContainText('寻找对手')
    await background.getByRole('link', { name: '查看匹配' }).click()
    await expect(a.getByTestId('matchmaking-waiting')).toContainText('寻找对手')
    await a.getByRole('link', { name: '队伍编辑', exact: true }).click()
    await background.getByRole('button', { name: '取消匹配' }).click()
    await expect(background).toHaveCount(0)
    await a.getByRole('button', { name: '对战大厅', exact: true }).click()

    await queue(a, false)
    await expect(a.getByTestId('matchmaking-waiting')).toContainText('寻找对手')
    await a.getByRole('link', { name: '队伍编辑', exact: true }).click()
    await expect(a).toHaveURL(/\/team-builder$/)
    await expect(background).toContainText('寻找对手')
    await queue(b, true)
    for (const page of pages) {
      await expect(page).toHaveURL(/\/battle\?.*matchmaking=true/, { timeout: 45_000 })
      await expect(page.getByRole('button', { name: '战斗', exact: true })).toBeVisible({ timeout: 45_000 })
      await expect(page.getByTestId('battle-loading-overlay')).toHaveCount(0, { timeout: 45_000 })
    }
    const firstRoom = new URL(a.url()).searchParams.get('roomId')
    for (const page of pages) {
      const skill = page.locator('button').filter({ hasText: '气力' }).first()
      await expect(skill).toBeEnabled()
      await skill.click()
    }
    for (const page of pages) await expect(page.getByText('休罗斯 使用 气力').first()).toBeVisible({ timeout: 30_000 })
    await b.reload()
    await expect(b.getByRole('button', { name: '战斗', exact: true })).toBeVisible({ timeout: 45_000 })
    await expect(b.getByTestId('battle-loading-overlay')).toHaveCount(0, { timeout: 45_000 })
    const skill = a.getByTestId('skill-button').filter({ hasText: '气力' }).first()
    await skill.click()
    const dock = a.getByTestId('battle-command-dock')
    await expect(dock.getByRole('status')).toContainText('等待对手')
    await dock.getByTestId('surrender-button').click()
    await a.getByRole('button', { name: '取消', exact: true }).click()
    await expect(skill).toBeDisabled()
    await expect(dock.getByRole('status')).toContainText('等待对手')
    await b.getByTestId('surrender-button').click()
    const otherConfirmation = b.getByRole('button', { name: '投降', exact: true })
    await expect(otherConfirmation).toBeVisible()
    await dock.getByTestId('surrender-button').click()
    await a.getByRole('button', { name: '投降', exact: true }).click()
    await expect(otherConfirmation).toBeHidden()
    await expect(b.getByTestId('surrender-button')).toBeDisabled()
    await expect(b.getByTestId('battle-actions-ready')).toHaveAttribute('data-ready', 'false')
    for (const page of pages)
      await expect(page.getByRole('button', { name: '重新匹配', exact: true })).toBeVisible({ timeout: 30_000 })
    // The completed room is released without dismissing the result screen.
    await expect
      .poll(
        async () =>
          a.evaluate(() => {
            const debug = (
              window as typeof window & { __APP_DEBUG__?: { stores: { privateRoom: () => { currentRoom: unknown } } } }
            ).__APP_DEBUG__
            if (!debug) throw new Error('Missing application debug hook')
            return debug.stores.privateRoom().currentRoom
          }),
        { timeout: 15_000 },
      )
      .toBeNull()
    for (const page of pages) {
      await page.getByRole('button', { name: '重新匹配', exact: true }).click()
      await expect(page.getByTestId('matchmaking-environment-select')).toContainText('默认环境', { timeout: 30_000 })
      await expect(page.getByTestId('start-matchmaking-button')).toBeEnabled({ timeout: 30_000 })
      await page.getByTestId('start-matchmaking-button').click()
    }
    for (const page of pages) await expect(page).toHaveURL(/\/battle\?.*matchmaking=true/, { timeout: 45_000 })
    expect(new URL(a.url()).searchParams.get('roomId')).not.toBe(firstRoom)
    expect(new URL(b.url()).searchParams.get('roomId')).toBe(new URL(a.url()).searchParams.get('roomId'))
  } finally {
    await Promise.all(contexts.map(context => context.close()))
  }
})
