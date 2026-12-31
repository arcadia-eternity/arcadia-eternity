import assert from 'node:assert/strict'
import { downloadArchive, readManifest, releaseRepository } from '../packages/pack-loader/scripts/shipped-source.mjs'
import { sdkPackages as sdk } from './release-batch.mjs'
import { baseVersion, communityDependencies } from './stage-released-base.mjs'
import { execFileSync } from 'node:child_process'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { isDeepStrictEqual, parseArgs } from 'node:util'
import { releaseChannels, channelUrl } from '../packages/content-dev/src/release-channels.ts'
import {
  officialBasePackage as base,
  officialEnvironmentPackages as environments,
} from '../packages/content-dev/src/official-environment-packages.ts'

const semver = createRequire(new URL('../packages/content-dev/package.json', import.meta.url))('semver')
const file = 'releases/stable.json'
const json = path => JSON.parse(readFileSync(path, 'utf8'))
const scope = '@arcadia-eternity/'
const engine = json('packages/pack-loader/package.json').arcadiaEngineVersion
const recipes = Object.entries(environments)
const short = name => name.slice(scope.length)
const registry = 'https://registry.npmjs.org/'
const cache = new Map()
export async function npm(name, version = 'latest') {
  assert.match(name, /^@arcadia-eternity\/[a-z0-9-]+$/)
  assert.ok(version === 'latest' || semver.valid(version) === version, 'Invalid version ' + version)
  const key = name + '@' + version
  if (!cache.has(key))
    cache.set(
      key,
      (async () => {
        const res = await fetch(registry + encodeURIComponent(name) + '/' + version, {
          redirect: 'error',
          signal: AbortSignal.timeout(20000),
        })
        if (!res.ok) throw Error(key + ' HTTP ' + res.status)
        const pkg = await res.json()
        assert.ok(pkg.name === name && (version === 'latest' || pkg.version === version), key + ' identity mismatch')
        return pkg
      })(),
    )
  return cache.get(key)
}

function validArtifact(pkg) {
  assert.ok(
    !pkg.deprecated && semver.satisfies(engine, pkg.engines?.arcadia),
    pkg.name + '@' + pkg.version + ' 已弃用或不支持引擎 ' + engine,
  )
  assert.equal(pkg.dist?.tarball, registry + pkg.name + '/-/' + short(pkg.name) + '-' + pkg.version + '.tgz')
  assert.match(pkg.dist?.integrity, /^sha512-[A-Za-z0-9+/]{86}==$/)
}
async function checkCommunity(pin, baseVersion) {
  const repo = releaseRepository(pin)
  const pkg = repo ? await readManifest(pin, await downloadArchive(pin)) : await npm(pin.name, pin.version)
  if (repo) {
    assert.ok(semver.satisfies(engine, pkg.engines?.arcadia), pin.name + ' 不支持引擎 ' + engine)
  } else {
    validArtifact(pkg)
    assert.equal(pkg.dist.integrity, pin.integrity, pin.name + ' 摘要不匹配')
    assert.equal(pkg.dist.tarball, pin.resolved, pin.name + ' 来源不匹配')
  }
  assert.ok(
    semver.satisfies(baseVersion, pkg.dependencies?.[base]),
    pin.name + '@' + pin.version + ' 不支持基础包 ' + baseVersion,
  )
}

function verifyRecipe(pkg) {
  const dependencies = communityDependencies(pkg)
  const approved = json('packages/pack-loader/src/npm/shipped/lock.json').packages.map(p => p.name)
  assert.deepEqual(Object.keys(dependencies).sort(), approved.sort(), pkg.name + ' 社区包名单不一致')
  assert.deepEqual(pkg.arcadiaEnvironment.sources, [])
  return dependencies
}
async function inspectDependencies(pkg, version, get) {
  await Promise.all(
    Object.entries(verifyRecipe(pkg)).map(async ([name, pin]) => {
      const dependency = await get(name, pin)
      validArtifact(dependency)
      assert.ok(semver.satisfies(version, dependency.dependencies?.[base]), name + ' 不支持基础包 ' + version)
    }),
  )
}
export async function inspectRelease(release, get = npm) {
  assert.ok(semver.satisfies(engine, release.engine), '渠道不支持引擎 ' + engine)
  const root = await get(base, release.base.version)
  validArtifact(root)

  const rows = await Promise.all(
    recipes.map(async ([id, name]) => {
      const pin = release.environments[id]
      const pkg = await get(name, pin.version)
      validArtifact(pkg)
      assert.equal(pkg.arcadiaEnvironment?.id, id)
      assert.deepEqual(pkg.arcadiaEnvironment.sources, [])
      assert.equal(pkg.dependencies?.[base], root.version, name + ' 锁定的基础包与渠道不符')
      await inspectDependencies(pkg, root.version, get)
      const source = json('packs/' + short(name) + '/package.json')
      if (source.version === pin.version) {
        assert.deepEqual(pkg.arcadiaEnvironment, source.arcadiaEnvironment, name + ' 配方元数据不匹配')
        assert.deepEqual(communityDependencies(pkg), communityDependencies(source))
      }
      return [id, pkg.dependencies]
    }),
  )
  return Object.fromEntries(rows)
}

