import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { expect } from 'playwright/test'
import { toyRuffleEntry, ruffleRuntimeHashes } from './ruffle-runtime.ts'
import { checkToyLinks, checkToyPlayerError, launchToyBrowser, toyMediaRequest } from './toy-browser-checks.mjs'

test('CDN assets can be read but cannot be opened as documents or scripts', () => {
  const swf = 'https://seer2-pet-resource.yuuinih.com/public/fight/121.swf'
  function check(url, type = 'fetch', method = 'GET', navigation = false) {
    return toyMediaRequest({
      url: () => url,
      resourceType: () => type,
      method: () => method,
      isNavigationRequest: () => navigation,
    })
  }
  assert.equal(check(swf), 'swf')
  assert.equal(check(swf, 'xhr'), 'swf')
  assert.equal(check(swf, 'document', 'GET', true), undefined)
  assert.equal(check(swf, 'fetch', 'GET', true), undefined)
  assert.equal(check(swf, 'script'), undefined)
  assert.equal(check(swf, 'fetch', 'POST'), undefined)
  assert.equal(check(swf.replace('https:', 'http:')), undefined)
  assert.equal(check(swf.replace('://', '://user@')), undefined)
  assert.equal(check(swf.replace('.com/', '.com.example.org/')), undefined)
  assert.equal(check('https://seer2-resource.yuuinih.com/png/index.html'), undefined)
})

test('Toy Ruffle plays locally and retains error details without external links', async t => {
  const browser = await launchToyBrowser()
  t.after(() => browser.close())
  const page = await browser.newPage({ serviceWorkers: 'block' })
  const entry = toyRuffleEntry()
  const files = ruffleRuntimeHashes(entry)
  // The reviewed 7.22.1 entry is the baseline. A changed patch needs explicit review.
  assert.equal(files['ruffle.js'], '844c22a0660348efb79d8a3f3a8da31f437efc046565584a28438115ad3f92fe')
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('popup', () => errors.push('Unexpected popup'))
  const root = 'https://toy.test/'
  // Serve only the installed runtime and the repository's timeline container.
  const timeline = await readFile(new URL('../src/services/swf/Timeline.swf', import.meta.url))
  await page.context().route('**/*', route => {
    const url = route.request().url()
    const file = url.slice(root.length)
    if (url === root)
      return route.fulfill({
        contentType: 'text/html',
        body: '<script>window.RufflePlayer={config:{polyfills:false}}</script><script src="/ruffle.js"></script>',
      })
    if (url === root + 'ruffle.js') return route.fulfill({ contentType: 'text/javascript', body: entry })
    if (url === root + 'timeline.swf') return route.fulfill({ body: timeline })
    if (url.startsWith(root) && Object.hasOwn(files, file))
      return route.fulfill({
        path: fileURLToPath(new URL('../node_modules/@ruffle-rs/ruffle/' + file, import.meta.url)),
      })
    errors.push(url)
    return route.abort()
  })
  await page.goto(root)
  await page.evaluate(async () => {
    const player = window.RufflePlayer.newest().createPlayer()
    document.body.append(player)
    const data = new Uint8Array(await (await fetch('/timeline.swf')).arrayBuffer())
    await player.ruffle().load({ data, autoplay: 'on', menu: false, openUrlMode: 'deny', splashScreen: false })
  })
  await expect(page.locator('ruffle-player canvas').first()).toBeAttached()
  await checkToyLinks(page)
  await checkToyPlayerError(page)
  assert.deepEqual(errors, [])

  // Exercise the detector against a hidden dialog, including a CDN used as a link.
  await page.evaluate(() => {
    const host = document.body.appendChild(document.createElement('div'))
    host.attachShadow({ mode: 'open' }).innerHTML =
      '<a hidden href="https://seer2-resource.yuuinih.com/png/pet/1.png">Help</a><form action="//outside.test/"></form>'
  })
  await assert.rejects(checkToyLinks(page), /seer2-resource.*outside\.test/)
})
