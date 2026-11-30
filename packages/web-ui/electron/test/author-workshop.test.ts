import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { prepareWorkshopIssueSubmission } from '@arcadia-eternity/content-sdk/workspace'
import { AuthorWorkspaces, type AuthorApi } from '../author-workspaces.ts'
import type { AuthorWorkshopRequest } from '../../src/types/authorWorkshop.ts'

const officialForm = 'https://github.com/arcadia-eternity/arcadia-workshop/issues/new?template=workshop-submit.yml'

async function fixture(t: TestContext) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'arcadia-author-workshop-')))
  t.after(() => rm(root, { recursive: true, force: true }))
  const directory = join(root, 'pack')
  await mkdir(directory)
  await mkdir(join(root, 'state'))
  await writeFile(
    join(root, 'state/projects.json'),
    JSON.stringify([{ id: 'registered', directory, name: 'Frost', readOnly: false, published: false }]),
  )
  const request: AuthorWorkshopRequest = {
    action: 'workshop-submit',
    id: 'registered',
    projectId: 'creator.frost',
    source: 'git',
  }
  const calls: unknown[] = []
  const opened: string[] = []
  const open = async (url: string) => {
    opened.push(url)
  }
  const prepare: AuthorApi['prepareWorkshopIssueSubmission'] = async (path, input) => {
    calls.push([path, input])
    return prepareWorkshopIssueSubmission(path, input, {
      versions: async () => [{ version: '1.0.0' }],
      read: async () => JSON.parse(await readFile(join(path, 'package.json'), 'utf8')),
    })
  }
  const manager = (prepareSubmission = prepare) =>
    new AuthorWorkspaces({
      root,
      api: async () => ({ prepareWorkshopIssueSubmission: prepareSubmission }) as AuthorApi,
    })
  return { calls, directory, manager, opened, open, request, root }
}

test('opens the exact official form with a Git package or the paste fallback for an npm environment', async t => {
  const { calls, directory, manager, opened, open, request } = await fixture(t)
  const workspace = manager()
  const name = '@creator/frost'
  await writeFile(
    join(directory, 'package.json'),
    JSON.stringify({ name, version: '1.0.0', repository: 'https://github.com/creator/frost', arcadia: {} }),
  )
  const longestId = `${'a'.repeat(64)}.${'b'.repeat(64)}`
  const prefilled = await workspace.submitWorkshop({ ...request, projectId: longestId }, open)
  assert.deepEqual(calls, [[directory, { id: longestId, npm: false }]])
  const [url] = opened
  const declaration = JSON.parse(new URL(url).searchParams.get('declaration')!)
  assert.equal(
    url,
    `${officialForm}&${new URLSearchParams({ title: '[Workshop] 申请收录：frost', declaration: JSON.stringify(declaration) })}`,
  )
  assert.deepEqual(prefilled, {
    verified: ['1.0.0'],
    diagnostics: [],
    declaration: JSON.stringify(declaration, null, 2),
    requiresPaste: false,
  })
  assert.equal(declaration.id, longestId)
  assert.equal(declaration.kind, 'package')
  assert.deepEqual(declaration.source, { type: 'git', url: 'https://github.com/creator/frost' })

  const title = '霜雪 🐾 / & #1 + ?=%'
  await writeFile(
    join(directory, 'package.json'),
    JSON.stringify({ name, version: '1.0.0', description: '环境'.repeat(240), arcadiaEnvironment: { name: title } }),
  )
  const result = await workspace.submitWorkshop({ ...request, source: 'npm' }, open)
  assert.equal(opened[1], `${officialForm}&${new URLSearchParams({ title: `[Workshop] 申请收录：${title}` })}`)
  assert.equal(result.requiresPaste, true)
  const fallback = JSON.parse(result.declaration!)
  assert.equal(fallback.kind, 'environment')
  assert.deepEqual(fallback.source, { type: 'npm' })
  assert.equal(fallback.id, request.projectId)
  assert.equal(fallback.title, title)
  assert.equal(fallback.file, undefined)
  assert.equal(fallback.check, undefined)
  assert.deepEqual(calls[1], [directory, { id: request.projectId, npm: true }])
})

