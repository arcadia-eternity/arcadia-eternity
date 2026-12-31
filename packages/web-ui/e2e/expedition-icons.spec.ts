import { expect, test } from 'playwright/test'

test('expedition gems and emblems load transparent artwork and missing gems show a fallback', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(async () => {
    const path = '/e2e/helpers/expedition-icons.ts'
    await (await import(path)).mountExpeditionIcons()
  })

  const images = new Map<string, string>()
  for (const name of [
    'gem',
    'emblem',
    'missing',
    'gift',
    'training.level',
    'nature.Adamant',
    'training.10',
    'training.15',
    'training.40',
    'training.iv.basic',
    'training.iv.medium',
    'training.iv.high',
    'training.iv.supreme',
    'flywheel',
    'yite-king-badge',
    'resonance-crystal',
    'star-circuit',
    'undying-flame',
    'dawn-feather',
    'war-furnace',
    'eternal-heart',
    'infinite-ring',
    'prism',
    'genesis-seed',
    'radar',
    'effort-amplifier',
    'incubator',
    'extension',
    'medical-amp',
    'advanced-catcher',
    'emblem-sensor',
    'scanner',
    'potential',
    'baton',
    'coin-bell',
    'treasure-bowl',
  ]) {
    const icon = page.locator(`[data-icon="${name}"] img`)
    await expect.poll(() => icon.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
    const { corner, pixels } = await icon.evaluate((image: HTMLImageElement) => {
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(image, 0, 0)
      return { corner: ctx.getImageData(0, 0, 1, 1).data[3], pixels: canvas.toDataURL() }
    })
    images.set(name, pixels)
    expect(corner).toBe(0)
  }
  await expect(page.locator('#expedition-icons svg')).toHaveCount(0)
  expect(images.get('missing')).toEqual(images.get('gift'))
  expect(new Set(images.values()).size).toBe(images.size - 1)
})
