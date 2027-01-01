import { expect, test, type Page } from 'playwright/test'
import { prepareLocalBattle } from './helpers/local-battle-fixture'

// Control the renderer callback while keeping the real battle page and preparation flow.
async function enterLoadingBattle(page: Page) {
  await prepareLocalBattle(page, 0, undefined, 'swf')
  await page.route(/\/src\/services\/animation\/player\.ts(?:\?|$)/, route =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `
      export function createAnimationPlayer({ layer }) {
        return {
          load() {
            layer.dataset.testid = 'controlled-player'
            return new Promise(resolve => layer.addEventListener('test-ready', () => resolve(['待机']), { once: true }))
          },
          configure() {},
          async setState() {},
          getState: () => '待机',
          supportsClip: () => false,
          dispose() {},
        }
      }
    `,
    }),
  )
  await page.goto('/local-battle')
  const start = page.getByRole('button', { name: '开始本地对战' })
  await expect(start).toBeEnabled({ timeout: 30000 })
  await page.clock.install()
  await start.click()
  await page.waitForURL(/\/battle\?dev=true/)
  await expect(page.getByTestId('controlled-player').first()).toBeAttached()
}

async function completeCallbacks(page: Page, index: number) {
  await page
    .getByTestId('controlled-player')
    .nth(index)
    .evaluate(renderer => renderer.dispatchEvent(new Event('test-ready')))
}

test('the loading indicator fits the battle viewport throughout its rotation', async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.addInitScript(() => localStorage.setItem('gameSetting.battleMotion', '"standard"'))
  // Keep the page in its real loading state without depending on a pet renderer.
  let releaseBackground!: () => void
  const background = new Promise<void>(resolve => (releaseBackground = resolve))
  await page.route(/\/src\/composition\/useBattlePreparation\.ts(?:\?|$)/, async route => {
    const response = await route.fetch()
    const source = await response.text()
    const startJob = 'const work = job.run();'
    expect(source).toContain(startJob)
    await route.fulfill({
      response,
      body: source.replace(
        startJob,
        `const work = job.id === 'background' ? fetch('/test-loading-background').then(() => job.run()) : job.run();`,
      ),
    })
  })
  await page.route('**/test-loading-background', async route => {
    await background
    await route.fulfill({ status: 204 })
  })
  await page.goto('/local-battle')
  await page.getByRole('button', { name: '开始本地对战' }).click()
  const overlay = page.getByTestId('battle-loading-overlay')
  try {
    await expect(overlay).toBeVisible()
    const overflow = await overlay.evaluate(root => {
      const sweep = root.querySelector('.battle-loading__gears img')!
      const [rotation] = sweep.getAnimations()
      if (!rotation) throw new Error('Loading indicator is not rotating')
      rotation.pause()
      const viewport = root.getBoundingClientRect()
      return [0, 1000, 2000, 3000].map(time => {
        rotation.currentTime = time
        const bounds = sweep.getBoundingClientRect()
        return [
          root.scrollWidth - root.clientWidth,
          root.scrollHeight - root.clientHeight,
          bounds.left >= viewport.left && bounds.right <= viewport.right,
          bounds.top >= viewport.top && bounds.bottom <= viewport.bottom,
        ]
      })
    })
    expect(overflow).toEqual(Array.from({ length: 4 }, () => [0, 0, true, true]))
    await overlay.screenshot({ path: testInfo.outputPath('battle-loading-resting.png'), animations: 'disabled' })
  } finally {
    releaseBackground()
  }
  await expect(overlay.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100')
  await expect(page.getByRole('button', { name: '战斗', exact: true })).toHaveCount(0)
  await expect(overlay).toHaveCount(0, { timeout: 30_000 })
  await expect(page.getByRole('button', { name: '战斗', exact: true })).toBeVisible()
})

test('waits for both renderer callbacks within the initial visual budget', async ({ page }) => {
  test.setTimeout(60000)
  await enterLoadingBattle(page)
  await expect(
    page.getByTestId('battle-loading-overlay').locator('li[data-state="loading"]').filter({ hasText: '首发精灵' }),
  ).toHaveText('首发精灵')
  await expect(page.getByTestId('controlled-player')).toHaveCount(2)
  await expect(page.getByTestId('battle-loading-overlay')).toBeVisible()
  await expect(page.getByRole('button', { name: '战斗', exact: true })).toHaveCount(0)
  await completeCallbacks(page, 0)
  await expect(page.getByTestId('pet-static-fallback')).toHaveCount(1)
  await expect(page.getByTestId('battle-loading-overlay')).toBeVisible()
  await expect(page.getByRole('button', { name: '战斗', exact: true })).toHaveCount(0)
  await completeCallbacks(page, 1)
  await page.clock.runFor(1200)
  await expect(page.getByTestId('battle-loading-overlay')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '战斗', exact: true })).toBeVisible()
})

