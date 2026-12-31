import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import Components from 'unplugin-vue-components/vite'
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers'
import { resolve } from 'path'
import { ruffleRuntimeHashes, swfContainerHashes } from './scripts/ruffle-runtime.ts'
import { builtinEffectsPlugin } from '../../scripts/effect-module-plugin.ts'

const configDir = import.meta.dirname

export default defineConfig({
  define: {
    __SWF_CONTAINER_SHA256__: JSON.stringify(swfContainerHashes()),
    __RUFFLE_RUNTIME_SHA256__: JSON.stringify(ruffleRuntimeHashes()),
  },
  plugins: [
    builtinEffectsPlugin(),
    vue(),
    Components({ dirs: [], dts: false, resolvers: [ElementPlusResolver({ importStyle: false })] }),
  ],
  test: {
    globals: true,
    environment: 'jsdom',
    include: ['src/**/__tests__/**/*.test.ts'],
    // Real battle Workers run deadline-limited WASM; avoid starving them behind many DOM suites.
    maxWorkers: 2,
  },
  resolve: {
    alias: {
      '@': resolve(configDir, 'src'),
    },
  },
})
