import { installSkin } from './install-skin'
import { expect, type BrowserContext, type Page } from 'playwright/test'
import { getDefaultTeam } from '../../src/services/defaultTeam'

const key = 'online-style#guest'
export async function selectUninstalledSkin(context: BrowserContext) {
  const team = getDefaultTeam()
  team.pets[0].skinId = key
  await context.addInitScript(team => {
    if (window === window.top && !localStorage.getItem('petStorage'))
      localStorage.setItem(
        'petStorage',
        JSON.stringify({ storage: [], teams: [team], currentTeamIndex: 0, lastMatchingConfig: null }),
      )
  }, team)
}

export async function installOpponentSkin(page: Page) {
  await installSkin(page, {
    format: 'arcadia.skins.v2',
    name: 'online-style',
    version: '1.0.0',
    license: 'UNLICENSED',
    resources: [],
    skins: [{ id: 'guest', name: '访客', species: 'pet_xiuluosi', scale: 0.8 }],
  })
  await page.goto('/')
  await expect(page.getByTestId('create-private-room-button')).toBeEnabled({ timeout: 30000 })
}

export async function checkOpponentSkin(host: Page, guest: Page) {
  await expect(host.locator('[data-skin]')).toHaveCount(0)
  await expect(guest.locator('[data-skin="' + key + '"]')).toBeVisible()
}
