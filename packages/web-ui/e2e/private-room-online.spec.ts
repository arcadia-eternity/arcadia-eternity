import { checkOpponentSkin, installOpponentSkin, selectUninstalledSkin } from './helpers/online-skin'
import { expect, test, type BrowserContext, type Page } from 'playwright/test'
import { npmProject, routeWorkshopIndex } from './helpers/workshop-index'
import { createSingleProcessApp } from '../../server/src/runtime/app'

test.setTimeout(180_000)

const requestedTransport = (process.env.PLAYWRIGHT_P2P_TRANSPORT ?? 'relay') as 'relay' | 'webrtc' | 'auto'

// The CLI publishes server-only environments. The bundled runtime also serves peer materials.
let peerServer: ReturnType<typeof createSingleProcessApp> | undefined

async function openPeerLobby(context: BrowserContext) {
  if (!process.env.PLAYWRIGHT_BASE_URL) {
    if (!peerServer) {
      const origin = new URL(test.info().project.use.baseURL!).origin
      peerServer = createSingleProcessApp({ host: '127.0.0.1', port: 0, corsOrigins: [origin] })
      await peerServer.start()
      expect(peerServer.environments.list().find(entry => entry.isDefault)?.peerRevision).toBeTruthy()
    }
    const backendOrigin = `http://127.0.0.1:${peerServer.address!.port}`
    await context.route('**/arcadia-client.json', route => route.fulfill({ json: { schemaVersion: 1, backendOrigin } }))
  }
  return openFreshLobby(context)
}

test.afterAll(async () => {
  await peerServer?.stop()
})

const ALLOWED_CONSOLE_PATTERNS = [
  /未找到标记图片/i,
  /Failed to load resource: the server responded with a status of 404/i,
  /Background image loading timeout/i,
  /Pet sprites not ready after maximum retries/i,
  /No available adapters\./i,
  /已离开房间/i,
  /No species data provider available/i,
  /PLAYER_NOT_FOUND/i,
  /Check player status error/i,
  /ElementPlusError: \[props\] \[API\] type\.text is about to be deprecated/i,
  /Failed to apply state delta for SKILL_USE/i,
  /StateDelta: \{players: Object\}/i,
  /Current battleState: Proxy\(Object\)/i,
  /动画执行失败: Error: 找不到精灵组件/i,
  /WebSocket connection to 'ws:\/\/127\.0\.0\.1:\d+\/socket\.io\/.*transport=websocket.*Unexpected response code: 400/i,
  /Serious error loading Ruffle/i,
  /Serious error occurred loading SWF file/i,
  /Failed to preload pet \d+: TypeError: Failed to fetch/i,
]

function collectUnexpectedConsole(page: Page) {
  const unexpectedConsoleErrors: string[] = []
  const debugConsole: string[] = []
  page.on('console', message => {
    debugConsole.push(`${message.type()}: ${message.text()}`)
    if (message.type() !== 'error' && message.type() !== 'warning') return
    const text = message.text()
    if (ALLOWED_CONSOLE_PATTERNS.some(pattern => pattern.test(text))) return
    unexpectedConsoleErrors.push(`${message.type()}: ${text}`)
  })
  return { unexpectedConsoleErrors, debugConsole }
}

async function logStage(page: Page, stage: string) {
  const url = page.url()
  const [connectionText] = await page
    .getByText(/已连接|连接中|连接断开/)
    .first()
    .allTextContents()
  console.log(`[E2E][${stage}] url=${url} connection=${connectionText ?? 'unknown'}`)
}

