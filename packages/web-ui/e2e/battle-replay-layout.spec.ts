import type { MarkSchemaType } from '@arcadia-eternity/schema'
import { expect, test } from 'playwright/test'
import { loadBaseMetadata } from '../../battle/test/engine/base-metadata'
import { installSkin } from './helpers/install-skin'
import { prepareLocalBattle } from './helpers/local-battle-fixture'

test('imports local reports from either button and replays a saved file after reload', async ({ page }) => {
  test.setTimeout(60_000)
  await prepareLocalBattle(page)
  await page.goto('/local-battle-reports')
  async function chooseFile(button: string, id?: string) {
    const chooser = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: button, exact: true }).click()
    const report = {
      id,
      name: `录像${id}`,
      savedAt: '2026-01-01',
      battleRecord: {
        id,
        player_a_name: '甲',
        player_b_name: '乙',
        player_a_id: 'a',
        final_state: {},
        battle_messages: [
          { type: 'TURN_START', sequenceId: 0, data: { turn: 1 }, stateDelta: { currentTurn: [1] } },
          { type: 'TURN_START', sequenceId: 1, data: { turn: 2 }, stateDelta: { currentTurn: [1, 2] } },
        ],
      },
    }
    await (
      await chooser
    ).setFiles({
      name: 'report.json',
      mimeType: 'application/json',
      buffer: Buffer.from(id ? JSON.stringify(report) : '{'),
    })
  }
  await chooseFile('导入战报文件')
  await expect(page.getByText('战报文件格式不正确')).toBeVisible()
  await chooseFile('导入战报文件', '甲')
  await expect(page.locator('.report-card')).toHaveCount(1)
  await chooseFile('导入战报', '乙')
  await expect(page.locator('.report-card')).toHaveCount(2)
  await expect(page.locator('.stats-section').getByText('2', { exact: true })).toBeVisible()
  await expect(page.locator('.local-battle-reports input[type=file]')).toHaveValue('')
  await chooseFile('导入战报', '乙')
  await expect(page.getByText('这场战斗的战报已存在')).toBeVisible()
  await page.reload()
  await expect(page.locator('.report-card')).toHaveCount(2)
  await page.locator('.report-card').filter({ hasText: '录像乙' }).getByRole('button', { name: '播放战报' }).click()
  const progress = page.getByRole('slider', { name: '回放进度' })
  await expect(progress).toBeEnabled()
  await progress.press('End')
  await expect(page.getByText('回合 2 / 2', { exact: true })).toBeVisible()
})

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

