import { posix, win32 } from 'node:path'
import { defineConfig } from 'rolldown'

/** Keep package imports external while bundling resolved source paths on every host. */
export function isExternalDependency(id) {
  return !id.startsWith('.') && id.charCodeAt(0) !== 0 && !posix.isAbsolute(id) && !win32.isAbsolute(id)
}

export default defineConfig({
  input: 'index.ts',
  output: { format: 'esm', dir: 'dist' },
  tsconfig: true,
  external: isExternalDependency,
})