async function openFreshLobby(context: BrowserContext) {
  if (!process.env.PLAYWRIGHT_BASE_URL) {
    await routeWorkshopIndex(context, [npmProject('@arcadia-eternity/data-pack-base', 'package', '基础内容包')])
  }
  const page = await context.newPage()
  await page.addInitScript(() => localStorage.setItem('gameSetting.battleRenderer', '"image"'))
  const { unexpectedConsoleErrors, debugConsole } = collectUnexpectedConsole(page)
  const createRoomButton = page.getByTestId('create-private-room-button')

  try {
    await page.goto('/', { waitUntil: 'domcontentloaded', timeout: 30_000 })
    await expect(createRoomButton).toBeVisible({ timeout: 30_000 })
    await expect(createRoomButton).toBeEnabled({ timeout: 20_000 })
  } catch (error) {
    const connectionStatus = await page
      .locator('body')
      .textContent({ timeout: 1_000 })
      .catch(() => '')
    console.log('LOBBY DEBUG URL', page.url())
    console.log('LOBBY DEBUG BODY\n' + (connectionStatus ?? ''))
    console.log('LOBBY DEBUG CONSOLE\n' + debugConsole.join('\n'))
    throw error
  }
  await logStage(page, 'lobby-ready')
  return { page, unexpectedConsoleErrors, debugConsole }
}

