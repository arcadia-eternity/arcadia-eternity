import assert from 'node:assert/strict'
import { lstat, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test, type TestContext } from 'node:test'
import * as authorApi from '@arcadia-eternity/content-sdk/workspace'
import { WORKSHOP_COVER_FILE } from '@arcadia-eternity/pack-loader/workshop'
import type { AuthorCoverRequest } from '../../src/types/authorCover.ts'
import { AuthorWorkspaces } from '../author-workspaces.ts'
import { canMutateAuthorCover, mutateAuthorCover } from '../author-cover.ts'

const red = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
  'base64',
)
const blue = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYPgPAAEDAQAIicLsAAAAAElFTkSuQmCC',
  'base64',
)
const dataUrl = (bytes: Buffer) => `data:image/png;base64,${bytes.toString('base64')}`
const manifest = { name: '@creator/frost', version: '1.0.0' }
const packageManifest = { ...manifest, arcadia: { projectId: 'frost', namespace: 'frost' } }
const environmentManifest = {
  ...manifest,
  arcadiaEnvironment: { schemaVersion: 2, id: 'frost', name: 'Frost', sources: [], rules: {}, requires: {} },
}

async function fixture(t: TestContext, rootType: 'package' | 'environment' = 'package') {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'arcadia-author-cover-')))
  const directory = join(root, 'project')
  const otherProject = join(root, 'other-project')
  const builtin = join(root, 'builtin')
  const state = join(root, 'state')
  await Promise.all([directory, otherProject, builtin, state].map(path => mkdir(path)))
  await writeFile(
    join(directory, 'package.json'),
    JSON.stringify(rootType === 'package' ? packageManifest : environmentManifest),
  )
  await writeFile(
    join(builtin, 'package.json'),
    JSON.stringify({ ...packageManifest, name: '@arcadia-eternity/data-pack-base' }),
  )
  await writeFile(join(builtin, 'pack.json'), JSON.stringify({ id: 'arcadia-eternity.base' }))
  const entry = { id: randomUUID(), directory, name: rootType, readOnly: false, published: false }
  const builtinId = randomUUID()
  await writeFile(
    join(state, 'projects.json'),
    JSON.stringify([
      entry,
      { ...entry, id: builtinId, directory: builtin },
      { ...entry, id: 'read-only', directory: otherProject, readOnly: true },
    ]),
  )
  let fallbackCalls = 0
  const workspaces = new AuthorWorkspaces({
    root,
    api: async () => authorApi,
    installedPackage: async id => {
      fallbackCalls++
      return { ...entry, id, directory: otherProject, published: true }
    },
  })
  t.after(async () => {
    await workspaces.close()
    await rm(root, { recursive: true, force: true })
  })
  const cover = join(directory, WORKSHOP_COVER_FILE)
  const selection = join(root, 'selection.png')
  const choose = async () => selection
  const canDecode = (bytes: Buffer) => bytes.equals(red) || bytes.equals(blue)
  const coverAction = (operation: AuthorCoverRequest['operation'], picker = choose) =>
    workspaces.workshopCover({ action: 'workshop-cover', id: entry.id, operation }, picker, canDecode)
  return {
    builtin,
    builtinId,
    id: entry.id,
    cover,
    coverAction,
    directory,
    otherProject,
    root,
    selection,
    workspaces,
    fallbackCalls: () => fallbackCalls,
  }
}

for (const kind of ['package', 'environment'] as const) {
  test(
    `selects, previews, replaces and removes only the ${kind} project cover`,
    { skip: !canMutateAuthorCover },
    async t => {
      const { cover, coverAction, directory, otherProject, selection } = await fixture(t, kind)
      const otherCover = join(otherProject, WORKSHOP_COVER_FILE)
      await writeFile(otherCover, blue)
      assert.deepEqual(await coverAction('read'), { preview: null })
      assert.equal(await coverAction('select', async () => undefined), null)
      await assert.rejects(lstat(cover), { code: 'ENOENT' })

      await writeFile(selection, red)
      assert.deepEqual(await coverAction('select'), { preview: dataUrl(red) })
      assert.deepEqual(await coverAction('read'), { preview: dataUrl(red) })
      assert.equal(await coverAction('select', async () => undefined), null)
      assert.deepEqual(await readFile(cover), red)

      await writeFile(selection, blue)
      assert.deepEqual(await coverAction('select'), { preview: dataUrl(blue) })
      assert.deepEqual(await readFile(cover), blue)
      assert.ok(!(await readdir(directory)).some(name => name.startsWith('.workshop-cover-')))

      await writeFile(join(directory, 'unrelated.png'), red)
      assert.deepEqual(await coverAction('remove'), { preview: null })
      assert.deepEqual(await coverAction('remove'), { preview: null })
      await assert.rejects(lstat(cover), { code: 'ENOENT' })
      assert.deepEqual(await readFile(join(directory, 'unrelated.png')), red)
      assert.deepEqual(await readFile(otherCover), blue)
    },
  )
}

