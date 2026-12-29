import { expect, test } from 'playwright/test'
import { prepareLocalBattle } from './helpers/local-battle-fixture'

// Run against a production preview with PLAYWRIGHT_CHROMIUM_PATH and playwright.external.config.ts.
// Playwright's role selectors themselves require Element.checkVisibility on recent versions.
test('legacy Chromium completes the first expedition action', async ({ page }) => {
  test.skip(!process.env.PLAYWRIGHT_CHROMIUM_PATH, 'Requires an explicit legacy Chromium binary')
  test.setTimeout(180_000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await prepareLocalBattle(page)
  if (process.env.PLAYWRIGHT_STALL_FRAMES === '1') {
    // Install before GSAP captures rAF. Poll with timers so the test itself can still advance.
    await page.addInitScript(() => {
      window.requestAnimationFrame = () => 1
    })
  }
  await page.goto('/expedition')
  for (const action of ['组建队伍', '选择三主宠', '出发', '下一战', '拍打']) {
    const button = await page.waitForFunction(
      label => {
        const target =
          label === '拍打'
            ? document.querySelector<HTMLButtonElement>('[data-skill-base-id="skill_paida"]')
            : Array.from(document.querySelectorAll('button')).find(b => b.innerText.trim() === label)
        return target && !target.disabled && target.getBoundingClientRect().width ? target : null
      },
      action,
      { timeout: 90_000, polling: 200 },
    )
    await button.evaluate(target => target.click())
  }
  await page.waitForFunction(() => document.body.innerText.includes('使用 拍打'), null, { polling: 200 })
  expect(errors).toEqual([])
})
