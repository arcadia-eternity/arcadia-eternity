import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { gzipSync, gunzipSync } from 'node:zlib'
import { packTar, unpackTar } from 'modern-tar'
import { readShippedPacks } from '@arcadia-eternity/pack-loader/node'
import { readBundledPacks } from '@arcadia-eternity/pack-loader/browser-install'
import expedition from '../../../expedition/standard-packages.json' with { type: 'json' }
import type { Page } from 'playwright/test'

function fixture(body: Buffer) {
  return { body, sha256: createHash('sha256').update(body).digest('hex') }
}

function fixtureImage(path: string) {
  return fixture(readFileSync(new URL(path, import.meta.url)))
}

const background = fixtureImage('../../public/favicon.png')
const portrait = fixtureImage('../../tests/fixtures/logo.png')
const damage = fixtureImage('../../tests/fixtures/ko.png')
const lastDigit = fixtureImage('../../src/assets/battle/effects/climax/91.png')
const cdnMedia = /^https:\/\/seer2-resource\.yuuinih\.com\/.+\.(?:png|mp3)$/
const portraitUrl = /^https:\/\/seer2-resource\.yuuinih\.com\/png\/pet\/[^/]+\.png$/

// Silent MPEG-1 Layer III frames at 128 kbps / 44.1 kHz. Give KO a distinct cache key.
const frame = Buffer.alloc(417)
frame.writeUInt32BE(0xfffb90c0)
const audio = fixture(Buffer.concat([frame, frame, frame, frame]))
const music = fixture(Buffer.concat([frame, frame, frame, frame, frame]))
const ko = fixture(Buffer.concat([frame, frame, frame]))
const movie = fixture(Buffer.from([70, 87, 83, 9, 8, 0, 0, 0]))
function mediaFixture(url: string) {
  if (url.endsWith('/battle/ko.mp3')) return ko
  if (url.includes('/music/')) return music
  if (url.endsWith('.mp3')) return audio
  if (url.endsWith('/damageNumber/9.png')) return lastDigit
  if (url.includes('/damage')) return damage
  // Give the transformed skin distinct bytes so a stale pre-transform portrait is detectable.
  if (url.endsWith('/pet/956.png')) return damage
  if (portraitUrl.test(url)) return portrait
  return background
}

export async function patchOfficialContent(
  page: Page,
  edit: (
    presentation: import('@arcadia-eternity/schema').PresentationManifest,
    skins: import('@arcadia-eternity/schema').SkinRelease,
  ) => void,
  rules?: import('@arcadia-eternity/protocol').EnvironmentRules,
  version?: string,
) {
  const response = await page.request.get('/official-content/release.json')
  const release = await response.json()
  const bytes = await (await page.request.get('/official-content/' + release.sha256 + '.tgz')).body()
  const entries = await unpackTar(gunzipSync(bytes))
  const files = new Map(entries.map(entry => [entry.header.name, entry.data!]))
  const json = (path: string) => JSON.parse(new TextDecoder().decode(files.get('package/' + path)))
  const pkg = json('package.json')
  const presentation = json(pkg.arcadia.presentation)
  const skins = json(pkg.arcadiaSkins)
  if (version) {
    release.version = pkg.version = skins.version = version
    for (const doc of release.environments) doc.packages[pkg.name] = version
    for (const recipe of release.packages) {
      recipe.version = version
      recipe.dependencies[pkg.name] = version
    }
    files.set('package/package.json', Buffer.from(JSON.stringify(pkg)))
  }
  edit(presentation, skins)
  files.set('package/' + pkg.arcadia.presentation, Buffer.from(JSON.stringify(presentation)))
  files.set('package/' + pkg.arcadiaSkins, Buffer.from(JSON.stringify(skins)))
  const archive = gzipSync(
    await packTar(
      [...files].map(([name, body]) => ({
        header: { type: 'file', name, size: body.byteLength, mtime: new Date(0) },
        body,
      })),
    ),
  )
  release.sha256 = createHash('sha256').update(archive).digest('hex')
  if (rules) {
    const doc = release.environments.find((entry: { id: string }) => entry.id === release.defaultEnvironment)
    doc.rules = rules
    doc.packages = { [pkg.name]: pkg.version }
    release.packages.find((entry: { id: string }) => entry.id === doc.id).dependencies = doc.packages
  }
  await page.route('**/official-content/release.json', route => route.fulfill({ json: release }))
  await page.route('**/official-content/' + release.sha256 + '.tgz', route => route.fulfill({ body: archive }))
  return { archive, release }
}

/** Keep runtime smoke tests independent of the remote scene CDN while exercising normal integrity checks. */
export async function prepareLocalBattle(
  page: Page,
  portraitDelayMs = 0,
  rules?: import('@arcadia-eternity/protocol').EnvironmentRules,
  renderer: 'image' | 'swf' = 'image',
  stubMovies = false,
) {
  await page.addInitScript(value => localStorage.setItem('gameSetting.battleRenderer', JSON.stringify(value)), renderer)
  const release = await (await page.request.get('/official-content/release.json')).json()
  const shared = new Set<string>()
  const dependencies = release.environments.find((entry: { id: string }) => entry.id === 'random-battle')?.packages
  // The expedition pins can differ from random battle. Both sets of archives
  // keep the original media digests when this fixture substitutes base assets.
  const packs = await readBundledPacks(expedition.extensions)
  const shipped = dependencies && Object.keys(dependencies).length > 1 ? await readShippedPacks(dependencies) : []
  for (const pack of [...shipped, ...packs]) {
    const json = (path: string) => JSON.parse(new TextDecoder().decode(pack.files.get(path)))
    for (const resource of json(json('package.json').arcadia.presentation).resources) shared.add(resource.source)
  }
  function patchMedia(resource: { source: string; sha256?: string }) {
    if (shared.has(resource.source)) return
    if (cdnMedia.test(resource.source)) resource.sha256 = mediaFixture(resource.source).sha256
    if (stubMovies && resource.source.endsWith('.swf')) resource.sha256 = movie.sha256
  }
  await patchOfficialContent(
    page,
    (presentation, skins) => {
      for (const resource of [...presentation.resources, ...skins.resources]) patchMedia(resource)
    },
    rules,
  )
  // Expedition registers its own manifest for tracks served by the same CDN.
  await page.route('**/expedition/assets.json', async route => {
    const response = await route.fetch()
    if (!response.ok()) return route.fulfill({ response })
    const manifest = await response.json()
    for (const resource of manifest.presentation.resources) patchMedia(resource)
    await route.fulfill({ response, json: manifest })
  })
  if (stubMovies) await page.route(/^https:\/\/.+\.swf$/, route => route.fulfill({ body: movie.body }))
  await page.route(cdnMedia, async route => {
    const url = route.request().url()
    if (shared.has(url)) return route.fallback()
    if (portraitDelayMs && portraitUrl.test(url)) await new Promise(resolve => setTimeout(resolve, portraitDelayMs))
    await route.fulfill({
      contentType: url.endsWith('.mp3') ? 'audio/mpeg' : 'image/png',
      body: mediaFixture(url).body,
    })
  })
}
