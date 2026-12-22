import { parse } from 'yaml'
import { OFFICIAL_WORKSHOP_SITES } from '@arcadia-eternity/pack-loader/workshop'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { unpackTar } from 'modern-tar'
import { installSkin, skinArchive } from './helpers/install-skin'
import { getDefaultTeam } from '../src/services/defaultTeam'
import { patchOfficialContent, prepareLocalBattle } from './helpers/local-battle-fixture'
import { expect, test, type Page } from 'playwright/test'
import { readPersistedTeam } from './helpers/profile'
import type { SkinRelease } from '@arcadia-eternity/schema'

const pack: SkinRelease = {
  format: 'arcadia.skins.v2',
  license: 'UNLICENSED',
  name: 'test-appearance',
  version: '1.0.0',
  resources: [],
  skins: [{ id: 'small', name: '小号', species: 'pet_xiuluosi', scale: 0.6 }],
}

test('official ancestor changes only appearance through team transfer and a local battle', async ({ page }) => {
  test.setTimeout(90000)
  await prepareLocalBattle(page)
  const key = '@arcadia-eternity/data-pack-base#seer2-6-4'
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await page.goto('/team-builder')
  await button('外观').click()
  const stats = page.getByTestId('skin-combat-stats')
  await expect(stats).toContainText('休罗斯')
  const before = await stats.innerText()
  await page.locator('.options button').filter({ hasText: '休咻' }).click()
  await expect(stats).toHaveText(before, { useInnerText: true })
  await expect(page.locator('.team-member').first()).toContainText('休罗斯')
  await button('保存').click()
  await expect.poll(async () => (await readPersistedTeam(page))?.[0]?.skinId).toBe(key)
  const download = page.waitForEvent('download')
  await button('导出').click()
  const path = await (await download).path()
  expect(parse(await readFile(path, 'utf8')).pets[0]).toMatchObject({ species: 'pet_xiuluosi', skinId: key })
  const chooser = page.waitForEvent('filechooser')
  await button('导入').click()
  await (await chooser).setFiles({ name: 'team.yaml', mimeType: 'application/yaml', buffer: await readFile(path) })
  await expect.poll(async () => (await readPersistedTeam(page, 1))?.[0]?.skinId).toBe(key)
  await page.goto('/local-battle')
  await button('开始本地对战').click()
  await expect(page.locator('[data-skin="' + key + '"]').first()).toBeVisible({ timeout: 30000 })
})