test(
  'rejects invalid bytes, excessive dimensions and size while preserving an existing cover',
  { skip: !canMutateAuthorCover },
  async t => {
    const { cover, coverAction, selection } = await fixture(t)
    await writeFile(cover, red)
    const wide = Buffer.from(blue)
    wide.writeUInt32BE(4097, 16)
    const tall = Buffer.from(blue)
    tall.writeUInt32BE(4097, 20)
    for (const bytes of [Buffer.from('not a PNG'), blue.subarray(0, 33), wide, tall, Buffer.alloc(1024 * 1024 + 1)]) {
      await writeFile(selection, bytes)
      await assert.rejects(coverAction('select'), /有效 PNG 图片/)
      assert.deepEqual(await readFile(cover), red)
    }
    await writeFile(cover, 'not a PNG')
    assert.deepEqual(await coverAction('read'), { preview: null, invalid: true })
    assert.deepEqual(await coverAction('remove'), { preview: null })
  },
)

test(
  'rejects renderer paths, unknown IDs and protected projects before opening a picker',
  { skip: !canMutateAuthorCover },
  async t => {
    const { builtin, builtinId, id, directory, workspaces, fallbackCalls } = await fixture(t)
    const request: AuthorCoverRequest = { action: 'workshop-cover', id, operation: 'select' }
    const choose = async () => assert.fail('must not open the picker')
    for (const extra of [
      { path: directory },
      { file: WORKSHOP_COVER_FILE },
      { directory },
      { bytes: blue },
      { target: 'other-project' },
    ]) {
      await assert.rejects(
        workspaces.workshopCover({ ...request, ...extra }, choose, () => true),
        /封面操作参数无效/,
      )
    }
    for (const id of [directory, 'installed', 'read-only']) {
      await assert.rejects(
        workspaces.workshopCover({ ...request, id }, choose, () => true),
        /已登记的可编辑源项目/,
      )
    }
    await assert.rejects(
      workspaces.workshopCover({ ...request, id: builtinId }, choose, () => true),
      /只读/,
    )
    await assert.rejects(lstat(join(builtin, WORKSHOP_COVER_FILE)), { code: 'ENOENT' })
    assert.equal(fallbackCalls(), 0)
  },
)

test(
  'rejects symlink selections, symlink targets and project directory changes during the picker',
  { skip: !canMutateAuthorCover },
  async t => {
    const { cover, coverAction, directory, otherProject, root, selection } = await fixture(t)
    const outside = join(otherProject, WORKSHOP_COVER_FILE)
    await writeFile(outside, red)
    await symlink(outside, selection, 'file')
    await assert.rejects(coverAction('select'), /有效 PNG 图片/)
    await symlink(outside, cover, 'file')
    for (const operation of ['read', 'select', 'remove'] as const) {
      await assert.rejects(
        coverAction(operation, async () => assert.fail('unsafe target')),
        /普通文件/,
      )
    }
    assert.deepEqual(await readFile(outside), red)
    assert.ok((await lstat(cover)).isSymbolicLink())
    await rm(cover)
    await rm(selection)
    await writeFile(selection, blue)
    const moved = join(root, 'moved')
    if (process.platform === 'win32') {
      assert.equal(
        await coverAction('select', async () => {
          await assert.rejects(rename(directory, moved), { code: /^(?:EPERM|EACCES|EBUSY)$/ })
          return undefined
        }),
        null,
      )
      await assert.rejects(lstat(cover), { code: 'ENOENT' })
      assert.deepEqual(await readFile(outside), red)
      return
    }
    await assert.rejects(
      coverAction('select', async () => {
        await rename(directory, moved)
        await symlink(otherProject, directory, 'dir')
        return selection
      }),
      /目录已改变/,
    )
    assert.deepEqual(await readFile(outside), red)
    await assert.rejects(lstat(join(moved, WORKSHOP_COVER_FILE)), { code: 'ENOENT' })
  },
)