test('replay tooltips show durations, pet presence hints and final-tick dimming', async ({ page }) => {
  test.setTimeout(60000)
  await page.setViewportSize({ width: 844, height: 390 })
  await prepareLocalBattle(page)
  await installSkin(page, {
    format: 'arcadia.skins.v2',
    name: 'replay-look',
    version: '1.0.0',
    license: 'UNLICENSED',
    resources: [],
    skins: [
      { id: 'compact', species: 'pet_sadan', name: '小号', scale: 0.8, forms: { pet_baozousadan: { scale: 0.6 } } },
    ],
  })
  const marksData = loadBaseMetadata('marks') as MarkSchemaType[]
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
      config: { ...legacy.config, duration: 2, persistent: false },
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
          speciesID: 'pet_sadan',
          skinId: 'replay-look#compact',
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
          stateDelta: {
            currentTurn: [1, 2],
            marks: { _t: 'a', 0: { duration: [2, 1] } },
            players: {
              _t: 'a',
              0: {
                team: { _t: 'a', 0: { speciesID: ['pet_sadan', 'pet_baozousadan'], originalSpeciesID: ['pet_sadan'] } },
              },
            },
          },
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
  const appearance = page.locator('[data-skin="replay-look#compact"]')
  await expect(appearance).toHaveCSS('transform', 'matrix(0.8, 0, 0, 0.8, 0, 0)')
  const marks = page.locator('.battle-hud__marks').getByRole('button')
  await expect(marks).toHaveCount(4)
  const radiantShadowButtons = page.getByRole('button', { name: '光辉之影印记详情', exact: true })
  await expect(radiantShadowButtons).toHaveCount(2)
  const fullRoundButton = radiantShadowButtons.nth(0)
  const historicalButton = radiantShadowButtons.nth(1)
  const tooltip = page.getByRole('tooltip')
  const presenceHint = '持有者在场时计时'
  const petTooltip = tooltip.filter({ hasText: presenceHint })
  const fieldTooltip = tooltip.filter({ hasNotText: presenceHint })
  await expect(fullRoundButton).toHaveAccessibleDescription(`剩余 1 回合。${presenceHint}`)
  await expect(historicalButton).toHaveAccessibleDescription(`剩余 1 回合。${presenceHint}`)
  await expect(fullRoundButton.locator('.battle-mark__icon')).toHaveCSS('opacity', '1')
  await expect(historicalButton.locator('.battle-mark__icon')).toHaveCSS('opacity', '1')
  await expect(marks.nth(0).locator('.battle-mark__icon')).toHaveCSS('opacity', '1')
  await expect(marks.nth(1).locator('.battle-mark__icon')).toHaveCSS('opacity', '0.5')
  await expect(marks.nth(2).locator('.battle-mark__icon')).toHaveCSS('opacity', '1')
  await fullRoundButton.focus()
  await expect(petTooltip.getByText('剩余 1 回合', { exact: true })).toBeVisible()
  const tooltipHint = petTooltip.getByText(presenceHint, { exact: true })
  await expect(tooltipHint).toBeVisible()
  await expect(tooltipHint).toBeInViewport({ ratio: 0.99 })
  await fullRoundButton.press('Escape')
  await expect(tooltip).toHaveCount(0)
  await historicalButton.hover()
  await expect(petTooltip.getByText('剩余 1 回合', { exact: true })).toBeVisible()
  await expect(marks.nth(0)).toHaveAccessibleDescription('剩余 初始目标方玩家行动 2 次')
  await marks.nth(0).hover()
  await expect(tooltip.getByText('剩余 初始目标方玩家行动 2 次', { exact: true })).toBeVisible()
  await expect(tooltip.getByText('以战报为准。', { exact: true })).toHaveCount(0)
  await marks.nth(1).hover()
  await expect(fieldTooltip.getByText('剩余 1 回合', { exact: true })).toBeVisible()
  await expect(marks.nth(1)).toHaveAccessibleDescription('剩余 1 回合')
  await marks.nth(2).hover()
  await expect(marks.nth(2)).toHaveAccessibleDescription('永久')
  await expect(tooltip.getByText('永久', { exact: true })).toBeVisible()
  const progress = page.getByRole('slider', { name: '回放进度' })
  await progress.hover()
  await expect(tooltip.getByText('永久', { exact: true })).toBeHidden()
  await marks.nth(3).hover()
  await expect(marks.nth(3)).toHaveAccessibleDescription('永久')
  await expect(tooltip.getByText('永久', { exact: true })).toBeVisible()
  await progress.press('ArrowRight')
  await marks.nth(0).hover()
  await expect(tooltip.getByText('剩余 初始目标方玩家行动 1 次', { exact: true })).toBeVisible()
  await expect(marks.nth(0).locator('.battle-mark__icon')).toHaveCSS('opacity', '0.5')
  await progress.press('ArrowRight')
  await expect(page.getByText('回合 3 / 4', { exact: true })).toBeVisible()
  await expect(fullRoundButton).toHaveAccessibleDescription(`剩余 1 回合。${presenceHint}`)
  await expect(historicalButton).toHaveAccessibleDescription(`剩余 1 回合。${presenceHint}`)
  await fullRoundButton.hover()
  await expect(petTooltip.getByText('剩余 1 回合', { exact: true })).toBeVisible()
  await marks.nth(0).hover()
  await expect(marks.nth(0)).toHaveAccessibleDescription('剩余 初始目标方玩家行动 0 次')
  await expect(tooltip.getByText('剩余 初始目标方玩家行动 0 次', { exact: true })).toBeVisible()
  await progress.press('End')
  await expect(appearance).toHaveCSS('transform', 'matrix(0.6, 0, 0, 0.6, 0, 0)')
  await expect(historicalButton).toHaveAccessibleDescription(`剩余 0 回合。${presenceHint}`)
  await expect(fullRoundButton).toHaveAccessibleDescription(`剩余 1 回合。${presenceHint}`)
  await marks.nth(1).hover()
  await expect(fieldTooltip.getByText('剩余 0 回合', { exact: true })).toBeVisible()
  await expect(marks.nth(1)).toHaveAccessibleDescription('剩余 0 回合')
  await progress.press('Home')
  await expect(appearance).toHaveCSS('transform', 'matrix(0.8, 0, 0, 0.8, 0, 0)')
})