async function createPrivateRoom(page: Page) {
  await logStage(page, 'before-create-room')
  await page.getByTestId('create-private-room-button').click()
  const dialog = page.getByRole('dialog', { name: '创建私人房间' })
  await dialog.getByText('房主运行对战', { exact: true }).click()
  const transportLabel = { auto: '自动', relay: 'Relay', webrtc: 'WebRTC' }[requestedTransport]
  await dialog.getByText(transportLabel, { exact: true }).click()
  await expect(dialog.getByTestId('room-environment-select')).toContainText('服务器默认')
  await dialog.getByTestId('confirm-create-private-room-button').click()
  await page.waitForURL(/\/room\/[^/?#]+$/)
  const roomCode = new URL(page.url()).pathname.split('/').at(-1)!
  await expect(page.getByRole('heading', { name: `房间 ${roomCode}`, exact: true })).toBeVisible()
  await logStage(page, `room-created:${roomCode}`)
  return roomCode
}

async function joinPrivateRoom(page: Page, roomCode: string) {
  await logStage(page, `before-join-room:${roomCode}`)
  await page.getByTestId('join-room-code-input').fill(roomCode)
  await page.getByTestId('join-private-room-button').click()
  await page.waitForURL(new RegExp(`/room/${roomCode}$`))
  await expect(page.getByRole('heading', { name: new RegExp(`房间 ${roomCode}`) })).toBeVisible()
  await logStage(page, `room-joined:${roomCode}`)
}

async function waitForRoomPopulation(hostPage: Page, guestPage: Page, hostDebug: string[], guestDebug: string[]) {
  try {
    await expect(hostPage.getByText('玩家 (2/2)')).toBeVisible({ timeout: 15_000 })
    await logStage(hostPage, 'host-saw-2-2')
    await expect(guestPage.getByText('玩家 (2/2)')).toBeVisible({ timeout: 15_000 })
    await logStage(guestPage, 'guest-saw-2-2')
  } catch (error) {
    console.log('HOST DEBUG CONSOLE\n' + hostDebug.join('\n'))
    console.log('GUEST DEBUG CONSOLE\n' + guestDebug.join('\n'))
    console.log(
      'HOST BODY\n' +
        ((await hostPage
          .locator('body')
          .textContent()
          .catch(() => '')) ?? ''),
    )
    console.log(
      'GUEST BODY\n' +
        ((await guestPage
          .locator('body')
          .textContent()
          .catch(() => '')) ?? ''),
    )
    throw error
  }
}

async function selectDefaultTeam(page: Page) {
  const teamOption = page.getByTestId('room-team-selector').locator('[data-testid="team-option-0"]').first()
  await expect(teamOption).toBeVisible({ timeout: 20_000 })
  await teamOption.click()
}

async function enterP2PBattle(
  hostPage: Page,
  guestPage: Page,
  hostDebug: string[],
  guestDebug: string[],
  options: { waitForReady?: boolean } = {},
) {
  await selectDefaultTeam(hostPage)
  await selectDefaultTeam(guestPage)

  const guestReadyButton = guestPage.getByTestId('toggle-ready-button')
  await expect(guestReadyButton).toBeEnabled({ timeout: 20_000 })
  await guestReadyButton.click()
  await expect(guestReadyButton).toContainText('取消准备', { timeout: 20_000 })

  const startBattleButton = hostPage.getByTestId('start-battle-button')
  await expect(startBattleButton).toBeEnabled({ timeout: 20_000 })
  await startBattleButton.click()

  try {
    await expect
      .poll(() => hostPage.url(), { timeout: 30_000, message: 'Host did not navigate to private P2P battle page' })
      .toMatch(/\/battle\?.*privateRoom=true.*p2p=true/)
    await expect
      .poll(() => guestPage.url(), { timeout: 30_000, message: 'Guest did not navigate to private P2P battle page' })
      .toMatch(/\/battle\?.*privateRoom=true.*p2p=true/)
  } catch (error) {
    console.log('HOST DEBUG CONSOLE\n' + hostDebug.join('\n'))
    console.log('GUEST DEBUG CONSOLE\n' + guestDebug.join('\n'))
    throw error
  }

  if (options.waitForReady !== false) {
    await waitForBattleInteractionReady(hostPage)
    await waitForBattleInteractionReady(guestPage)
  }
}

function skillButtons(page: Page) {
  return page.locator('button')
}

function skillButton(page: Page, skillName: string) {
  return skillButtons(page).filter({ hasText: skillName }).first()
}

function enabledSkillButtons(page: Page) {
  return page.locator('button:not([disabled])').filter({ hasText: /气力|奋力突破|佯攻|烈焰绝袭击|迪休拉之怒/ })
}

function firstEnabledSkillButton(page: Page) {
  return enabledSkillButtons(page).first()
}

function battleLogEntry(page: Page, text: string) {
  return page.getByText(text).first()
}

async function waitForBattleInteractionReady(page: Page, timeout = 60_000) {
  await expect(page.getByRole('button', { name: '战斗', exact: true })).toBeVisible({ timeout })
  await expect(page.getByTestId('battle-loading-overlay')).toHaveCount(0, { timeout })
  await expect
    .poll(
      async () => {
        return await enabledSkillButtons(page)
          .count()
          .catch(() => 0)
      },
      {
        timeout,
        message: `No visible enabled battle action button found within ${timeout}ms`,
      },
    )
    .toBeGreaterThan(0)
}

test('merges saved room snapshots by installation version and preserves unversioned entries', async ({ context }) => {
  const { page } = await openFreshLobby(context)
  const createRoom = page.getByTestId('create-private-room-button')
  await createRoom.click()
  const dialog = page.getByRole('dialog', { name: '创建私人房间' })
  await dialog.getByRole('button', { name: '取消', exact: true }).click()
  await expect(dialog).toBeHidden()
  await page.evaluate(async () => {
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open('arcadia.personal-environments')
      open.onerror = () => reject(open.error)
      open.onsuccess = () => {
        const tx = open.result.transaction('snapshots', 'readwrite')
        tx.oncomplete = () => resolve()
        tx.onabort = () => reject(tx.error)
        const store = tx.objectStore('snapshots')
        const version = 'a'.repeat(64)
        store.add({ id: '1'.repeat(64), name: '测试杯赛', share: { installationVersion: version } })
        store.add({ id: '2'.repeat(64), name: '测试杯赛', share: { installationVersion: version } })
        store.add({ id: '3'.repeat(64), name: '测试杯赛' })
        open.result.close()
      }
    })
  })
  await createRoom.click()
  await page.getByTestId('room-environment-select').click()
  const cups = page.getByRole('option', { name: /测试杯赛/ })
  await expect(cups).toHaveCount(2)
  await expect(cups).toHaveText(['测试杯赛 · aaaaaaaaaaaa', '测试杯赛 · 333333333333'])
})