test(
  'rejects stale cwd before authorization and anchors write and removal after authorization',
  { skip: !canMutateAuthorCover || process.platform === 'win32' },
  async t => {
    const { root, cover, directory } = await fixture(t)
    const identity = await lstat(directory, { bigint: true })
    const original = join(root, 'original')
    const originalCover = join(original, WORKSHOP_COVER_FILE)
    await writeFile(cover, red)
    await mutateAuthorCover(directory, identity, 'select', async commit => {
      // The child has already verified cwd. Replace its original pathname before sending the bytes.
      await rename(directory, original)
      await mkdir(directory)
      await writeFile(cover, red)
      await commit(blue)
    })
    assert.deepEqual(await readFile(cover), red)
    assert.deepEqual(await readFile(originalCover), blue)
    for (const operation of ['remove', 'select'] as const) {
      await assert.rejects(
        mutateAuthorCover(directory, identity, operation, async () => assert.fail('different project')),
        /目录已改变/,
      )
    }

    const moved = join(root, 'moved-again')
    await mutateAuthorCover(original, identity, 'remove', async commit => {
      await rename(original, moved)
      await mkdir(original)
      await writeFile(originalCover, red)
      await commit()
    })
    assert.deepEqual(await readFile(originalCover), red)
    await assert.rejects(lstat(join(moved, WORKSHOP_COVER_FILE)), { code: 'ENOENT' })
  },
)

test(
  'Windows worker locks the verified directory and its parent against replacement until cover mutation finishes',
  { skip: process.platform !== 'win32' },
  async t => {
    const { root } = await fixture(t)
    const ancestor = join(root, 'ancestor')
    const source = join(ancestor, '项目 & (cover)')
    const cover = join(source, WORKSHOP_COVER_FILE)
    await mkdir(source, { recursive: true })
    const identity = await lstat(source, { bigint: true })
    const wrong = await lstat(root, { bigint: true })
    assert.notEqual(identity.ino, 0n)
    await writeFile(cover, red)
    for (const operation of ['select', 'remove'] as const) {
      await assert.rejects(
        mutateAuthorCover(source, wrong, operation, async () => assert.fail('wrong identity')),
        /目录已改变/,
      )
      await mutateAuthorCover(source, identity, operation, async commit => {
        const denied = { code: /^(?:EPERM|EACCES|EBUSY)$/ }
        await assert.rejects(rename(source, join(ancestor, 'moved')), denied)
        await assert.rejects(rename(ancestor, join(root, 'ancestor-moved')), denied)
        await commit(operation === 'select' ? blue : undefined)
      })
      if (operation === 'select') assert.deepEqual(await readFile(cover), blue)
      else await assert.rejects(lstat(cover), { code: 'ENOENT' })
    }
    await rename(ancestor, join(root, 'released'))
  },
)

test(
  'rejects case aliases, recovers after repeated queued failures and rejects results from a closed session',
  { skip: !canMutateAuthorCover },
  async t => {
    const { cover, coverAction, id, directory, selection, workspaces } = await fixture(t)
    const collision = join(directory, 'Workshop-Cover.PNG')
    await writeFile(selection, blue)
    for (let repeat = 0; repeat < 2; repeat++) {
      await assert.rejects(
        coverAction('select', async () => {
          await writeFile(collision, red)
          return selection
        }),
        /大小写不同/,
      )
      for (const operation of ['read', 'select', 'remove'] as const) {
        await assert.rejects(
          coverAction(operation, async () => assert.fail('case collision')),
          /大小写不同/,
        )
      }
      assert.deepEqual(await readFile(collision), red)
      assert.deepEqual(
        (await readdir(directory)).filter(name => name.toLowerCase() === WORKSHOP_COVER_FILE),
        ['Workshop-Cover.PNG'],
      )
      await rm(collision)
    }

    await assert.rejects(
      coverAction('select', async () => {
        await workspaces.release(id, { preservePreviews: true })
        await workspaces.session(id)
        return selection
      }),
      /项目已关闭/,
    )
    await assert.rejects(lstat(cover), { code: 'ENOENT' })
    assert.deepEqual(await coverAction('select'), { preview: dataUrl(blue) })
    assert.deepEqual(await readFile(cover), blue)
  },
)

test('disables cover mutations on platforms without anchored cwd support', { skip: canMutateAuthorCover }, async t => {
  const { cover, coverAction } = await fixture(t)
  await writeFile(cover, red)
  assert.deepEqual(await coverAction('read'), {
    preview: dataUrl(red),
    mutationUnavailable: '当前平台无法安全修改工坊封面',
  })
  for (const operation of ['select', 'remove'] as const) {
    await assert.rejects(
      coverAction(operation, async () => assert.fail('unsupported picker')),
      /无法安全修改/,
    )
  }
  assert.deepEqual(await readFile(cover), red)
})

test(
  'releasing an author session stops the cover worker before the picker resolves',
  { skip: !canMutateAuthorCover },
  async t => {
    const { coverAction, directory, id, root, selection, workspaces } = await fixture(t)
    const picking = Promise.withResolvers<void>()
    const picker = Promise.withResolvers<string>()
    await writeFile(selection, blue)
    const pending = assert.rejects(
      coverAction('select', () => {
        picking.resolve()
        return picker.promise
      }),
      /项目已关闭/,
    )
    try {
      await picking.promise
      await workspaces.release(id)
      await pending
      // In particular, Windows must release its cwd lock even while the picker is still pending.
      const moved = join(root, 'released-project')
      await rename(directory, moved)
      assert.equal((await lstat(moved)).isDirectory(), true)
      assert.ok(!(await readdir(moved)).includes(WORKSHOP_COVER_FILE))
    } finally {
      picker.resolve(selection)
    }
  },
)

