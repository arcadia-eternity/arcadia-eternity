import { PROTOCOL_VERSION } from '@arcadia-eternity/protocol'
import { readPersistedTeam } from './helpers/profile'
import { expect, test, type Page } from 'playwright/test'
import { readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createSingleProcessApp } from '../../server/src/runtime/app'
import { createNpmFixture } from '../../server/test/fixtures/npm'
import { emptyNpmContentHost, prepareNpmProject } from '@arcadia-eternity/pack-loader/node'
import {
  environmentVersion,
  gameplayRevision,
  buildDisplayCatalog,
  buildDisplayLocales,
  mapPresentationResources,
} from '@arcadia-eternity/pack-loader/native'
import { createLocalContentSessions } from '../electron/local-content-sessions.ts'
import { createPersonalEnvironmentBundle, encodePersonalEnvironmentBundle } from '../src/services/personalEnvironment'

// Production distribution only: no Vite, request interception, injected browser state, or debug-store access.
test.skip(process.env.PLAYWRIGHT_PERSONAL_ENVIRONMENT !== '1', 'Requires the built paired website distribution')

async function makeSharedEnvironment(directory: string, installedDirectory: string, output: string) {
  const dataFile = join(installedDirectory, 'content.json')
  const data = JSON.parse(await readFile(dataFile, 'utf8'))
  data.data.species[0].baseStats.hp = 10
  data.data.skills[0].power = 120
  data.data.skills[0].name = '私人冲击'
  await writeFile(dataFile, JSON.stringify(data))
  const presentationFile = join(installedDirectory, 'dist/presentation.json')
  const presentation = JSON.parse(await readFile(presentationFile, 'utf8'))
  presentation.bindings[0].battle = { renderer: 'image', source: 'icon' }
  presentation.resources = presentation.resources.filter((resource: { kind: string }) => resource.kind === 'file')
  await writeFile(presentationFile, JSON.stringify(presentation))
  const sessions = createLocalContentSessions({
    library: { acquireProject: async () => ({ directory, release: async () => {} }) },
    load: async () => ({
      host: emptyNpmContentHost,
      prepareNpmProject,
      environmentVersion,
      gameplayRevision,
      buildDisplayCatalog,
      buildDisplayLocales,
      mapPresentationResources,
    }),
    assetUrl: (token: string, hash: string) => `http://localhost/local-content/${token}/${hash}`,
  })
  try {
    // This author-side capture is the actual desktop capture path; the official server never receives its directory.
    const capture = await sessions.capturePersonalEnvironment('personal-e2e-author')
    const bundle = await createPersonalEnvironmentBundle(capture)
    await writeFile(output, encodePersonalEnvironmentBundle(bundle))
    return bundle
  } finally {
    await sessions.close()
  }
}

