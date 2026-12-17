import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { createServer } from 'vite'
import { _electron, expect } from 'playwright/test'
import assert from 'node:assert/strict'
const require = createRequire(import.meta.url)
const root = await mkdtemp(join(tmpdir(), 'arcadia-expedition-desktop-'))
const data = join(root, 'profile')
const entry = join(root, 'entry.mjs')
const main = new URL('../electron/main.ts', import.meta.url).href
const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE
const errors = []
let server
async function session(resume) {
  const application = await _electron.launch({
    executablePath: require('electron'),
    args: [entry],
    env,
    timeout: 30000,
  })
  try {
    const page = await application.firstWindow({ timeout: 120000 })
    assert.equal(await application.evaluate(({ app }) => app.getPath('userData')), data)
    page.on('pageerror', e => errors.push(e.message))
    await page.goto(env.ARCADIA_ELECTRON_DEV_SERVER_URL + '/expedition')
    assert.ok(await page.evaluate(() => !!window.arcadiaDesktop))
    const button = name => page.getByRole('button', { name, exact: typeof name === 'string' })
    const next = resume ? button(/继续远征/) : button('组建队伍')
    const error = page.getByRole('alert')
    await next.or(error).first().waitFor({ timeout: 90000 })
    if (await error.isVisible()) throw Error(await error.innerText())
    await next.click()
    if (!resume) {
      await button('出发').click()
      await page.locator('.path-choice').first().click()
    }
    await expect(page.locator('[data-skill-base-id]:enabled').first()).toBeVisible({ timeout: 90000 })
    const label = await page.locator('.battle-status--right .battle-status__name').innerText()
    assert.ok(label.trim())
    assert.deepEqual(errors, [])
    return label
  } finally {
    await application.close()
  }
}

try {
  await mkdir(data)
  await writeFile(
    entry,
    `import {app} from 'electron';app.setPath('userData',${JSON.stringify(data)});await import(${JSON.stringify(main)});`,
  )
  server = await createServer({
    configFile: 'vite.offline.config.ts',
    server: { host: '127.0.0.1', port: 5186, hmr: false, watch: null },
  })
  await server.listen()
  env.ARCADIA_ELECTRON_DEV_SERVER_URL = server.resolvedUrls.local[0].replace(/\/$/, '')
  const original = await session(false)
  assert.equal(await session(true), original)
  console.log('Electron expedition verified across restart:', original)
} finally {
  await server?.close()
  await rm(root, { recursive: true, force: true })
}
