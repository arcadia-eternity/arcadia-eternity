import { sha256Hex } from '../packages/const/src/sha256.ts'
import { rolldown } from 'rolldown'
import { bundledLicenses, licenseName } from './bundled-licenses.ts'
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

// Ship original notices for every dependency included in the bundled runtime.
export async function bundledNotices(moduleIds) {
  const packages = await bundledLicenses(new Map([['environment-runtime.mjs', moduleIds]]))
  const notices = ['# Bundled third-party notices\n']
  for (const [name, { notices: files }] of packages) {
    if (name === 'jsondiffpatch@0.7.7' && files['MIT-LICENSE.txt']) {
      notices.push(`## ${name}\n\n${files['MIT-LICENSE.txt']}`)
      continue
    }
    if (!Object.keys(files).some(file => licenseName.test(file)))
      throw new Error(`Missing bundled dependency license: ${name}`)
    notices.push(`## ${name}\n`)
    for (const [file, text] of Object.entries(files)) notices.push(`### ${file}\n\n${text}`)
  }
  return notices.join('\n\n') + '\n'
}

export function identifyEnvironmentArtifact(code) {
  const digest = domain => sha256Hex(`${domain}\0`, code)
  // One bundled runtime currently contains core, schemas, capabilities and restoration code.
  // Both identities cover all of it, conservatively invalidating either boundary on any change.
  return { formatVersion: 1, coreBuildId: digest('arcadia-core/1'), registryBuildId: digest('arcadia-registry/1') }
}
export async function buildEnvironmentArtifact() {
  const root = fileURLToPath(new URL('../', import.meta.url))
  const dir = resolve(root, 'packages/battle/dist')
  const bundle = await rolldown({ cwd: root, input: resolve(root, 'packages/battle/engine.ts'), platform: 'browser' })
  try {
    const { output } = await bundle.generate({ format: 'esm', codeSplitting: false, minify: false })
    if (output.length !== 1 || output[0].type !== 'chunk')
      throw new Error('Environment must be one executable artifact')
    const code = output[0].code
    const identity = identifyEnvironmentArtifact(code)
    await mkdir(dir, { recursive: true })
    await writeFile(resolve(dir, 'THIRD_PARTY_NOTICES.md'), await bundledNotices(Object.keys(output[0].modules)))
    await writeFile(resolve(dir, 'environment-runtime.mjs'), code)
    await writeFile(resolve(dir, 'environment-build.json'), JSON.stringify(identity, null, 2) + '\n')
    await writeFile(
      resolve(dir, 'native-build.mjs'),
      `export const nativeBuildIdentity = Object.freeze(${JSON.stringify(identity)});\n`,
    )
    await writeFile(
      resolve(dir, 'native-build.d.ts'),
      'export declare const nativeBuildIdentity: Readonly<{ formatVersion: 1; coreBuildId: string; registryBuildId: string }>;\n',
    )
    return identity
  } finally {
    await bundle.close()
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify(await buildEnvironmentArtifact()))
