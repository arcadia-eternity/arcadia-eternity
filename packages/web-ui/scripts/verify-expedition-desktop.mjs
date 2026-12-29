// pnpm verify:expedition:desktop [--installer /absolute/path/to/installer]
// The default is still the development smoke test. --installer never loads Vite.
import { createReadStream } from 'node:fs'
import { mkdtemp, mkdir, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { promisify } from 'node:util'
import { execFile } from 'node:child_process'
import { _electron, expect } from 'playwright/test'
import assert from 'node:assert/strict'
import { sha256StreamHex } from '../../const/src/sha256.ts'
import { createDesktopInstallerWorkspace } from '../../../scripts/desktop-installer-artifacts.mjs'
import { shutdownDesktopProcess } from '../../../scripts/desktop-acceptance-process.mjs'

const require = createRequire(import.meta.url)
const [flag, installer, ...rest] = process.argv.slice(2)
if (flag && (flag !== '--installer' || !installer || rest.length)) throw Error('Expected --installer <installer>')
const env = { ...process.env }
for (const key of ['ELECTRON_RUN_AS_NODE', 'ARCADIA_ELECTRON_DEV_SERVER_URL', 'NODE_OPTIONS', 'NODE_TEST_CONTEXT'])
  delete env[key]

async function session({ executable, argsPrefix, profileDir, installedRoot }, resume) {
  const application = await _electron.launch({
    executablePath: executable,
    args: [...argsPrefix, '--user-data-dir=' + profileDir],
    cwd: installedRoot,
    env,
    timeout: 60000,
  })
  const errors = []
  const ports = []
  try {
    const page = await application.firstWindow({ timeout: 180000 })
    page.on('pageerror', e => errors.push(e.message))
    if (installer) await page.waitForURL(/^arcadia-client:\/\/app\//, { waitUntil: 'domcontentloaded' })
    const identity = await application.evaluate(({ app }) => ({
      userData: app.getPath('userData'),
      sessionData: app.getPath('sessionData'),
      packaged: app.isPackaged,
      path: app.getAppPath(),
      version: app.getVersion(),
      executable: process.execPath,
    }))
    for (const location of [identity.userData, identity.sessionData])
      assert.equal(await realpath(location), await realpath(profileDir))
    assert.equal(identity.packaged, Boolean(installer))
    if (installer) {
      assert.match(identity.path, /[/\\]app\.asar$/)
      if (process.platform === 'darwin') assert.equal(await realpath(identity.executable), await realpath(executable))
    }
    console.log('Desktop launch', { resume, ...identity })
    const url = installer ? 'arcadia-client://app' : env.ARCADIA_ELECTRON_DEV_SERVER_URL
    await page.goto(url + '/expedition')
    assert.ok(await page.evaluate(() => !!window.arcadiaDesktop))
    const port = await page.evaluate(() => window.arcadiaDesktop.getLocalServerPort())
    if (port) ports.push(port)
    const button = name => page.getByRole('button', { name, exact: typeof name === 'string' })
    const next = resume ? button(/继续远征/) : button('组建队伍')
    const error = page.getByRole('alert')
    await next.or(error).first().waitFor({ timeout: 90000 })
    if (await error.isVisible()) throw Error(await error.innerText())
    await next.click()
    if (!resume) {
      await button('选择三主宠').click()
      await button('出发').click()
      await button('下一战').click()
    }
    const round = page.locator('.battle-hud__round strong')
    const move = page.locator('[data-skill-base-id]:enabled').first()
    await expect(move).toBeVisible({ timeout: 90000 })
    await expect(round).toHaveText('1')
    const label = await page.locator('.battle-status--right .battle-status__name').innerText()
    assert.ok(label.trim())
    const state = {
      label,
      round: await round.innerText(),
      skills: await page
        .locator('[data-skill-base-id]:enabled')
        .evaluateAll(nodes => nodes.map(n => n.dataset.skillBaseId)),
    }
    if (resume) {
      const secondRound = round.filter({ hasText: /^2$/ })
      const supplies = page.getByRole('heading', { name: '战后补给', exact: true })
      await move.click()
      await expect
        .poll(
          async () => {
            if ((await button('放弃捕捉').isVisible()) || (await supplies.isVisible())) return 'settled'
            return (await secondRound.isVisible()) && (await move.isVisible()) ? 'decision' : 'pending'
          },
          { timeout: 60000 },
        )
        .not.toBe('pending')
    }
    assert.deepEqual(errors, [])
    return state
  } finally {
    const exit = await shutdownDesktopProcess({
      child: application.process(),
      ports,
      quit: () => application.evaluate(({ app }) => app.quit()),
    })
    console.log('Desktop shutdown', exit)
    assert.equal(exit.forced, false)
    assert.equal(exit.exitCode, 0)
  }
}

async function restart(installation) {
  const original = await session(installation, false)
  assert.deepEqual(await session(installation, true), original)
  console.log('Electron expedition verified across restart:', original)
}

async function verifyInstaller(artifact) {
  const product = require('../package.json').build.productName
  const options = {
    darwin: { format: 'mac-dmg', executableRelativePath: product + '.app/Contents/MacOS/' + product },
    win32: { format: 'win-zip', executableRelativePath: product + '.exe' },
    linux: { format: 'appimage' },
  }[process.platform]
  if (!options) throw Error('Unsupported desktop platform')
  const sha256 = await sha256StreamHex(createReadStream(artifact))
  console.log('Installer', { artifact, sha256 })
  const workspace = await createDesktopInstallerWorkspace()
  try {
    await workspace.install({
      ...options,
      artifact,
      sha256,
      accept: async installation => {
        if (installation.format === 'mac-dmg')
          await promisify(execFile)(
            '/usr/bin/codesign',
            ['--verify', '--deep', '--strict', resolve(installation.executable, '../../..')],
            { timeout: 120000 },
          )
        await restart(installation)
      },
    })
  } finally {
    await workspace.close()
  }
}

async function verifyDevelopment() {
  const { createServer } = await import('vite')
  const root = await mkdtemp(join(tmpdir(), 'arcadia-expedition-desktop-'))
  let server
  let preserve = false
  try {
    const profileDir = join(root, 'profile')
    const entry = join(root, 'entry.mjs')
    await mkdir(profileDir)
    await writeFile(entry, 'await import(' + JSON.stringify(new URL('../electron/main.ts', import.meta.url).href) + ')')
    server = await createServer({
      configFile: 'vite.offline.config.ts',
      server: { host: '127.0.0.1', port: 5186, hmr: false, watch: null },
    })
    await server.listen()
    env.ARCADIA_ELECTRON_DEV_SERVER_URL = server.resolvedUrls.local[0].replace(/\/$/, '')
    await restart({ executable: require('electron'), argsPrefix: [entry], profileDir })
  } catch (error) {
    preserve = error.preserveInstallerWorkspace === true
    throw error
  } finally {
    await server?.close()
    if (!preserve) await rm(root, { recursive: true, force: true })
  }
}

if (installer) await verifyInstaller(resolve(installer))
else await verifyDevelopment()
