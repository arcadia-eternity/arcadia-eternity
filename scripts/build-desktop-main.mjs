import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { rolldown } from 'rolldown'
import webPackage from '../packages/web-ui/package.json' with { type: 'json' }
import { desktopMirrorBase } from '../packages/web-ui/src/config/desktopReleaseMirror.ts'

const externalPackages = ['electron', ...Object.keys(webPackage.dependencies)]
const electron = fileURLToPath(new URL('../packages/web-ui/electron/', import.meta.url))

/** Both entries run from the same directory as the preloads and icon inside app.asar. */
export async function buildDesktopMain(output = join(electron, 'dist')) {
  const bundle = await rolldown({
    cwd: electron,
    input: { main: './main.ts', 'local-battle-worker': './local-battle-worker.mjs' },
    platform: 'node',
    transform: {
      define: {
        'process.env.VITE_DESKTOP_R2_BASE_URL': JSON.stringify(
          desktopMirrorBase(process.env.VITE_DESKTOP_R2_BASE_URL) ?? '',
        ),
      },
    },
    tsconfig: join(electron, '../tsconfig.electron.json'),
    external: id => externalPackages.some(name => id === name || id.startsWith(name + '/')),
    onwarn(warning, warn) {
      if (warning.code === 'UNRESOLVED_IMPORT') throw new Error(warning.message)
      warn(warning)
    },
  })
  try {
    return await bundle.write({
      dir: output,
      format: 'esm',
      entryFileNames: '[name].mjs',
      chunkFileNames: '[name]-[hash].mjs',
      cleanDir: true,
    })
  } finally {
    await bundle.close()
  }
}
