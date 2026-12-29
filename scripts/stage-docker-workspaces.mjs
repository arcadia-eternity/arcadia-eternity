import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { cp, glob, mkdir, readFile } from 'node:fs/promises'
import { join, matchesGlob, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

// Preserve pnpm's relative links into /app/node_modules. The builder contains
// dev-only links, so take only published files and compiled code from it.
export async function stageDockerWorkspaces(build, installed, target, workspaces) {
  await mkdir(target)
  const copy = file => cp(join(build, file), join(target, file), { recursive: true })
  await copy('package.json')
  await copy('LICENSE')
  for (const { path } of workspaces) {
    const directory = relative(installed, path)
    if (!directory) continue
    if (!/^(packages|packs)\/[^/]+$/.test(directory)) throw new Error('Unexpected production workspace: ' + directory)
    const source = join(build, directory)
    const { files = [] } = JSON.parse(await readFile(join(source, 'package.json'), 'utf8'))
    const excluded = files.filter(file => file.startsWith('!')).map(file => file.slice(1))
    const entries = new Set(['package.json', 'dist'])
    for (const pattern of files) {
      if (pattern.startsWith('!')) continue
      // A whole-tree glob (e.g. optional local media) may have no matches.
      if (pattern.endsWith('/**/*')) {
        const directory = pattern.slice(0, -'/**/*'.length)
        if (existsSync(join(source, directory))) entries.add(directory)
      } else entries.add(pattern)
    }
    for (const file of entries) {
      await cp(join(source, file), join(target, directory, file), {
        recursive: true,
        filter: path => !excluded.some(pattern => matchesGlob(relative(source, path), pattern)),
      })
    }
    const links = join(directory, 'node_modules')
    if (existsSync(join(installed, links)))
      await cp(join(installed, links), join(target, links), { recursive: true, verbatimSymlinks: true })
  }
  // server-base-pack resolves these recipes next to the bundled base at runtime.
  for await (const file of glob('packs/environment-*/{package.json,LICENSE}', { cwd: build })) await copy(file)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const installed = process.cwd()
  const build = resolve(import.meta.dirname, '..')
  const { name } = JSON.parse(await readFile(join(installed, 'package.json'), 'utf8'))
  const packages = execFileSync('pnpm', ['--filter-prod', name + '...', 'list', '--depth=-1', '--json'])
  await stageDockerWorkspaces(build, installed, resolve(process.argv[2]), JSON.parse(packages))
}
