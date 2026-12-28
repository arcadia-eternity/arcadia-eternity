import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { after, test } from 'node:test'
import { affectedBattleJobs, changedBattlePaths, selectBattleJobs, workspacePackages } from './battle-ci-scope.mjs'

const packages = workspacePackages()
const none = { headless: false, server: false, browser: false, cli: false }
const all = { headless: true, server: true, browser: true, cli: true }

for (const path of [
  'README.md',
  '.github/release-please-config.json',
  'docs/guides/effect-value-semantics.md',
  'packs/environment-default/CHANGELOG.md',
  '.github/workflows/release.yaml',
  'monitoring/load-balancing-dashboard.json',
]) {
  test(`unrelated change skips all battle checks: ${path}`, () => {
    assert.deepEqual(affectedBattleJobs([path], packages), none)
  })
}

for (const path of [
  'packages/battle/src/engine/battle.ts',
  'packs/base/data/species.yaml',
  'packs/base/locales/zh-CN/mark.yaml',
  'packages/const/src/index.ts',
  'packages/schema/test/generated-schema.test.ts',
  'packages/pack-loader/src/native-loader.ts',
  'pnpm-lock.yaml',
  '.pnpmfile.cjs',
  'tsconfig.base.json',
  'tsconfig.lib.json',
  'eslint.config.js',
  'vitest.config.ts',
  'scripts/effect-module-plugin.ts',
  'types/effect-module.d.ts',
  'scripts/lib/rolldown.mjs',
  'scripts/tsgo.mjs',
  'scripts/build-base-environment.mjs',
  'scripts/bundled-licenses.ts',
  'scripts/release-license-reference/pixi-colord-2.9.6.txt',
  '.github/actions/install-ci-dependencies/action.yml',
  '.github/actions/restore-ci-build/action.yml',
  '.github/workflows/battle-baseline.yml',
]) {
  test(`shared runtime or configuration runs all battle checks: ${path}`, () => {
    assert.deepEqual(affectedBattleJobs([path], packages), all)
  })
}

for (const path of ['packages/server/src/app.ts']) {
  test(`server dependency change covers server and online browser checks: ${path}`, () => {
    assert.deepEqual(affectedBattleJobs([path], packages), { ...none, server: true, browser: true })
  })
}

test('shared Chrome probe runs headless and server checks', () => {
  assert.deepEqual(affectedBattleJobs(['scripts/read-chrome-probe.mjs'], packages), {
    ...none,
    headless: true,
    server: true,
  })
})

for (const path of [
  'packages/console/src/index.ts',
  'packages/cli/src/main.ts',
  'packages/cli/test/commands.test.ts',
  'bin/cli.ts',
  'bin/legacy-cli.ts',
  'bin/native-local-battle.ts',
]) {
  test(`CLI source or shared console changes cover both CLI checks: ${path}`, () => {
    assert.deepEqual(affectedBattleJobs([path], packages), { ...none, server: true, cli: true })
  })
}

test('root offline bundle configuration runs offline CLI checks', () => {
  assert.deepEqual(affectedBattleJobs(['rolldown.config.js'], packages), { ...none, cli: true })
})

test('npm authoring examples run their compilation and actual package acceptance in CLI CI', () => {
  assert.deepEqual(affectedBattleJobs(['examples/ugc/slow/src/effects/slow.effect.ts'], packages), {
    ...none,
    cli: true,
  })
})

for (const path of [
  'packages/web-ui/src/pages/localBattlePage.vue',
  'LICENSE',
  'packages/web-ui/src/stores/battle.ts',
  'packages/web-ui/e2e/expedition-slots.spec.ts',
  'resource/background.yaml',
  'scripts/stage-paired-website.mjs',
  'scripts/stage-paired-website.test.mjs',
  'scripts/expedition-release.ts',
  'scripts/expedition-release.test.mjs',
  'scripts/expedition-release.test.ts',
  'scripts/verify-expedition.ts',
  'scripts/verify-expedition-guardian-journey.ts',
  'scripts/prepare-static-assets.mjs',
  'scripts/prepare-static-assets.test.mjs',
  'scripts/stage-desktop-runtime.mjs',
  'scripts/desktop-runtime-licenses.test.mjs',
  'scripts/verify-desktop-pack.mjs',
  'scripts/desktop-license-reference/MIT-0.txt',
]) {
  test(`browser change runs only its job: ${path}`, () => {
    assert.deepEqual(affectedBattleJobs([path], packages), { ...none, browser: true })
  })
}

