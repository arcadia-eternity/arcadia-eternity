import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { unzipSync } from 'fflate'

const script = fileURLToPath(new URL('./package-toy.mjs', import.meta.url))
const digest = bytes => createHash('sha256').update(bytes).digest('hex')

for (const offline of [false, true]) {
  const target = offline ? 'toy-offline' : 'toy'
  test(`${target} ZIP preserves input bytes and has a stable digest across clocks and time zones`, t => {
    const cwd = mkdtempSync(join(tmpdir(), 'arcadia-toy-zip-'))
    t.after(() => rmSync(cwd, { recursive: true, force: true }))
    const base = Buffer.from('base')
    const files = {
      'index.html': '<html>Example</html>',
      ...(offline && { ['media/' + digest(base) + '.bin']: base }),
      'official-content/release.json': JSON.stringify({ sha256: digest(base) }),
      ['official-content/' + digest(base) + '.bin']: base,
      'official-content/media.json': '{}',
      'expedition/environment.json': '{}',
      'expedition/assets.json': '{}',
      [offline ? 'media/index.json' : 'ruffle/ruffle.js']: '{}',
    }
    function pack(now, timezone) {
      for (const [name, data] of Object.entries(files)) {
        const path = join(cwd, 'dist-' + target, name === 'index.html' ? 'toy.html' : name)
        mkdirSync(dirname(path), { recursive: true })
        writeFileSync(path, data)
      }
      const args = ['--import', 'data:text/javascript,Date.now=()=>' + now, script]
      if (offline) args.push('--offline')
      execFileSync(process.execPath, args, { cwd, stdio: 'pipe', env: { ...process.env, TZ: timezone } })
      const bytes = readFileSync(join(cwd, 'expedition-' + target + '.zip'))
      const unpacked = unzipSync(bytes)
      assert.deepEqual(Object.keys(unpacked), Object.keys(files).sort())
      for (const [name, data] of Object.entries(files)) assert.deepEqual(Buffer.from(unpacked[name]), Buffer.from(data))
      return digest(bytes)
    }
    const now = Date.UTC(2026, 0, 1)
    const first = pack(now, 'UTC')
    assert.equal(pack(now + 60000, 'UTC'), first)
    assert.equal(pack(now, 'America/Los_Angeles'), first)
    files['index.html'] = '<html>Edited</html>'
    assert.notEqual(pack(now, 'UTC'), first)
    if (offline) {
      const path = 'media/' + digest(base)
      for (const name of [path + '.zip', path, 'media/build-state.json', 'media/movie.swf']) {
        files[name] = base
        assert.throws(() => pack(now, 'UTC'), /Unsupported Toy/)
        rmSync(join(cwd, 'dist-' + target, name))
        delete files[name]
      }
      files[path + '.bin'] = Buffer.from('corrupt')
      assert.throws(() => pack(now, 'UTC'), /Invalid content-addressed Toy asset/)
    }
  })
}
