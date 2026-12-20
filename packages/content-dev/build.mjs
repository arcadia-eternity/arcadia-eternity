import ts from 'typescript'
import { generateSdkReference } from './generate-sdk-reference.mjs'
import { execFileSync } from 'node:child_process'
import { cp, mkdir, readFile, readdir, rename, rm, chmod, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const output = new URL('./dist/', import.meta.url)

async function rewriteDeclarationImports(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = new URL(`${entry.name}${entry.isDirectory() ? '/' : ''}`, directory)
    if (entry.isDirectory()) {
      await rewriteDeclarationImports(path)
      continue
    }
    if (!entry.name.endsWith('.d.ts')) continue
    const source = await readFile(path, 'utf8')
    const rewritten = source.replace(
      /(\b(?:from|import)\s*\(?\s*)(['"])(\.{1,2}\/[^'"]+)\.ts\2/g,
      (_match, prefix, quote, specifier) => `${prefix}${quote}${specifier}.js${quote}`,
    )
    if (rewritten !== source) await writeFile(path, rewritten)
  }
}

await rm(output, { recursive: true, force: true })
await mkdir(output)
execFileSync(process.execPath, [require.resolve('typescript/bin/tsc'), '-p', 'tsconfig.json'], {
  cwd: import.meta.dirname,
  stdio: 'inherit',
})
await rewriteDeclarationImports(output)
await writeFile(new URL('sdk-reference.json', output), JSON.stringify(generateSdkReference(ts, import.meta.filename)))

await cp(new URL('./template/', import.meta.url), new URL('./dist/template/', import.meta.url), { recursive: true })
await cp(
  new URL('./environment-template/', import.meta.url),
  new URL('./dist/environment-template/', import.meta.url),
  {
    recursive: true,
  },
)
for (const script of ['release-payload.mjs', 'release-test-npm.mjs'])
  await cp(new URL(script, import.meta.url), new URL('template/.github/scripts/' + script, output))
// npm excludes .gitignore files from published packages. Restore its name when scaffolding.
await rename(new URL('template/.gitignore', output), new URL('template/gitignore-template', output))
const templateManifest = new URL('template/package.json', output)
const manifest = JSON.parse(await readFile(templateManifest, 'utf8'))
manifest.engines.arcadia = '^' + require('@arcadia-eternity/pack-loader/package.json').arcadiaEngineVersion
await writeFile(templateManifest, JSON.stringify(manifest, null, 2) + '\n')
await cp(
  new URL('../../docs/guides/ugc-authoring-agent/', import.meta.url),
  new URL('./dist/template/skills/arcadia-content-authoring/', import.meta.url),
  { recursive: true },
)
await chmod(new URL('./dist/cli.js', import.meta.url), 0o755)
await cp(
  new URL('../../docs/guides/seer2-recreate-pet/', import.meta.url),
  new URL('./dist/template/skills/seer2-recreate-pet/', import.meta.url),
  { recursive: true },
)
await chmod(new URL('./dist/mcp.js', import.meta.url), 0o755)
