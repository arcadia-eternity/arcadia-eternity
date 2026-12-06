// Run from the repository root. Only the resulting skin declarations ship to players.
import { readFile, writeFile } from 'node:fs/promises'
import { format, resolveConfig } from 'prettier'
import YAML from 'yaml'
import { readContentSources } from '../packages/content-dev/src/lib/content.ts'
import { compileSkinProject } from '../packages/content-dev/src/skin-project.ts'
import { SkinPackageSchema } from '@arcadia-eternity/schema'

const root = 'packs/base'
const yaml = async file => YAML.parse(await readFile(root + '/' + file, 'utf8'))
const sources = await readContentSources(root)
const rows = kind => sources.filter(source => source.kind === kind).flatMap(source => source.records)
const species = new Map(rows('species').map(row => [row.id, row.num]))
const byNumber = new Set(species.values())
if (species.size !== byNumber.size) throw Error('Ambiguous official species numbers')
const names = await yaml('locales/zh-CN/species.yaml')
const models = new Map(
  rows('presentations')
    .filter(row => row.target.kind === 'species')
    .map(row => [row.target.id, row]),
)
const { exclude, overrides } = await yaml('skin-evolution.yaml')
const parents = new Map()
for (const { from, to, kind } of (await yaml('content-groups.yaml')).relations) {
  if (kind !== 'evolution') continue
  if (!species.has(from) || !species.has(to) || parents.has(to)) throw Error('Check evolution ' + from + ' → ' + to)
  parents.set(to, from)
}

const audio = new Map(
  rows('resources')
    .filter(row => row.kind === 'audio')
    .map(row => [row.id, row.sha256]),
)
const sharedCries = new Map()
function sharedCry(id) {
  const digest = audio.get(id)
  if (!digest) return id
  if (!sharedCries.has(digest)) sharedCries.set(digest, id)
  return sharedCries.get(digest)
}

const skins = []
const inventory = []
// Follow the reviewed, directed edges only. Branch reversals and transformations are separate relations.
for (const [target, num] of [...species].sort((a, b) => a[1] - b[1])) {
  const seen = new Set([target])
  for (let from = parents.get(target); from; from = parents.get(from)) {
    if (seen.has(from)) throw Error('Evolution cycle at ' + from)
    seen.add(from)
    const source = species.get(from)
    if (exclude.some(([to, previous]) => to === num && previous === source)) continue
    const { icon, portrait, battle, cry } = models.get(from) ?? {}
    const id = 'seer2-' + num + '-' + source
    const name = names[from].name
    const skin = { id, species: target, name, icon, portrait, battle, cry: sharedCry(cry), ...overrides[id] }
    if (!skin.icon || !skin.portrait || !skin.battle?.source) throw Error('Incomplete appearance ' + id)
    skins.push(skin)
    inventory.push({ category: '低阶形态', target, source, name, id })
  }
}
for (const key of Object.keys(overrides))
  if (!skins.some(skin => skin.id === key)) throw Error('Unknown override ' + key)
SkinPackageSchema.parse({ skins })
const output =
  '# 由 scripts/generate-base-skins.mjs 根据 content-groups.yaml 生成。\n' +
  YAML.stringify(skins, { aliasDuplicateObjects: false, lineWidth: 0 })
for (const [file, category] of [
  ['later', '后期形态'],
  ['special', '原作特殊外观'],
  ['seer1', '赛尔号1外观'],
]) {
  for (const { species: target, battle, name, id, forms = {} } of await yaml('data/skins/' + file + '.yaml')) {
    for (const form of [target, ...Object.keys(forms)]) {
      if (!species.has(form)) throw Error('Unknown official skin target ' + form)
    }
    const ids = [battle, ...Object.values(forms).map(form => form.battle)]
      .filter(Boolean)
      .map(model => model.source.split(':').at(-1))
    if (
      !ids.length ||
      ids.some(value => !/^\d+$/.test(value)) ||
      id !== [file === 'seer1' ? 'seer1' : 'seer2', species.get(target), ids[0]].join('-')
    )
      throw Error('Check original model and target IDs for ' + id)
    const source = ids.join(' → ')
    inventory.push({ category, target, source, name, id })
  }
}
const groups = Map.groupBy(inventory, row => row.category)
const list = [
  '# 官方皮肤清单',
  '',
  '由 `node scripts/generate-base-skins.mjs` 生成。来源、排除项和复核方法见 [资源核对记录](skin-sources.md)。',
  '',
  '共 ' +
    inventory.length +
    ' 款，覆盖 ' +
    new Set(inventory.map(row => row.target)).size +
    ' 个参战形态。队伍中的完整 ID 为 `@arcadia-eternity/data-pack-base#` 加下表皮肤 ID。',
  '',
]
for (const [category, entries] of groups) {
  list.push(
    '## ' + category + '（' + entries.length + '）',
    '',
    '| 参战精灵 | 原作美术 ID | 外观 | 皮肤 ID |',
    '| --- | ---: | --- | --- |',
  )
  for (const { target, source, name, id } of entries)
    list.push('| ' + species.get(target) + ' ' + names[target].name + ' | ' + source + ' | ' + name + ' | ' + id + ' |')
  list.push('')
}
for (const [file, source] of [
  ['data/skins/evolution.yaml', output],
  ['SKINS.md', list.join('\n')],
]) {
  const path = root + '/' + file
  const text = await format(source, { ...(await resolveConfig(path)), filepath: path })
  if (process.argv.includes('--check')) {
    if ((await readFile(path, 'utf8')) !== text) throw Error('Regenerate ' + path)
  } else await writeFile(path, text)
}
const pack = await compileSkinProject(root, JSON.parse(await readFile(root + '/package.json', 'utf8')))
const appearances = new Set()
for (const skin of pack.skins) {
  const forms = Object.entries(skin.forms ?? {}).sort(([a], [b]) => a.localeCompare(b))
  const key = JSON.stringify([
    skin.species,
    skin.battle?.source,
    forms.map(([target, form]) => [target, form.battle?.source ?? (form.inherit ? skin.battle?.source : undefined)]),
  ])
  if (appearances.has(key)) throw Error('Duplicate battle model for ' + skin.id)
  appearances.add(key)
}
const digests = new Map()
for (const resource of pack.resources) {
  if (!resource.sha256) throw Error('Missing resource hash: ' + resource.id)
  if (digests.has(resource.sha256)) throw Error('Shared media: ' + resource.id + ' and ' + digests.get(resource.sha256))
  digests.set(resource.sha256, resource.id)
}
console.log(list[4])