test('client, database and P2P changes cover server and browser without offline CLI', () => {
  for (const path of [
    'packages/client/src/index.ts',
    'packages/client/test/battleClient.reconnect-regression.test.ts',
    'packages/database/src/index.ts',
    'packages/p2p-transport/src/index.ts',
    'packages/p2p-transport/test/webRtcPeerTransport.test.ts',
  ])
    assert.deepEqual(affectedBattleJobs([path], packages), { ...none, server: true, browser: true })
})

for (const path of [
  'scripts/verify-battle-hosts.mjs',
  'scripts/verify-waiting-snapshots.mjs',
  'scripts/verify-behavior-uses.mjs',
  'scripts/build-environment.test.mjs',
  'scripts/content-structure.mjs',
  'scripts/content-structure.test.mjs',
]) {
  test(`headless test input runs headless checks: ${path}`, () => {
    assert.deepEqual(affectedBattleJobs([path], packages), { ...none, headless: true })
  })
}

test('standalone environment recipes exercise browser installation and content rules', () => {
  for (const name of ['default', 'random-battle', 'training-120']) {
    assert.deepEqual(affectedBattleJobs([`packs/environment-${name}/package.json`], packages), {
      ...none,
      browser: true,
      cli: true,
    })
  }
})

test('mixed changed paths combine job scopes', () => {
  assert.deepEqual(
    affectedBattleJobs(['scripts/expedition-release.ts', 'scripts/build-environment.test.mjs'], packages),
    {
      ...none,
      headless: true,
      browser: true,
    },
  )
  assert.deepEqual(affectedBattleJobs(['bin/cli.ts', 'resource/background.yaml'], packages), {
    headless: false,
    server: true,
    browser: true,
    cli: true,
  })
})

test('new workspace dependencies are followed automatically', () => {
  const updated = new Map(packages)
  const battle = packages.get('@arcadia-eternity/battle')
  updated.set('@arcadia-eternity/battle', {
    ...battle,
    dependencies: [...battle.dependencies, '@arcadia-eternity/new-runtime'],
  })
  updated.set('@arcadia-eternity/new-runtime', { directory: 'packages/new-runtime', dependencies: [] })
  assert.deepEqual(affectedBattleJobs(['packages/new-runtime/src/index.ts'], updated), all)
})

test('new CLI workspace dependencies cover offline CLI and server lifecycle tests', () => {
  const updated = new Map(packages)
  const cli = packages.get('@arcadia-eternity/cli')
  updated.set('@arcadia-eternity/cli', {
    ...cli,
    dependencies: [...cli.dependencies, '@arcadia-eternity/new-cli-runtime'],
  })
  updated.set('@arcadia-eternity/new-cli-runtime', { directory: 'packages/new-cli-runtime', dependencies: [] })
  assert.deepEqual(affectedBattleJobs(['packages/new-cli-runtime/src/index.ts'], updated), {
    ...none,
    server: true,
    cli: true,
  })
})

test('manual runs, unsupported events and a new branch run all checks', () => {
  assert.deepEqual(selectBattleJobs('workflow_dispatch', {}).jobs, all)
  assert.deepEqual(selectBattleJobs('unknown', {}).jobs, all)
  assert.deepEqual(selectBattleJobs('push', { before: '0'.repeat(40), after: '1'.repeat(40) }).jobs, all)
})

const repository = mkdtempSync(join(tmpdir(), 'battle-ci-scope-'))
after(() => rmSync(repository, { recursive: true, force: true }))
function git(...args) {
  return execFileSync('git', args, { cwd: repository, encoding: 'utf8' }).trim()
}
git('init', '-q', '-b', 'main')
git('config', 'user.email', 'battle-ci-scope@example.invalid')
git('config', 'user.name', 'Battle CI scope test')
mkdirSync(join(repository, 'packages/battle'), { recursive: true })
writeFileSync(join(repository, 'packages/battle/old.ts'), 'export const marker = 1\n')
git('add', '.')
git('commit', '-qm', 'base')
const base = git('rev-parse', 'HEAD')
git('checkout', '-qb', 'feature')
git('mv', 'packages/battle/old.ts', 'unrelated.ts')
git('commit', '-qm', 'move dependency')
const head = git('rev-parse', 'HEAD')

test('push diffs and renames include both removed and added paths', () => {
  const paths = changedBattlePaths('push', { before: base, after: head }, repository)
  assert.deepEqual(paths.sort(), ['packages/battle/old.ts', 'unrelated.ts'])
  assert.deepEqual(affectedBattleJobs(paths, packages), all)
})

