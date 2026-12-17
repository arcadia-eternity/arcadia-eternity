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
  page.on('worker', worker => errors.push('Unexpected worker: ' + worker.url()))
  page.on('frameattached', () => errors.push('Unexpected player frame'))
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
  const start = page.getByRole('button', { name: '开始远征' })
  await start.click()
  const skill = page.getByRole('button', { name: /水泡/ })
  // Allow cold catalogue initialization on CI.
  await skill.waitFor({ timeout: 60000 })
  assert.equal(await page.locator('.choices button').count(), 4)
  for (let i = 0; i < 30 && (await skill.count()); i++) {
    const before = await page.locator('.turn').innerText()
    await skill.click()
    await page.waitForFunction(old => globalThis.document.querySelector('.turn')?.textContent !== old, before)
  }
  assert.match(await page.locator('.turn').innerText(), /胜利|落败|平局/)
  await page.getByRole('button', { name: '再来一次' }).click({ timeout: 5000 })
  await skill.waitFor()
  await page.getByRole('button', { name: '返回' }).click()
  await start.waitFor()
  assert.deepEqual(errors, [])
  console.log('Toy ZIP: subdirectory, offline SDK/media fallback, battle, replay and exit passed')
} finally {
  await browser?.close()
  server.close()
}
