import { defineConfig } from 'rolldown'
import library from '../../scripts/lib/rolldown.mjs'

export default defineConfig({
  ...library,
  input: { index: 'src/index.ts', node: 'src/node.ts', browser: 'src/browser.ts' },
})
