import { expect, test } from 'playwright/test'

test('expedition gems and emblems load transparent artwork and missing gems show a fallback', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(async () => {
    const path = '/e2e/helpers/expedition-icons.ts'
    await (await import(path)).mountExpeditionIcons()
  })

  for (const name of ['gem', 'emblem']) {
    const icon = page.locator(`[data-icon="${name}"] img`)
    await expect.poll(() => icon.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
    const corner = await icon.evaluate((image: HTMLImageElement) => {
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(image, 0, 0)
      return ctx.getImageData(0, 0, 1, 1).data[3]
    })
    expect(corner).toBe(0)
  }
  await expect(page.locator('[data-icon="gem"] .badge')).toBeVisible()
  await expect(page.locator('[data-icon="missing"] img')).toHaveCount(0)
  await expect(page.locator('[data-icon="missing"] svg:not(.badge)')).toBeVisible()
})
