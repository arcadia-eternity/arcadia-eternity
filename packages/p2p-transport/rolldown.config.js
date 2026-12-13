import { defineConfig } from 'rolldown'
import library from '../../scripts/lib/rolldown.mjs'

export default defineConfig({
  ...library,
  input: {
    index: 'index.ts',
    node: 'node.ts',
  },
})
