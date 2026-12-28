import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'

export const licenseName = /^(?:(?:mit-)?licen[cs]es?|copying)(?:[._-]|$)/i

/** Locate the actual dependency, including scoped packages nested in pnpm's store. */
function packageDirectory(id: string) {
  if (id.startsWith('\0')) return
  return /^(.+\/node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(id.replaceAll('\\', '/'))?.[1]
}

async function packageNotices(directory: string, key: string) {
  const files: Record<string, string> = {}
  const entries = await readdir(directory, { withFileTypes: true })
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (!licenseName.test(entry.name) && !/^(?:notice|copyright)(?:[._-]|$)/i.test(entry.name)) continue
    if (entry.isSymbolicLink()) throw new Error(`Linked license file: ${key}/${entry.name}`)
    if (entry.isFile()) files[entry.name] = await readFile(join(directory, entry.name), 'utf8')
  }
  if (key === 'jsondiffpatch@0.7.7' && !Object.keys(files).some(file => licenseName.test(file))) {
    // The npm archive omits the upstream MIT-LICENSE.txt. See release-license-reference/README.md.
    files['MIT-LICENSE.txt'] = await readFile(
      new URL('./release-license-reference/jsondiffpatch-0.7.7.txt', import.meta.url),
      'utf8',
    )
  }
  // Some packages (including GSAP) publish an attribution and a link only.
  // Preserve their own wording, without counting it as a standalone license file.
  if (!Object.keys(files).some(file => licenseName.test(file))) {
    const readme = entries.find(entry => entry.isFile() && /^readme\.md$/i.test(entry.name))
    if (readme) {
      const text = await readFile(join(directory, readme.name), 'utf8')
      const section = text.split(/(?=^#{1,6} )/m).find(part => /^#{1,6} +licen[cs]e\s*$/im.test(part))
      if (section) files[readme.name + '#license'] = section
    }
  }
  return files
}

/** Group only rendered modules by package, retaining which outputs shipped each dependency. */
export async function bundledLicenses(outputs: Map<string, Iterable<string>>) {
  const directories = new Map<string, Set<string>>()
  for (const [output, ids] of outputs) {
    for (const id of ids) {
      const directory = packageDirectory(id)
      if (!directory) continue
      const files = directories.get(directory) ?? new Set<string>()
      files.add(output)
      directories.set(directory, files)
    }
  }
  const packages = new Map<
    string,
    {
      name: string
      version: string
      license: string | null
      notices: Record<string, string>
      outputs: string[]
    }
  >()
  for (const [directory, files] of directories) {
    const { name, version, license } = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8'))
    if (!name || !version) throw new Error(`Missing bundled package identity: ${directory}`)
    const key = `${name}@${version}`
    const prior = packages.get(key)
    if (prior) {
      prior.outputs = [...new Set([...prior.outputs, ...files])].sort()
      continue
    }
    const notices = await packageNotices(directory, key)
    packages.set(key, { name, version, license: license ?? null, notices, outputs: [...files].sort() })
  }
  return [...packages].sort(([a], [b]) => a.localeCompare(b))
}
