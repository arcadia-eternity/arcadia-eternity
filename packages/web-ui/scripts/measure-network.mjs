import { writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'

const [output, port, mode = 'fast', flow = 'room'] = process.argv.slice(2)
if (
  !output ||
  !/^\d{1,5}$/.test(port) ||
  !['fast', 'lag', 'slow'].includes(mode) ||
  !['room', 'lobby', 'team', 'ai'].includes(flow)
)
  throw Error('Usage: node scripts/measure-network.mjs output.json port [fast|lag|slow] [room|lobby|team|ai]')

const site = new URL(`http://127.0.0.1:${port}`).origin
const deployment = await fetch(`${site}/arcadia-client.json`, { redirect: 'error' }).then(response => response.json())
if (deployment.backendOrigin !== '/') throw Error('Only local paired websites are supported')
const browser = await chromium.launch()
const report = []
const pages = []

async function setup(name) {
  const page = await browser.newPage()
  pages.push(page)
  const session = await page.context().newCDPSession(page)
  await session.send('Network.enable')
  await session.send('Performance.enable')
  if (flow === 'ai') await session.send('Fetch.enable', { patterns: [{ urlPattern: 'https://*' }] })
  else await session.send('Network.setBlockedURLs', { urls: ['https://*'] })
  if (mode !== 'fast')
    await session.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: mode === 'lag' ? 200 : 60,
      downloadThroughput: mode === 'lag' ? 5_000_000 : 640_000,
      uploadThroughput: 500_000,
    })
  await page.addInitScript(name => {
    const profile = JSON.stringify({ id: 'same-local-profile', name })
    localStorage.setItem('player', profile)
    localStorage.setItem('player-data', profile)
    performance.setResourceTimingBufferSize(20_000)
  }, name)
  page.on('pageerror', error => console.error(error.message))
  const blocked = new Set()
  session.on('Network.requestWillBeSent', event => {
    if (event.request.url.startsWith('https:')) blocked.add(event.requestId)
  })
  let lastCPU = 0
  async function stage(label, run) {
    const start = performance.now()
    await run()
    const ms = Math.round(performance.now() - start)
    const cpu = (await session.send('Performance.getMetrics')).metrics.find(item => item.name === 'TaskDuration').value
    const rows = await page.evaluate(initial => {
      const timing = [
        ...(initial ? performance.getEntriesByType('navigation') : []),
        ...performance.getEntriesByType('resource'),
      ]
        .filter(row => row.name.startsWith(location.origin + '/'))
        .map(row => ({
          url: row.name.slice(location.origin.length),
          start: row.startTime,
          end: row.responseEnd,
          bytes: row.transferSize,
          raw: row.decodedBodySize,
        }))
      performance.clearResourceTimings()
      return timing
    }, ['cold', 'warm', 'team', 'ai'].includes(label))
    const record = {
      name,
      label,
      ms,
      cpu: Math.round((cpu - (label === 'warm' ? 0 : lastCPU)) * 1000),
      requests: rows.length,
      dup: rows.length - new Set(rows.map(row => row.url)).size,
      bytes: rows.reduce((total, row) => total + row.bytes, 0),
      blocked: blocked.size,
    }
    lastCPU = cpu
    console.log(record)
    report.push({ ...record, rows })
    blocked.clear()
  }
  const button = page.getByTestId('start-matchmaking-button')
  const lobby = async () => {
    await page.goto(site, { waitUntil: 'commit' })
    await page.locator('[data-testid=start-matchmaking-button]:enabled').waitFor({ timeout: 60_000 })
  }
  if (flow === 'team') {
    await stage('team', async () => {
      await page.goto(site + '/team-builder', { waitUntil: 'commit' })
      await page.getByRole('heading', { name: '队伍编辑器', exact: true }).waitFor()
      await page.getByText('休罗斯', { exact: true }).first().click()
      await page.getByPlaceholder('输入精灵名称').waitFor()
    })
  } else if (flow === 'ai') {
    const start = page.getByRole('button', { name: '开始本地对战', exact: true, disabled: false })
    await stage('ai', async () => {
      await page.goto(site + '/local-battle', { waitUntil: 'commit' })
      await start.waitFor({ timeout: 60_000 })
    })
    await stage('stalled', async () => {
      await start.click()
      await page.locator('[data-testid=skill-button]:enabled').first().waitFor({ timeout: 65_000 })
    })
  } else await stage('cold', lobby)
  return { page, stage, button, lobby }
}

try {
  const { page, stage, button, lobby } = await setup('Host')
  if (flow === 'room' || flow === 'lobby') {
    await stage('idle', () => page.waitForTimeout(1500))
    await stage('warm', lobby)
  }
  if (flow === 'room') {
    const guest = await setup('Guest')
    await stage('settle', () => page.waitForTimeout(500))
    await stage('queue', async () => {
      await button.click()
      await page.getByTestId('matchmaking-waiting').filter({ hasText: '正在寻找对手' }).waitFor()
    })
    await stage('cancel', async () => {
      await page.getByRole('button', { name: '取消匹配' }).first().click()
      await button.waitFor()
    })
    await stage('create', async () => {
      await page.getByTestId('create-private-room-button').click()
      await page.getByTestId('confirm-create-private-room-button').click()
      await page.waitForURL(/\/room\//)
      await page.getByTestId('room-team-selector').waitFor()
    })
    await guest.page.getByTestId('join-room-code-input').fill(new URL(page.url()).pathname.split('/').at(-1))
    await guest.stage('settle', async () => {})
    await guest.stage('join', async () => {
      await guest.page.getByTestId('join-private-room-button').click()
      await guest.page.getByText('玩家 (2/2)').waitFor()
      await guest.page.getByTestId('room-team-selector').waitFor()
    })
    for (const current of pages)
      await current.getByTestId('room-team-selector').getByTestId('team-option-0').first().click()
    await guest.page.getByTestId('toggle-ready-button').click()
    await page.locator('[data-testid=start-battle-button]:enabled').waitFor()
    await stage('ready', async () => {})
    await stage('battle', async () => {
      await page.getByTestId('start-battle-button').click()
      await Promise.all(
        pages.map(current =>
          current.locator('[data-testid=skill-button]:enabled').first().waitFor({ timeout: 65_000 }),
        ),
      )
    })
  }
} finally {
  await browser.close()
  await writeFile(output, JSON.stringify(report), { flag: 'wx' })
}
