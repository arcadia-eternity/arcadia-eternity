import { browserSandboxStartup } from '@arcadia-eternity/battle/sandbox'
import { expect, test, type Page } from 'playwright/test'
import { prepareLocalBattle } from './local-battle-fixture'
import { config, groups } from '../../../expedition/test/base'

export async function setupExpeditionBattle(page: Page, missFirst = false) {
  test.setTimeout(120_000 + browserSandboxStartup.initializeMs)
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
  const read = await openBattle(page, missFirst)
  await expect(page.locator('.battle-shell')).toBeVisible({ timeout: browserSandboxStartup.initializeMs })
  return { read, media, errors, downloadCount: () => downloads }
}

export async function openBattle(page: Page, missFirst: boolean) {
  await page.goto('/expedition')
  await expect(page.getByRole('button', { name: '组建队伍', exact: true })).toBeVisible({ timeout: 90_000 })
  return page.evaluateHandle(
    async pack => {
      const path = '/e2e/helpers/expedition-route.ts'
      return (await import(path)).start(pack)
    },
    { groups, config, missFirst },
  )
}
