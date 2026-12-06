// Trusted entry point inside an ephemeral WebContainer. Only npm and the bundled Git adapter run here.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import * as git from './git.mjs'
import {
  matchesWorkshopSource,
  parseDependencySpec,
  parseLockedGit,
  satisfiesSpec,
} from '@arcadia-eternity/pack-loader/workshop'

const tools = import.meta.dirname
const npmRequire = createRequire(join(tools, 'npm/package.json'))
const Arborist = npmRequire('@npmcli/arborist')
const semver = npmRequire('semver')
const tar = npmRequire('tar')
const npa = npmRequire('npm-package-arg')
const npm = join(tools, 'npm/bin/npm-cli.js')
const gitPath = join(tools, 'git.mjs')
const base = '@arcadia-eternity/data-pack-base'
const baseLocation = 'node_modules/' + base
const hostArchive = 'file:host-base.tgz'
const candidate = /^file:candidates\/[\w.-]+\.tgz$/
const namePattern = /^(?:@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*$/
const locationPattern =
  /^node_modules\/(?:@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*(?:\/node_modules\/(?:@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*)*$/
const maxBytes = 128 * 1024 * 1024
const fields = ['dependencies', 'optionalDependencies', 'peerDependencies']
const input = JSON.parse(fs.readFileSync('request.json', 'utf8'))
const project = resolve('project')
const recipe = resolve('recipe')

function checkedFile(root, path, max = 32 * 1024 * 1024) {
  const file = join(root, path)
  if (fs.realpathSync(file) !== file || !fs.statSync(file).isFile() || fs.statSync(file).size > max)
    throw new Error('工坊文件路径或大小无效：' + path)
  return file
}
function readJson(root, path) {
  return JSON.parse(
    fs.readFileSync(checkedFile(root, path, path === 'package.json' ? 1024 * 1024 : 16 * 1024 * 1024), 'utf8'),
  )
}
function pinnedArchive({ resolved: source, integrity }) {
  if (typeof integrity !== 'string' || !/^sha512-[A-Za-z0-9+/]{86}==$/.test(integrity)) return false
  if (candidate.test(source)) return true
  const url = typeof source === 'string' && URL.parse(source)
  return url && url.protocol === 'https:' && !url.username && !url.password && !url.hash
}
function assertSpec(name, spec, local) {
  if (!namePattern.test(name) || typeof spec !== 'string') throw new Error('无效的 npm 依赖：' + name)
  const dep = npa.resolve(name, spec)
  if (dep.registry || parseDependencySpec(spec) || (local && candidate.test(spec))) return
  throw new Error('不支持的工坊依赖来源：' + name + '@' + spec)
}

function matchesPin(name, spec, pin) {
  if (candidate.test(spec)) return spec === pin.resolved
  const requested = npa.resolve(name, spec)
  const pkg = requested.type === 'alias' ? requested.subSpec : requested
  if (pkg.registry)
    return matchesWorkshopSource({ name: pkg.name, source: { type: 'npm' } }, pin.resolved, { version: pin.version })
  return satisfiesSpec(pin.version, spec, pin.resolved)
}

function checkLock(lock, root, candidates, hostPin) {
  if (![2, 3].includes(lock.lockfileVersion) || !lock.packages?.['']) throw new Error('环境的 npm 锁文件无效')
  for (const field of fields) {
    const declared = { ...root[field] }
    if (field === 'dependencies') for (const name of Object.keys(root.optionalDependencies ?? {})) delete declared[name]
    if (!isDeepStrictEqual(declared, lock.packages[''][field] ?? {})) throw new Error('环境依赖与 npm 锁文件不一致')
  }
  for (const field of fields) {
    for (const [name, spec] of Object.entries(root[field] ?? {})) {
      const pin = lock.packages['node_modules/' + name]
      if (!pin && (field === 'optionalDependencies' || root.peerDependenciesMeta?.[name]?.optional)) continue
      // The browser supplies the base. Its declared range and any existing pin are checked below.
      if (name === base) continue
      if (!pin || !matchesPin(name, spec, pin)) throw new Error('环境依赖来源与 npm 锁文件不一致：' + name)
    }
  }
  for (const [location, entry] of Object.entries(lock.packages)) {
    if (!location) continue
    if (hostPin && location === baseLocation) {
      if (entry.resolved !== hostArchive || entry.version !== hostPin.version || entry.integrity !== hostPin.integrity)
        throw new Error('基础包锁定信息不符')
      continue
    }
    if (
      !locationPattern.test(location) ||
      entry.link ||
      typeof entry.resolved !== 'string' ||
      !(parseLockedGit(entry.resolved) || pinnedArchive(entry))
    )
      throw new Error('环境锁文件含无效来源：' + location)
    for (const field of fields)
      for (const [name, spec] of Object.entries(entry[field] ?? {})) assertSpec(name, spec, false)
    if (candidate.test(entry.resolved)) candidates.add(entry.resolved)
  }
}

async function prepare() {
  fs.mkdirSync(project)
  fs.chmodSync(gitPath, 0o755)
  const { target, baseVersion } = input
  if (
    target.project.name === base &&
    (target.project.kind !== 'package' || target.project.source.type !== 'npm' || target.version !== baseVersion)
  )
    throw new Error('工坊版本或来源与网页内置基础包不符')
  const root = { private: true, dependencies: {} }
  let release, lock
  if (target.project.kind === 'environment') {
    let resolved = input.resolved
    if (target.project.source.type === 'git') {
      const url = target.project.source.url + '.git'
      const ref = 'v' + target.version
      const tag = (await git.refs(url)).find(item => item.ref === 'refs/tags/' + ref)
      if (!tag) throw new Error('找不到工坊发行标签：' + ref)
      const sha = tag.peeled || tag.oid
      await git.clone(url, recipe, sha)
      resolved = 'git+' + url + '#' + sha
    }
    const manifest = readJson(recipe, 'package.json')
    if (
      manifest.name !== target.project.name ||
      manifest.version !== target.version ||
      !manifest.arcadiaEnvironment ||
      manifest.arcadia
    )
      throw new Error('环境包身份与工坊声明不符')
    if (manifest.arcadiaEnvironment.sources?.length) throw new Error('浏览器需要已发行、无需本地源码的环境')
    const files = ['package.json']
    if (target.project.source.type === 'git' && !input.roomAcquisition) {
      const keep = path => {
        try {
          checkedFile(recipe, path, 64 * 1024 * 1024)
          files.push(path)
        } catch {
          // Leave missing optional files out of the read allowlist.
        }
      }
      if (manifest.arcadiaSkins === 'skins.json') {
        keep('skins.json')
        let resources = []
        if (files.includes('skins.json')) {
          try {
            const skins = JSON.parse(fs.readFileSync(checkedFile(recipe, 'skins.json'), 'utf8'))
            if (Array.isArray(skins.resources) && skins.resources.length <= 4096) resources = skins.resources
          } catch {
            // A malformed appearance cannot block the recipe's battle dependencies.
          }
        }
        for (const row of resources) {
          if (
            row?.kind === 'file' &&
            typeof row.source === 'string' &&
            row.source.startsWith('assets/') &&
            !row.source.includes('\\') &&
            row.source.split('/').every(part => part && !part.startsWith('.'))
          )
            keep(row.source)
        }
      }
      for (const value of Object.values(manifest.arcadiaSkinDependencies ?? {}))
        if (typeof value === 'string' && candidate.test(value) && fs.existsSync(join(recipe, value.slice(5))))
          keep(value.slice(5))
    }
    release = { manifest: contentMetadata(manifest), resolved, files }
    for (const field of [...fields, 'peerDependenciesMeta', 'overrides'])
      if (manifest[field]) root[field] = { ...manifest[field] }
    for (const file of ['npm-shrinkwrap.json', 'package-lock.json']) {
      if (fs.existsSync(join(recipe, file))) {
        lock = readJson(recipe, file)
        break
      }
    }
    const candidates = new Set()
    for (const field of fields)
      for (const [name, spec] of Object.entries(root[field] ?? {})) {
        assertSpec(name, spec, true)
        if (candidate.test(spec)) candidates.add(spec)
      }
    if (lock) checkLock(lock, root, candidates)
    if (candidates.size) fs.mkdirSync(join(project, 'candidates'))
    for (const spec of candidates) {
      const path = spec.slice(5)
      fs.copyFileSync(checkedFile(recipe, path), join(project, path))
    }
  } else if (target.project.name !== base) {
    root.dependencies[target.project.name] = input.spec
  }

  let changed = input.additions?.some(item => item.name !== base) ?? false
  const hasPreviousLock = fs.existsSync('previous-lock.json')
  if (hasPreviousLock) {
    const previous = readJson(process.cwd(), 'previous-lock.json')
    const header = previous.packages['']
    if (previous.packages[baseLocation]?.resolved !== hostArchive) throw new Error('环境锁缺少内置基础包')
    if (previous.packages[baseLocation].version !== baseVersion) throw new Error('锁定的基础包与网页内置版本不符')
    delete previous.packages[baseLocation]
    delete header.dependencies[base]
    const local = new Set()
    checkLock(previous, header, local)
    for (const spec of local) checkedFile(project, spec.slice(5))
    lock = previous
  }
  for (const { name, spec } of input.additions ?? []) {
    if (name === base) continue
    assertSpec(name, spec, false)
    delete root.optionalDependencies?.[name]
    delete root.peerDependencies?.[name]
    root.dependencies[name] = spec
  }
  for (const field of fields) {
    const range = root[field]?.[base]
    if (range !== undefined && (!semver.validRange(range) || !semver.satisfies(baseVersion, range)))
      throw new Error('此项目要求的基础包为 ' + range + '，当前网页内置 ' + baseVersion)
    if (field !== 'dependencies' && range !== undefined) delete root[field][base]
  }
  // Stage only an identity for npm. The browser supplies the actual base catalog and runtime.
  fs.mkdirSync('host/package', { recursive: true })
  fs.writeFileSync('host/package/package.json', JSON.stringify({ name: base, version: baseVersion }))
  const archive = join(project, hostArchive.slice(5))
  await tar.c({ cwd: 'host', file: archive, gzip: true, portable: true, noMtime: true }, ['package'])
  root.dependencies[base] = hostArchive
  if (hasPreviousLock) {
    lock.packages[''].dependencies[base] = hostArchive
    changed = fields.some(field => !isDeepStrictEqual(root[field] ?? {}, lock.packages[''][field] ?? {}))
  }
  if (input.roomAcquisition && hasPreviousLock && changed) throw new Error('工坊配方与房间锁文件不匹配')
  if (lock) {
    if (lock.packages[baseLocation] && lock.packages[baseLocation].version !== baseVersion)
      throw new Error('锁定的基础包与网页内置版本不符')
    lock.packages[baseLocation] = {
      version: baseVersion,
      resolved: hostArchive,
      integrity: 'sha512-' + createHash('sha512').update(fs.readFileSync(archive)).digest('base64'),
    }
    if (!changed) for (const field of fields) if (root[field]) lock.packages[''][field] = root[field]
    fs.writeFileSync(join(project, 'package-lock.json'), JSON.stringify(lock))
  }
  fs.writeFileSync(join(project, 'package.json'), JSON.stringify(root))
  return {
    release,
    locked: !!lock && !changed,
    updateCandidates: changed && fs.existsSync(join(project, 'candidates')),
  }
}

function contentMetadata({
  name,
  version,
  engines,
  arcadia,
  arcadiaEnvironment,
  arcadiaSkins,
  arcadiaSkinDependencies,
}) {
  return { name, version, engines, arcadia, arcadiaEnvironment, arcadiaSkins, arcadiaSkinDependencies }
}

function install(locked, lockOnly = false) {
  const args = [
    npm,
    locked ? 'ci' : 'install',
    ...(lockOnly ? ['--package-lock-only'] : []),
    '--omit=dev',
    '--ignore-scripts',
    '--ignore-extension',
    '--no-bin-links',
    '--no-audit',
    '--no-fund',
    '--no-progress',
    '--color=false',
    '--workspaces=false',
    '--allow-git=all',
    '--allow-remote=all',
    '--allow-directory=none',
    // ci may place a verified recipe candidate at a nested node_modules location.
    locked ? '--allow-file=all' : '--allow-file=root',
    '--git=' + gitPath,
  ]
  execFileSync(process.execPath, args, { cwd: project, stdio: ['ignore', 'inherit', 'inherit'] })
}

async function inspect() {
  // Read manifests from disk even when the lock supplied by an author has a cached description of the tree.
  const tree = await new Arborist({
    path: project,
    ignoreScripts: true,
    ignoreExtension: true,
    forceActual: true,
  }).loadActual()
  const lock = readJson(project, 'package-lock.json').packages
  const rows = []
  let bytes = 0
  let fileCount = 0
  for (const node of tree.inventory.values()) {
    if (node.isRoot) {
      for (const edge of node.edgesOut.values()) {
        if (edge.dev || (!edge.to && edge.optional)) continue
        if (!edge.valid || !edge.to) throw new Error('环境 npm 依赖未满足：' + edge.name)
      }
      continue
    }
    const { location, path } = node
    const pin = lock[location]
    if (
      rows.length >= 300 ||
      node.extraneous ||
      node.isLink ||
      !locationPattern.test(location) ||
      fs.realpathSync(path) !== path ||
      !pin ||
      pin.link ||
      pin.version !== node.version
    )
      throw new Error('npm 安装树或锁文件无效：' + location)
    const manifest = readJson(path, 'package.json')
    for (const field of [...fields, 'peerDependenciesMeta']) {
      if (!isDeepStrictEqual(manifest[field] ?? {}, pin[field] ?? {}))
        throw new Error('包依赖与 npm 锁文件不一致：' + location)
    }
    const resolved = pin.resolved
    if (
      !namePattern.test(manifest.name) ||
      manifest.version !== pin.version ||
      (pin.name ?? node.name) !== manifest.name
    )
      throw new Error('发行包名称或版本不匹配：' + location)
    if (manifest.name === base || location === baseLocation) {
      if (
        manifest.name !== base ||
        location !== baseLocation ||
        resolved !== hostArchive ||
        manifest.version !== input.baseVersion
      )
        throw new Error('基础包来源或版本不匹配')
    } else if (!parseLockedGit(resolved) && !pinnedArchive(pin))
      throw new Error('npm 包缺少锁定来源或 SHA-512：' + location)
    const dependencies = {}
    for (const [name, edge] of node.edgesOut) {
      if (edge.dev) continue
      assertSpec(name, edge.rawSpec, false)
      if (!edge.to && edge.optional) continue
      if (!edge.to || !edge.valid) throw new Error('npm 依赖未满足：' + name)
      if (name === base && (edge.to.location !== baseLocation || !semver.satisfies(input.baseVersion, edge.rawSpec)))
        throw new Error('此项目要求的基础包为 ' + edge.rawSpec + '，当前网页内置 ' + input.baseVersion)
      dependencies[name] = edge.to.location
    }
    const files = []
    function walk(dir) {
      for (const item of fs.readdirSync(join(path, dir), { withFileTypes: true })) {
        if (item.name === 'node_modules') continue
        if (++fileCount > 50_000) throw new Error('工坊安装文件过多')
        const file = join(dir, item.name)
        if (item.isDirectory()) {
          walk(file)
          continue
        }
        if (!item.isFile() || files.length >= 8192) throw new Error('工坊包文件类型或数量无效：' + file)
        bytes += fs.statSync(join(path, file)).size
        if (bytes > maxBytes) throw new Error('工坊安装内容过大')
        if (manifest.arcadia) files.push(file)
      }
    }
    walk('')
    rows.push({
      location,
      manifest: contentMetadata(manifest),
      resolved,
      integrity: pin.integrity,
      dependencies,
      files,
    })
  }
  return rows.sort((a, b) => (a.location < b.location ? -1 : 1))
}

try {
  const { release, locked, updateCandidates } = await prepare()
  if (updateCandidates) {
    // Resolve changes under the root-only file policy. Only a verified lock may unpack nested recipe archives.
    install(false, true)
    const lock = readJson(project, 'package-lock.json')
    const candidates = new Set()
    checkLock(lock, readJson(project, 'package.json'), candidates, {
      version: input.baseVersion,
      integrity:
        'sha512-' +
        createHash('sha512')
          .update(fs.readFileSync(checkedFile(project, hostArchive.slice(5))))
          .digest('base64'),
    })
    for (const spec of candidates) checkedFile(project, spec.slice(5))
  }
  install(locked || updateCandidates)
  const result = JSON.stringify({ release, packages: await inspect() })
  if (Buffer.byteLength(result) > 16 * 1024 * 1024) throw new Error('工坊包元数据过大')
  fs.writeFileSync('result.json', result)
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