test(
  'the trusted Electron picker previews only valid PNG bytes and handles cancellation',
  {
    timeout: 90000,
    skip: !canMutateAuthorCover || process.env.ARCADIA_AUTHOR_GUI_TEST !== '1',
  },
  async t => {
    const require = createRequire(import.meta.url)
    const { _electron, expect } = require('playwright/test')
    const { root, id, directory, cover, selection } = await fixture(t)
    const environment = await fixture(t, 'environment')
    const userData = join(root, 'data')
    await mkdir(join(userData, 'ugc/state'), { recursive: true })
    const entries = JSON.parse(await readFile(join(root, 'state/projects.json'), 'utf8'))
    const [environmentEntry] = JSON.parse(await readFile(join(environment.root, 'state/projects.json'), 'utf8'))
    await writeFile(join(userData, 'ugc/state/projects.json'), JSON.stringify([...entries, environmentEntry]))
    await writeFile(cover, red)
    await writeFile(selection, blue.subarray(0, 33))
    const entry = join(root, 'entry.mjs')
    const main = new URL('../main.ts', import.meta.url).href
    await writeFile(
      entry,
      `import { app, dialog } from 'electron';
    app.setPath('userData', ${JSON.stringify(userData)});
    globalThis.cancelCover = true;
    globalThis.coverDialogs = 0;
    dialog.showOpenDialog = async (_window, options) => {
      if (options.title !== '选择工坊封面') throw new Error('unexpected picker');
      globalThis.coverDialogs++;
      return { canceled: globalThis.cancelCover, filePaths: [${JSON.stringify(selection)}] };
    };
    await import(${JSON.stringify(main)});`,
    )
    const origin = process.env.ARCADIA_AUTHOR_TEST_ORIGIN || 'http://127.0.0.1:5183'
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      ARCADIA_ELECTRON_DEV_SERVER_URL: origin,
    }
    if (process.platform === 'win32' && !env.ARCADIA_NPM_CLI) {
      // The raw Electron distribution has no npm beside electron.exe. The installed app supplies one.
      env.ARCADIA_NPM_CLI = await realpath(join(dirname(require.resolve('npm/package.json')), 'bin/npm-cli.js'))
    }
    delete env.ELECTRON_RUN_AS_NODE
    delete env.NODE_TEST_CONTEXT
    const app = await _electron.launch({ executablePath: require('electron'), args: [entry], env })
    try {
      const page = await app.firstWindow()
      await page.goto(`${origin}/creation/edit/${id}?view=settings`)
      const editor = page.getByRole('region', { name: '工坊封面' })
      const image = editor.getByRole('img')
      const replace = editor.getByRole('button', { name: '替换封面' })
      await expect(image).toHaveAttribute('src', dataUrl(red), { timeout: 45000 })
      await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(1)
      await replace.click()
      await expect(replace).toBeEnabled()
      assert.deepEqual(await readFile(cover), red)

      await app.evaluate(() => {
        globalThis.cancelCover = false
      })
      await replace.click()
      await expect(editor.getByRole('alert')).toContainText('有效 PNG 图片')
      assert.deepEqual(await readFile(cover), red)
      await writeFile(selection, blue)
      await replace.click()
      await expect(image).toHaveAttribute('src', dataUrl(blue))
      assert.deepEqual(await readFile(cover), blue)

      const attack = await page.evaluate(
        async ({ path, id }) =>
          window.arcadiaDesktop.author({
            action: 'workshop-cover',
            id,
            operation: 'select',
            path,
          }),
        { path: directory, id },
      )
      assert.equal(attack.error?.message, '封面操作参数无效')
      assert.equal(await app.evaluate(() => globalThis.coverDialogs), 3)
      await editor.getByRole('button', { name: '移除封面' }).click()
      await expect(image).toHaveCount(0)
      await assert.rejects(lstat(cover), { code: 'ENOENT' })

      await page.goto(`${origin}/creation/edit/${environment.id}?view=settings`)
      await editor.getByRole('button', { name: '选择封面' }).click()
      await expect(image).toHaveAttribute('src', dataUrl(blue))
      assert.deepEqual(await readFile(environment.cover), blue)
      await assert.rejects(lstat(cover), { code: 'ENOENT' })
      await editor.getByRole('button', { name: '移除封面' }).click()
      await expect(image).toHaveCount(0)
      await assert.rejects(lstat(environment.cover), { code: 'ENOENT' })
    } finally {
      await app.close()
    }
  },
)
