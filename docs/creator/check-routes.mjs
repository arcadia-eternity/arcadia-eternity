import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

// The JSON catalog is consumed offline by assistants. VitePress checks page links,
// but a missing HTML fragment otherwise silently opens the top of the right page.
const dist = new URL('./.vitepress/dist/', import.meta.url)
const { symbols } = JSON.parse(await readFile(new URL('sdk-index.json', dist), 'utf8'))
const anchors = new Map()
async function check(path) {
  const [page, fragment] = path.slice(1).split('#')
  if (!anchors.has(page)) {
    const html = await readFile(new URL(page + '.html', dist), 'utf8')
    anchors.set(page, new Set(Array.from(html.matchAll(/\sid="([^"]+)"/g), match => match[1])))
  }
  if (fragment) assert.ok(anchors.get(page).has(fragment), 'Missing SDK anchor ' + path)
}
for (const item of symbols) {
  await check(item.path)
  if (item.owner && item.group !== 'triggers')
    await check('/sdk/' + item.group + '/' + item.owner + '#member-' + item.symbol.slice(item.owner.length + 1))
}
console.log('Verified SDK routes and member bookmarks for ' + symbols.length + ' symbols.')

for (const [page, terms] of Object.entries({
  'start/assistant': ['author_reference', 'workshop', 'tool-workflows'],
  'api/cli': ['--offline', 'workshop submit', '--no-open'],
  'api/author-reference': ['project-sources', 'tool-workflows', 'arcadia://authoring/'],
  'api/environment': ['items[].packages', 'expectedVersion', 'document'],
  'publish/release': [
    'source_commit',
    'expected_integrity',
    'publish_github_release',
    'publish_npm',
    'projects/packages/',
    'projects/environments/',
  ],
})) {
  for (const [file, content] of await Promise.all(
    [`${page}.html`, `reference/${page}.md`].map(async file => [file, await readFile(new URL(file, dist), 'utf8')]),
  )) {
    for (const term of terms) assert.ok(content.includes(term), `Missing ${term} in ${file}`)
  }
}
console.log('Verified author workflow routes and their Markdown exports.')
