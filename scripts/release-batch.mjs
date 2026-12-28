// Finish the client and official content PR independently of the SDK release.
import { baseName, baseVersion, officialContentDirectories } from './stage-released-base.mjs'
import assert from 'node:assert/strict'

// Publish dependencies before their consumers. Protocol is also a public entry point.
export const sdkPackages = ['const', 'schema', 'protocol', 'interface', 'battle', 'pack-loader', 'content-dev']

const manifest = '.release-please-manifest.json'
const channel = 'releases/stable.json'
const bundle = 'packs/bundled-releases.json'
const [base, ...recipes] = officialContentDirectories()
const format = obj => JSON.stringify(obj, null, 2) + '\n'

export function updateBaseLinks(lock, version) {
  for (const path of recipes) {
    const start = lock.indexOf('\n  ' + path + ':\n')
    assert.ok(start >= 0, 'Missing importer ' + path)
    const end = lock.indexOf('\n\n', start)
    assert.ok(end > start)
    const importer = lock.slice(start, end)
    const link =
      /('@arcadia-eternity\/data-pack-base':\n +specifier: workspace:)\d+\.\d+\.\d+(?=\n +version: link:\.\.\/base\n?)/
    assert.match(importer, link)
    lock = lock.slice(0, start) + importer.replace(link, (_, prefix) => prefix + version) + lock.slice(end)
  }
  return lock
}

export function planBatch(before, read, body, date) {
  const json = path => JSON.parse(read(path))
  const prior = JSON.parse(before(manifest))
  const versions = json(manifest)
  const changes = new Map()
  const set = (path, value) => {
    const text = typeof value === 'string' ? value : format(value)
    if (read(path) !== text) changes.set(path, text)
  }
  const changed = key => prior[key] !== versions[key]
  const selected = versions[base]
  const published = JSON.parse(before(channel))
  const stable = structuredClone(published.stable)
  const bundled = JSON.parse(before(bundle))
  const added = []
  if (changed(base)) {
    assert.match(selected, /^\d+\.\d+\.\d+$/)
    const pkg = json(base + '/package.json')
    assert.equal(pkg.version, selected)
    stable.engine = pkg.engines.arcadia
    stable.base.version = selected
    bundled[base] = 'data-pack-base-v' + selected
    set('pnpm-lock.yaml', updateBaseLinks(read('pnpm-lock.yaml'), selected))
  }
  for (const path of recipes) {
    if (!changed(base) && !changed(path)) continue
    const file = path + '/package.json'
    const pkg = json(file)
    const component = path.slice('packs/'.length)
    assert.equal(pkg.name, '@arcadia-eternity/' + component)
    assert.equal(pkg.version, versions[path])
    if (changed(base)) {
      assert.ok([prior[base], selected].includes(baseVersion(pkg)), 'Unexpected base selection in ' + path)
      pkg.dependencies[baseName] = 'workspace:' + selected
      if (!changed(path)) {
        const [major, minor, patch] = prior[path].split('.').map(Number)
        versions[path] = pkg.version = [major, minor, patch + 1].join('.')
      }
      set(file, pkg)
    }
    assert.equal(baseVersion(pkg), stable.base.version)
    stable.environments[pkg.arcadiaEnvironment.id].version = pkg.version
    if (bundled[base] === 'data-pack-base-v' + selected) bundled[path] = component + '-v' + pkg.version
    const summary = '<summary>' + component + ': ' + pkg.version + '</summary>'
    if (body.includes(summary)) continue
    const link =
      'https://github.com/arcadia-eternity/arcadia-eternity/compare/' +
      component +
      '-v' +
      prior[path] +
      '...' +
      component +
      '-v' +
      pkg.version
    const log = path + '/CHANGELOG.md'
    let history = read(log)
    const heading = '## [' + pkg.version + ']'
    if (!history.includes(heading)) {
      assert.ok(changed(base) && history.startsWith('# Changelog\n'), 'Missing release notes for ' + path)
      const section = heading + '(' + link + ') (' + date + ')\n\n* 更新基础包至 ' + selected
      history = '# Changelog\n\n' + section + '\n\n' + history.slice('# Changelog'.length).trimStart()
      set(log, history)
    }
    const notes = history.slice(history.indexOf(heading)).split('\n## ')[0].trim()
    added.push('<details>' + summary + '\n\n' + notes + '\n</details>')
  }
  if (added.length) {
    const marker = body.lastIndexOf('\n---')
    assert.ok(marker > 0 && body.includes('<details>'), 'Unexpected Release Please body')
    body = body.slice(0, marker) + '\n' + added.join('\n\n') + '\n' + body.slice(marker)
  }
  if (recipes.some(changed)) {
    stable.revision++
    set(channel, { schemaVersion: 2, stable })
    set(bundle, bundled)
    set(manifest, versions)
  }
  return { changes, body, versions }
}