test('a browser host can create a room with an installed environment', async ({ context }) => {
  const { page } = await openFreshLobby(context)
  const open = page.getByTestId('create-private-room-button')
  await open.click()
  const dialog = page.getByRole('dialog', { name: '创建私人房间' })
  await dialog.getByText('房主运行对战', { exact: true }).click()
  await expect(dialog.getByTestId('room-environment-select')).toBeVisible()
  await dialog.getByRole('button', { name: '取消', exact: true }).click()

  const manager = await context.newPage()
  await manager.goto('/environments')
  const workspace = manager.getByRole('region', { name: '浏览器环境详情', exact: true })
  await workspace.getByRole('button', { name: '新建环境' }).click()
  const editor = workspace.getByRole('form', { name: '编辑环境' })
  await editor.getByLabel('名称', { exact: true }).fill('本地杯赛')
  await editor.getByLabel('标识', { exact: true }).fill('room-cup')
  await editor.getByRole('tab', { name: '基础规则' }).click()
  await editor.getByLabel('队伍最多数量').fill('2')
  await editor.getByRole('button', { name: '保存并应用' }).click()
  await expect(workspace.getByRole('heading', { name: '本地杯赛' })).toBeVisible()
  // Only the Playwright-managed Vite server exposes source modules for this fixture.
  const testBundledSkin = !process.env.PLAYWRIGHT_BASE_URL
  if (testBundledSkin)
    await manager.evaluate(async () => {
      const path = '/src/services/browserWorkshopLibrary.ts'
      const { readBrowserInstallation, saveBrowserEnvironment } = await import(path)
      const { info, material } = await readBrowserInstallation('workshop:room-cup')
      material.skins = [
        {
          format: 'arcadia.skins.v2',
          name: 'cup-styles',
          version: '1.0.0',
          license: 'MIT',
          resources: [],
          skins: [{ id: 'small', species: 'pet_xiuluosi', name: '小号', scale: 0.7 }],
        },
      ]
      await saveBrowserEnvironment(info, material, info.editRevision)
    })
  // A newer snapshot database cannot be opened by this client. Its installation is still usable.
  await page.evaluate(async () => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('arcadia.personal-environments', 3)
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        request.result.close()
        resolve()
      }
    })
  })
  await manager.close()
  await open.click()
  await dialog.getByTestId('room-environment-select').click()
  await page.getByRole('option', { name: '本地杯赛' }).click()
  await expect(dialog.getByText('已接受此版本')).toBeVisible()
  await dialog.getByTestId('confirm-create-private-room-button').click()
  await expect(page).toHaveURL(/\/room\/[^/?#]+$/)
  await expect(page.getByText('已接受此版本', { exact: true })).toBeVisible()
  if (testBundledSkin)
    await expect
      .poll(() =>
        page.evaluate(async () => {
          const path = '/src/services/skins.ts'
          const { selectedSkin } = await import(path)
          return selectedSkin('pet_xiuluosi', 'cup-styles#small')?.scale
        }),
      )
      .toBe(0.7)
})

test('online private room can be created and joined by two guests', async ({ browser }) => {
  const hostContext = await browser.newContext()
  const guestContext = await browser.newContext()

  const {
    page: hostPage,
    unexpectedConsoleErrors: hostConsole,
    debugConsole: hostDebug,
  } = await openPeerLobby(hostContext)
  const {
    page: guestPage,
    unexpectedConsoleErrors: guestConsole,
    debugConsole: guestDebug,
  } = await openPeerLobby(guestContext)

  const roomCode = await createPrivateRoom(hostPage)
  await joinPrivateRoom(guestPage, roomCode)

  await waitForRoomPopulation(hostPage, guestPage, hostDebug, guestDebug)
  await expect(hostPage.getByText(/等待玩家加入/)).toHaveCount(0)

  expect(hostConsole).toEqual([])
  expect(guestConsole).toEqual([])
  test.info().attach('host-console', { body: hostDebug.join('\n'), contentType: 'text/plain' })
  test.info().attach('guest-console', { body: guestDebug.join('\n'), contentType: 'text/plain' })

  await hostContext.close()
  await guestContext.close()
})