test('a reserve emerges from the capsule with its prepared player from the first visible frame', async ({ page }) => {
  await enterLoadingBattle(page)
  await expect(page.getByTestId('controlled-player')).toHaveCount(2)
  await completeCallbacks(page, 0)
  await completeCallbacks(page, 1)
  await page.getByRole('button', { name: '换宠', exact: true }).click()
  const left = page.locator('.pet-render').first()
  const outgoing = await left.getByTestId('controlled-player').elementHandle()
  await page.getByRole('button', { name: '迪兰特', exact: true, disabled: false }).last().click()
  const { prepared, frames } = await left.evaluate(async (host, outgoing) => {
    const sprite = host.parentElement!.parentElement!
    const frames: boolean[] = []
    const nextFrame = () => new Promise(requestAnimationFrame)
    const reserve = () => Array.from(host.children).find(layer => layer !== outgoing)
    while (!reserve()) await nextFrame()
    const incoming = reserve()!
    const prepared = outgoing.isConnected
    while (outgoing.isConnected) await nextFrame()
    setTimeout(() => incoming.dispatchEvent(new Event('test-ready')), 150)
    while (true) {
      await nextFrame()
      const opacity = Number(getComputedStyle(sprite).opacity)
      if (opacity > 0)
        frames.push(incoming.isConnected && host.style.opacity === '1' && !sprite.querySelector('.battle-pet-fallback'))
      if (opacity === 1) return { prepared, frames }
    }
  }, outgoing)
  expect(prepared).toBe(true)
  expect(frames.length).toBeGreaterThan(0)
  expect(frames).not.toContain(false)
  await expect(page.getByTestId('controlled-player')).toHaveCount(2)
})

test('a stalled domain cannot hold the first turn or replay the ready handshake on recovery', async ({ page }) => {
  await prepareLocalBattle(page, 0, undefined, 'swf')
  const release = Promise.withResolvers<void>()
  const requests = new Set<string>()
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.route(/^https:\/\//, async route => {
    requests.add(route.request().url())
    await release.promise
    if (route.request().url().endsWith('.swf')) await route.abort('connectionreset')
    else await route.fallback()
  })
  await page.goto('/local-battle')
  await page.getByRole('button', { name: '开始本地对战' }).click()
  const skill = page.locator('[data-skill-base-id="skill_qili"]')
  try {
    await page.waitForURL(/\/battle\?dev=true/)
    await expect(skill).toBeEnabled()
    await expect(page.getByTestId('pet-static-fallback').locator('svg')).toHaveCount(2)
    await expect(page.getByTestId('battle-loading-overlay')).toHaveCount(0)
    expect([...requests].some(url => url.includes('/pet/'))).toBe(true)
    await skill.click()
    await expect(page.getByText('休罗斯 使用 气力').first()).toBeVisible()
    await expect(skill).toBeEnabled()
  } finally {
    release.resolve()
  }
  await expect(page.getByTestId('pet-static-fallback').locator('img')).toHaveCount(2)
  await expect(page.getByText('对战开始！', { exact: true })).toHaveCount(1)
  await expect(skill).toBeEnabled()
  expect(errors).toEqual([])
})

