import { execFileSync } from 'node:child_process'
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import { sdkPackages, updateBaseLinks } from './release-batch.mjs'
import { baseName } from './stage-released-base.mjs'

const jobPackages = {
  headless: ['battle', 'data-pack-base', 'pack-loader'],
  // Keep database changes under server coverage after the browser dependency was removed.
  server: ['server', 'console', 'client', 'database', 'cli', 'p2p-transport'],
  // Online browser acceptance starts the actual server, including its storage.
  browser: ['web-ui', 'server'],
  cli: ['cli', 'content-sdk'],
}

const sharedFiles = new Set([
  '.github/actions/install-ci-dependencies/action.yml',
  '.github/actions/restore-ci-build/action.yml',
  '.github/workflows/battle-baseline.yml',
  '.npmrc',
  '.pnpmfile.cjs',
  'scripts/lib/rolldown.mjs',
  'scripts/tsgo.mjs',
  'package.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  'eslint.config.js',
  'vitest.config.ts',
  'scripts/effect-module-plugin.ts',
  'scripts/battle-ci-scope.mjs',
  'scripts/battle-ci-scope.test.mjs',
  'scripts/build-battle-environment.mjs',
  'scripts/build-base-environment.mjs',
  'scripts/bundled-licenses.ts',
])

// Recipe manifests are consumed as data by the website and content tooling.
const environmentRecipe = /^packs\/environment-[^/]+\/package\.json$/
const jobFiles = {
  headless: [
    /^scripts\/read-chrome-probe\.mjs$/,
    /^scripts\/verify-battle-hosts\.mjs$/,
    /^scripts\/verify-waiting-snapshots\.mjs$/,
    /^scripts\/verify-behavior-uses\.mjs$/,
    /^scripts\/build-environment\.test\.mjs$/,
    /^scripts\/content-structure(?:\.test)?\.mjs$/,
  ],
  server: [
    /^bin\//,
    /^packages\/web-ui\/electron\//,
    /^scripts\/read-chrome-probe\.mjs$/,
    /^scripts\/verify-native-pack\.mjs$/,
  ],
  browser: [
    environmentRecipe,
    /^LICENSE$/,
    /^resource\//,
    /^scripts\/stage-paired-website(?:\.test)?\.mjs$/,
    /^scripts\/expedition-release(?:\.ts|\.test\.(?:mjs|ts))$/,
    /^scripts\/verify-expedition(?:-[\w-]+)?\.ts$/,
    /^scripts\/prepare-static-assets(?:\.test)?\.mjs$/,
    /^scripts\/(?:stage-desktop-runtime|desktop-runtime-licenses|verify-desktop-pack)(?:\.test)?\.mjs$/,
    /^scripts\/desktop-license-reference\//,
  ],
  // The offline bundle includes the root entry and lazy legacy command module.
  cli: [
    environmentRecipe,
    /^bin\//,
    /^rolldown\.config\.js$/,
    /^examples\/ugc\//,
    /^scripts\/(?:(?:stage-author-sdk|resolve-release-tags)(?:\.test)?|stage-released-base|release-author-sdk)\.mjs$/,
    /^scripts\/check-arcadia-engine-ranges\.mjs$/,
    /^\.github\/workflows\/(?:publish-packages\.yaml|release-please\.yml)$/,
    /^scripts\/(?:release|release-batch|release-control|update-environment-pins)(?:\.test)?\.mjs$/,
    /^\.release-please-manifest\.json$/,
  ],
}

function git(args, cwd) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 32 * 1024 * 1024,
  })
}

