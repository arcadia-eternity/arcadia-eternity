import { expect, test } from 'playwright/test'
import { prepareLocalBattle } from './helpers/local-battle-fixture'

test('seeking through a long replay keeps the battlefield and the log in place', async ({ page }) => {
  await prepareLocalBattle(page)
  await page.addInitScript(() => {
    localStorage.setItem('gameSetting.visibleLogTypes', JSON.stringify(['TURN_START']))
    const battleRecord = {
      id: 'layout',
      player_a_name: '甲',
      player_b_name: '乙',
      player_a_id: 'a',
      final_state: {},
      battle_messages: Array.from({ length: 32 }, (_, index) => ({
        type: 'TURN_START',
        sequenceId: index,
        data: { turn: index + 1 },
        stateDelta: { currentTurn: index ? [index, index + 1] : [1] },
      })),
    }
    localStorage.setItem(
      'local_battle_reports',
      JSON.stringify([{ id: 'layout', name: '长录像', savedAt: '2026-01-01', battleRecord }]),
    )
  })
  await page.goto('/local-battle-reports')
  await page.getByRole('button', { name: '播放战报' }).click()
  await expect(page.getByRole('button', { name: '播放', exact: true })).toBeEnabled()
  await expect(page.getByTestId('battle-loading-overlay')).toHaveCount(0)
  await expect(page.locator('.version-simple')).toHaveCount(0)
  const log = page.getByTestId('battle-log-panel')
  const progress = page.getByRole('slider', { name: '回放进度' })
  for (const viewport of [
    { width: 1280, height: 720 },
    { width: 844, height: 390 },
  ]) {
    await page.setViewportSize(viewport)
    await progress.press('Home')
    await expect(log.getByTestId('battle-log-entry')).toHaveCount(1)
    const originalHeight = await log.evaluate(el => el.clientHeight)
    await progress.press('End')
    await expect(page.getByText('回合 32 / 32', { exact: true })).toBeVisible()
    await expect(log.getByTestId('battle-log-entry')).toHaveCount(32)
    expect(await log.evaluate(el => el.clientHeight)).toBe(originalHeight)
    await expect.poll(async () => (await log.boundingBox())!.height).toBeLessThan(viewport.height / 3)
    expect(await page.getByRole('log', { name: '战斗记录' }).evaluate(el => el.scrollHeight > el.clientHeight)).toBe(
      true,
    )
    await page.getByRole('button', { name: '上一回合' }).click()
    await expect(progress).toHaveValue('30')
    await log.getByRole('button', { name: '日志详情' }).click()
    await page.getByRole('dialog').getByRole('button', { name: '关闭' }).click()
  }
  await progress.press('Home')
  await page.getByRole('button', { name: '播放', exact: true }).click()
  await expect(progress).toBeDisabled()
  await page.getByRole('button', { name: '暂停', exact: true }).click()
  await expect(progress).toBeEnabled()
  await page.getByRole('button', { name: '返回本地战报' }).click()
  await expect(page.getByRole('heading', { name: '本地战报管理' })).toBeVisible()
})
