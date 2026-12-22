import { readFileSync } from 'node:fs'
import { defineConfig } from 'rolldown'
import library from '../../scripts/lib/rolldown.mjs'

export default defineConfig({
  ...library,
  transform: {
    define: {
      __OFFICIAL_APPROVALS__: readFileSync(new URL('./src/npm/shipped/approved.json', import.meta.url), 'utf8'),
    },
  },
  input: {
    index: 'index.ts',
    native: 'native.ts',
    'browser-install': 'browser-install.ts',
    node: 'node.ts',
    'effect-build': 'effect-build.ts',
    workshop: 'workshop.ts',
  },
  moduleTypes: { '.tgz': 'base64' },
})
