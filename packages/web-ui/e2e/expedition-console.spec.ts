import { expect, test } from 'playwright/test'

test('the development console replays a seeded expedition in an isolated checkpoint', async ({ page }) => {
  test.setTimeout(90_000)
  await page.goto('/expedition')
  await expect(page.getByRole('button', { name: '组建队伍', exact: true })).toBeVisible({ timeout: 45_000 })
  expect(await page.evaluate(() => typeof window.expeditionDev)).toBe('undefined')

  await page.goto('/expedition?expeditionDev=1')
  await expect.poll(() => page.evaluate(() => window.expeditionDev?.status().ready), { timeout: 45_000 }).toBe(true)
  const result = await page.evaluate(async () => {
    const dev = window.expeditionDev!
    const first = await dev.start('console-smoke')
    const offer = dev.road().offers[0]
    await dev.proceed(offer.key)
    const battle = dev.status().phase
    await dev.reset()
    const cleared = dev.snapshot()?.campaign.run === null
    const second = await dev.start('console-smoke')
    return { first, second, battle, cleared }
  })
  expect(result.first.owner.account).toBe('expedition-dev')
  expect(result.battle).toBe('battle')
  expect(result.cleared).toBe(true)
  expect(result.second).toEqual(result.first)
  expect(await page.evaluate(() => Object.keys(localStorage).filter(key => key.includes('expedition-dev')))).toEqual([])

  await page.goto('/expedition')
  await expect(page.getByRole('button', { name: '组建队伍', exact: true })).toBeVisible({ timeout: 45_000 })
  expect(await page.evaluate(() => typeof window.expeditionDev)).toBe('undefined')
})

test('debug cheats expose an off-schedule event and jump to the final encounter', async ({ page }) => {
  test.setTimeout(90_000)
  await page.goto('/expedition?expeditionDev=1')
  await expect.poll(() => page.evaluate(() => window.expeditionDev?.status().ready), { timeout: 45_000 }).toBe(true)
  const before = await page.evaluate(async () => {
    const dev = window.expeditionDev!
    await dev.start('console-cheats')
    await dev.jump(1)
    const cheated = await dev.cheat({
      coins: 9999,
      capsules: { master: 9 },
      relics: { battery: 2 },
      level: 50,
      hp: 0.5,
    })
    const natural = dev.road().event
    const listed = dev.events().find(event => event.id === 'shelter')
    const forced = dev.forceEvent('shelter')
    return { run: cheated.campaign.run, natural, listed, forced }
  })
  expect(before.run).toMatchObject({ wins: 1, coins: 9999, capsules: { master: 9 } })
  expect(before.run?.modifiers.relics.battery).toBe(2)
  expect(before.run?.team.every(member => member.level === 50 && member.hp === 0.5)).toBe(true)
  expect(before.natural).toBeUndefined()
  expect(before.listed?.available).toBe(true)
  expect(before.forced.id).toBe('shelter')
  await expect(page.getByText('林间泉眼', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: /饮水/ }).first().click()
  await expect
    .poll(() => page.evaluate(() => window.expeditionDev?.snapshot()?.campaign.run?.visit?.id))
    .toBe('shelter')

  const final = await page.evaluate(async () => {
    const dev = window.expeditionDev!
    const jumped = await dev.jump(59)
    const invalidJumpRejected = await dev.jump(60).then(
      () => false,
      () => true,
    )
    const { offers } = dev.road()
    const battle = await dev.proceed(offers[0].key)
    return { jumped: jumped.campaign.run, invalidJumpRejected, phase: battle.campaign.run?.phase }
  })
  expect(final.jumped).toMatchObject({ wins: 59, coins: 9999, capsules: { master: 9 } })
  expect(final.jumped?.path).toHaveLength(6)
  expect(final.jumped?.visit).toBeUndefined()
  expect(final.invalidJumpRejected).toBe(true)
  expect(final.phase).toMatchObject({ kind: 'battle', encounter: { kind: 'final' } })
})
