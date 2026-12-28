import { getManifest } from 'workbox-build'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { chromium, expect } from 'playwright/test'

const browser = await chromium.launch()
try {
  for (const toy of [false, true]) {
    const root = toy ? '/preview/' : '/'
    const dir = toy ? 'dist-toy/' : 'dist/'
    const protocol = toy
      ? undefined
      : JSON.parse(await readFile(dir + 'arcadia-web-manifest.json', 'utf8')).protocolVersion
    const icon = 'app-192.png'
    const { manifestEntries } = await getManifest({ globDirectory: dir, globPatterns: [icon] })
    const revision = manifestEntries[0].revision
    let updating = false
    const downloads = []
    const server = createServer(async (req, res) => {
      const path = new URL(req.url, 'http://localhost').pathname
      const key = ['/', '/expedition', '/team-builder'].includes(path) ? 'index.html' : path.slice(root.length)
      if (!toy && key === 'arcadia-client.json')
        return res
          .writeHead(200, { 'Content-Type': 'application/json' })
          .end(JSON.stringify({ schemaVersion: 1, backendOrigin: '/' }))
      if (!toy && key === 'health') return res.writeHead(200).end('{}')
      if (!toy && key === 'api/v1/server-info')
        return res
          .writeHead(200, { 'Content-Type': 'application/json' })
          .end(JSON.stringify({ serverId: 'test', protocolVersion: protocol + 1 }))
      if (key === 'probe.html')
        return res.writeHead(200, { 'Content-Type': 'text/html' }).end('<title>Update probe</title>')
      // Count requests by their start time, even if an initial large file finishes during the update.
      const updateRequest = updating
      let data = path.startsWith(root) && (await readFile(dir + key).catch(() => null))
      if (!data) return res.writeHead(404).end()
      if (updateRequest) {
        if (key === 'sw.js') data = data.toString().replace(revision, 'next-icon')
        else if (!toy && key === 'index.html') data = data.toString().replace('<html ', '<html data-release="next" ')
        else if (key === icon) data = Buffer.concat([data, Buffer.from([0])])
        downloads.push(key)
      }
      const type = {
        '.png': 'image/png',
        '.js': 'text/javascript',
        '.html': 'text/html',
        '.css': 'text/css',
        '.wasm': 'application/wasm',
        '.json': 'application/json',
      }[extname(key)]
      res.writeHead(200, { 'Content-Type': type ?? 'application/octet-stream', 'Cache-Control': 'no-store' }).end(data)
    })
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    const url = 'http://127.0.0.1:' + server.address().port + root + (toy ? 'index.html?preview=1' : 'expedition')
    const context = await browser.newContext()
    try {
      await context.route(/^https?:\/\/(?!127\.0\.0\.1:)/, route => route.abort())
      const first = await context.newPage()
      first.on('console', msg => {
        if (msg.text().includes('离线资源保存失败')) console.error(msg.text())
      })
      const start = toy ? url : new URL('/', url).href
      if (!toy) {
        // Boot must recover from a transient missing chunk, and stop after one automatic retry.
        let attempts = 0
        const chunk = /\/assets\/main-[\w-]+\.js$/
        first.on('framenavigated', frame => {
          if (frame === first.mainFrame()) attempts++
        })
        await first.route(chunk, route => route.abort())
        await first.goto(start)
        await first.getByRole('button', { name: '重新加载' }).waitFor()
        expect(attempts).toBe(2)
        await first.unroute(chunk)
        await first.getByRole('button', { name: '重新加载' }).click()
        await first
          .getByText(/请更新客户端/)
          .first()
          .waitFor()
      } else await first.goto(start)
      const cdp = await context.newCDPSession(first)
      const manifest = await cdp.send('Page.getAppManifest')
      expect(manifest.errors).toEqual([])
      const info = JSON.parse(manifest.data)
      expect(info.display).toBe('standalone')
      expect(new URL(info.start_url, manifest.url).pathname).toBe(new URL(start).pathname)
      expect(info.icons.map(icon => icon.sizes)).toEqual(['192x192', '512x512'])
      if (!toy) expect(info.shortcuts[0].url).toBe('./expedition')

      await first.waitForFunction(() => !!navigator.serviceWorker.controller, undefined, { timeout: 90000 })
      const install = await cdp.send('Page.getInstallabilityErrors')
      expect(install.installabilityErrors).toEqual([])
      // Keep a controlled tab open without background application requests.
      await first.goto(new URL('./probe.html', start).href)
      await first.waitForLoadState('networkidle')
      updating = true
      await first.evaluate(async () => {
        const registration = await navigator.serviceWorker.ready
        await registration.update()
      })
      await first.waitForFunction(async () => (await navigator.serviceWorker.ready).waiting?.state === 'installed')
      console.log('Update requests', downloads.slice(0, 12), downloads.length)
      expect(downloads).toEqual(['sw.js', icon])
      const iconSize = () => first.evaluate(async () => (await (await fetch('./app-192.png')).blob()).size)
      const size = (await readFile(dir + icon)).length
      expect(await iconSize()).toBe(size)
      if (!toy) {
        const online = await context.newPage()
        for (const path of ['/', '/index.html', '/team-builder']) {
          await online.goto(new URL(path, start).href)
          await expect(online.locator('html')).toHaveAttribute('data-release', 'next')
          if (path === '/')
            await expect(
              online.getByRole('alert').filter({ hasText: '请更新客户端' }).getByRole('button', { name: '刷新更新' }),
            ).toBeVisible()
        }
        await online.close()
      }
      server.close()
      server.closeAllConnections()
      await context.setOffline(true)
      await first.goto(start)
      await first.reload()
      if (!toy) {
        await expect(first.locator('html')).not.toHaveAttribute('data-release', 'next')
        await first.getByText('对战大厅', { exact: true }).first().waitFor()
        await first.goto(url)
      }
      await first.getByText('组建队伍', { exact: true }).first().waitFor()
      await first.close()
      const page = await context.newPage()
      await page.goto(url)
      await expect
        .poll(() => page.evaluate(async () => (await (await fetch('./app-192.png')).blob()).size))
        .toBe(size + 1)
      const range = await page.evaluate(async () => {
        const response = await fetch('./app-192.png', { headers: { Range: 'bytes=0-3' } })
        return [response.status, (await response.arrayBuffer()).byteLength]
      })
      expect(range).toEqual([206, 4])
      for (const name of ['组建队伍', '出发', '下一战']) await page.getByRole('button', { name, exact: true }).click()
      const skill = page.locator('[data-skill-base-id="skill_paida"]')
      await skill.click()
      await expect(page.getByText(/迪兰 使用 拍打/).first()).toBeVisible({ timeout: 15000 })
      await page.reload()
      await page.getByRole('button', { name: /继续远征/ }).click()
      await expect(skill).toBeEnabled({ timeout: 30000 })
      console.log(url, 'offline reload, reopen, battle and resume passed')
    } finally {
      server.close()
      await context.close()
    }
  }
} finally {
  await browser.close()
}