export function snapshot(versions, revision, engineRange) {
  const stable = {
    revision,
    engine: engineRange,
    base: { version: versions.base },
    environments: Object.fromEntries(recipes.map(([id]) => [id, { version: versions[id] }])),
  }
  return releaseChannels.parse({ schemaVersion: 2, stable }).stable
}

// Explicit rollbacks read the selected Git tags. A joint release can validate its own
// manifests before either the tags or npm versions exist.
export function checkSelection(
  release,
  read = (dir, version) => {
    const path = dir + '/package.json'
    const pkg = json(path)
    if (pkg.version === version) return pkg
    const tag = short(pkg.name) + '-v' + version
    return JSON.parse(execFileSync('git', ['show', 'refs/tags/' + tag + ':' + path], { encoding: 'utf8' }))
  },
) {
  assert.ok(semver.satisfies(engine, release.engine), '渠道不支持引擎 ' + engine)
  const select = (name, version) => {
    const pkg = read(name === base ? 'packs/base' : 'packs/' + short(name), version)
    assert.equal(pkg.name, name)
    assert.equal(pkg.version, version)
    assert.ok(semver.satisfies(engine, pkg.engines.arcadia), name + ' 不支持当前引擎')
    return pkg
  }
  select(base, release.base.version)
  for (const [id, name] of recipes) {
    const pkg = select(name, release.environments[id].version)
    assert.equal(pkg.arcadiaEnvironment.id, id)
    assert.equal(baseVersion(pkg), release.base.version, name + ' 锁定的基础包与渠道不符')
    verifyRecipe(pkg)
  }
}

export function checkRevision(before, after) {
  assert.deepEqual(after.preview, after.stable, '正式清单仅维护 stable')
  if (!isDeepStrictEqual(before.stable, after.stable))
    assert.equal(after.stable.revision, before.stable.revision + 1, 'stable 修订号应递增 1')
}

export function suggest(row, bump, targetBase, pinnedBase) {
  const env = !!pinnedBase
  const batch = row.component === 'SDK' ? 'SDK 独立发行' : '客户端与官方内容'
  const repin = env && targetBase && targetBase !== pinnedBase
  const result = (reason, next = null) => ({ component: row.component, batch, current: row.workspace, next, reason })
  if (row.source === '缺少基准标签' || row.npm === '?' || row.npm.includes(',')) return result('核对标签或 npm 版本')
  if (row.npm !== '—' && row.npm !== row.workspace) return result('核对工作区与 npm 版本差异')
  if (repin) return result('同批更新基础包 ' + targetBase, semver.inc(row.workspace, bump))
  if (row.source === '有变更') return result('源码变更，按提交类型估算', semver.inc(row.workspace, bump))
  if (row.stable !== '—' && row.npm !== row.stable) return result('核对已发布版本与正式清单')
  return result('无需发行')
}

function estimate(tag, paths) {
  const log = execFileSync('git', ['log', '--no-merges', '--format=%s%n%b', tag + '..HEAD', '--', ...paths], {
    encoding: 'utf8',
  })
  if (/^(BREAKING[ -]CHANGE:|\w+(\(.+?\))?!:)/m.test(log)) return 'major'
  return /^feat(\(.+?\))?:/m.test(log) ? 'minor' : 'patch'
}