test('can switch to a reserve and act again when the media origin resets every request', async ({ page }) => {
  await prepareLocalBattle(page, 0, undefined, 'swf')
  const paths = new Set<string>()
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.route(/^https:\/\//, async route => {
    paths.add(new URL(route.request().url()).pathname)
    await route.abort('connectionreset')
  })
  await page.goto('/local-battle')
  await page.getByRole('button', { name: '开始本地对战', exact: true }).click()
  await expect(page.locator('[data-skill-base-id="skill_qili"]')).toBeEnabled()
  await page.getByRole('button', { name: '换宠', exact: true }).click()
  await page.getByRole('button', { name: '迪兰特', exact: true, disabled: false }).last().click()
  const log = page.locator('.battle-dock__log')
  await expect(log).toContainText('休罗斯 → 迪兰特')
  const skill = page.locator('[data-testid="skill-button"]:enabled').first()
  await skill.click()
  await expect(log).toContainText('迪兰特 使用')
  await expect(skill).toBeVisible()
  await expect(page.getByTestId('battle-loading-overlay')).toHaveCount(0)
  for (const part of ['/battleBackground/', '/sound/', '/vfx/skill/', '/png/pet/'])
    expect(
      [...paths].some(path => path.includes(part)),
      part,
    ).toBe(true)
  expect(errors).toEqual([])
})

for (const file of ['ruffle.js', '*.wasm']) {
  test(`losing ${file} keeps static starters and the first turn playable`, async ({ page }) => {
    await prepareLocalBattle(page, 0, undefined, 'swf', true)
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    const unavailable = `**/ruffle/${file}`
    await page.route(unavailable, route => route.abort('connectionreset'))
    const failed = page.waitForEvent('requestfailed', request => request.url().includes('/ruffle/'))
    await page.goto('/local-battle')
    await page.getByRole('button', { name: '开始本地对战' }).click()
    expect((await failed).url()).toMatch(file === 'ruffle.js' ? /ruffle\.js$/ : /\.wasm$/)
    await expect(page.getByTestId('pet-static-fallback').locator('img')).toHaveCount(2)
    const skill = page.locator('[data-skill-base-id="skill_qili"]')
    await skill.click()
    await expect(page.getByText('休罗斯 使用 气力').first()).toBeVisible()
    await expect(skill).toBeEnabled()
    expect(errors).toEqual([])
  })
}

for (const status of [404, 500, 504]) {
  test(`a single ${status} portrait falls back without blocking the next turn`, async ({ page }) => {
    await prepareLocalBattle(page)
    let failed: string | undefined
    await page.route('**/png/pet/*.png', async route => {
      failed ??= route.request().url()
      if (route.request().url() === failed) await route.fulfill({ status })
      else await route.fallback()
    })
    await page.goto('/local-battle')
    await page.getByRole('button', { name: '开始本地对战' }).click()
    const skill = page.locator('[data-skill-base-id="skill_qili"]')
    await expect(skill).toBeEnabled()
    expect(failed).toBeTruthy()
    await expect(page.getByTestId('pet-static-fallback')).toHaveCount(2)
    await skill.click()
    await expect(page.getByText('休罗斯 使用 气力').first()).toBeVisible()
    await expect(skill).toBeEnabled()
  })
}

test('degrades a timed-out sprite and restores it without restarting the battle UI', async ({ page }) => {
  test.setTimeout(60000)
  await enterLoadingBattle(page)
  await page.clock.runFor(8000)
  await expect(page.getByTestId('battle-loading-overlay')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '战斗', exact: true })).toBeVisible()
  await page.clock.runFor(5000)
  await expect(page.getByTestId('controlled-player')).toHaveCount(2)
  await completeCallbacks(page, 1)
  await page.clock.runFor(1500)
  await expect(page.getByTestId('battle-loading-overlay')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '战斗', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '换宠', exact: true }).click()
  const fallback = page.getByTestId('pet-static-fallback')
  await expect(fallback).toHaveCount(1)
  await completeCallbacks(page, 0)
  await expect(fallback).toHaveCount(0)
  await expect(page.getByTestId('battle-loading-overlay')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '换宠', exact: true })).toHaveAttribute('aria-pressed', 'true')
})

