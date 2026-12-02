import { defineConfig } from 'rolldown'
import { isExternalDependency } from '../../scripts/rollup-external.mjs'

export default defineConfig({
  input: {
    index: 'index.ts',
    native: 'native.ts',
    'browser-install': 'browser-install.ts',
    node: 'node.ts',
    'effect-build': 'effect-build.ts',
    workshop: 'workshop.ts',
  },
  output: { format: 'esm', dir: 'dist' },
  tsconfig: true,
  external: isExternalDependency,
})