export function proposedVersions(current, manifests) {
  const versions = { base: current.base.version }
  const bases = new Set(recipes.map(([id]) => baseVersion(manifests[id])))
  if (bases.size !== 1) return null
  versions.base = [...bases][0]
  if (semver.lt(versions.base, current.base.version)) return null
  for (const [id] of recipes) {
    const version = manifests[id].version
    const old = current.environments[id].version
    if (semver.lt(version, old) || (versions.base !== current.base.version && version === old)) return null
    versions[id] = version
  }
  return versions
}

async function workspace(online) {
  const versions = json('.release-please-manifest.json')
  if (online) {
    const publishedSDK = await Promise.all(sdk.map(dir => npm(json('packages/' + dir + '/package.json').name)))
    for (const pkg of publishedSDK) {
      assert.equal(pkg.version, publishedSDK[0].version, 'SDK 只发布了部分包 ' + pkg.name)
      for (const [dep, range] of Object.entries(pkg.dependencies ?? {}))
        if (dep.startsWith(scope))
          assert.ok(
            publishedSDK.some(p => p.name === dep && semver.satisfies(p.version, range)),
            pkg.name + ' 缺少 ' + dep + '@' + range,
          )
    }
  }
  for (const path of [
    '.',
    'packages/web-ui',
    ...sdk.map(d => 'packages/' + d),
    'packs/base',
    ...recipes.map(([, n]) => 'packs/' + short(n)),
  ]) {
    const pkg = json(path + '/package.json')
    const owner = path.startsWith('packs/') ? path : path === '.' || path === 'packages/web-ui' ? '.' : 'packages'
    assert.equal(pkg.version, versions[owner], path + ' 版本与发行清单不符')
    if (owner === 'packages') continue
    if (owner === '.') continue
    assert.ok(semver.satisfies(engine, pkg.engines.arcadia), path + ' 不支持当前引擎')
    if (path === 'packs/base') continue
    verifyRecipe(pkg)
    if (!online) continue
    const pinned = await npm(base, baseVersion(pkg))
    validArtifact(pinned)
    await inspectDependencies(pkg, pinned.version, npm)
  }
  for (const path of ['packages/content-dev/template/package.json', 'examples/ugc/slow/package.json']) {
    for (const [name, spec] of Object.entries(json(path).devDependencies))
      if (name.startsWith(scope)) assert.equal(spec, versions.packages, path + ' ' + name)
  }
  if (!online) return
  const sdkRange = json('packs/base/package.json').arcadiaSdkRange
  for (const name of ['battle', 'const']) {
    assert.match(sdkRange, /^\^\d+\.\d+\.\d+$/)
    await npm(scope + name, sdkRange.slice(1))
  }
  await Promise.all(
    json('packages/expedition/standard-packages.json').extensions.map(p => checkCommunity(p, versions['packs/base'])),
  )
}

