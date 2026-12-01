import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

test(
  'macOS signing discovers physical binaries once within a low file descriptor limit',
  {
    skip: process.platform === 'win32',
  },
  async t => {
    const root = await mkdtemp(join(tmpdir(), 'arcadia-mac-sign-'))
    t.after(() => rm(root, { recursive: true, force: true }))
    const framework = join(root, 'Runtime.framework')
    await mkdir(framework)
    const binary = join(framework, 'runtime.node')
    await writeFile(binary, Buffer.alloc(512))
    for (let i = 0; i < 128; i++) await writeFile(join(framework, i + '.js'), 'export default 1\n')
    await symlink('Runtime.framework', join(root, 'linked-runtime'))

    const web = createRequire(new URL('../packages/web-ui/package.json', import.meta.url))
    const builder = createRequire(web.resolve('electron-builder/package.json'))
    const packager = createRequire(builder.resolve('app-builder-lib/package.json'))
    const walk = packager.resolve('@electron/osx-sign/dist/cjs/util')
    // Set both limits in the child shell. Node raises a soft-only limit on startup.
    const output = execFileSync(
      'bash',
      [
        '-c',
        'ulimit -n 64 && exec "$@"',
        'sign-test',
        process.execPath,
        '-e',
        'require(process.argv[1]).walkAsync(process.argv[2]).then(paths => console.log(JSON.stringify(paths)))',
        walk,
        root,
      ],
      { encoding: 'utf8' },
    )
    assert.deepEqual(JSON.parse(output), [binary, framework])
  },
)
