import { readFileSync } from 'node:fs'
import { defineConfig } from 'rolldown'
import library, { isExternalDependency } from '../../scripts/lib/rolldown.mjs'
import { buildEnvironmentArtifact } from '../../scripts/build-battle-environment.mjs'

const arenaDependency = 'quickjs-emscripten-sync'
const arenaLicense = readFileSync(new URL(`./node_modules/${arenaDependency}/LICENSE`, import.meta.url), 'utf8').trim()

export default defineConfig({
  input: {
    index: 'index.ts',
    pack: 'pack.ts',
    systems: 'systems.ts',
    engine: 'engine.ts',
    authoring: 'authoring.ts',
    'effect-loading': 'effect-loading.ts',
    host: 'host.ts',
    sandbox: 'sandbox.ts',
    'sandbox-effects': 'sandbox-effects.ts',
    'sandbox-node': 'sandbox-node.ts',
    'sandbox-node-worker': 'src/sandbox/node-worker.ts',
    'sandbox-worker': 'src/sandbox/browser-worker.ts',
  },
  output: {
    ...library.output,
    banner: chunk =>
      chunk.moduleIds.some(id => id.includes(`/node_modules/${arenaDependency}/`)) ? `/*!\n${arenaLicense}\n*/` : '',
  },
  tsconfig: './tsconfig.build.json',
  plugins: [
    {
      name: 'battle-watch-identity',
      async writeBundle() {
        if (this.meta.watchMode) await buildEnvironmentArtifact()
      },
    },
  ],
  // Include the patched Arena in published bundles so downstream installs receive the fixes.
  external: id => id !== arenaDependency && isExternalDependency(id),
})