function changed(tag, paths) {
  try {
    const tracked = execFileSync('git', ['diff', '--name-only', 'refs/tags/' + tag, '--', ...paths], {
      stdio: 'pipe',
      encoding: 'utf8',
    }).trim()
    const added =
      !tracked &&
      execFileSync('git', ['ls-files', '--others', '--exclude-standard', '--', ...paths], { encoding: 'utf8' }).trim()
    return tracked || added ? '有变更' : '无变更'
  } catch {
    return '缺少基准标签'
  }
}
async function report(channels, plan) {
  const versions = json('.release-please-manifest.json')
  const groups = sdk.map(d => json('packages/' + d + '/package.json').name)
  const exclude = key =>
    json('.github/release-please-config.json').packages[key]['exclude-paths'].map(p => ':(exclude)' + p + '/**')
  const tracks = [
    ['客户端', '.', 'arcadia-eternity', ['.', ...exclude('.')]],
    ['SDK', 'packages', 'content-sdk', [...sdk.map(d => 'packages/' + d), ...exclude('packages')]],
    ['基础包', 'packs/base', 'data-pack-base', ['packs/base']],
    ...recipes.map(([id, name]) => [id, 'packs/' + short(name), short(name), ['packs/' + short(name)]]),
  ]
  const pins = json('packages/expedition/standard-packages.json').extensions
  const repositories = new Map(pins.map(p => [p.name, releaseRepository(p)]))
  const community = new Set([
    ...pins.map(p => p.name),
    ...recipes.flatMap(([, n]) => Object.keys(communityDependencies(json('packs/' + short(n) + '/package.json')))),
  ])
  const names = [...groups, base, ...Object.values(environments), ...community]
  const latest = {}
  const errors = []
  let online
  try {
    const remote = await fetch(channelUrl, { redirect: 'error', signal: AbortSignal.timeout(10000) })
    if (remote.ok) online = releaseChannels.parse(await remote.json())
    else if (remote.status !== 404) throw Error('HTTP ' + remote.status)
    else online = null
  } catch (error) {
    errors.push('线上清单 ' + error.message)
  }
  await Promise.all(
    names.map(async name => {
      try {
        const repo = repositories.get(name)
        if (!repo) {
          latest[name] = (await npm(name)).version
          return
        }
        const releases = 'https://github.com/' + repo + '/releases/'
        const res = await fetch(releases + 'latest', { redirect: 'manual', signal: AbortSignal.timeout(20000) })
        if (res.status !== 302) throw Error(repo + ' HTTP ' + res.status)
        const url = res.headers.get('location')
        const version = url?.startsWith(releases + 'tag/v') && semver.valid(url.slice((releases + 'tag/v').length))
        if (!version) throw Error(repo + ' 发行标签无效')
        latest[name] = version
      } catch (e) {
        errors.push(e.message)
      }
    }),
  )
  const rows = tracks.map(([component, key, slug, paths]) => {
    const version = versions[key]
    let tag = slug + '-v' + version
    if ((key === 'packages' && version === '7.5.0') || (key.startsWith('packs/environment-') && version === '7.3.0'))
      tag = (key === 'packages' ? 'arcadia-eternity' : 'data-pack-base') + '-v' + version
    const pin = c => (key === 'packs/base' ? c.base.version : c.environments[component]?.version)
    const published =
      key === '.'
        ? null
        : key === 'packages'
          ? [...new Set(groups.map(n => latest[n] ?? '?'))].join(',')
          : (latest[scope + slug] ?? '?')
    const source = changed(tag, paths)
    return {
      component,
      workspace: version,
      baseline: tag,
      npm: published ?? '—',
      stable: pin(channels.stable) ?? '—',

      onlineStable: online ? (pin(online.stable) ?? '—') : '—',

      source,
      bump: source === '有变更' ? estimate(tag, paths) : 'patch',
    }
  })
  const dependencies = []
  for (const [id, name] of recipes) {
    const pkg = json('packs/' + short(name) + '/package.json')
    for (const [n, v] of Object.entries({ [base]: baseVersion(pkg), ...communityDependencies(pkg) }))
      dependencies.push({ consumer: id, package: short(n), pin: v, latest: latest[n] ?? '?' })
  }
  for (const p of pins)
    dependencies.push({ consumer: 'expedition', package: short(p.name), pin: p.version, latest: latest[p.name] ?? '?' })
  const upgrades = dependencies.filter(d => semver.valid(d.latest) && semver.gt(d.latest, d.pin))
  const suggestions = []
  if (plan) {
    const [client, group, root, ...envs] = rows
    const basePlan = suggest(root, root.bump)
    const target = basePlan.next ?? (root.npm === root.workspace ? root.workspace : null)
    suggestions.push(
      suggest(group, group.bump),
      basePlan,
      ...envs.map(row =>
        suggest(
          row,
          row.bump,
          target,
          dependencies.find(d => d.consumer === row.component && d.package === short(base)).pin,
        ),
      ),
      suggest(client, client.bump),
    )
  }
  return {
    engine,
    stable: channels.stable.revision,
    ...(plan && {
      suggestions,
      communityPackages: community.size,
      manifestPending: online === undefined ? null : !isDeepStrictEqual(online?.stable, channels.stable),
    }),
    online: online ? { stable: online.stable.revision } : online === null ? 'missing' : 'unknown',
    sdk: Object.fromEntries(groups.map(n => [n, latest[n] ?? '?'])),
    components: plan
      ? rows.filter(
          r =>
            r.source !== '无变更' ||
            (r.npm !== '—' && r.npm !== r.workspace) ||
            r.onlineStable !== r.stable ||
            (r.stable !== '—' && r.npm !== r.stable),
        )
      : rows,
    dependencies: plan ? upgrades : dependencies,
    errors,
  }
}