/** Follow workspace manifests rather than duplicating their transitive dependency graph. */
export function workspacePackages(cwd = process.cwd()) {
  const manifests = git(['ls-files', '-z', '--', 'packages/**/package.json', 'packs/**/package.json'], cwd)
    .split('\0')
    .filter(file => file && existsSync(resolve(cwd, file)))
  return new Map(
    manifests.map(file => {
      const manifest = JSON.parse(readFileSync(resolve(cwd, file), 'utf8'))
      const dependencies = Object.entries({
        ...manifest.dependencies,
        ...manifest.devDependencies,
        ...manifest.optionalDependencies,
        ...manifest.peerDependencies,
      })
        .filter(([, version]) => version.startsWith('workspace:'))
        .map(([name]) => name)
      return [manifest.name, { directory: dirname(file), dependencies }]
    }),
  )
}

function dependencyDirectories(names, packages) {
  const directories = new Set()
  function visit(name) {
    const pkg = packages.get(name)
    if (!pkg) throw new Error(`Unknown workspace dependency: ${name}`)
    if (directories.has(pkg.directory)) return
    directories.add(pkg.directory)
    pkg.dependencies.forEach(visit)
  }
  names.forEach(name => visit(`@arcadia-eternity/${name}`))
  return directories
}

export function affectedBattleJobs(paths, packages = workspacePackages()) {
  return Object.fromEntries(
    Object.entries(jobPackages).map(([job, names]) => {
      const directories = dependencyDirectories(names, packages)
      const affected = paths.some(
        path =>
          (directories.has('packages/content-dev') &&
            /^docs\/guides\/(?:ugc-authoring-agent|seer2-recreate-pet)\//.test(path)) ||
          sharedFiles.has(path) ||
          path.startsWith('scripts/release-license-reference/') ||
          /^tsconfig(?:\.[^/]+)?\.json$/.test(path) ||
          path.startsWith('types/') ||
          jobFiles[job].some(pattern => pattern.test(path)) ||
          [...directories].some(directory => path.startsWith(`${directory}/`)),
      )
      return [job, affected]
    }),
  )
}

/** A rename must include the old path too, so moving a dependency away cannot skip its tests. */
export function changedBattlePaths(eventName, event, cwd = process.cwd()) {
  let base, head, mergeBase
  if (eventName === 'pull_request') {
    base = event.pull_request?.base?.sha
    head = event.pull_request?.head?.sha
    mergeBase = true
  } else if (eventName === 'push') {
    base = event.before
    head = event.after
  } else return null // Manual runs and unfamiliar events always run every check.

  if (![base, head].every(sha => /^[a-f0-9]{40}$/i.test(sha ?? '') && !/^0+$/.test(sha))) return null
  return git(
    [
      'diff',
      '--name-only',
      '--no-renames',
      '-z',
      mergeBase ? `${base}...${head}` : base,
      ...(mergeBase ? [] : [head]),
      '--',
    ],
    cwd,
  )
    .split('\0')
    .filter(Boolean)
}

const metadata = { profile: 'metadata', jobs: { headless: false, server: false, browser: false, cli: false } }
const allJobs = { headless: true, server: true, browser: true, cli: true }
const releaseManifest = '.release-please-manifest.json'
const clientManifests = new Set([
  'package.json',
  ...['web-ui', ...sdkPackages].map(name => `packages/${name}/package.json`),
])
const contentManifests = new Set([
  'packs/base/package.json',
  'packs/environment-default/package.json',
  'packs/environment-training-120/package.json',
  'packs/environment-random-battle/package.json',
])

function isVersionBump(before, after) {
  const stable = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/
  if (typeof before !== 'string' || typeof after !== 'string' || !stable.test(before) || !stable.test(after))
    return false
  const previous = before.split('.').map(Number)
  const next = after.split('.').map(Number)
  const index = next.findIndex((part, position) => part !== previous[position])
  return index >= 0 && next[index] > previous[index] && next[0] === previous[0]
}

export function releaseMetadataOnly(paths, { before, after }, cwd) {
  const read = (sha, path) => JSON.parse(git(['show', `${sha}:${path}`], cwd))
  const oldVersions = read(before, releaseManifest)
  const versions = read(after, releaseManifest)
  const legacy = Object.hasOwn(versions, 'packs')
  const owners = legacy
    ? ['.', 'packs']
    : ['.', 'packages', ...[...contentManifests].map(path => path.slice(0, -'/package.json'.length))]
  const changed = owners.filter(key => versions[key] !== oldVersions[key])
  if (
    !changed.length ||
    ![oldVersions, versions].every(value => isDeepStrictEqual(Object.keys(value).sort(), [...owners].sort()))
  )
    return false
  for (const key of changed) {
    if (!isVersionBump(oldVersions[key], versions[key])) return false
    const path =
      key === '.'
        ? 'package.json'
        : key === 'packages'
          ? 'packages/content-dev/package.json'
          : key === 'packs'
            ? 'packs/base/package.json'
            : key + '/package.json'
    if (!paths.includes(path)) return false
  }
  if (changed.includes('packages')) {
    const required = [
      ...sdkPackages.map(name => `packages/${name}/package.json`),
      'packages/content-dev/template/package.json',
      'examples/ugc/slow/package.json',
    ]
    if (changed.length !== 1 || !required.every(path => paths.includes(path))) return false
  }
  const newBase = changed.includes('packs/base') && versions['packs/base']
  const environments = changed.filter(key => key.startsWith('packs/environment-'))
  if (newBase && environments.length !== 3) return false
  if (environments.length) {
    const file = 'releases/stable.json'
    const bundle = 'packs/bundled-releases.json'
    const prior = read(before, file)
    const tags = read(before, bundle)
    prior.stable.revision++
    if (newBase) {
      prior.stable.engine = read(before, 'packs/base/package.json').engines.arcadia
      prior.stable.base.version = newBase
      tags['packs/base'] = 'data-pack-base-v' + newBase
      const lock = ':pnpm-lock.yaml'
      if (updateBaseLinks(git(['show', before + lock], cwd), newBase) !== git(['show', after + lock], cwd)) return false
    }
    for (const path of environments) {
      const id = read(before, path + '/package.json').arcadiaEnvironment.id
      prior.stable.environments[id].version = versions[path]
      if (tags['packs/base'] === 'data-pack-base-v' + versions['packs/base'])
        tags[path] = path.slice('packs/'.length) + '-v' + versions[path]
    }
    if (!isDeepStrictEqual(read(after, file), prior) || !isDeepStrictEqual(read(after, bundle), tags)) return false
  }
  for (const path of paths) {
    if (
      path === releaseManifest ||
      (newBase && path === 'pnpm-lock.yaml') ||
      (environments.length && ['releases/stable.json', 'packs/bundled-releases.json'].includes(path)) ||
      changed.some(key => path === (key === '.' ? '' : key === 'packs' ? 'packs/base/' : key + '/') + 'CHANGELOG.md')
    )
      continue
    const example = path === 'examples/ugc/slow/package.json'
    const template = path === 'packages/content-dev/template/package.json'
    const key = contentManifests.has(path)
      ? legacy
        ? 'packs'
        : path.slice(0, -'/package.json'.length)
      : legacy || path === 'package.json' || path === 'packages/web-ui/package.json'
        ? '.'
        : 'packages'
    if (!changed.includes(key) || !(example || template || clientManifests.has(path) || contentManifests.has(path)))
      return false
    const expected = read(before, path)
    if (example || template) {
      for (const name of example ? ['battle', 'content-sdk', 'pack-loader'] : ['content-sdk']) {
        const dependency = `@arcadia-eternity/${name}`
        if (expected.devDependencies[dependency] !== oldVersions[key]) return false
        expected.devDependencies[dependency] = versions[key]
      }
    } else {
      if (expected.version !== oldVersions[key]) return false
      expected.version = versions[key]
      if (newBase && environments.includes(key)) {
        if (expected.dependencies[baseName] !== 'workspace:' + oldVersions['packs/base']) return false
        expected.dependencies[baseName] = 'workspace:' + newBase
      }
    }
    if (!isDeepStrictEqual(expected, read(after, path))) return false
  }
  return true
}

function actionsApi(path) {
  const response = execFileSync('gh', ['api', `repos/{owner}/{repo}/actions/${path}`], {
    encoding: 'utf8',
    timeout: 15000,
    maxBuffer: 4 * 1024 * 1024,
  })
  return JSON.parse(response)
}

function lastCompletedPush(before, api, cwd) {
  const runs = api('workflows/battle-baseline.yml/runs?branch=main&event=push&per_page=20').workflow_runs
  const pushes = runs.filter(run => run.event === 'push' && run.head_branch === 'main')
  for (const sha of git(['rev-list', '--first-parent', '--max-count=100', before], cwd).trim().split('\n')) {
    const run = pushes.find(candidate => candidate.head_sha === sha)
    if (run?.conclusion === 'success' || run?.conclusion === 'failure') return run
  }
}

export function selectBattleJobs(eventName, event, cwd = process.cwd(), api = actionsApi) {
  try {
    let paths = changedBattlePaths(eventName, event, cwd)
    if (paths === null || event.forced) return { jobs: allJobs, paths, profile: 'full' }
    if (eventName === 'pull_request' && paths.includes(releaseManifest)) {
      const after = event.pull_request.head.sha
      const before = git(['merge-base', event.pull_request.base.sha, after], cwd).trim()
      if (releaseMetadataOnly(paths, { before, after }, cwd)) return { ...metadata, paths }
      return { jobs: allJobs, paths, profile: 'full' }
    }
    if (eventName === 'push' && event.ref === 'refs/heads/main') {
      const previous = lastCompletedPush(event.before, api, cwd)
      if (!previous) return { jobs: allJobs, paths, profile: 'full' }
      const base = previous.head_sha
      if (paths.includes(releaseManifest)) {
        if (base === event.before && previous.conclusion === 'success' && releaseMetadataOnly(paths, event, cwd)) {
          if (Object.hasOwn(JSON.parse(git(['show', event.after + ':' + releaseManifest], cwd)), 'packs'))
            return { jobs: { ...allJobs, headless: false, server: false }, paths, profile: 'release', base }
          return { ...metadata, paths, base }
        }
        return { jobs: allJobs, paths, profile: 'full', base }
      }
      if (previous.conclusion === 'failure') {
        const { jobs } = api(`runs/${previous.id}/jobs?per_page=100`)
        if (!jobs.some(job => job.name === 'code-quality' && job.conclusion === 'success'))
          return { jobs: allJobs, paths, profile: 'full', base }
      }
      if (base !== event.before) {
        const pending = changedBattlePaths('push', { before: base, after: event.before }, cwd)
        paths = [...new Set([...pending, ...paths])]
      }
    }
    if (
      paths.length &&
      paths.every(path =>
        ['.github/release-please-config.json', 'AGENTS.md', 'docs/VERSION_MANAGEMENT.md'].includes(path),
      )
    )
      return { ...metadata, paths }
    if (
      paths.length &&
      paths.every(path => /^packs\/base\/data\/(presentations|resources)\/groups\/[^/]+\.yaml$/.test(path))
    ) {
      return { jobs: { headless: false, server: false, browser: true, cli: false }, paths, profile: 'media' }
    }
    return { jobs: affectedBattleJobs(paths, workspacePackages(cwd)), paths, profile: 'standard' }
  } catch (error) {
    // Missing push history (for example after a force push) must never silently remove coverage.
    console.warn(`Cannot determine battle CI scope; running all checks: ${error.message}`)
    return { jobs: allJobs, paths: null, profile: 'full' }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'))
  const result = selectBattleJobs(process.env.GITHUB_EVENT_NAME, event)
  if (process.env.GITHUB_OUTPUT)
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      Object.entries({ ...result.jobs, profile: result.profile })
        .map(([job, run]) => `${job}=${run}\n`)
        .join(''),
    )
  console.log(JSON.stringify(result, null, 2))
}