test('rejects renderer paths and URLs, changed roots and unexpected SDK URLs without opening a browser', async t => {
  const { calls, directory, manager, opened, open, request, root } = await fixture(t)
  const workspace = manager()
  for (const input of [
    { ...request, directory: root },
    { ...request, url: officialForm },
    { ...request, path: '../other' },
  ]) {
    await assert.rejects(workspace.submitWorkshop(input, open), /收录申请参数无效/)
  }
  await assert.rejects(workspace.submitWorkshop({ ...request, id: directory }, open), /未登记此源项目/)
  await assert.rejects(workspace.submitWorkshop({ ...request, projectId: '' }, open), /工坊项目 ID/)
  await assert.rejects(
    workspace.submitWorkshop({ ...request, projectId: `${'a'.repeat(64)}.${'b'.repeat(65)}` }, open),
    /工坊项目 ID/,
  )

  const manifest = { name: '@creator/frost', version: '1.0.0', arcadia: {} }
  await writeFile(join(directory, 'package.json'), JSON.stringify(manifest))
  const submission = await prepareWorkshopIssueSubmission(
    directory,
    { id: request.projectId, npm: true },
    {
      versions: async () => [{ version: manifest.version }],
      read: async () => manifest,
    },
  )
  assert.ok('url' in submission)
  const { url } = submission
  const wrongTitle = new URL(url)
  wrongTitle.searchParams.set('title', 'unexpected')
  const missingDeclaration = new URL(url)
  missingDeclaration.searchParams.delete('declaration')
  for (const override of [
    { url: url.replace('github.com', 'example.com') },
    { url: url.replace('/arcadia-workshop/', '/elsewhere/') },
    { url: wrongTitle.href },
    { url: `${url}&reviewer_notes=unexpected` },
    { url: missingDeclaration.href, requiresPaste: true },
    { requiresPaste: true },
  ]) {
    const workspace = manager(async () => ({ ...submission, ...override }))
    await assert.rejects(workspace.submitWorkshop({ ...request, source: 'npm' }, open), /官方收录申请表地址无效/)
  }

  await rename(directory, join(root, 'moved'))
  await symlink(join(root, 'moved'), directory)
  await assert.rejects(workspace.submitWorkshop(request, open), /目录已改变/)
  assert.deepEqual(calls, [])
  assert.deepEqual(opened, [])
})

test('returns actionable release diagnostics without opening an issue when preflight fails', async t => {
  const { directory, manager, opened, open, request } = await fixture(t)
  await writeFile(
    join(directory, 'package.json'),
    JSON.stringify({ name: '@creator/frost', version: '1.0.0', arcadia: {}, scripts: { postinstall: 'build' } }),
  )
  const result = await manager().submitWorkshop({ ...request, source: 'npm' }, open)
  assert.deepEqual(result.verified, [])
  assert.match(result.error!, /公开 npm 包及发行版本/)
  assert.equal(result.diagnostics[0]?.code, 'WORKSHOP_LIFECYCLE_SCRIPT')
  assert.equal(result.declaration, undefined)
  assert.deepEqual(opened, [])
})

test(
  'the desktop workbench submits through trusted IPC and keeps the browser closed after a preflight error',
  { timeout: 90_000, skip: process.env.ARCADIA_AUTHOR_GUI_TEST !== '1' },
  async t => {
    const require = createRequire(import.meta.url)
    const { _electron, expect } = require('playwright/test')
    const root = await mkdtemp(join(tmpdir(), 'arcadia-author-workshop-gui-'))
    t.after(() => rm(root, { recursive: true, force: true }))
    const origin = process.env.ARCADIA_AUTHOR_TEST_ORIGIN || 'http://127.0.0.1:5183'
    const entry = join(root, 'entry.mjs')
    const main = new URL('../main.ts', import.meta.url).href
    await writeFile(
      entry,
      `import { app, shell } from 'electron';
      app.setPath('userData', ${JSON.stringify(join(root, 'data'))});
      globalThis.workshopOpened = [];
      shell.openExternal = async url => { globalThis.workshopOpened.push(url) };
      await import(${JSON.stringify(main)});`,
    )
    const env = { ...process.env, ARCADIA_ELECTRON_DEV_SERVER_URL: origin }
    delete env.ELECTRON_RUN_AS_NODE
    delete env.NODE_TEST_CONTEXT
    const app = await _electron.launch({ executablePath: require('electron'), args: [entry], env })
    try {
      const page = await app.firstWindow()
      await page.goto(`${origin}/creation/edit`)
      await page.getByLabel('新项目名称').fill('收录验收', { timeout: 45_000 })
      await page.getByRole('button', { name: '从模板创建项目', exact: true }).click()
      await page.getByRole('link', { name: '发布新版本', exact: true }).click()
      const panel = page.getByRole('region', { name: '申请官方收录' })
      const submit = panel.getByRole('button', { name: '检查并打开申请表' })
      await expect(submit).toBeDisabled()
      await panel.getByLabel('工坊项目 ID').fill('creator.frost')
      await panel.getByLabel('发行来源').selectOption('npm')
      await submit.click()
      await expect(panel.getByRole('alert')).toContainText('Rename the package to a scope you own')
      const rejected = await page.evaluate(async url => {
        const author = window.arcadiaDesktop.author
        const {
          result: [project],
        } = await author({ action: 'list' })
        const withUrl = await author({
          action: 'workshop-submit',
          id: project.id,
          projectId: 'creator.frost',
          source: 'npm',
          url,
        })
        const withPath = await author({
          action: 'workshop-submit',
          id: project.id,
          projectId: 'creator.frost',
          source: 'npm',
          directory: '..',
        })
        const genericOpen = await author({ action: 'creator-github', operation: 'open', url })
        return [withUrl.error?.message, withPath.error?.message, genericOpen.error?.message]
      }, officialForm)
      assert.deepEqual(rejected, ['收录申请参数无效', '收录申请参数无效', 'GitHub 地址无效'])
      assert.deepEqual(await app.evaluate(() => globalThis.workshopOpened), [])
    } finally {
      await app.close()
    }
  },
)