test('PR diff uses its merge base and does not pick up base-only changes', () => {
  git('checkout', '-q', '--detach', base)
  writeFileSync(join(repository, 'base-only.md'), 'base-only change\n')
  git('add', '.')
  git('commit', '-qm', 'advance base')
  const advancedBase = git('rev-parse', 'HEAD')
  const paths = changedBattlePaths(
    'pull_request',
    { pull_request: { base: { sha: advancedBase }, head: { sha: head } } },
    repository,
  )
  assert.deepEqual(paths.sort(), ['packages/battle/old.ts', 'unrelated.ts'])
})

test('missing history conservatively runs every check', t => {
  const warning = t.mock.method(console, 'warn', () => {})
  assert.deepEqual(selectBattleJobs('push', { before: '1'.repeat(40), after: head }, repository).jobs, all)
  assert.match(warning.mock.calls[0].arguments[0], /running all checks/)
})

test('workflow command writes explicit GitHub outputs for manual runs and an empty diff', () => {
  const eventPath = join(repository, 'event.json')
  const outputPath = join(repository, 'output.txt')
  const currentHead = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  for (const [eventName, event, jobs, profile] of [
    ['workflow_dispatch', {}, all, 'full'],
    ['push', { before: currentHead, after: currentHead }, none, 'standard'],
  ]) {
    writeFileSync(eventPath, JSON.stringify(event))
    writeFileSync(outputPath, '')
    const stdout = execFileSync(process.execPath, [resolve('scripts/battle-ci-scope.mjs')], {
      encoding: 'utf8',
      env: {
        ...process.env,
        GITHUB_EVENT_NAME: eventName,
        GITHUB_EVENT_PATH: eventPath,
        GITHUB_OUTPUT: outputPath,
      },
    })
    assert.deepEqual(JSON.parse(stdout).jobs, jobs)
    assert.equal(
      readFileSync(outputPath, 'utf8'),
      Object.entries({ ...jobs, profile })
        .map(([job, run]) => `${job}=${run}\n`)
        .join(''),
    )
  }
})

