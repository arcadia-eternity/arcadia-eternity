import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { browserCheck } from '../../../scripts/browser-check'

const { handler } = browserCheck().transformIndexHtml
const html = handler(readFileSync('index.html', 'utf8'), { filename: '/index.html', path: '/' })!

function check(userAgent: string, missing?: string) {
  document.documentElement.innerHTML = html
  const script = document.querySelector('script:not([type])')!
  // Run the actual classic script, including the build-time generated regexes.
  const run = new Function('navigator', 'CompressionStream', 'DecompressionStream', script.textContent!)
  run(
    { userAgent },
    missing === 'CompressionStream' ? undefined : class {},
    missing === 'DecompressionStream' ? undefined : class {},
  )
  return document.getElementById('browser-check')
}

const iphone = (os: string, browser: string) =>
  `Mozilla/5.0 (iPhone; CPU iPhone OS ${os} like Mac OS X) AppleWebKit/605.1.15 ${browser} Mobile/15E148 Safari/604.1`
const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15'
const android = 'Mozilla/5.0 (Linux; Android 12; Pixel Build/ABC; wv) AppleWebKit/537.36 Version/4.0'

describe('browser startup requirements', () => {
  it.each([
    ['index.html', '/src/bootstrap/entry.ts'],
    ['toy.html', './src/features/expedition/toy.ts'],
  ])('keeps the Vite refresh URL for both preload and startup in %s', (file, entry) => {
    const url = entry + '?t=1798392712229'
    const source = readFileSync(file, 'utf8').replace(entry, url)
    const result = handler(source, { filename: '/' + file, path: '/' + file })
    expect(result).toContain(`rel="modulepreload" crossorigin href="${url}"`)
    expect(result).toContain(`import("${url}")`)
  })

  it.each([
    [iphone('15_4', 'Version/15.4'), 'iOS 16.4'],
    [iphone('16_3_1', 'Version/16.3'), 'iOS 16.4'],
    [iphone('16_3', 'CriOS/130.0'), 'iOS 16.4'],
    [iphone('16_3', 'EdgiOS/130.0'), 'iOS 16.4'],
    [iphone('16_3', 'MicroMessenger/8.0'), 'iOS 16.4'],
    ['Mozilla/5.0 (iPad; CPU OS 16_3 like Mac OS X) AppleWebKit/605.1 BiliApp/8.0', 'iOS 16.4'],
    [mac + ' Version/16.3 Safari/605.1.15', 'Safari 16.4'],
    ['Chrome/99.0.0.0 Safari/537.36', 'Chrome 100'],
    ['Chrome/120.0.0.0 Edg/99.0', 'Edge 100'],
    ['Firefox/113.0', 'Firefox 114'],
    [android + ' Chrome/99.0 Mobile Safari/537.36', 'Chrome 100'],
    [android + ' Chrome/99.0 Via/6.1', 'Chrome 100'],
    [android + ' Chrome/99.0 BiliApp/8.0', 'Chrome 100'],
    ['Android Chrome/99.0 Mobile Safari/537.36', 'Chrome 100'],
  ])('blocks %s', (ua, floor) => {
    expect(check(ua)?.hidden).toBe(false)
    expect(document.getElementById('browser-minimum')?.textContent).toBe(floor)
  })

  it.each([
    iphone('16_4', 'Version/16.4'),
    iphone('16_4', 'CriOS/99.0'),
    iphone('16_4', 'EdgiOS/99.0'),
    iphone('16_4', 'MicroMessenger/8.0'),
    iphone('16_10', 'Version/16.10'),
    mac + ' Version/16.4 Safari/605.1.15',
    mac + ' Version/35.2 Safari/605.1.15',
    'Chrome/100.0.0.0',
    'Chromium/100.0',
    'Chrome/99.0 Edg/100.0',
    'Firefox/114.0',
    'Android Chrome/100.0 Mobile Safari/537.36',
    'Android Chrome/120.0 EdgA/120.0',
    android + ' Chrome/100.0 Mobile Safari/537.36',
    android + ' Chrome/100.0 Via/4.0',
    android + ' Chrome/100.0 BiliApp/7.0',
    'Chrome/1200.0 Safari/537.36',
    'Unknown/1.0',
    '',
  ])('accepts %s with both stream APIs', ua => {
    expect(check(ua)).toBeNull()
  })

  it.each(['CompressionStream', 'DecompressionStream'])('requires %s even with a new or unknown UA', api => {
    for (const ua of ['Unknown/1.0', 'Chrome/145.0']) {
      expect(check(ua, api)?.textContent).toContain('缺少压缩功能')
    }
  })
})
