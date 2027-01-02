import { checkToyLinks, checkToyPlayerError, launchToyBrowser, toyMediaRequest } from './toy-browser-checks.mjs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, appendFile } from 'node:fs/promises'
import { ruffleRuntimeHashes, toyRuffleEntry } from './ruffle-runtime.ts'
import { extname } from 'node:path'
import { unzipSync } from 'fflate'
import { expect } from 'playwright/test'

const fullCdn = process.env.TOY_FULL_CDN === '1'
const animations = fullCdn || process.env.TOY_CDN_ANIMATIONS === '1'
const zip = await readFile('expedition-toy-offline.zip')
const limit = 50_000_000
assert(zip.length < limit)
const files = unzipSync(zip)
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const runtime = animations ? ruffleRuntimeHashes(toyRuffleEntry()) : {}
assert.deepEqual(
  Object.keys(files)
    .filter(name => name.startsWith('ruffle/'))
    .sort(),
  Object.keys(runtime)
    .map(name => 'ruffle/' + name)
    .sort(),
)
for (const [name, expected] of Object.entries(runtime))
  assert.equal(digest(files['ruffle/' + name]), expected, 'Unexpected packaged Ruffle file: ' + name)

const { entries: index, preloadArchives } = JSON.parse(new TextDecoder().decode(files['media/index.json']))
for (const hash of new Set(Object.values(index))) {
  const bytes = files['media/' + hash + '.bin']
  assert.equal(digest(bytes), hash)
  const entries = unzipSync(bytes)
  for (const [key, chunk] of Object.entries(index)) if (chunk === hash) assert(entries[key]?.length)
}
const browser = await launchToyBrowser()
try {
  const page = await browser.newPage({ serviceWorkers: 'block' })
  const errors = []
  const root = 'https://toy.test/preview/'
  const types = {
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.html': 'text/html',
    '.json': 'application/json',
    '.wasm': 'application/wasm',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.webp': 'image/webp',
  }
  const chunks = []
  let online = fullCdn
  const started = Date.now()
  const requested = new Set()
  let blockedMovies = 0
  // Context routing also catches the first document request from a popup.
  await page.context().route('**/*', route => {
    const request = route.request()
    const url = request.url()
    const kind = toyMediaRequest(request)
    if (animations && kind === 'music') return route.abort()
    if ((fullCdn && kind) || (animations && kind === 'swf')) {
      if (!online) {
        if (kind === 'swf') blockedMovies++
        return route.abort()
      }
      requested.add(url)
      return route.continue()
    }
    const key = url.slice(root.length).split('?')[0]
    if (
      !url.startsWith(root) ||
      !Object.hasOwn(files, key) ||
      (!animations && /ruffle/i.test(key)) ||
      /\.swf$/i.test(key)
    ) {
      errors.push(url)
      return route.abort()
    }
    if (key.startsWith('media/') && key.endsWith('.bin')) chunks.push(key)
    return route.fulfill({
      body: Buffer.from(files[key]),
      contentType: types[extname(key)] ?? 'application/octet-stream',
    })
  })
  page.on('pageerror', error => errors.push(error.message))
  page.on('popup', popup => errors.push('Unexpected popup: ' + popup.url()))
  await page.addInitScript(() => {
    // Simulate an embedded browser missing URL.canParse before the entry scripts run.
    delete URL.canParse
    localStorage.setItem('gameSetting.battleRenderer', '"swf"')
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = async function () {
      await play.call(this)
      if (this.currentSrc.startsWith('blob:')) window.playedLocalAudio = true
    }
  })
  await page.goto(root + 'index.html')
  assert.equal(await page.evaluate(() => URL.canParse('https://toy.test/') && !URL.canParse('invalid')), true)
  await checkToyLinks(page)
  const archives = preloadArchives.map(hash => 'media/' + hash + '.bin')
  const details = page.getByRole('button', { name: '查看预载详情' })
  await details.click()
  if (fullCdn) {
    assert.equal(Object.keys(index).length, 0)
    await expect(page.getByRole('progressbar', { name: '环境全量预载' })).toBeVisible({ timeout: 15000 })
  } else {
    const progress = page.getByRole('progressbar', { name: '离线资源包' })
    await expect(progress).toHaveAttribute('aria-valuemax', String(archives.length))
    await expect(progress).toHaveAttribute('aria-valuenow', String(archives.length), { timeout: 15000 })
    await expect(
      page.getByRole('listitem').filter({ has: progress }).getByText('已完成', { exact: true }),
    ).toBeVisible()
    if (animations) {
      const movies = page.getByRole('progressbar', { name: 'SWF 动画预载' })
      await expect(movies).toBeVisible({ timeout: 15000 })
      await expect.poll(() => blockedMovies).toBeGreaterThan(0)
    }
  }
  assert.deepEqual(chunks.sort(), archives.sort())
  await details.click()
  await page.getByRole('button', { name: '赞助与感谢', exact: true }).click()
  await expect(page.getByRole('dialog', { name: '赞助与感谢' })).toBeVisible()
  await checkToyLinks(page)
  await page.getByRole('button', { name: '关闭赞助与感谢' }).click()
  // Preloading archives can succeed even when the display catalog cannot resolve their entries.
  const expectBackground = async locator => {
    await expect(locator).toHaveCSS('background-image', /^url\("blob:.+"\)$/, { timeout: 30000 })
    await locator.evaluate(async element => {
      const image = new Image()
      image.src = getComputedStyle(element).backgroundImage.match(/^url\("(.+)"\)$/)[1]
      await image.decode()
    })
  }
  await expectBackground(page.getByRole('main'))
  if (fullCdn) console.log('Camp background decoded after', Date.now() - started, 'ms')
  await page.getByRole('button', { name: '组建队伍', exact: true }).click()
  await page.getByRole('button', { name: '选择三主宠', exact: true }).click()
  const icons = page.getByLabel('出发阵容').getByRole('img', { name: /^Pet icon / })
  await expect(icons).toHaveCount(3)
  for (const icon of await icons.all()) await expectBackground(icon)
  await page.locator('.inspector .partner-art img').evaluate(image => image.decode())
  for (const name of ['出发', '下一战']) await page.getByRole('button', { name, exact: true }).click()
  const skill = page.locator('[data-skill-base-id="skill_paida"]')
  const expectMovies = async () => {
    await expect(page.locator('.battle-scene ruffle-player')).toHaveCount(2, { timeout: 60000 })
    await expect(page.locator('.battle-scene [data-testid="pet-static-fallback"]')).toHaveCount(0, { timeout: 30000 })
  }
  if (fullCdn) await expectMovies()
  await checkToyLinks(page)
  await skill.click()
  await expect(page.getByText(/迪兰 使用 拍打/).first()).toBeVisible({ timeout: 15000 })
  await page.waitForFunction(() => window.playedLocalAudio, undefined, { timeout: 15000 })
  assert.equal(await page.evaluate(() => localStorage.getItem('gameSetting.battleRenderer')), '"swf"')
  const expectStaticPets = () =>
    expect
      .poll(
        () =>
          page
            .getByAltText('精灵静态形象', { exact: true })
            .evaluateAll(xs => xs.filter(x => x.naturalWidth > 0).length),
        { timeout: 15000 },
      )
      .toBe(2)
  if (fullCdn) {
    for (const path of ['/png/', '/sound/', '/public/fight/'])
      assert(
        [...requested].some(url => url.includes(path)),
        path,
      )
    console.log('CDN battle ready after', Date.now() - started, 'ms')
    online = false
  } else if (animations) {
    await expectStaticPets()
    online = true
  }
  await page.reload()
  await page.getByRole('button', { name: /继续远征/ }).click()
  await expect(skill).toBeEnabled({ timeout: 30000 })
  if (animations) {
    await expectMovies()
    await checkToyPlayerError(page)
  } else await expectStaticPets()
  if (fullCdn) console.log('Battle animation restored with CDN blocked')
  // The publisher overlays a status bar, capsule and interaction bar without an App bridge.
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto(root + 'index.html?preview=1&mobile=1')
  await expect(page.locator('.camp-tools')).toBeVisible()
  assert.equal(await page.evaluate(() => typeof window.toy?.getContainerState), 'function')
  const insidePhone = async selector => {
    const control = page.locator(selector).first()
    await expect(control).toBeVisible()
    const { y, height } = await control.boundingBox()
    assert(y >= 87 && y + height <= 732, selector + ' overlaps the Toy preview controls')
  }
  await insidePhone('.camp-tools')
  await insidePhone('.cloud-open')
  await page.getByRole('button', { name: /继续远征/ }).click()
  await expect(skill).toBeEnabled({ timeout: 30000 })
  await insidePhone('.battle-shell')
  await insidePhone('.battle-portrait button[aria-label="进入全屏"]')
  await checkToyLinks(page)
  assert.deepEqual(errors, [])
  const mode = fullCdn ? '全 CDN' : animations ? '混合' : '静态离线'
  const report = [
    '### Toy 验证 · ' + mode,
    '- ZIP ' + zip.length + ' 字节，距 50 MB 上限剩余 ' + (limit - zip.length) + ' 字节',
    '- ZIP SHA-256 `' + digest(zip) + '`',
    '- 内置媒体索引 ' + Object.keys(index).length + ' 项',
    '- 通过检查 · 外链、弹窗、出招、续战、手机布局',
  ]
  if (animations) report.push('- 已检查播放器文件与报错页 · Ruffle SHA-256 `' + runtime['ruffle.js'] + '`')
  if (fullCdn) report.push('- 已拦截 CDN 并从缓存恢复双方动画')
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, report.join('\n') + '\n')
  console.log(report.join('\n'))
} finally {
  await browser.close()
}