test('main scopes include unverified pushes and only reuse verified release metadata', t => {
  const ref = 'refs/heads/main'
  const commit = files => {
    for (const [path, contents] of Object.entries(files)) {
      mkdirSync(resolve(repository, path, '..'), { recursive: true })
      writeFileSync(join(repository, path), JSON.stringify(contents))
    }
    git('add', '--', ...Object.keys(files))
    git('commit', '-qm', 'fixture')
    return git('rev-parse', 'HEAD')
  }
  const run = (head_sha, conclusion = 'success') => ({ head_sha, conclusion, event: 'push', head_branch: 'main' })
  const select = (before, after, runs, quality = 'success') =>
    selectBattleJobs('push', { ref, before, after }, repository, path =>
      path.startsWith('workflows/')
        ? { workflow_runs: runs }
        : { jobs: [{ name: 'code-quality', conclusion: quality }] },
    )
  const manifests = Object.fromEntries(
    [...packages.values()].map(({ directory }) => {
      const path = `${directory}/package.json`
      return [path, JSON.parse(readFileSync(path, 'utf8'))]
    }),
  )
  const metadata = version => ({
    'package.json': { version, scripts: { build: 'build' } },
    '.release-please-manifest.json': { '.': version, packs: '1.0.0' },
    'packages/content-dev/template/package.json': {
      devDependencies: { '@arcadia-eternity/content-sdk': version },
    },
  })
  const initial = commit({ ...manifests, ...metadata('1.0.0') })
  const server = commit({ 'packages/server/src/index.ts': 'server' })
  const release = commit({ ...metadata('1.0.1'), 'CHANGELOG.md': 'release' })
  const verified = select(server, release, [run(server)])
  assert.equal(verified.profile, 'release')
  assert.deepEqual(verified.jobs, { ...none, browser: true, cli: true })
  for (const other of [
    run(server, 'cancelled'),
    run(server, 'failure'),
    { ...run(server), event: 'pull_request' },
    { ...run(server), head_branch: 'feature' },
    run(release),
  ]) {
    const result = select(server, release, [other, run(initial)])
    assert.deepEqual(result.jobs, all)
    assert.equal(result.profile, 'full')
  }
  assert.equal(select(server, release, []).profile, 'full')
  const warning = t.mock.method(console, 'warn', () => {})
  const unavailable = selectBattleJobs('push', { ref, before: server, after: release }, repository, () => {
    throw new Error('unavailable')
  })
  assert.deepEqual(unavailable.jobs, all)
  assert.equal(unavailable.profile, 'full')
  assert.match(warning.mock.calls[0].arguments[0], /unavailable/)
  const media = commit({
    'packs/base/data/presentations/groups/test.yaml': 'presentation',
    'packs/base/data/resources/groups/test.yaml': 'audio',
  })
  const focused = select(release, media, [run(release)])
  assert.equal(focused.profile, 'media')
  assert.deepEqual(focused.jobs, { ...none, browser: true })
  const mixed = commit({
    'packs/base/data/resources/groups/test.yaml': 'image',
    'packs/base/data/species.yaml': 'battle',
  })
  assert.deepEqual(select(media, mixed, [run(media)]).jobs, all)
  const docs = commit({ 'README.md': 'docs' })
  assert.deepEqual(select(mixed, docs, [run(mixed, 'cancelled'), run(media)]).jobs, all)
  assert.deepEqual(select(mixed, docs, [run(mixed, null), run(media)]).jobs, all)
  assert.deepEqual(select(mixed, docs, [run(mixed, 'failure'), run(media)]).jobs, none)
  assert.deepEqual(select(mixed, docs, [run(mixed, 'failure')], 'failure').jobs, all)
  assert.deepEqual(select(mixed, docs, [run(mixed)]).jobs, none)
  assert.deepEqual(selectBattleJobs('push', { ref, before: mixed, after: docs, forced: true }, repository).jobs, all)
  const scripts = commit({ ...metadata('1.0.2'), 'package.json': { version: '1.0.2', scripts: { build: 'other' } } })
  assert.deepEqual(select(docs, scripts, [run(docs)]).jobs, all)
  const major = commit({ ...metadata('2.0.0'), 'package.json': { version: '2.0.0', scripts: { build: 'other' } } })
  assert.deepEqual(select(scripts, major, [run(scripts)]).jobs, all)
  const badDependency = commit({
    ...metadata('2.0.1'),
    'package.json': { version: '2.0.1', scripts: { build: 'other' } },
    'packages/content-dev/template/package.json': {
      devDependencies: { '@arcadia-eternity/content-sdk': '2.0.1', unrelated: '1.0.0' },
    },
  })
  assert.equal(select(major, badDependency, [run(major)]).profile, 'full')
  const content = version => ({
    '.release-please-manifest.json': { '.': '2.0.1', packs: version },
    'packs/base/package.json': { ...manifests['packs/base/package.json'], version },
  })
  const baseVersion = commit(content('1.0.0'))
  const update = commit(content('1.0.1'))
  assert.equal(select(baseVersion, update, [run(baseVersion)]).profile, 'release')
  const downgrade = commit(content('1.0.0'))
  assert.equal(select(update, downgrade, [run(update)]).profile, 'full')
})

for (const path of [
  'packages/content-dev/src/cli.ts',
  'docs/guides/ugc-authoring-agent/SKILL.md',
  'docs/guides/seer2-recreate-pet/references/testing.md',
  'packages/content-dev/test/setup.test.mjs',
  'packages/content-dev/template/locales/en/skill.yaml',
]) {
  test(`content developer tooling covers its server, desktop and CLI consumers: ${path}`, () => {
    assert.deepEqual(affectedBattleJobs([path], packages), { ...none, server: true, browser: true, cli: true })
  })
}

for (const path of [
  'scripts/stage-author-sdk.mjs',
  'scripts/release-batch.mjs',
  'scripts/release-batch.test.mjs',
  'scripts/stage-author-sdk.test.mjs',
  'scripts/release-author-sdk.mjs',
  'scripts/check-arcadia-engine-ranges.mjs',
  '.github/workflows/publish-packages.yaml',
  '.github/workflows/release-please.yml',
  '.release-please-manifest.json',
  'scripts/resolve-release-tags.mjs',
  'scripts/resolve-release-tags.test.mjs',
  'scripts/stage-released-base.mjs',
]) {
  test(`content developer tooling runs its CLI and staging checks: ${path}`, () => {
    assert.deepEqual(affectedBattleJobs([path], packages), { ...none, cli: true })
  })
}

test('desktop workspace changes exercise client upgrades with the built local server', () => {
  assert.deepEqual(affectedBattleJobs(['packages/web-ui/electron/content-library.ts'], packages), {
    ...none,
    server: true,
    browser: true,
  })
})