test('image mode plays status glow and attack waves without mounting an SWF player', async ({ page }) => {
  test.setTimeout(60000)
  await prepareLocalBattle(page)
  await page.goto('/local-battle')
  const swfPlayer = await page.evaluateHandle(() => {
    const selector = 'iframe[title="精灵动画"]'
    let mounted = !!document.querySelector(selector)
    const observer = new MutationObserver(records => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node instanceof Element && (node.matches(selector) || node.querySelector(selector))) mounted = true
        }
      }
    })
    observer.observe(document.body, { childList: true, subtree: true })
    return () => {
      observer.disconnect()
      return mounted
    }
  })
  await page.getByRole('button', { name: '开始本地对战' }).click()
  await page.waitForURL(/\/battle\?dev=true/)
  await expect(page.getByRole('button', { name: '战斗', exact: true })).toBeVisible()
  const portraits = page.getByTestId('pet-static-fallback').getByRole('img', { name: '精灵静态形象' })
  await expect(portraits).toHaveCount(2)
  const status = page.locator('[data-skill-base-id="skill_qili"]')
  await expect(status).toBeEnabled()
  await status.click()
  await expect(page.locator('[data-battle-effect="skill-glow"] svg')).toBeVisible()
  await expect(status).toBeEnabled({ timeout: 30000 })
  await page.getByTestId('skill-button').filter({ hasText: '奋力突破' }).click()
  await expect(page.locator('[data-battle-effect="skill-wave"] svg').first()).toBeVisible()
  await expect(page.locator('[data-battle-effect="damage"]').first()).toBeAttached()
  await expect(status).toBeEnabled({ timeout: 30000 })
  await expect(portraits).toHaveCount(2)
  expect(await swfPlayer.evaluate(wasMounted => wasMounted())).toBe(false)
})

for (const source of ['local', 'online'] as const) {
  test(`${source} image battle handles a socket disconnect during an attack`, async ({ page }) => {
    test.setTimeout(60000)
    await page.routeWebSocket(/\/socket\.io\//, socket => socket.close())
    await prepareLocalBattle(page)
    await page.goto('/local-battle')
    await page.getByRole('button', { name: '开始本地对战' }).click()
    await page.waitForURL(/\/battle\?dev=true/)
    const status = page.locator('[data-skill-base-id="skill_qili"]')
    await expect(status).toBeEnabled()

    // Keep the real Worker, controller and queue. Replace the whole shallowRef to
    // notify the page and hold the snapshot so the synchronization gate is observable.
    const connection = await page.evaluateHandle(async source => {
      const clientPath = '/src/stores/battleClient.ts'
      const battlePath = '/src/stores/battle.ts'
      const { useBattleClientStore } = await import(/* @vite-ignore */ clientPath)
      const { useBattleStore } = await import(/* @vite-ignore */ battlePath)
      const client = useBattleClientStore()
      const battle = useBattleStore()
      const set = (status: 'connected' | 'disconnected') => {
        client._instance = { currentState: { status, matchmaking: 'idle', battle: 'active' } }
      }
      set('connected')
      battle.battleSource = source
      const system = battle.battleInterface
      const read = system.getState.bind(system)
      let reads = 0
      let release!: () => void
      const gate = new Promise<void>(resolve => (release = resolve))
      system.getState = async (...args: unknown[]) => {
        reads++
        await gate
        return read(...args)
      }
      return { set, release, reads: () => reads }
    }, source)

    const wave = page.locator('[data-battle-effect="skill-wave"]')
    const notice = page.locator('.battle-notice--error')
    await page.getByTestId('skill-button').filter({ hasText: '奋力突破' }).click()
    const attack = wave.locator('svg').first()
    await expect(attack).toBeVisible()
    // Check the same wave in the same JavaScript turn so a natural animation
    // completion cannot satisfy the disconnect assertion.
    const interrupted = await attack.evaluate((effect, probe) => {
      probe.set('disconnected')
      return !effect.isConnected
    }, connection)
    expect(interrupted).toBe(source === 'online')
    if (source === 'online') {
      await expect(notice).toContainText('连接已断开')
      await expect(wave).toHaveCount(0)
      await expect(status).toBeDisabled()
      await connection.evaluate(probe => probe.set('connected'))
      await expect.poll(() => connection.evaluate(probe => probe.reads())).toBe(1)
      await expect(notice).toBeVisible()
      await expect(status).toBeDisabled()
      await connection.evaluate(probe => probe.release())
    } else {
      await expect(notice).toHaveCount(0)
      await expect(status).toBeEnabled({ timeout: 30000 })
      await connection.evaluate(probe => probe.set('connected'))
      expect(await connection.evaluate(probe => probe.reads())).toBe(0)
    }
    await expect(notice).toHaveCount(0)
    await expect(status).toBeEnabled({ timeout: 30000 })
    await status.click()
    await expect(page.locator('[data-battle-effect="skill-glow"] svg')).toBeVisible()
    await expect(status).toBeEnabled({ timeout: 30000 })
    await expect(page.getByTestId('pet-static-fallback')).toHaveCount(2)
  })
}
