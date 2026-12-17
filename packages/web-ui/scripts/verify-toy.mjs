import { strict as assert } from 'node:assert'
import { readFile, access } from 'node:fs/promises'
import { createServer } from 'node:http'
import { chromium } from 'playwright'
import { unzipSync } from 'fflate'

const archive = unzipSync(await readFile('expedition-toy.zip'))
const prefix = '/toy/expedition-check/'
const types = {
  html: 'text/html; charset=utf-8',
  wasm: 'application/wasm',
  js: 'text/javascript',
  css: 'text/css',
  json: 'application/json',
  svg: 'image/svg+xml',
}
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost')
  const key = url.pathname.startsWith(prefix) ? url.pathname.slice(prefix.length) || 'index.html' : ''
  const file = archive[key]
  res.writeHead(file ? 200 : 404, { 'Content-Type': types[key.split('.').pop()] ?? 'application/octet-stream' })
  res.end(file)
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const origin = 'http://127.0.0.1:' + server.address().port
let browser
try {
  const installed = await access(chromium.executablePath()).then(
    () => true,
    () => false,
  )
  browser = await chromium.launch(installed ? {} : { channel: 'chrome' })
  const page = await browser.newPage({ viewport: { width: 390, height: 800 } })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', m => {
    if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) console.error(m.text())
  })
  page.on('response', response => {
    if (response.url().startsWith(origin + '/') && !response.ok()) errors.push(response.url())
  })
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.origin === origin) return route.continue()
    if (!['s1.hdslb.com', 'seer2-resource.yuuinih.com', 'seer2-pet-resource.yuuinih.com'].includes(url.hostname))
      errors.push(url.href)
    return route.abort()
  })
  await page.goto(origin + prefix)
  page.setDefaultTimeout(45000)
  const button = name => page.getByRole('button', { name, exact: true })
  await Promise.race([
    button('组建队伍').waitFor(),
    page
      .getByRole('alert')
      .waitFor()
      .then(async () => {
        throw Error(await page.getByRole('alert').innerText())
      }),
  ])
  assert.equal(await page.getByText('返回大厅').count(), 0)
  await button('云存档').click()
  await page.getByText('云存档暂不可用，请在 Toy 中打开').waitFor()
  await button('关闭').click()
  await button('组建队伍').click()
  await button('出发').click()
  await page.locator('.path-choice').first().click()
  const move = page.locator('[data-skill-base-id]:enabled').first()
  await move.waitFor()
  const opponent = page.locator('.battle-status--right .battle-status__name')
  const name = await opponent.innerText()
  assert.ok(name.trim())
  await page.reload()
  const resume = page.getByRole('button', { name: /继续远征/ })
  await resume.waitFor()
  // Verify the SDK contract with in-memory storage. This never writes to a real Toy account.
  await page.evaluate(() => {
    const records = {}
    globalThis.toy = {
      isSupport: async name => ['getCloudStorage', 'setCloudStorage'].includes(name),
      getUserProfile: async () => ({ toyOpenId: 'zip-check' }),
      getCloudStorage: async keys => Object.fromEntries(keys.filter(k => k in records).map(k => [k, records[k]])),
      setCloudStorage: async values => Object.assign(records, values),
    }
  })
  await button('云存档').click()
  await button('存入云端').click()
  await button('确认上传').click()
  await page.getByText('已存入云端').waitFor()
  await button('关闭').click()
  await button('云存档').click()
  await button('恢复到本机').click()
  await button('确认恢复').click()
  await page.getByText('已恢复云端进度').waitFor()
  await button('关闭').click()
  await resume.click()
  await move.waitFor()
  assert.equal(await opponent.innerText(), name)
  const databases = await page.evaluate(async () => (await globalThis.indexedDB.databases()).map(row => row.name))
  assert.ok(databases.includes('arcadia.expedition.toy'))
  assert.ok(!databases.includes('arcadia.expedition.lamp'))
  assert.deepEqual([...new Set(errors)], [])
  console.log(
    'Toy ZIP verified in a subdirectory with offline SDK/media, team selection, battle, restore and simulated SDK round-trip',
  )
} finally {
  await browser?.close()
  server.close()
}