test('online private room can start a p2p battle', async ({ browser }) => {
  const hostContext = await browser.newContext()
  const guestContext = await browser.newContext()

  const {
    page: hostPage,
    unexpectedConsoleErrors: hostConsole,
    debugConsole: hostDebug,
  } = await openPeerLobby(hostContext)
  const {
    page: guestPage,
    unexpectedConsoleErrors: guestConsole,
    debugConsole: guestDebug,
  } = await openPeerLobby(guestContext)

  const roomCode = await createPrivateRoom(hostPage)
  await joinPrivateRoom(guestPage, roomCode)

  await waitForRoomPopulation(hostPage, guestPage, hostDebug, guestDebug)

  await enterP2PBattle(hostPage, guestPage, hostDebug, guestDebug, { waitForReady: false })

  expect(hostConsole).toEqual([])
  expect(guestConsole).toEqual([])
  test.info().attach('host-console', { body: hostDebug.join('\n'), contentType: 'text/plain' })
  test.info().attach('guest-console', { body: guestDebug.join('\n'), contentType: 'text/plain' })

  await hostContext.close()
  await guestContext.close()
})

test('online p2p battle can submit actions and sync battle log', async ({ browser }) => {
  const hostContext = await browser.newContext()
  const guestContext = await browser.newContext()

  // Lose one live relay event after both seats are ready. The guest must render the replayed event.
  let dropNext = false
  let droppedSequence: number | undefined
  let replayed = false
  let snapshotsAfterLoss = 0
  let offeredWindow: string | undefined
  let submittedWindow: string | undefined
  if (requestedTransport === 'relay') {
    await guestContext.routeWebSocket(/\/socket\.io\//, socket => {
      const server = socket.connectToServer()
      socket.onMessage(frame => {
        if (typeof frame === 'string' && /^42\d*\["sendPrivateRoomPeerSignal",/.test(frame)) {
          const [, request] = JSON.parse(frame.slice(frame.indexOf('[')))
          const message = request.signal.payload
          if (message?.type === 'p2p-battle-submit-action') submittedWindow = message.payload.expectedWindow
        }
        server.send(frame)
      })
      server.onMessage(frame => {
        if (typeof frame === 'string' && frame.startsWith('42["privateRoomPeerSignal",')) {
          const [, event] = JSON.parse(frame.slice(2))
          const message = event.signal.payload
          if (message?.payload?.availableSelections?.length) offeredWindow ??= message.payload.window
          if (message?.type === 'p2p-battle-event') {
            const sequence = message.payload.message.sequenceId
            if (dropNext) {
              dropNext = false
              droppedSequence = sequence
              return
            }
            if (droppedSequence !== undefined && sequence === droppedSequence) replayed = true
          }
          if (droppedSequence !== undefined && message?.type === 'p2p-battle-init') snapshotsAfterLoss++
        }
        socket.send(frame)
      })
    })
  }

  const {
    page: hostPage,
    unexpectedConsoleErrors: hostConsole,
    debugConsole: hostDebug,
  } = await openPeerLobby(hostContext)
  const {
    page: guestPage,
    unexpectedConsoleErrors: guestConsole,
    debugConsole: guestDebug,
  } = await openPeerLobby(guestContext)

  const roomCode = await createPrivateRoom(hostPage)
  await joinPrivateRoom(guestPage, roomCode)

  await waitForRoomPopulation(hostPage, guestPage, hostDebug, guestDebug)

  try {
    await enterP2PBattle(hostPage, guestPage, hostDebug, guestDebug)

    const hostQiLiButton = skillButton(hostPage, '气力')
    const guestQiLiButton = skillButton(guestPage, '气力')

    await expect(hostQiLiButton).toBeEnabled({ timeout: 20_000 })
    await expect(guestQiLiButton).toBeEnabled({ timeout: 20_000 })

    console.log('[E2E][before-skill-click] host=%s guest=%s', hostPage.url(), guestPage.url())
    dropNext = requestedTransport === 'relay'
    await guestQiLiButton.click()
    await expect(guestQiLiButton).toBeDisabled()
    // Both players chose 气力. Count the completed skill effects when the guest first regains control.
    const guestPlayback = await guestPage.evaluateHandle(() => {
      let completed = 0
      const result = { completedWhenUnlocked: null as number | null }
      const observer = new MutationObserver(records => {
        for (const record of records) {
          for (const node of record.removedNodes) {
            if (node instanceof HTMLElement && node.dataset.battleEffect === 'skill-glow') completed++
          }
        }
        if (document.querySelector('[data-testid="skill-button"]:enabled')) {
          result.completedWhenUnlocked = completed
          observer.disconnect()
        }
      })
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['disabled'],
      })
      return result
    })
    await hostQiLiButton.click()
    console.log('[E2E][after-skill-click] host=%s guest=%s', hostPage.url(), guestPage.url())

    await expect(battleLogEntry(hostPage, '休罗斯 使用 气力')).toBeVisible({ timeout: 30_000 })
    await expect(battleLogEntry(guestPage, '休罗斯 使用 气力')).toBeVisible({ timeout: 30_000 })
    await expect(guestQiLiButton).toBeEnabled({ timeout: 30_000 })
    expect(await guestPlayback.evaluate(result => result.completedWhenUnlocked)).toBe(2)
    if (requestedTransport === 'relay') {
      expect(offeredWindow).toBeTruthy()
      expect(submittedWindow).toBe(offeredWindow)
      expect(droppedSequence).toBeDefined()
      expect(replayed).toBe(true)
      expect(snapshotsAfterLoss).toBe(0)
    }
  } catch (error) {
    console.log('HOST DEBUG CONSOLE\n' + hostDebug.join('\n'))
    console.log('GUEST DEBUG CONSOLE\n' + guestDebug.join('\n'))
    throw error
  }

  expect(hostConsole).toEqual([])
  expect(guestConsole).toEqual([])

  await hostContext.close()
  await guestContext.close()
})