test('Sadan previews both forms and switches to the equipped transformed portrait after the climax', async ({
  page,
}) => {
  test.setTimeout(90000)
  await prepareLocalBattle(page)
  const team = getDefaultTeam()
  Object.assign(team.pets[0], {
    name: '撒旦',
    species: 'pet_sadan',
    ability: 'mark_ability_shuangming',
    emblem: 'mark_emblem_mingbian',
    skills: ['skill_mingwangmieshi', 'skill_moxin', 'skill_daonian', 'skill_siwangzhaohuan', 'skill_yuwangzhiyi'],
    height: 125,
    weight: 55,
  })
  await page.addInitScript(team => {
    if (window === window.top && !localStorage.getItem('petStorage'))
      localStorage.setItem(
        'petStorage',
        JSON.stringify({ storage: [], teams: [team], currentTeamIndex: 0, lastMatchingConfig: null }),
      )
  }, team)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await page.goto('/team-builder')
  await button('外观').click()
  const preview = page.locator('.appearance .preview')
  const options = page.locator('.appearance .options button')
  await options.filter({ hasText: '冥翼撒旦' }).click()
  await preview.getByText('暴走撒旦', { exact: true }).click()
  await expect(preview.locator('[data-skin$="496-703"]')).toHaveCount(1)
  await expect(options.filter({ hasText: '神迹撒旦' })).toHaveCount(1)
  await options.filter({ hasText: '神迹撒旦' }).click()
  await expect(preview.locator('[data-skin$="496-955"]')).toHaveCount(1)
  await expect(page.getByTestId('skin-combat-stats')).toContainText('撒旦')
  await button('保存').click()
  await expect.poll(async () => (await readPersistedTeam(page))?.[0]?.skinId).toMatch(/#seer2-496-955$/)
  await page.goto('/local-battle')
  await page.getByPlaceholder('留空使用随机种子').fill('208')
  await button('开始本地对战').click()
  const dock = page.getByTestId('battle-command-dock')
  const portrait = page.locator('[data-skin$="496-955"] img').first()
  await expect(portrait).toBeVisible({ timeout: 30000 })
  const initialWidth = await portrait.evaluate(image => (image as HTMLImageElement).naturalWidth)
  expect(initialWidth).toBeGreaterThan(0)
  await page.getByTestId('battle-command-dock').getByRole('button', { name: '游戏设置' }).click()
  await page.getByRole('combobox', { name: '动效模式' }).selectOption('reduced')
  await page.getByRole('button', { name: '关闭设置' }).click()
  await expect(page.getByTestId('battle-actions-ready')).toHaveAttribute('data-ready', 'true')
  await button('训练').click()
  const rage = page.getByRole('slider', { name: '当前玩家怒气' })
  await expect(rage).toBeEnabled()
  await rage.press('End')
  await expect(rage).toHaveValue('100')
  await button('关闭训练面板').click()
  await expect(dock.locator('[data-skill-base-id="skill_mingwangmieshi"]')).toBeEnabled()
  await dock.locator('[data-skill-base-id="skill_mingwangmieshi"]').click()
  await expect(dock.locator('[data-skill-base-id="skill_liuyimotianshan"]')).toBeVisible()
  await expect(portrait).toBeVisible()
  await expect
    .poll(() => portrait.evaluate(image => (image as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(initialWidth)
})

test('mobile library adds a candidate, keeps the chosen skin through reload and falls back after removal', async ({
  page,
}) => {
  test.setTimeout(60000)
  await page.setViewportSize({ width: 390, height: 844 })
  await installSkin(page, pack)
  await page.goto('/team-builder')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const members = page.locator('.team-member')
  await expect(members).toHaveCount(3)
  await button('外观').click()
  await page.getByRole('button', { name: /小号/ }).click()
  await button('保存').click()
  await expect(page.getByText('队伍保存成功')).toBeVisible()
  await page.reload()
  await button('外观').click()
  await expect(page.locator('[data-skin="test-appearance#small"]')).toBeVisible()
  await button('精灵库').click()
  await page.getByLabel('搜索精灵').fill('迪兰')
  for (let count = 4; count <= 6; count++) {
    await button('加入队伍 迪兰').click()
    await expect(members).toHaveCount(count)
  }
  await expect(members.last()).toBeInViewport({ ratio: 0.95 })
  await expect(members.last()).toContainText('迪兰')
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(390)
  await page.goto('/workshop?skins=1')
  await button('卸载').click()
  await page.locator('.el-message-box').getByRole('button', { name: '卸载' }).click()
  await expect(page.locator('.studio article').filter({ hasText: pack.name })).toHaveCount(0)
  await page.goto('/team-builder')
  await members.first().click()
  await button('外观').click()
  await expect(page.getByText('未安装 · test-appearance#small')).toBeVisible()
  await expect(page.locator('[data-skin]')).toHaveCount(0)
  await expect(page.getByText('队伍验证通过')).toBeVisible()
})

test('a truncated model falls back to the original without clearing the choice', async ({ page }) => {
  await prepareLocalBattle(page)
  const header = (await readFile(new URL('../public/favicon.png', import.meta.url))).subarray(0, 24)
  await installSkin(
    page,
    {
      ...pack,
      skins: [{ ...pack.skins[0], battle: { renderer: 'image', source: 'short' } }],
    },
    [{ id: 'short', file: 'short.png', mime: 'image/png', bytes: header }],
  )
  await page.goto('/team-builder')
  await page.getByRole('button', { name: '外观', exact: true }).click()
  await page.getByRole('button', { name: /小号/ }).click()
  await expect(page.locator('.options button[aria-pressed=true]')).toContainText('小号')
  await expect(page.locator('.preview [data-skin="test-appearance#small"]')).toHaveCSS(
    'transform',
    'matrix(0.6, 0, 0, 0.6, 0, 0)',
  )
  await expect(page.locator('.preview .pet-render')).toBeAttached()
  await expect(page.locator('.preview img, .preview iframe').first()).toBeVisible()
})

test('creates, validates and exports an editable standalone package', async ({ page }) => {
  await page.goto('/workshop?skins=1')
  await page.getByRole('button', { name: '新建皮肤包' }).click()
  const editor = page.getByLabel('皮肤定义')
  const value = JSON.parse(await editor.inputValue())
  value.skins[0].level = 100
  await editor.fill(JSON.stringify(value))
  await page.getByRole('button', { name: '校验并预览' }).click()
  await expect(page.locator('.studio .el-alert')).toContainText('level')
  delete value.skins[0].level
  value.skins[0].scale = 0.75
  await editor.fill(JSON.stringify(value))
  await page.getByRole('button', { name: '校验并预览' }).click()
  const bad = Buffer.from([67, 87, 83, 9, 9, 0, 0, 0, 0])
  await page
    .locator('.add-file input')
    .setInputFiles({ name: 'bad.swf', mimeType: 'application/x-shockwave-flash', buffer: bad })
  await expect(page.locator('.studio .el-alert')).toBeVisible()
  await expect(page.locator('.studio .el-tag')).toHaveCount(0)
  const png = await readFile(new URL('../public/favicon.png', import.meta.url))
  await page.locator('.add-file input').setInputFiles({ name: 'art.png', mimeType: 'image/png', buffer: png })
  await expect(page.locator('.studio .el-tag')).toContainText('art')
  const file = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出皮肤包' }).click()
  const buffer = await readFile(await (await file).path())
  const entries = await unpackTar(gunzipSync(buffer))
  const files = new Map(entries.map(row => [row.header.name, Buffer.from(row.data!)]))
  expect(files.get('package/assets/art.png')).toEqual(png)
  expect(JSON.parse(files.get('package/skins.json')!.toString())).toEqual({
    ...value,
    resources: [
      {
        id: 'art',
        kind: 'file',
        mime: 'image/png',
        source: 'assets/art.png',
        bytes: png.length,
        sha256: createHash('sha256').update(png).digest('hex'),
      },
    ],
  })
  await page
    .locator('.studio input[type=file]')
    .first()
    .setInputFiles({ name: 'skin.tgz', mimeType: 'application/gzip', buffer })
  await expect(page.locator('.studio article strong').filter({ hasText: value.name })).toBeVisible()
})

test('rejects oversized Unity blocks before reading either skin model or materials', async ({ page }) => {
  // The worker probe needs a Vite origin, without lobby auto-connect.
  await page.goto('/dex')
  const errors = await page.evaluate(async () => {
    // A valid uncompressed directory with two 65 MiB blocks and no payload.
    // Reading a block before checking the total would instead report truncated input.
    const directory = new DataView(new ArrayBuffer(66))
    directory.setInt32(16, 2)
    for (const offset of [20, 30]) {
      directory.setUint32(offset, 65 * 1024 * 1024)
      directory.setUint32(offset + 4, 1)
      directory.setUint16(offset + 8, 2)
    }
    directory.setInt32(40, 1)
    directory.setBigUint64(52, 1n)
    directory.setUint8(64, 97)
    const bytes = new Uint8Array(64 + directory.byteLength)
    const header = new DataView(bytes.buffer)
    const encoder = new TextEncoder()
    bytes.set(encoder.encode('UnityFS\0'))
    header.setUint32(8, 7)
    const versions = encoder.encode('5.x.x\x002022.3.0f1\0')
    bytes.set(versions, 12)
    const size = 12 + versions.length
    header.setBigUint64(size, BigInt(bytes.length))
    header.setUint32(size + 8, directory.byteLength)
    header.setUint32(size + 12, directory.byteLength)
    bytes.set(new Uint8Array(directory.buffer), 64)
    const path = '/src/services/animation/unity.worker.ts?worker'
    const { default: MeshWorker } = await import(path)
    async function decode(materials?: ArrayBuffer) {
      const worker: Worker = new MeshWorker()
      try {
        return await new Promise<string>((resolve, reject) => {
          worker.onmessage = event => resolve(event.data.error)
          worker.onerror = event => reject(Error(event.message))
          worker.postMessage({ movie: materials ? new ArrayBuffer(0) : bytes.buffer, materials })
        })
      } finally {
        worker.terminate()
      }
    }
    return [await decode(), await decode(bytes.buffer)]
  })
  for (const error of errors) expect(error).toContain('UnityFS data exceeds playback limits')
})

const { ARCADIA_FLASH_MOVIE: movie, ARCADIA_UNITY_CLIP: clip, ARCADIA_UNITY_MATERIALS: materials } = process.env
test('Flash timeline and Unity mesh play in the same battle and can be disabled', async ({ page }) => {
  test.skip(!movie || !clip || !materials, 'Supply locally authorized animation fixtures')
  test.setTimeout(120000)
  await page.addInitScript(() => {
    if (window === window.top) localStorage.setItem('gameSetting.battleRenderer', '"swf"')
  })
  await installSkin(
    page,
    {
      ...pack,
      skins: [
        {
          id: 'mesh',
          name: '网格动画',
          species: 'pet_xiuluosi',
          battle: { renderer: 'unity-mesh', source: 'clip', materials: 'materials' },
        },
        {
          id: 'timeline',
          name: '时间轴动画',
          species: 'pet_dilante',
          battle: { renderer: 'flash-timeline', source: 'movie' },
        },
      ],
    },
    [
      { id: 'movie', file: 'movie.swf', mime: 'application/x-shockwave-flash', bytes: await readFile(movie!) },
      { id: 'clip', file: 'clip.bundle', mime: 'application/vnd.unity', bytes: await readFile(clip!) },
      { id: 'materials', file: 'materials.bundle', mime: 'application/vnd.unity', bytes: await readFile(materials!) },
    ],
  )
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await page.goto('/team-builder')
  await button('外观').click()
  const members = page.locator('.team-member')
  for (const [index, name] of [/网格动画/, /时间轴动画/].entries()) {
    await members.nth(index).click()
    await page.getByRole('button', { name }).click()
    await button('物理攻击').click()
    await button('保存').click()
  }
  await button('复制队伍').click()
  await members.nth(1).getByTitle('设置为首发').click()
  await expect(members.first()).toContainText('迪兰特')
  await button('保存').click()
  await expect.poll(async () => (await readPersistedTeam(page, 1))?.[0]?.skinId).toBe('test-appearance#timeline')
  await page.goto('/local-battle')
  await button('开始本地对战').click()
  await expect(page.locator('[data-skin="test-appearance#mesh"] canvas[data-animation]')).toBeVisible({
    timeout: 30000,
  })
  await expect(page.locator('[data-skin="test-appearance#timeline"] iframe')).toBeVisible({ timeout: 30000 })
  const move = page.getByRole('button', { name: /^弱点标记 ·/ })
  await move.click()
  await expect(page.getByText(/迪兰特 使用 弱点标记/).first()).toBeVisible({ timeout: 20000 })
  await expect(move).toBeEnabled({ timeout: 30000 })
  await page.getByRole('checkbox', { name: '皮肤' }).uncheck()
  await expect(page.locator('[data-skin]')).toHaveCount(0)
})

test('install a skin-only Workshop release without choosing a rules environment', async ({ page }) => {
  const project = {
    name: pack.name,
    kind: 'skin',
    id: 'test.style',
    title: '外观发行测试',
    authors: ['studio'],
    source: { type: 'npm' },
    tags: [],
    summary: '',
    official: false,
    featured: false,
  }
  for (const site of OFFICIAL_WORKSHOP_SITES) {
    await page.route(site + 'index.json', route =>
      route.fulfill({
        json: {
          type: 'index',
          spec: 2,
          registry: 'official',
          generatedAt: '2026-10-20T00:00:00.000Z',
          projects: [project],
          revocations: [],
        },
      }),
    )
    await page.route(site + 'previews.json', route => route.fulfill({ status: 404 }))
  }
  await page.addInitScript(() => localStorage.setItem('arcadia.package-sources.use-mirrors', 'false'))
  const url = 'https://registry.npmjs.org/' + pack.name + '/-/' + pack.name + '-' + pack.version + '.tgz'
  let mismatch = true
  const valid = await skinArchive(pack)
  const invalid = await skinArchive({ ...pack, version: '2.0.0' })
  await page.route('https://registry.npmjs.org/**', route => {
    const body = mismatch ? invalid : valid
    if (route.request().url() === url) return route.fulfill({ body })
    return route.fulfill({
      json: {
        versions: { [pack.version]: {} },
        name: pack.name,
        version: pack.version,
        dist: { tarball: url, integrity: 'sha512-' + createHash('sha512').update(body).digest('base64') },
      },
    })
  })
  await page.goto('/workshop')
  await page.getByRole('tab', { name: /皮肤/ }).click()
  await page.getByText(project.title, { exact: true }).first().click()
  const install = page.getByRole('button', { name: '安装到此浏览器' })
  await install.click()
  await expect(page.getByText(/皮肤包的名称或版本与发行信息不一致/)).toBeVisible()
  mismatch = false
  await install.click()
  const installed = page.locator('.studio article').filter({ hasText: pack.name })
  await expect(installed.locator('strong')).toContainText(pack.name)
  await expect(installed.locator('small')).toContainText(url)
})

test('default species play Flash and Unity together with skins disabled', async ({ page }) => {
  await playMixedBattle(page, 'flash-timeline', movie)
})

test('the same Unity renderer detects Spine and SWF and keeps 4000 near half stage width', async ({ page }) => {
  await playMixedBattle(page, 'unity-mesh', process.env.ARCADIA_UNITY_SPINE)
  // Measure the painted pose after both the WebGL camera and PetSprite's CSS transforms.
  const width = await page.locator('canvas[data-unity-kind="spine"]').evaluate((canvas: HTMLCanvasElement) => {
    const sample = document.createElement('canvas')
    sample.width = 160
    sample.height = 90
    const context = sample.getContext('2d')!
    context.drawImage(canvas, 0, 0, sample.width, sample.height)
    const pixels = context.getImageData(0, 0, sample.width, sample.height).data
    let left = sample.width
    let right = -1
    for (let i = 3; i < pixels.length; i += 4) {
      if (pixels[i] <= 30) continue
      const column = Math.floor(i / 4) % sample.width
      left = Math.min(left, column)
      right = Math.max(right, column)
    }
    const stage = canvas.closest('.battle-scenery')!.getBoundingClientRect()
    return ((right - left + 1) / sample.width) * (canvas.getBoundingClientRect().width / stage.width)
  })
  expect(width).toBeGreaterThan(0.4)
  expect(width).toBeLessThan(0.53)
})

async function playMixedBattle(page: Page, renderer: 'flash-timeline' | 'unity-mesh', file?: string) {
  test.skip(!file || !clip || !materials, 'Supply locally authorized animation fixtures')
  test.setTimeout(120000)
  await page.addInitScript(() => {
    if (window === window.top) {
      localStorage.setItem('gameSetting.battleRenderer', '"swf"')
      localStorage.setItem('arcadia.showSkins', 'false')
    }
  })
  const spine = renderer === 'unity-mesh'
  const sprite = spine ? 'canvas[data-unity-kind="spine"]' : 'iframe'
  const models = [
    {
      id: 'movie',
      source: spine ? 'https://models.test/movie.bundle' : 'https://models.test/movie.swf',
      mime: spine ? 'application/vnd.unity' : 'application/x-shockwave-flash',
      file: file!,
    },
    { id: 'mesh', source: 'https://models.test/mesh.bundle', mime: 'application/vnd.unity', file: clip! },
    { id: 'atlas', source: 'https://models.test/atlas.bundle', mime: 'application/vnd.unity', file: materials! },
  ]
  const resources = await Promise.all(
    models.map(async ({ file, ...row }) => {
      const body = await readFile(file)
      await page.route(row.source, route => route.fulfill({ body, contentType: row.mime }))
      return { ...row, kind: 'http', sha256: createHash('sha256').update(body).digest('hex') }
    }),
  )
  await patchOfficialContent(page, presentation => {
    presentation.resources.push(...resources.map(resource => ({ ...resource, kind: 'http' as const })))
    for (const binding of presentation.bindings) {
      if (binding.target.kind !== 'species') continue
      if (binding.target.id === 'pet_xiuluosi')
        binding.battle = { renderer: 'unity-mesh', source: 'mesh', materials: 'atlas' }
      if (binding.target.id === 'pet_dilante') binding.battle = { renderer, source: 'movie' }
    }
  })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await page.goto('/team-builder')
  await button('外观').click()
  await expect(page.locator('.preview canvas[data-unity-kind="swf"]')).toBeVisible({ timeout: 30000 })
  const members = page.locator('.team-member')
  await members.nth(1).click()
  await expect(page.locator('.preview ' + sprite)).toBeVisible({ timeout: 30000 })
  await button('物理攻击').click()
  await button('复制队伍').click()
  await members.nth(1).getByTitle('设置为首发').click()
  await expect(members.first()).toContainText('迪兰特')
  await button('保存').click()
  await expect.poll(async () => (await readPersistedTeam(page, 1))?.[0]?.species).toBe('pet_dilante')
  await page.goto('/local-battle')
  await button('开始本地对战').click()
  await expect(page.locator('.pet-render canvas[data-unity-kind="swf"]')).toBeVisible({ timeout: 30000 })
  await expect(page.locator('.pet-render ' + sprite)).toBeVisible({ timeout: 30000 })
  await expect(page.locator('[data-skin]')).toHaveCount(0)
  const move = page.getByRole('button', { name: /^弱点标记 ·/ })
  await move.click()
  await expect(move).toBeDisabled()
  await expect(page.getByText(/迪兰特 使用 弱点标记/).first()).toBeVisible({ timeout: 20000 })
  await expect(move).toBeEnabled({ timeout: 30000 })
  await expect(page.locator('.pet-render ' + sprite)).toBeVisible()
}
