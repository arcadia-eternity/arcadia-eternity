import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFile, mkdir, mkdtemp, readFile, readdir, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { t as list, x as extract } from 'tar'
import { resolvePnpmInvocation } from '../../../scripts/desktop-runtime-portability.mjs'

const exec = promisify(execFile)
const sdkSource = fileURLToPath(new URL('../', import.meta.url))
const guidePaths = {
  authoring: 'arcadia-content-authoring/SKILL.md',
  'project-sources': 'arcadia-content-authoring/references/project-sources.md',
  'tool-workflows': 'arcadia-content-authoring/references/tool-workflows.md',
  workshop: 'arcadia-content-authoring/references/workshop.md',
  git: 'arcadia-content-git/SKILL.md',
  release: 'arcadia-content-release/SKILL.md',
}

async function installedGuides(project, call, client) {
  const guides = {}
  const { resources } = await client.listResources()
  for (const [topic, file] of Object.entries(guidePaths)) {
    const reference = await call('author_reference', { topic })
    const uri = `arcadia://authoring/${topic}`
    assert.ok(
      resources.some(resource => resource.uri === uri),
      uri,
    )
    const { contents } = await client.readResource({ uri })
    assert.deepEqual(JSON.parse(contents[0].text), reference)
    if (project) assert.equal(reference.instructions, await readFile(join(project, 'skills', file), 'utf8'))
    guides[topic] = reference.instructions
  }
  for (const topic of Object.keys(guidePaths).filter(topic => topic !== 'authoring'))
    assert.ok(guides.authoring.includes('`' + topic + '`'), topic)
  assert.match(guides['tool-workflows'], /## Refresh an existing project/)
  assert.match(guides.workshop, /workshop-cover-thumb\.png/)
  assert.match(guides.workshop, /workshop submit .*--no-open/)
  assert.match(guides.release, /--ref "\$source_branch"/)
}

async function checkToolScope(call, client, { kind, writable, execute, published = false }) {
  const { tools } = await client.listTools()
  const names = new Set(tools.map(tool => tool.name))
  const { project, capabilities } = await call('workspace_describe')
  assert.equal(project.kind, kind === 'environment' ? 'environment' : undefined)
  assert.equal(capabilities.sourceEditing, writable)
  assert.equal(capabilities.codeExecution, execute)
  for (const name of ['author_reference', 'source_read', 'content_query', 'environment_list', 'team_list', 'job_get'])
    assert.ok(names.has(name), name)
  for (const name of ['git_status', 'git_diff'])
    assert.equal(tools.find(tool => tool.name === name)?.annotations.readOnlyHint, published ? undefined : true, name)
  for (const name of ['source_apply', 'environment_save', 'dependency_install', 'check_start', 'team_save'])
    assert.equal(names.has(name), writable, name)
  assert.equal(names.has('content_apply'), writable && kind === 'package')
  for (const name of ['test_start', 'demo_start', 'preview_start', 'package_build', 'release_check', 'battle_create'])
    assert.equal(names.has(name), execute, name)
  const write = tools.find(tool => tool.name === 'source_apply')
  if (write) assert.deepEqual(Object.keys(write.inputSchema.properties).sort(), ['expectedVersion', 'file', 'text'])
  assert.ok(![...names].some(name => /cover|upload|publish|workshop_submit/.test(name)))
}

async function packagedSdk(root) {
  // Use the release packer and its declared bin entries. Only dependencies are shared with
  // the checkout, allowing this test to run offline without installing another copy of TypeScript.
  const archives = join(root, 'archives')
  await mkdir(archives)
  const pnpm = await resolvePnpmInvocation()
  await exec(
    pnpm.command,
    [...pnpm.args, '--config.verify-deps-before-run=false', 'pack', '--pack-destination', archives],
    {
      cwd: sdkSource,
    },
  )
  const [archive] = await readdir(archives)
  const installed = join(root, 'host/node_modules/@arcadia-eternity/content-sdk')
  await mkdir(installed, { recursive: true })
  await extract({ file: join(archives, archive), cwd: installed, strip: 1, strict: true })
  assert.ok(!(await readdir(join(installed, 'dist'))).includes('creator-pages'))
  const manifest = JSON.parse(await readFile(join(installed, 'package.json'), 'utf8'))
  for (const name of Object.keys(manifest.dependencies)) {
    const target = join(installed, 'node_modules', name)
    await mkdir(dirname(target), { recursive: true })
    await symlink(await realpath(join(sdkSource, 'node_modules', name)), target, 'junction')
  }
  const cli = join(installed, manifest.bin['arcadia-content'])
  const mcp = join(installed, manifest.bin['arcadia-content-mcp'])
  const env = {
    npm_config_offline: 'true',
    npm_config_cache: join(root, 'cache'),
    ...(process.env.CHOKIDAR_USEPOLLING && { CHOKIDAR_USEPOLLING: process.env.CHOKIDAR_USEPOLLING }),
  }
  return {
    run: (cwd, ...args) => exec(process.execPath, [cli, ...args], { cwd, env: { ...process.env, ...env } }),
    async session(directory, args, operation) {
      const client = new Client({ name: 'packaged-install', version: '1' })
      try {
        await client.connect(
          new StdioClientTransport({ command: process.execPath, args: [mcp, directory, ...args], env, stderr: 'pipe' }),
        )
        async function call(name, input = {}) {
          const reply = await client.callTool({ name, arguments: input })
          assert.notEqual(reply.isError, true, JSON.stringify(reply.content))
          return reply.structuredContent.result
        }
        async function job(name, input = {}) {
          let status = await call(name, input)
          while (['queued', 'running'].includes(status.state))
            status = await call('job_get', { jobId: status.jobId, waitMs: 1000 })
          if (status.state !== 'succeeded') assert.fail((await call('job_output', { jobId: status.jobId })).text)
          assert.equal(status.stale, false)
          return status.result
        }
        return await operation(call, job, client)
      } finally {
        await client.close()
      }
    },
  }
}

test(
  'the packaged MCP installs content and a self-contained environment for a new agent session',
  { timeout: 150000 },
  async t => {
    const root = await mkdtemp(join(tmpdir(), 'arcadia-packaged-mcp-'))
    t.after(() => rm(root, { recursive: true, force: true }))
    const sdk = await packagedSdk(root)
    const addon = join(root, 'cards')
    const cup = join(root, 'cup')
    const consumer = join(root, 'workbench')
    for (const [kind, directory, projectKind] of [
      ['pack', addon, 'package'],
      ['environment', cup, 'environment'],
    ]) {
      const init = JSON.parse((await sdk.run(root, 'init', kind, directory, '--offline')).stdout)
      assert.equal(init.lock, false)
      assert.ok(!(await readdir(directory)).includes('package-lock.json'))
      const readme = await readFile(join(directory, 'README.md'), 'utf8')
      for (const path of [
        'arcadia-content-authoring/SKILL.md',
        guidePaths.git,
        guidePaths.release,
        guidePaths.workshop,
      ])
        assert.ok(readme.includes(path), path)
      const manifest = await readFile(join(directory, 'package.json'), 'utf8')
      await assert.rejects(sdk.run(root, 'init', kind, directory, '--offline'), /new or empty directory/)
      assert.equal(await readFile(join(directory, 'package.json'), 'utf8'), manifest)
      for (const [flags, writable, execute] of [
        [[], true, false],
        [['--execute'], true, true],
        [['--read-only', '--execute'], false, false],
      ]) {
        await sdk.session(directory, flags, async (call, _job, client) => {
          await checkToolScope(call, client, { kind: projectKind, writable, execute })
          if (!writable) await installedGuides(directory, call, client)
        })
      }
    }
    await sdk.session(cup, [], async (call, _job, client) => {
      const { items } = await call('environment_list')
      const { version: expectedVersion, ...document } = items.find(item => item.id === 'cup')
      document.rules = { ...document.rules, team: { ...document.rules.team, maxSize: 3 } }
      const invalid = await client.callTool({
        name: 'environment_save',
        arguments: { document: { ...document, version: expectedVersion }, expectedVersion },
      })
      assert.equal(invalid.isError, true)
      const saved = await call('environment_save', { document, expectedVersion })
      assert.notEqual(saved.version, expectedVersion)
      assert.deepEqual(saved.packages, document.packages)
      assert.equal(saved.rules.team.maxSize, 3)
    })
    await sdk.run(root, 'init', 'pack', consumer)

    await sdk.session(addon, ['--read-only'], async call => {
      const event = await call('author_reference', { symbol: 'EffectTrigger.OnHit' })
      assert.equal(event.parent, 'UseSkillContext')
      const search = await call('author_reference', { query: 'bindAttribute' })
      assert.equal(
        search.matches.find(item => item.symbol === 'ops.bindAttribute')?.path,
        '/sdk/values/ops/bindAttribute',
      )
      const binding = await call('author_reference', { symbol: 'ops.bindAttribute' })
      assert.equal(binding.url, 'https://battle-docs.yuuinih.com/sdk/values/ops/bindAttribute')
      const field = await call('author_reference', { symbol: 'BattleMessageData.DAMAGE.currentHp' })
      assert.equal(field.path, '/sdk/types/BattleMessageData/DAMAGE#member-currentHp')
      const lesson = await call('author_reference', { topic: 'tutorials', symbol: 'frost-strike.trace' })
      assert.equal(lesson.path, '/tutorials/frost-strike/trace')
      assert.equal(lesson.markdownUrl, 'https://battle-docs.yuuinih.com/reference/tutorials/frost-strike/trace.md')
      assert.match((await call('author_reference', { symbol: 'ops.addMark' })).signature, /BaseMark/)
      const guide = await call('author_reference', { topic: 'tutorials', symbol: 'frost-strike' })
      const hit = await call('author_reference', { topic: 'effects', symbol: 'ops.addMark' })
      assert.equal(guide.url, 'https://battle-docs.yuuinih.com/frost-strike')
      assert.equal(hit.markdownUrl, 'https://battle-docs.yuuinih.com/reference/api/on-hit.md')
    })

    const addonFile = join(addon, 'package.json')
    const addonManifest = JSON.parse(await readFile(addonFile, 'utf8'))
    addonManifest.scripts.postinstall = 'node -e "process.exit(73)"'
    await writeFile(addonFile, JSON.stringify(addonManifest))
    const packedAddon = await sdk.session(addon, ['--execute'], (_call, job) => job('package_build'))
    for (const directory of [consumer, cup]) {
      await mkdir(join(directory, 'candidates'), { recursive: true })
      await copyFile(join(addon, packedAddon.filename), join(directory, 'candidates/cards.tgz'))
      await sdk.session(directory, [], async call => {
        const { version, text } = await call('source_read', { file: 'package.json' })
        const manifest = JSON.parse(text)
        manifest.dependencies = { [addonManifest.name]: 'file:candidates/cards.tgz' }
        const saved = await call('source_apply', {
          file: 'package.json',
          expectedVersion: version,
          text: JSON.stringify(manifest),
        })
        const installed = await call('dependency_install', { expectedVersion: saved.version, offline: true })
        assert.equal(installed.manifestVersion, saved.version)
        assert.ok(
          installed.packages.some(
            member => member.name === addonManifest.name && member.version === addonManifest.version,
          ),
        )
        assert.ok(installed.installationDigest)
      })
    }
    async function readInstalledCard(call) {
      const page = await call('content_query', {
        scope: 'dependencies',
        contentKind: 'skills',
        id: 'strike',
        packageName: addonManifest.name,
      })
      assert.equal(page.total, 1, JSON.stringify(page.diagnostics))
      assert.equal(page.items[0].qualifiedId, 'cards:strike')
      assert.equal(page.items[0].readOnly, true)
    }
    await sdk.session(consumer, [], readInstalledCard)
    for (const file of ['blue.yaml', 'orange.yaml']) {
      await copyFile(join(addon, 'debug/teams', file), join(cup, 'debug/teams', file))
    }
    const recipe = await sdk.session(cup, ['--execute'], async (call, job) => {
      await readInstalledCard(call)
      return await job('package_build')
    })
    const listing = []
    await list({ file: join(cup, recipe.filename), onentry: entry => listing.push(entry.path) })
    assert.ok(listing.includes('package/package.json'))
    assert.ok(!listing.includes('package/environment.json'))
    for (const [directory, artifact, kind] of [
      [addon, packedAddon, 'package'],
      [cup, recipe, 'environment'],
    ]) {
      const published = join(root, 'published-' + kind)
      await mkdir(published)
      await extract({ file: join(directory, artifact.filename), cwd: published, strip: 1, strict: true })
      assert.ok(!(await readdir(published)).includes('skills'))
      await sdk.session(published, ['--published', '--execute'], async (call, _job, client) => {
        await checkToolScope(call, client, { kind, writable: false, execute: false, published: true })
        await installedGuides(null, call, client)
      })
    }
    const source = { kind: 'archive', file: 'candidates/cup.tgz' }
    const archive = join(consumer, source.file)
    await copyFile(join(cup, recipe.filename), archive)
    const expectedIntegrity =
      'sha512-' +
      createHash('sha512')
        .update(await readFile(archive))
        .digest('base64')
    const installed = await sdk.session(consumer, [], call => call('environment_install', { source, offline: true }))
    assert.equal(installed.id, 'cup')
    assert.equal(installed.integrity, expectedIntegrity)
    await sdk.session(installed.directory, ['--read-only'], (call, _job, client) =>
      installedGuides(installed.directory, call, client),
    )
    const customizedSkill = join(installed.directory, 'skills', guidePaths.release)
    await writeFile(customizedSkill, 'local author notes\n')
    const reused = await sdk.session(consumer, [], call => call('environment_install', { source, offline: true }))
    assert.equal(reused.directory, installed.directory)
    assert.equal(reused.reused, true)
    assert.equal(await readFile(customizedSkill, 'utf8'), 'local author notes\n')
    await sdk.session(reused.directory, ['--read-only'], async call => {
      const release = await call('author_reference', { topic: 'release' })
      assert.match(release.instructions, /--ref "\$source_branch"/)
    })
    // A new MCP process can work after every input artifact and its authoring project is gone.
    await rm(addon, { recursive: true })
    await rm(cup, { recursive: true })
    await rm(join(consumer, 'candidates'), { recursive: true })
    await sdk.session(installed.directory, ['--execute'], async (call, job) => {
      assert.equal((await call('workspace_describe')).project.kind, 'environment')
      await readInstalledCard(call)
      const demo = await job('demo_start', { seed: 'installed-cup' })
      assert.equal(demo.candidate.environmentId, installed.id)
      assert.deepEqual(demo.candidate.members, [{ name: addonManifest.name, version: addonManifest.version }])
      assert.ok(demo.turns > 0)
    })
  },
)
