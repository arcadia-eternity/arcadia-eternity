import { resolve } from 'node:path'
import { parseArgs } from 'node:util'

export const registryUsage = [
  'arcadia-content registry check [<directory>] [--project <id>]...',
  'arcadia-content registry build [<directory>] --out <directory>',
].join('\n')

export async function registryCli(args: string[]) {
  const [operation, ...rest] = args
  const { values, positionals } = parseArgs({
    args: rest,
    allowPositionals: true,
    options: { out: { type: 'string' }, project: { type: 'string', multiple: true } },
  })
  if (positionals.length > 1) throw new Error(registryUsage)
  const { buildRegistrySite, checkRegistrySource, defaultVersionLister, loadRegistrySource, npmReleaseReader } =
    await import('./workshop-registry.ts')
  const source = await loadRegistrySource(resolve(positionals[0] ?? '.'))
  if (operation === 'check') {
    const results = await checkRegistrySource(source, {
      versions: defaultVersionLister(),
      read: npmReleaseReader(),
      projects: values.project,
    })
    for (const result of results) {
      console.log(`${result.project}: ${result.verified.length ? result.verified.join(', ') : 'no verified release'}`)
      for (const item of result.diagnostics) console.log(`  ${item.version} ${item.code} ${item.message}`)
    }
    if (results.some(result => !result.verified.length)) process.exitCode = 1
    return
  }
  if (operation === 'build' && values.out) {
    const index = await buildRegistrySite(source, resolve(values.out))
    console.log(`Wrote ${index.projects.length} projects and ${index.revocations.length} revocations`)
    return
  }
  throw new Error(registryUsage)
}
