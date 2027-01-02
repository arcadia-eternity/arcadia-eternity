import assert from 'node:assert/strict'
import { chromium, expect } from 'playwright/test'
import { toyCdnKind } from './toy-media-profile.mjs'

export function launchToyBrowser() {
  return chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH })
}

// CDN permissions cover assets only. In particular, a .swf URL is never a valid page or script.
export function toyMediaRequest(request) {
  if (request.isNavigationRequest() || request.method() !== 'GET') return
  if (!['fetch', 'xhr', 'image', 'media'].includes(request.resourceType())) return
  return toyCdnKind(request.url())
}

// Playwright CSS locators include hidden controls and open shadow roots.
export async function checkToyLinks(page) {
  const external = await page.locator('a,area,form[action],[formaction],base[href]').evaluateAll(nodes => {
    const failures = []
    for (const node of nodes) {
      for (const attr of ['href', 'xlink:href', 'action', 'formaction']) {
        const raw = node.getAttribute(attr)
        if (raw === null) continue
        // Arena ticket downloads are generated locally.
        if (node.matches('a[download]') && raw.startsWith('data:image/png;base64,')) continue
        const url = new URL(raw, node.baseURI)
        if (url.origin !== location.origin || !['https:', 'http:', 'blob:'].includes(url.protocol))
          failures.push(node.localName + '[' + attr + '] ' + url.protocol + '//' + url.host)
      }
    }
    return failures
  })
  assert.deepEqual(external, [], 'Toy contains external navigation: ' + external.join(', '))
}

export async function checkToyPlayerError(page) {
  // Invalid options force Ruffle's error UI without a network request.
  await page.evaluate(async () => {
    const probe = window.RufflePlayer.newest().createPlayer()
    probe.id = 'failed-player'
    document.body.append(probe)
    await probe
      .ruffle()
      .load({})
      .catch(() => {})
  })
  try {
    await expect(page.locator('#failed-player #panic-view-details')).toHaveCount(1)
    await checkToyLinks(page)
  } finally {
    await page.locator('#failed-player').evaluate(player => player.remove())
  }
}