async function formCustomTeam(page: Page) {
  await page.getByRole('link', { name: '编辑队伍', exact: true }).click()
  await expect(page.getByRole('heading', { name: '队伍编辑器', exact: true })).toBeVisible()
  const personalBefore = await readPersistedTeam(page)
  const spread = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }
  const team = {
    version: 2,
    name: '私人测试队',
    pets: [
      {
        name: '展示精灵',
        species: 'example-slow:pet',
        level: 100,
        nature: 'Hardy',
        ivs: spread,
        evs: spread,
        skills: ['example-slow:strike'],
      },
    ],
  }
  async function importTeam() {
    const chooser = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: '导入', exact: true }).click()
    await (
      await chooser
    ).setFiles({ name: 'team.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(team)) })
    await page.getByRole('button', { name: '替换', exact: true }).click()
  }
  await importTeam()
  await page.getByRole('button', { name: '撤销本场导入', exact: true }).click()
  await expect(page.getByRole('button', { name: '撤销本场导入', exact: true })).toHaveCount(0)
  await importTeam()
  await expect(page.getByPlaceholder('输入精灵名称')).toHaveValue('展示精灵')
  await page.getByRole('button', { name: '用于本场', exact: true }).click()
  await expect(page).toHaveURL(/\/room\//)
  expect(await readPersistedTeam(page)).toEqual(personalBefore)
}

test('unpublished personal environment stays on two consenting clients through a real battle and rematch', async ({
  browser,
}, testInfo) => {
  test.setTimeout(420_000)
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  const fixture = await createNpmFixture({ presentation: true, includeCatalog: true })
  const app = createSingleProcessApp({ host: '127.0.0.1', port: 0, webRoot: resolve(root, 'dist/web') })
  const contexts = await Promise.all([browser.newContext(), browser.newContext()])
  await Promise.all(
    contexts.map(context => context.tracing.start({ screenshots: true, snapshots: true, sources: true })),
  )
  const pages = await Promise.all(contexts.map(context => context.newPage()))
  const [host, guest] = pages
  const requests: { client: string; url: string; method: string }[] = []
  const frames: { client: string; direction: string; event: string; payload: unknown }[] = []
  const errors: { client: string; message: string }[] = []
  const workers: { at: number; workers: number; active: number; preparing: number; environmentIds: string[] }[] = []
  const sockets = new Set<string>()
  const sampleWorkers = () =>
    workers.push({
      at: Date.now(),
      ...app.rooms.battleWorkerStats,
      environmentIds: app.environments.list().map(environment => environment.id),
    })
  const unavailableScenes: { client: string; url: string }[] = []
  let sampler: ReturnType<typeof setInterval> | undefined
  let complete = false
  for (const [index, page] of pages.entries()) {
    const client = index === 0 ? 'host' : 'guest'
    page.on('request', request => requests.push({ client, url: request.url(), method: request.method() }))
    page.on('pageerror', error => errors.push({ client, message: error.message }))
    page.on('console', message => {
      if (message.type() !== 'error') return
      const url = message.location().url
      if (
        message.text().startsWith('Failed to load resource:') &&
        /^https:\/\/seer2-resource\.yuuinih\.com\/png\/battleBackground\/[\w-]+\.png$/.test(url)
      ) {
        unavailableScenes.push({ client, url })
      } else {
        errors.push({ client, message: message.text() })
      }
    })
    page.on('websocket', socket => {
      sockets.add(client)
      for (const direction of ['sent', 'received'] as const)
        socket.on(direction === 'sent' ? 'framesent' : 'framereceived', frame => {
          const text = typeof frame.payload === 'string' ? frame.payload : frame.payload.toString()
          // Socket.IO event frames only. Authentication frames and credentials are deliberately not retained.
          const match = /^42\d*(\[.*\])$/s.exec(text)
          if (!match) return
          const [event, payload] = JSON.parse(match[1])
          frames.push({ client, direction, event, payload })
        })
    })
  }
  try {
    const bundleFile = testInfo.outputPath('shared-personal.arcadia.json')
    const bundle = await makeSharedEnvironment(fixture.directory, fixture.installedDirectory, bundleFile)
    console.log('Author captured portable environment', bundle.descriptor.id)
    await app.start()
    sampleWorkers()
    sampler = setInterval(sampleWorkers, 100)
    const origin = `http://127.0.0.1:${app.address!.port}`
    const initialCatalog = app.environments.list().map(environment => environment.id)
    expect(app.environments.list()).toMatchObject([
      { isDefault: true, packages: [{ name: '@arcadia-eternity/data-pack-base' }] },
    ])
    for (const page of pages) {
      await page.goto(origin)
      await expect(page.getByTestId('create-private-room-button')).toBeEnabled({ timeout: 30_000 })
      expect(await page.evaluate(() => '__APP_DEBUG__' in window)).toBe(false)
    }
    await expect.poll(() => sockets.size).toBe(2)
    await host.getByTestId('create-private-room-button').click()
    const dialog = host.getByRole('dialog')
    for (const option of ['房主运行对战', '我的环境', 'Relay']) {
      await dialog.getByText(option, { exact: true }).click()
      await expect(dialog.getByRole('radio', { name: option, exact: true })).toBeChecked()
    }
    await expect(host.getByTestId('confirm-create-private-room-button')).toBeDisabled()
    await dialog.getByLabel('私人环境文件', { exact: true }).setInputFiles(bundleFile)
    await expect(dialog.getByText('已接受此版本', { exact: true })).toBeVisible({ timeout: 30_000 })
    await host.getByTestId('confirm-create-private-room-button').click()
    await expect(host).toHaveURL(/\/room\/[^/?#]+/, { timeout: 30_000 })
    const room = host.url()
    console.log('Host created personal Challenge', room)
    const create = frames.find(
      frame => frame.client === 'host' && frame.direction === 'sent' && frame.event === 'createPrivateRoom',
    )
    expect(create).toBeDefined()
    const payload = create!.payload as Record<string, unknown>
    expect(Object.keys(payload).sort()).toEqual([
      'config',
      'environmentShare',
      'expectedRuntime',
      'personalEnvironment',
    ])
    expect(payload.config).toMatchObject({ battleMode: 'p2p', p2pTransport: 'relay' })
    expect(payload.config).not.toHaveProperty('timerConfig')
    expect(payload.personalEnvironment).toEqual({
      kind: 'personal',
      protocolVersion: PROTOCOL_VERSION,
      descriptor: bundle.descriptor,
      rules: bundle.rules,
      source: { kind: 'file', name: 'shared-personal.arcadia.json' },
    })
    expect(JSON.stringify(payload)).not.toContain(
      JSON.stringify(bundle.environment.modules[0].artifact.source).slice(1, -1),
    )
    expect(Object.keys(payload)).not.toContain('environment')
    expect(Object.keys(payload)).not.toContain('assets')
    expect(Object.keys(payload)).not.toContain('archive')
    expect(JSON.stringify(payload).length).toBeLessThan(64 * 1024)
    await guest.goto(room)
    await expect(guest.getByText('请确认来源后，选择文件或下载环境。', { exact: true })).toBeVisible()
    await expect(guest.getByText('已接受此版本', { exact: true })).toHaveCount(0)
    await expect(guest.getByText('玩家 (2/2)', { exact: true })).toBeVisible()
    expect(requests.some(request => request.url.includes(bundle.descriptor.id))).toBe(false)
    await guest.screenshot({ path: testInfo.outputPath('guest-before-consent.png'), fullPage: true })
    const download = host.waitForEvent('download')
    await host.getByRole('button', { name: '导出已接受的环境', exact: true }).click()
    const exportedFile = testInfo.outputPath('host-export.arcadia.json')
    await (await download).saveAs(exportedFile)
    await guest.getByLabel('私人环境文件', { exact: true }).setInputFiles(exportedFile)
    await expect(guest.getByText('已接受此版本', { exact: true })).toBeVisible({ timeout: 30_000 })
    await guest.reload()
    await expect(guest.getByText('已接受此版本', { exact: true })).toHaveCount(0)
    const direct = process.env.PLAYWRIGHT_ROOM_TRANSFER === 'webrtc'
    await guest
      .getByRole('button', { name: direct ? '获取本房环境' : '中转获取（最多 8 MiB）', exact: true })
      .click({ timeout: 30_000, noWaitAfter: true })
    await expect(guest.getByText('已接受此版本', { exact: true })).toBeVisible({ timeout: 90_000 })
    expect(
      frames.some(frame => frame.event === (direct ? 'privateRoomEnvironmentSignal' : 'privateRoomEnvironmentRelay')),
    ).toBe(true)
    console.log('Guest accepted both the exported file and the room transfer')
    await guest.getByRole('button', { name: '保存本房环境', exact: true }).click()
    await expect(guest.getByRole('button', { name: '已保存本房环境' })).toBeDisabled()
    for (const page of pages) {
      await expect(page.getByTestId('room-environment')).toContainText('@arcadia-example/slow')
      await formCustomTeam(page)
    }
    const ended = (page: Page) =>
      page.getByText('胜利！', { exact: true }).or(page.getByText('失败...', { exact: true }))
    const skill = (page: Page) => page.locator('button').filter({ hasText: '私人冲击' }).first()
    const playBattle = async (round: number) => {
      const firstSceneFailure = unavailableScenes.length
      console.log('Preparing battle', round)
      await guest.getByTestId('toggle-ready-button').click()
      await expect(guest.getByTestId('toggle-ready-button')).toContainText('取消准备')
      await expect(host.getByTestId('start-battle-button')).toBeEnabled()
      await host.getByTestId('start-battle-button').click()
      for (const page of pages) {
        await expect(page).toHaveURL(/\/battle\?.*privateRoom=true/, { timeout: 30_000 })
        await expect(page.getByRole('button', { name: '战斗', exact: true })).toBeVisible({ timeout: 45_000 })
        await expect(page.getByTestId('battle-loading-overlay')).toHaveCount(0, { timeout: 45_000 })
      }
      await expect
        .poll(() =>
          host
            .getByTestId('pet-static-fallback')
            .locator('img')
            .first()
            .evaluate((img: HTMLImageElement) => img.naturalWidth),
        )
        .toBe(1)
      await host.screenshot({ path: testInfo.outputPath(`battle-${round}-start.png`), fullPage: true })
      let turns = 0
      for (; turns < 8; turns++) {
        if (await ended(host).isVisible()) break
        const before = await host.getByText(/展示精灵 使用 私人冲击/).count()
        for (const page of pages) {
          await expect(skill(page)).toBeEnabled({ timeout: 30_000 })
          await skill(page).click()
        }
        await expect
          .poll(() => host.getByText(/展示精灵 使用 私人冲击/).count(), { timeout: 30_000 })
          .toBeGreaterThan(before)
        await expect
          .poll(async () => (await ended(host).isVisible()) || (await skill(host).isEnabled()), { timeout: 30_000 })
          .toBe(true)
      }
      for (const page of pages) await expect(ended(page)).toBeVisible({ timeout: 30_000 })
      for (const page of pages) await expect(page.getByText(/展示精灵 使用 私人冲击/).first()).toBeVisible()
      for (const failure of unavailableScenes.slice(firstSceneFailure)) {
        const page = failure.client === 'host' ? host : guest
        await expect(page.getByRole('status').filter({ hasText: '战斗场景' })).toContainText('简化显示')
      }
      const outcomes = await Promise.all(pages.map(page => ended(page).textContent()))
      expect(outcomes.sort()).toEqual(['失败...', '胜利！'].sort())
      await host.screenshot({ path: testInfo.outputPath(`battle-${round}-result.png`), fullPage: true })
      console.log('Natural battle result', round, outcomes)
      return { turns, outcomes }
    }
    const first = await playBattle(1)
    for (const page of pages) {
      await page.getByRole('button', { name: '返回大厅', exact: true }).click()
      await page.getByRole('button', { name: /回到房间/ }).click()
      await expect(page).toHaveURL(room)
      await expect(page.getByText('已接受此版本', { exact: true })).toBeVisible()
    }
    await expect(guest.getByTestId('toggle-ready-button')).toBeVisible({ timeout: 15_000 })
    const rematch = await playBattle(2)
    await guest.getByRole('button', { name: '返回大厅', exact: true }).click()
    await guest.getByRole('button', { name: /回到房间/ }).click()
    await guest.getByRole('button', { name: '离开房间', exact: true }).click()
    await expect(guest.getByTestId('create-private-room-button')).toBeVisible()
    await host.goto('about:blank')
    await guest.reload()
    await guest.getByTestId('create-private-room-button').click()
    const reopen = guest.getByRole('dialog')
    for (const option of ['房主运行对战', '我的环境']) await reopen.getByText(option, { exact: true }).click()
    await reopen.getByRole('button', { name: '已保存的房间环境' }).click()
    await guest
      .getByRole('menuitem')
      .filter({ hasText: bundle.descriptor.id.slice(0, 16) })
      .click()
    await expect(reopen.getByText('已接受此版本', { exact: true })).toBeVisible()
    await guest.getByTestId('confirm-create-private-room-button').click()
    await expect(guest).toHaveURL(/\/room\/[^/?#]+/)
    expect(guest.url()).not.toBe(room)
    sampleWorkers()
    expect(workers.every(status => status.workers === 0 && status.active === 0 && status.preparing === 0)).toBe(true)
    expect(workers.every(status => JSON.stringify(status.environmentIds) === JSON.stringify(initialCatalog))).toBe(true)
    expect(app.environments.list().map(environment => environment.id)).toEqual(initialCatalog)
    expect(requests.some(request => request.url.includes(bundle.descriptor.id))).toBe(false)
    expect(requests.some(request => /\/src\/|\/node_modules\/|\.tgz(?:[?#]|$)|\.ts(?:[?#]|$)/.test(request.url))).toBe(
      false,
    )
    const transmitted = JSON.stringify(frames.filter(frame => frame.direction === 'sent'))
    expect(transmitted).not.toContain('arcadia.personal-environment')
    for (const module of bundle.environment.modules)
      expect(transmitted).not.toContain(JSON.stringify(module.artifact.source).slice(1, -1))
    expect(errors).toEqual([])
    await writeFile(
      testInfo.outputPath('acceptance.json'),
      JSON.stringify(
        {
          personalEnvironment: bundle.descriptor.id,
          initialCatalog,
          first,
          rematch,
          serverWorkerSamples: workers.length,
          maxObservedWorkers: 0,
        },
        null,
        2,
      ),
    )
    complete = true
  } finally {
    if (sampler) clearInterval(sampler)
    const uiAlerts = await Promise.all(
      pages.map(page =>
        page
          .getByRole('alert')
          .allTextContents()
          .catch(() => []),
      ),
    )
    await writeFile(
      testInfo.outputPath('network-events.json'),
      JSON.stringify({ requests, frames, workers, errors, unavailableScenes, uiAlerts }, null, 2),
    )
    if (!complete) {
      await Promise.all(
        pages.map(page =>
          page
            .locator('.error-alert')
            .scrollIntoViewIfNeeded({ timeout: 1000 })
            .catch(() => {}),
        ),
      )
      await Promise.all(
        pages.map((page, index) =>
          page.screenshot({ path: testInfo.outputPath(`failure-${index}.png`), fullPage: true }).catch(() => {}),
        ),
      )
    }
    await Promise.all(
      contexts.map((context, index) => context.tracing.stop({ path: testInfo.outputPath(`trace-${index}.zip`) })),
    )
    await Promise.all(contexts.map(context => context.close()))
    await app.stop()
    await fixture.dispose()
  }
})
