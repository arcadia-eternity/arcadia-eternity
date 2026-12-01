import { readFileSync } from 'node:fs'
import type { MarkSchemaType } from '@arcadia-eternity/schema'
import { expect, test } from 'playwright/test'
import YAML from 'yaml'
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

test('replay tooltips show the full-round rule alongside legacy and action durations', async ({ page }) => {
  test.setTimeout(60000)
  await page.setViewportSize({ width: 844, height: 390 })
  await prepareLocalBattle(page)
  const marksData: MarkSchemaType[] = YAML.parse(
    readFileSync(new URL('../../../packs/base/data/mark.yaml', import.meta.url), 'utf8'),
    { merge: true },
  )
  const radiantShadow = marksData.find(mark => mark.id === 'mark_guanghuizhiying')!
  await page.addInitScript(mark => {
    const legacy = {
      id: 'legacy-clock',
      baseId: 'mark_qili',
      stack: 1,
      duration: 1,
      isActive: true,
      config: { stackable: false, destroyable: false },
    }
    const action = {
      ...legacy,
      id: 'action-clock',
      duration: 2,
      config: { ...legacy.config, persistent: false },
      durationClock: { kind: 'playerAction', bind: 'owner' },
    }
    const permanent = { ...legacy, id: 'permanent-clock', config: { ...legacy.config, persistent: true } }
    const legacyPermanent = { ...legacy, id: 'legacy-permanent', duration: -1 }
    const fullRound = {
      ...legacy,
      id: 'full-round-clock',
      baseId: mark.id,
      duration: mark.config!.duration,
      config: mark.config,
    }
    const historical = { ...legacy, id: 'historical-radiant-shadow', baseId: mark.id }
    const player = {
      id: 'a',
      name: '甲',
      activePet: 'active-pet',
      rage: 0,
      maxRage: 100,
      teamAlives: 1,
      team: [
        {
          id: 'active-pet',
          name: '测试精灵',
          speciesID: 'pet_yixiu',
          element: 'Normal',
          level: 100,
          currentHp: 100,
          maxHp: 100,
          isUnknown: false,
          marks: [fullRound, historical],
        },
      ],
    }
    const battleRecord = {
      id: 'clock-replay',
      player_a_name: '甲',
      player_b_name: '乙',
      player_a_id: 'a',
      final_state: {},
      battle_messages: [
        {
          type: 'TURN_START',
          sequenceId: 0,
          data: { turn: 1 },
          stateDelta: { currentTurn: [1], players: [[player]], marks: [[action, legacy, permanent, legacyPermanent]] },
        },
        {
          type: 'TURN_START',
          sequenceId: 1,
          data: { turn: 2 },
          stateDelta: { currentTurn: [1, 2], marks: { _t: 'a', 0: { duration: [2, 1] } } },
        },
        {
          type: 'TURN_START',
          sequenceId: 2,
          data: { turn: 3 },
          stateDelta: { currentTurn: [2, 3], marks: { _t: 'a', 0: { duration: [1, -1] } } },
        },
        {
          type: 'TURN_START',
          sequenceId: 3,
          data: { turn: 4 },
          stateDelta: {
            currentTurn: [3, 4],
            marks: { _t: 'a', 1: { duration: [1, 0] } },
            players: { _t: 'a', 0: { team: { _t: 'a', 0: { marks: { _t: 'a', 1: { duration: [1, 0] } } } } } },
          },
        },
      ],
    }
    localStorage.setItem(
      'local_battle_reports',
      JSON.stringify([{ id: 'clock-replay', name: '印记计时', savedAt: '2026-01-01', battleRecord }]),
    )
  }, radiantShadow)

  await page.goto('/local-battle-reports')
  await page.getByRole('button', { name: '播放战报' }).click()
  await expect(page.getByRole('button', { name: '播放', exact: true })).toBeEnabled({ timeout: 45000 })
  await expect(page.getByTestId('battle-loading-overlay')).toHaveCount(0)
  const marks = page.locator('.battle-hud__marks').getByRole('button')
  await expect(marks).toHaveCount(4)
  const radiantShadowButtons = page.getByRole('button', { name: '光辉之影印记详情', exact: true })
  await expect(radiantShadowButtons).toHaveCount(2)
  const fullRoundButton = radiantShadowButtons.nth(0)
  const historicalButton = radiantShadowButtons.nth(1)
  const tooltip = page.getByRole('tooltip')
  const rule = '从施加或刷新后的下一回合末起扣。持有者在场才扣减。扣至 0 时进行到期结算。'
  const legacyRule = '回合末扣时，施加或刷新当回合也可计入。扣至 0 时进行到期结算。'
  const historicalRule = '回合末扣时，施加或刷新当回合也可计入。持有者在场才扣减。扣至 0 时进行到期结算。'
  const actionRule = '扣至 0 时进行到期结算。'
  const permanentRule = '不会因回合或行动次数到期。'
  const fullRoundTooltip = tooltip.filter({ hasText: rule })
  const legacyTooltip = tooltip.filter({ hasText: legacyRule })
  const historicalTooltip = tooltip.filter({ hasText: historicalRule })
  await expect(fullRoundButton).toHaveAccessibleDescription(`剩余 1 回合。${rule}`)
  await expect(historicalButton).toHaveAccessibleDescription(`剩余 1 回合。${historicalRule}`)
  await fullRoundButton.focus()
  await expect(fullRoundTooltip.getByText('剩余 1 回合', { exact: true })).toBeVisible()
  const tooltipRule = fullRoundTooltip.getByText(rule, { exact: true })
  await expect(tooltipRule).toBeVisible()
  await expect(tooltipRule).toBeInViewport({ ratio: 0.99 })
  await fullRoundButton.press('Escape')
  await expect(tooltip).toHaveCount(0)
  await historicalButton.hover()
  await expect(historicalTooltip.getByText('剩余 1 回合', { exact: true })).toBeVisible()
  await expect(historicalTooltip.getByText(historicalRule, { exact: true })).toBeVisible()
  await expect(marks.nth(0)).toHaveAccessibleDescription(`剩余 初始目标方玩家行动 2 次。${actionRule}`)
  await marks.nth(0).hover()
  await expect(page.getByText('剩余 初始目标方玩家行动 2 次', { exact: true })).toBeVisible()
  await expect(tooltip.getByText(actionRule, { exact: true })).toBeVisible()
  await marks.nth(1).hover()
  await expect(legacyTooltip.getByText('剩余 1 回合', { exact: true })).toBeVisible()
  await expect(legacyTooltip.getByText(legacyRule, { exact: true })).toBeVisible()
  await marks.nth(2).hover()
  await expect(marks.nth(2)).toHaveAccessibleDescription(`永久。${permanentRule}`)
  await expect(page.getByText('永久', { exact: true })).toBeVisible()
  await expect(tooltip.getByText(permanentRule, { exact: true })).toBeVisible()
  const progress = page.getByRole('slider', { name: '回放进度' })
  await progress.hover()
  await expect(page.getByText('永久', { exact: true })).toBeHidden()
  await marks.nth(3).hover()
  await expect(marks.nth(3)).toHaveAccessibleDescription(`永久。${permanentRule}`)
  await expect(page.getByText('永久', { exact: true })).toBeVisible()
  await progress.press('ArrowRight')
  await marks.nth(0).hover()
  await expect(page.getByText('剩余 初始目标方玩家行动 1 次', { exact: true })).toBeVisible()
  await progress.press('ArrowRight')
  await expect(page.getByText('回合 3 / 4', { exact: true })).toBeVisible()
  await expect(fullRoundButton).toHaveAccessibleDescription(`剩余 1 回合。${rule}`)
  await expect(historicalButton).toHaveAccessibleDescription(`剩余 1 回合。${historicalRule}`)
  await fullRoundButton.hover()
  await expect(fullRoundTooltip.getByText('剩余 1 回合', { exact: true })).toBeVisible()
  await expect(tooltip.getByText(rule, { exact: true })).toBeVisible()
  await marks.nth(1).hover()
  await expect(legacyTooltip.getByText('剩余 1 回合', { exact: true })).toBeVisible()
  await expect(legacyTooltip.getByText(legacyRule, { exact: true })).toBeVisible()
  await marks.nth(0).hover()
  await expect(marks.nth(0)).toHaveAccessibleDescription(`剩余 初始目标方玩家行动 0 次。${actionRule}`)
  await expect(page.getByText('剩余 初始目标方玩家行动 0 次', { exact: true })).toBeVisible()
  await progress.press('End')
  await expect(historicalButton).toHaveAccessibleDescription(`剩余 0 回合。${historicalRule}`)
  await expect(fullRoundButton).toHaveAccessibleDescription(`剩余 1 回合。${rule}`)
  await marks.nth(1).hover()
  await expect(legacyTooltip.getByText('剩余 0 回合', { exact: true })).toBeVisible()
  await expect(legacyTooltip.getByText(legacyRule, { exact: true })).toBeVisible()
})
