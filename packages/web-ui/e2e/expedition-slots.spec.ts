import { expect, test } from 'playwright/test'
import { prepareLocalBattle } from './helpers/local-battle-fixture'

test('creates, resumes and abandons individual exploration saves', async ({ page }) => {
  test.setTimeout(90_000)
  await prepareLocalBattle(page)
  await page.goto('/expedition')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const saves = page.getByRole('list', { name: '探索存档' })
  for (let i = 0; i < 3; i++) {
    await button('组建队伍').click({ timeout: 45_000 })
    await button('出发').click()
    await button('返回营地').click()
  }
  await expect(saves.getByRole('listitem')).toHaveCount(3)
  await expect(page.locator('.voyage-home .partner-art')).toHaveCount(0)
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