async function main() {
  const {
    values,
    positionals: [action, target, ...extra],
  } = parseArgs({
    allowPositionals: true,
    options: {
      json: { type: 'boolean' },
      write: { type: 'boolean' },
      published: { type: 'boolean' },
      online: { type: 'boolean' },
      set: { type: 'string', multiple: true },
      engine: { type: 'string' },
      before: { type: 'string' },
    },
  })
  const allowed = {
    status: ['json'],
    plan: ['json'],
    check: ['before', 'online'],
    channel: ['write', 'set', 'engine', 'published'],
  }
  assert.ok(
    Object.hasOwn(allowed, action) && Object.keys(values).every(k => allowed[action].includes(k)),
    '不支持的命令或参数',
  )
  const original = readFileSync(file, 'utf8')
  const channels = releaseChannels.parse(JSON.parse(original))
  assert.ok(!extra.length && (!target || action === 'channel'), '不支持的参数')
  if (action === 'status' || action === 'plan') {
    const result = await report(channels, action === 'plan')
    if (values.json) console.log(JSON.stringify(result, null, 2))
    else {
      console.log('引擎 ' + engine + '  ·  本地 stable #' + result.stable)
      console.log(
        'main 渠道清单 ' +
          (result.online === 'missing'
            ? '未找到'
            : result.online === 'unknown'
              ? '无法读取'
              : 'stable #' + result.online.stable),
      )
      console.table(result.suggestions ?? result.components)
      if (result.manifestPending) console.log('待合入正式清单')
      if (result.dependencies.length) console.table(result.dependencies)
      else if (!result.errors.length) console.log(result.communityPackages + ' 个社区包无待更新引用')
      for (const error of result.errors) console.error(error)
    }
    if (result.errors.length) process.exitCode = 1
    return
  }
  if (action === 'channel') {
    const name = 'stable'
    assert.equal(target, name, '请使用 stable，默认只预览')
    const current = channels.stable
    let versions = {
      base: current.base.version,
      ...Object.fromEntries(Object.entries(current.environments).map(([id, p]) => [id, p.version])),
    }
    if (values.published) {
      assert.ok(!values.set && !values.engine, '自动选版不能混用手动参数')
      versions = proposedVersions(
        current,
        Object.fromEntries(recipes.map(([id, n]) => [id, json('packs/' + short(n) + '/package.json')])),
      )
      if (!versions) return console.log('等待三个环境对齐基础包或人工核对回退')
    } else {
      for (const pair of values.set ?? []) {
        const [id, v, ...rest] = pair.split('=')
        assert.ok(Object.hasOwn(versions, id) && !rest.length && v && semver.valid(v) === v, '无效的版本选择 ' + pair)
        versions[id] = v
      }
    }
    const next = snapshot(versions, current.revision + 1, values.engine ?? current.engine)
    const candidate = { schemaVersion: 2, stable: next }
    checkRevision(channels, releaseChannels.parse(candidate))
    checkSelection(next)
    if (isDeepStrictEqual({ ...next, revision: current.revision }, current)) return console.log('渠道组合未变更')
    console.log(JSON.stringify({ channel: name, previous: current, next }, null, 2))
    if (!values.write) return console.log('仅预览，未写入')
    assert.equal(readFileSync(file, 'utf8'), original, '清单已变更，请重新检查')
    const temp = file + '.' + process.pid + '.tmp'
    writeFileSync(temp, JSON.stringify(candidate, null, 2) + '\n', { flag: 'wx' })
    renameSync(temp, file)
    return
  }
  assert.equal(action, 'check')
  if (values.before) {
    assert.match(values.before, /^[a-f0-9]{40}$/)
    const source = values.before + ':' + file
    if (execFileSync('git', ['ls-tree', '--name-only', values.before, '--', file], { encoding: 'utf8' }).trim())
      checkRevision(
        releaseChannels.parse(JSON.parse(execFileSync('git', ['show', source], { encoding: 'utf8' }))),
        channels,
      )
  }
  assert.deepEqual(channels.preview, channels.stable, '正式清单仅维护 stable')
  checkSelection(channels.stable)
  await workspace(values.online)
  if (values.online) await inspectRelease(channels.stable)
  console.log(values.online ? '本地和 npm 发行检查通过' : '本地版本、配方和 stable 检查通过')
}
if (import.meta.main)
  main().catch(error => {
    console.error(error.message)
    process.exitCode = 1
  })
