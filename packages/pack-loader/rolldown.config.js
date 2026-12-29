import { readFileSync } from 'node:fs'
import { defineConfig } from 'rolldown'
import library from '../../scripts/lib/rolldown.mjs'

const { approvals, additional } = JSON.parse(
  readFileSync(new URL('./src/npm/shipped/approved.json', import.meta.url), 'utf8'),
)

export default defineConfig({
  ...library,
  transform: {
    define: {
      __OFFICIAL_APPROVALS__: JSON.stringify(approvals),
      __ADDITIONAL_ARCHIVES__: JSON.stringify(additional),
    },
  },
  input: {
    index: 'index.ts',
    native: 'native.ts',
    'browser-install': 'browser-install.ts',
    'staged-install': 'staged-install.ts',
    node: 'node.ts',
    'effect-build': 'effect-build.ts',
    workshop: 'workshop.ts',
  },
  moduleTypes: { '.tgz': 'base64' },
})
