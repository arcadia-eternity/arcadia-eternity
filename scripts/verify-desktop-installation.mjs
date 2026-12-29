import { createReadStream } from 'node:fs'
import { sha256Hex, sha256StreamHex } from '../packages/const/src/sha256.ts'
import { mediaMimeForFile } from '@arcadia-eternity/schema'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createDesktopInstallerWorkspace, verifyMacSignature } from './desktop-installer-artifacts.mjs'
import { bounded, shutdownDesktopProcess } from './desktop-acceptance-process.mjs'
import { previewApplicationId } from './verify-desktop-pack.mjs'

const require = createRequire(new URL('../packages/web-ui/package.json', import.meta.url))

/** Runs the application entry in its actual ASAR. Neither a replacement main
 * module nor ELECTRON_RUN_AS_NODE is used for GUI acceptance. */
export async function verifyInstalledDesktop(
  installation,
  { evidenceDirectory, label, baseline, sourceProof, startupOnly = false, offlineMedia = false } = {},
) {
  const { _electron, expect } = require('playwright/test')
  await mkdir(evidenceDirectory, { recursive: true })
  const env = { ...process.env }
  for (const key of ['ELECTRON_RUN_AS_NODE', ARCADIA_DEV_SERVER, 'NODE_OPTIONS', 'NODE_TEST_CONTEXT']) delete env[key]
  const errors = [],
    responses = [],
    consoleErrors = [],
    externalRequests = []
  let app, child, page, host, localPort, result
  const proof = { artifactSha256: installation.artifactHash }
  const output = [],
    attached = new WeakSet()
  const observe = page => {
    if (attached.has(page)) return
    attached.add(page)
    page.on('request', request => {
      const url = new URL(request.url())
      if (['http:', 'https:'].includes(url.protocol) && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
        externalRequests.push({
          origin: url.origin,
          path: url.pathname,
          method: request.method(),
          resourceType: request.resourceType(),
        })
    })
    page.on('pageerror', error => errors.push(error.message))
    page.on('console', message => {
      if (message.type() === 'error') consoleErrors.push(message.text())
    })
    page.on('response', response => {
      if (response.status() >= 400) responses.push({ url: response.url(), status: response.status() })
    })
  }
  try {
    if (installation.format === 'mac-dmg') {
      const mounted = installation.mountedSignature
      assert.ok(mounted, 'DMG application signature was verified before copying')
      const installed = await verifyMacSignature(installation.executable, mounted.identifier)
      assert.deepEqual(installed, mounted, 'installed application signature matches the DMG')
      proof.macSignature = { mounted, installed }
    }
    app = await _electron.launch({
      executablePath: installation.executable,
      args: [
        ...(installation.argsPrefix ?? []),
        `--user-data-dir=${installation.profileDir}`,
        ...(offlineMedia ? ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'] : []),
      ],
      cwd: installation.installedRoot,
      env,
      timeout: 60000,
    })
    app.on('window', observe)
    app.windows().forEach(observe)
    child = app.process()
    child.stdout?.on('data', data => output.push(data.toString()))
    child.stderr?.on('data', data => output.push(data.toString()))
    page = await app.firstWindow({ timeout: 180000 })
    observe(page)
    page.setDefaultTimeout(30000)
    await page.waitForURL(/^arcadia-client:\/\/app\//, { waitUntil: 'domcontentloaded' })
    const readIdentity = () =>
      app.evaluate(({ app }) => ({
        isPackaged: app.isPackaged,
        appPath: app.getAppPath(),
        userData: app.getPath('userData'),
        sessionData: app.getPath('sessionData'),
        version: app.getVersion(),
        name: app.getName(),
        executable: process.execPath,
        resourcesPath: process.resourcesPath,
        appDir: process.env.APPDIR,
      }))
    const identity = await readIdentity().catch(error => {
      // Playwright can report a transient inspector error on the first main-process evaluation.
      if (!error.message.includes('Execution context was destroyed')) throw error
      console.warn('Retrying installed application identity read:', error.message)
      return readIdentity()
    })
    assert.equal(identity.isPackaged, true)
    assert.match(identity.appPath, /[/\\]app\.asar$/)
    if (installation.format === 'mac-dmg')
      assert.equal(await realpath(identity.executable), await realpath(installation.executable))
    assert.equal(await realpath(identity.userData), await realpath(installation.profileDir))
    assert.equal(await realpath(identity.sessionData), await realpath(installation.profileDir))
    if (startupOnly) {
      await page.locator('#app[data-v-app]').waitFor({ state: 'visible' })
      localPort = await bounded(
        page.evaluate(() => window.arcadiaDesktop.getLocalServerPort()),
        10000,
        'Desktop listener IPC timed out',
      )
      const reply = await bounded(
        page.evaluate(() => window.arcadiaDesktop.workshop({ action: 'registries' })),
        30000,
        'Packaged workshop IPC did not respond',
      )
      assert.ok(
        reply.result?.registries.some(registry => registry.official),
        JSON.stringify(reply),
      )
      // The workshop can respond while the renderer is still preparing the
      // bundled content. Quitting then cancels the first local IPC requests.
      const checkContent = async () => {
        const content = await bounded(
          page.evaluate(async () => {
            const api = window.arcadiaDesktop
            const prepared = await api.prepareLocalContent()
            try {
              return { species: prepared.content.species.length, skills: prepared.content.skills.length }
            } finally {
              await api.releaseLocalContent(prepared.token)
            }
          }),
          120000,
          'Bundled local content preparation timed out',
        )
        assert.ok(content.species > 0 && content.skills > 0, 'packaged official content loads')
        proof.content = content
      }
      if (offlineMedia) {
        const sources = await page.evaluate(async () => {
          const reply = await fetch('/official-content/media.json')
          if (!reply.ok) throw new Error('Missing the official media index')
          return reply.json()
        })
        const samples = [
          'https://seer2-resource.yuuinih.com/png/petIcon/3.png',
          'https://seer2-pet-resource.yuuinih.com/public/fight/3.swf',
          'https://seer2-resource.yuuinih.com/music/battle/BGM_1002.mp3',
          Object.keys(sources).find(url => url.includes('/PetAnimPackage/')),
        ]
        await app.evaluate(({ dialog }, archive) => {
          dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [archive] })
        }, offlineMedia)
        const imported = await bounded(
          page.evaluate(() => window.arcadiaDesktop.importMediaCache()),
          120000,
          'Official media import timed out',
        )
        assert.equal(imported.files, new Set(Object.values(sources)).size)
        for (const url of samples) {
          const expected = sources[url]
          assert.match(expected, /^[a-f0-9]{64}$/)
          const [pinned, byUrl] = await page.evaluate(
            async ({ digest, source }) => {
              const cache = window.arcadiaDesktop
              const address = 'https://arcadia-media.invalid/sha256/' + digest
              const limit = 32 * 1024 * 1024
              if (
                !(await cache.hasMediaCache('offline-startup', address, limit)) ||
                (await cache.hasMediaCache('offline-startup', address, limit, true))
              )
                throw new Error('Expected media in the imported shared cache')
              return Promise.all(
                [address, source].map(async url => {
                  const bytes = await cache.readMediaCache('offline-startup', url, limit, source)
                  if (!bytes) throw new Error(`Missing imported media: ${url}`)
                  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
                  return Array.from(hash, byte => byte.toString(16).padStart(2, '0')).join('')
                }),
              )
            },
            { digest: expected, source: url },
          )
          assert.equal(pinned, expected)
          assert.equal(byUrl, expected)
        }
        await checkContent()
        externalRequests.length = 0
        await page.goto('arcadia-client://app/local-battle')
        const start = page.getByRole('button', { name: '开始本地对战' })
        await expect(start).toBeEnabled({ timeout: 90000 })
        await start.click()
        await page.waitForURL(/\/battle\?dev=true/)
        await expect(page.getByRole('button', { name: '战斗', exact: true })).toBeVisible({ timeout: 90000 })
        assert.deepEqual(
          externalRequests.filter(request => sources[request.origin + request.path] || mediaMimeForFile(request.path)),
          [],
          'offline battle does not fetch remote media',
        )
        console.log(`Verified ${samples.length} imported media types and started a battle offline.`)
      } else await checkContent()
      assert.deepEqual(errors, [], 'no unhandled renderer errors at startup')
      console.log(
        `Started ${identity.name} ${identity.version} from ${identity.appPath}, workshop and local content ready.`,
      )
      result = { ...proof, identity, workshopReady: true, offlineMediaVerified: Boolean(offlineMedia) }
      return identity
    }
    if (sourceProof) {
      const builderRequire = createRequire(require.resolve('electron-builder/package.json'))
      const asar = createRequire(builderRequire.resolve('app-builder-lib/package.json'))('@electron/asar')
      const runtime = join(identity.resourcesPath, 'arcadia-server')
      const actual = {
        mainSha256: sha256Hex(asar.extractFile(identity.appPath, 'electron/main.mjs')),
        workerSha256: sha256Hex(asar.extractFile(identity.appPath, 'electron/local-battle-worker.mjs')),
        rendererIndexSha256: sha256Hex(asar.extractFile(identity.appPath, 'dist/index.html')),
        cliSha256: sha256Hex(await readFile(join(runtime, 'cli.js'))),
        serverSha256: sha256Hex(await readFile(join(runtime, 'node_modules/@arcadia-eternity/server/dist/index.js'))),
        runtimeManifestSha256: sha256Hex(await readFile(join(runtime, 'arcadia-desktop-runtime.json'))),
      }
      assert.deepEqual(actual, sourceProof, 'installed application uses the recorded renderer, main and server inputs')
    }
    errors.push(...(await page.pageErrors()).map(error => error.message))
    consoleErrors.push(
      ...(await page.consoleMessages()).filter(message => message.type() === 'error').map(message => message.text()),
    )
    await page.waitForFunction(() => typeof window.arcadiaDesktop?.prepareLocalContent === 'function')
    localPort = await page.evaluate(() => window.arcadiaDesktop.getLocalServerPort())
    // Verify the installed desktop can prepare its own npm environment and hand off its runtime.
    const { baseSkillIds, ...content } = await page.evaluate(async () => {
      const prepared = await window.arcadiaDesktop.prepareLocalContent()
      try {
        const environment = await window.arcadiaDesktop.readLocalRuntime(prepared.token)
        return {
          species: prepared.content.species.length,
          skills: prepared.content.skills.length,
          // Community skills use namespace:id. Only base IDs are unqualified.
          baseSkillIds: prepared.content.skills
            .map(skill => skill.id)
            .filter(id => !id.includes(':'))
            .sort(),
          environment: environment.revision,
        }
      } finally {
        await window.arcadiaDesktop.releaseLocalContent(prepared.token)
      }
    })
    assert.ok(content.species > 0 && content.skills > 0, 'packaged official content loads')
    assert.match(content.environment, /^arcadia\.work-environment\/1:[a-f0-9]{64}\/effects:[a-f0-9]{64}$/)
    const base = await page.evaluate(async () => {
      const api = window.arcadiaDesktop
      const { packages } = await api.listContentPackages()
      const installed = packages.find(pkg => pkg.bundled)
      const { result: project, error } = await api.author({ action: 'browse-package', packageId: installed.id })
      if (error) throw new Error(error.message)
      try {
        const { result: snapshot } = await api.author({ action: 'snapshot', id: project.id })
        return {
          project,
          skillIds: snapshot.records
            .filter(row => row.kind === 'skills')
            .map(row => row.record.id)
            .sort(),
        }
      } finally {
        await api.author({ action: 'close', id: project.id })
      }
    })
    assert.equal(base.project.published, true)
    assert.equal(base.project.readOnly, true)
    assert.match(base.project.directory, /[/\\]node_modules[/\\]@arcadia-eternity[/\\]data-pack-base$/)
    assert.ok(base.skillIds.length > 0)
    assert.deepEqual(base.skillIds, baseSkillIds, 'the active environment includes the exact bundled base skill set')
    await expect(page.getByRole('button', { name: /^(当前未连接服务器|已连接.*)，连接设置$/ })).toBeVisible({
      timeout: 90000,
    })
    await expect(page.getByText('初始化失败，请刷新页面重试', { exact: true })).toHaveCount(0)
    await page.goto('arcadia-client://app/account')
    await page.getByRole('heading', { name: '档案与账号', exact: true }).waitFor()
    const name = '安装替换验收'
    if (!baseline) {
      const field = page
        .locator('label')
        .filter({ hasText: /^玩家名称$/ })
        .locator('..')
      await field.getByRole('button').click()
      await field.getByRole('textbox').fill(name)
      await field.getByRole('textbox').press('Enter')
    }
    await expect(page.getByText(name, { exact: true })).toBeVisible()
    const readPlayer = () =>
      page.evaluate(async () => {
        const { value, error } = await window.arcadiaDesktop.profile({ action: 'read' })
        if (error) throw new Error(error.message)
        return value?.current.data.profile
      })
    await expect.poll(readPlayer).toMatchObject({ name })
    const player = await readPlayer()
    assert.ok(player?.id, 'the profile rename is persisted in desktop storage')
    assert.equal(player.name, name)
    if (baseline) assert.deepEqual(player, baseline.player)

    await page.goto('arcadia-client://app/creation')
    let project
    if (!baseline) {
      await page.getByRole('button', { name: '新建内容包', exact: true }).click()
      await page.getByLabel('内容包名称', { exact: true }).fill('安装保留源项目')
      await page.getByRole('button', { name: '创建并打开', exact: true }).click()
      await page.getByRole('heading', { name: '精灵', exact: true }).waitFor()
      const projects = await page.evaluate(async () => (await window.arcadiaDesktop.author({ action: 'list' })).result)
      project = projects.find(item => item.name === '安装保留源项目')
      assert.ok(project, 'the newly created project is listed')
      await page.getByRole('navigation', { name: '内容分类' }).getByRole('button', { name: /^技能/ }).click()
      await page.locator('.content-card').filter({ hasText: '霜击' }).click()
      await page.getByLabel('威力', { exact: true }).fill('77')
      await page.getByRole('button', { name: /^查看并保存/ }).click()
      await page.getByRole('button', { name: '确认保存', exact: true }).click()
      await expect(page.getByRole('status').filter({ hasText: /^已保存 \d+ 个源文件/ })).toBeVisible()
    } else {
      const projects = await page.evaluate(async () => (await window.arcadiaDesktop.author({ action: 'list' })).result)
      project = projects.find(item => item.id === baseline.project.id)
      assert.ok(project, 'author source project survives application replacement')
      assert.equal(project.directory, baseline.project.directory)
      await page.goto(`arcadia-client://app/creation/edit/${encodeURIComponent(project.id)}`)
      await page.getByRole('link', { name: '内容编辑', exact: true }).click()
      await page.getByRole('navigation', { name: '内容分类' }).getByRole('button', { name: /^技能/ }).click()
      await page.locator('.content-card').filter({ hasText: '霜击' }).click()
      await expect(page.getByLabel('威力', { exact: true })).toHaveValue('77')
    }
    const source = await readFile(join(project.directory, 'data/skills/strike.yaml'))
    assert.match(source.toString(), /power: 77/)
    const sourceSha256 = sha256Hex(source)
    if (baseline) assert.equal(sourceSha256, baseline.sourceSha256)

    await page.goto('arcadia-client://app/servers')
    if (baseline) await page.getByRole('button', { name: '使用已保存配置启动', exact: true }).click()
    else {
      await page.getByRole('combobox', { name: '谁可以连接' }).press('Enter')
      await page.getByRole('option', { name: '仅我自己（测试）' }).click()
      await page.getByRole('button', { name: '启动服务器', exact: true }).click()
    }
    await expect(page.getByRole('button', { name: '进入本机大厅', exact: true })).toBeVisible({ timeout: 90000 })
    host = await page.evaluate(() => window.arcadiaDesktop.getLocalBattleStatus())
    assert.equal(host.status, 'running')
    const request = async (method, path, body) => {
      const response = await page.evaluate(input => window.arcadiaDesktop.managementRequest(input), {
        method,
        path,
        ...(body ? { body } : {}),
      })
      assert.ok(response.status >= 200 && response.status < 300, JSON.stringify(response))
      return response.body
    }
    const capabilities = await request('GET', '/capabilities')
    const server = (await request('GET', '/servers')).servers.find(item => item.id === host.serverId)
    assert.ok(server?.defaultBindingId)
    const binding = (await request('GET', `/servers/${server.id}/bindings`)).bindings.find(
      item => item.id === server.defaultBindingId,
    )
    assert.equal(binding.condition, 'available')
    const environmentId = 'installation-persistence'
    const localEnvironment = input =>
      page.evaluate(async input => {
        const { result, error } = await window.arcadiaDesktop.localEnvironment(input)
        if (error) throw new Error(`${error.code}: ${error.message}`)
        return result
      }, input)
    if (!baseline) {
      const { operationId } = await localEnvironment({
        action: 'apply',
        document: {
          schemaVersion: 2,
          id: environmentId,
          name: '安装保留环境',
          packages: {},
          sources: ['@arcadia-eternity/data-pack-base'],
          rules: { schemaVersion: 1 },
          requires: {},
        },
        expectedRevision: null,
        allowDownload: false,
      })
      assert.equal(typeof operationId, 'string')
      let operation
      await expect
        .poll(
          async () => {
            const snapshot = await localEnvironment({ action: 'snapshot' })
            operation = snapshot.operations.find(item => item.id === operationId)
            return operation?.status
          },
          { timeout: 90000 },
        )
        .toMatch(/^(succeeded|failed|cancelled)$/)
      assert.equal(operation.status, 'succeeded', JSON.stringify(operation.error))
    }
    const snapshot = await localEnvironment({ action: 'snapshot' })
    const draft = snapshot.environments.find(item => item.document.id === environmentId)
    const installed = snapshot.installations.find(item => item.installationId === environmentId)
    assert.equal(draft?.document.name, '安装保留环境')
    assert.equal(installed?.status, 'ready')
    assert.equal(installed.draftRevision, draft.revision)
    const persistent = {
      workspaceId: capabilities.workspaceId,
      serverId: host.serverId,
      bindingId: binding.id,
      installationId: binding.environmentId,
      clientWorkspaceId: snapshot.workspaceId,
      clientDraftRevision: draft.revision,
      clientEnvironmentVersion: installed.environmentVersion,
    }
    if (baseline) assert.deepEqual(persistent, baseline.persistent)
    const connectionStatus = page.getByRole('button', { name: /^(当前未连接服务器|已连接.*)，连接设置$/ })
    await expect(connectionStatus).toBeVisible()
    await page.screenshot({ path: join(evidenceDirectory, `${label}.png`), fullPage: true })
    assert.deepEqual(errors, [], 'no unhandled renderer errors')
    assert.deepEqual(consoleErrors, [], 'no renderer error logs')
    assert.deepEqual(responses, [], 'no unexpected HTTP errors')
    // The author project loads public presentation files through fetch as well as img elements.
    const presentationOrigins = new Set([
      'https://seer2-resource.yuuinih.com',
      'https://seer2-pet-resource.yuuinih.com',
    ])
    assert.deepEqual(
      externalRequests.filter(
        request =>
          !(request.method === 'GET' && presentationOrigins.has(request.origin) && mediaMimeForFile(request.path)),
      ),
      [],
      'local profile, authoring and hosting do not contact external service APIs',
    )
    result = {
      ...proof,
      identity,
      content,
      player,
      project: { id: project.id, directory: project.directory },
      sourceSha256,
      persistent,
      hostPort: new URL(host.url).port,
      errors,
      consoleErrors,
      responses,
      externalRequests,
    }
  } catch (error) {
    await page
      ?.screenshot({ path: join(evidenceDirectory, `${label}-failure.png`), fullPage: true, timeout: 3000 })
      .catch(() => {})
    await writeFile(
      join(evidenceDirectory, `${label}-failure.json`),
      JSON.stringify({ ...proof, error: error.stack, errors, consoleErrors, responses, externalRequests }, null, 2) +
        '\n',
    )
    throw error
  } finally {
    if (app) await stopApplication()
    if (result) await writeFile(join(evidenceDirectory, `${label}.json`), JSON.stringify(result, null, 2) + '\n')
  }
  return result

  async function stopApplication() {
    host ??= await bounded(
      page?.evaluate(() => window.arcadiaDesktop?.getLocalBattleStatus()),
      2000,
      'Reading host status timed out',
    ).catch(() => undefined)
    let shutdown, shutdownFailure
    try {
      shutdown = await shutdownDesktopProcess({
        child,
        quit: () => app.evaluate(({ app }) => app.quit()),
        ports: [localPort, host?.url ? new URL(host.url).port : undefined],
      })
    } catch (error) {
      shutdownFailure = error
    }
    try {
      await writeFile(join(evidenceDirectory, `${label}-process.log`), output.join(''))
    } catch (error) {
      // A failed evidence write must never erase the retention instruction
      // attached to a process tree whose termination remains unproven.
      if (shutdownFailure) shutdownFailure.evidenceWriteError = error
      else throw error
    }
    if (shutdownFailure) throw shutdownFailure
    assert.equal(shutdown.forced, false, 'application exits without forced termination')
    assert.equal(child.exitCode, 0, 'application exits normally')
    if (result) {
      result.exitCode = child.exitCode
      result.exitSignal = child.signalCode
    }
  }
}

const ARCADIA_DEV_SERVER = 'ARCADIA_ELECTRON_DEV_SERVER_URL'

export async function verifyDesktopInstallationReplacement({ artifact, evidenceDirectory }) {
  const workspace = await createDesktopInstallerWorkspace()
  const report = {
    scope: 'same-version artifact replacement; not a public cross-version upgrade',
    artifact,
    workspace: workspace.root,
    launches: [],
  }
  try {
    let baseline
    await workspace.install({
      ...artifact,
      macAppId: previewApplicationId,
      accept: async installation => {
        baseline = await verifyInstalledDesktop(installation, {
          evidenceDirectory,
          label: 'first-install',
          sourceProof: artifact.sourceProof,
        })
        report.launches.push(baseline)
      },
    })
    await workspace.install({
      ...artifact,
      macAppId: previewApplicationId,
      accept: async installation => {
        report.launches.push(
          await verifyInstalledDesktop(installation, {
            evidenceDirectory,
            label: 'replacement',
            baseline,
            sourceProof: artifact.sourceProof,
          }),
        )
      },
    })
    await writeFile(join(evidenceDirectory, 'installation-acceptance.json'), JSON.stringify(report, null, 2) + '\n')
    return report
  } finally {
    await workspace.close()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [first, second, third, fourth, fifth, ...rest] = process.argv.slice(2)
  if (first === '--startup') {
    if (!second || !third || rest.length || (fourth && (fourth !== '--offline-media' || !fifth)))
      throw new Error('Expected --startup <installer> <evidence-directory> [--offline-media <archive.tar>]')
    const artifact = resolve(second)
    const { build } = require('./package.json')
    const product = build.productName
    const options = {
      darwin: {
        format: 'mac-dmg',
        macAppId: build.appId,
        executableRelativePath: `${product}.app/Contents/MacOS/${product}`,
      },
      win32: { format: 'win-zip', executableRelativePath: `${product}.exe` },
      linux: { format: 'appimage' },
    }[process.platform]
    const workspace = await createDesktopInstallerWorkspace()
    try {
      await workspace.install({
        ...options,
        artifact,
        sha256: await sha256StreamHex(createReadStream(artifact)),
        accept: installation =>
          verifyInstalledDesktop(installation, {
            evidenceDirectory: resolve(third),
            label: 'startup',
            startupOnly: true,
            offlineMedia: fifth && resolve(fifth),
          }),
      })
    } finally {
      await workspace.close()
    }
  } else {
    if (!first || !second)
      throw new Error('Usage: verify-desktop-installation.mjs <receipt> <evidence> | --startup <installer> <evidence>')
    const artifact = JSON.parse(await readFile(resolve(first), 'utf8'))
    await verifyDesktopInstallationReplacement({ artifact, evidenceDirectory: resolve(second) })
  }
}
