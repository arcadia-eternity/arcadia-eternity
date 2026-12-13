import { defineConfig } from 'rolldown'
import library from '../../scripts/lib/rolldown.mjs'

export default defineConfig({
  ...library,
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
