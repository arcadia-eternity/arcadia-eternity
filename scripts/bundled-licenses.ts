import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'

export const licenseName = /^(?:(?:mit-)?licen[cs]es?|copying)(?:[._-]|$)/i

// These npm archives omit an MIT file present at the respective npm gitHead.
const upstreamLicenses: Record<string, { file: string; copy: string; source: string }> = {
  'jsondiffpatch@0.7.7': {
    file: 'MIT-LICENSE.txt',
    copy: 'jsondiffpatch-0.7.7.txt',
    source: 'https://github.com/benjamine/jsondiffpatch/blob/ce76b39942891bbbeb60bf6a2ab3b7cbdb758923/MIT-LICENSE.txt',
  },
  '@pixi/colord@2.9.6': {
    file: 'LICENSE.md',
    copy: 'pixi-colord-2.9.6.txt',
    source: 'https://github.com/pixijs/colord/blob/5344fbf77b736f81cd33c21050021bc09bc9dd1d/LICENSE.md',
  },
}

const copyrightHeaders: Record<string, string> = {
  'gsap@3.15.1': 'gsap-core.js',
  'ua-parser-js@2.0.10': 'src/main/ua-parser.mjs',
}

/** Locate the actual dependency, including scoped packages nested in pnpm's store. */
function packageDirectory(id: string) {
  if (id.startsWith('\0')) return
  return /^(.+\/node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(id.replaceAll('\\', '/'))?.[1]
}

async function packageNotices(directory: string, key: string, license: unknown) {
  const files: Record<string, string> = {}
  const entries = await readdir(directory, { withFileTypes: true })
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (!licenseName.test(entry.name) && !/^(?:notice|copyright)(?:[._-]|$)/i.test(entry.name)) continue
    if (entry.isSymbolicLink()) throw new Error(`Linked license file: ${key}/${entry.name}`)
    if (entry.isFile()) files[entry.name] = await readFile(join(directory, entry.name), 'utf8')
  }
  // Minification may remove the author's attribution, even when the license text survives.
  const source = copyrightHeaders[key]
  if (source) {
    const text = await readFile(join(directory, source), 'utf8')
    const header = text.match(/^\/\*(?:!| UAParser\.js )[\s\S]*?\*\//m)?.[0]
    if (!header?.includes('Copyright')) throw new Error(`Missing copyright header: ${key}/${source}`)
    files[source + '#copyright'] = header
  }
  if (!Object.keys(files).some(file => licenseName.test(file))) {
    const upstream = upstreamLicenses[key]
    if (upstream && license === 'MIT') {
      files[upstream.file] = await readFile(
        new URL('./release-license-reference/' + upstream.copy, import.meta.url),
        'utf8',
      )
      return { notices: files, licenseSource: upstream.source }
    }
    // Preserve a README attribution or link without counting it as a standalone license file.
    const readme = entries.find(entry => entry.isFile() && /^readme\.md$/i.test(entry.name))
    if (readme) {
      const text = await readFile(join(directory, readme.name), 'utf8')
      const section = text.split(/(?=^#{1,6} )/m).find(part => /^#{1,6} +licen[cs]e\s*$/im.test(part))
      if (section) files[readme.name + '#license'] = section
    }
  }
  return { notices: files }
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
      licenseSource?: string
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
    const notices = await packageNotices(directory, key, license)
    packages.set(key, { name, version, license: license ?? null, ...notices, outputs: [...files].sort() })
  }
  return [...packages].sort(([a], [b]) => a.localeCompare(b))
}
