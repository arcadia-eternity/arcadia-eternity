#!/usr/bin/env node
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { readContentSources, assembleContent } from './lib/content.ts'
import { buildPresentation } from './lib/presentation.ts'

const args = process.argv.slice(2)
if (args.length && (args.length !== 1 || args[0] !== '--check')) throw new Error('Usage: build-content.ts [--check]')
const root = resolve('.')
const sources = await readContentSources(root)
const content = assembleContent(sources)
const manifest = await readFile(join(root, 'package.json'), 'utf8').then(JSON.parse, (error: NodeJS.ErrnoException) => {
  if (error.code !== 'ENOENT') throw error
  return {}
})
const skins =
  manifest.arcadiaSkins === undefined
    ? undefined
    : await (await import('./skin-project.ts')).compileSkinProject(root, manifest, sources)
const presentation = await buildPresentation(root, sources, { skinResources: skins?.resources })
if (!args.includes('--check')) {
  const directory = join(root, 'dist')
  await mkdir(directory, { recursive: true })
  const temporary = join(directory, `content.${process.pid}.tmp`)
  try {
    await writeFile(temporary, JSON.stringify(content, null, 2) + '\n', { flag: 'wx' })
    await writeFile(join(directory, 'presentation.json.tmp'), JSON.stringify(presentation, null, 2) + '\n')
    await rename(join(directory, 'presentation.json.tmp'), join(directory, 'presentation.json'))
    await rename(temporary, join(directory, 'content.json'))
  } finally {
    await rm(temporary, { force: true })
  }
}
console.log(
  `${args.includes('--check') ? 'Checked' : 'Built'} ${sources.length} data files: ${Object.entries(content.data)
    .map(([kind, records]) => `${kind}=${records.length}`)
    .join(', ')}`,
)