test('online p2p peer can reload battle page and rejoin active battle', async ({ browser }) => {
  const hostContext = await browser.newContext()
  const guestContext = await browser.newContext()
  await selectUninstalledSkin(hostContext)

  const {
    page: hostPage,
    unexpectedConsoleErrors: hostConsole,
    debugConsole: hostDebug,
  } = await openPeerLobby(hostContext)
  const {
    page: guestPage,
    unexpectedConsoleErrors: guestConsole,
    debugConsole: guestDebug,
  } = await openPeerLobby(guestContext)

  await installOpponentSkin(guestPage)
  const roomCode = await createPrivateRoom(hostPage)
  await joinPrivateRoom(guestPage, roomCode)

  await waitForRoomPopulation(hostPage, guestPage, hostDebug, guestDebug)

  await enterP2PBattle(hostPage, guestPage, hostDebug, guestDebug)

  try {
    await guestPage.reload()
    await expect
      .poll(() => guestPage.url(), { timeout: 30_000, message: 'Guest did not return to private P2P battle page' })
      .toMatch(/\/battle\?.*privateRoom=true.*p2p=true/)
    await waitForBattleInteractionReady(guestPage, 90_000)

    await checkOpponentSkin(hostPage, guestPage)
    const hostQiLiButton = firstEnabledSkillButton(hostPage)
    const guestQiLiButton = firstEnabledSkillButton(guestPage)

    await expect(hostQiLiButton).toBeEnabled({ timeout: 20_000 })
    await expect(guestQiLiButton).toBeEnabled({ timeout: 20_000 })

    await guestQiLiButton.click()
    await hostQiLiButton.click()

    await expect(battleLogEntry(hostPage, '休罗斯 使用 气力')).toBeVisible({ timeout: 30_000 })
    await expect(battleLogEntry(guestPage, '休罗斯 使用 气力')).toBeVisible({ timeout: 30_000 })
    await waitForBattleInteractionReady(guestPage)

    // The host's worker disappears on reload. Both seats must leave the
    // interrupted battle before another round can start in the same room.
    await hostPage.reload()
    for (const page of [hostPage, guestPage]) {
      await expect(page).toHaveURL(new RegExp(`/room/${roomCode}$`), { timeout: 30_000 })
      await expect(page.locator('.battle-result')).toContainText('本场对战中止')
    }
    await expect(guestPage.getByTestId('toggle-ready-button')).toHaveText('准备')
  } catch (error) {
    console.log('HOST DEBUG CONSOLE\n' + hostDebug.join('\n'))
    console.log('GUEST DEBUG CONSOLE\n' + guestDebug.join('\n'))
    throw error
  }

  expect(hostConsole).toEqual([])
  expect(guestConsole).toEqual([])

  await hostContext.close()
  await guestContext.close()
})
