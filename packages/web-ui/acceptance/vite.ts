import { defineConfig } from 'vite'
import offline from '../vite.offline.config.ts'
// A developer editing the tree during a 60-battle test must not reload its document.
export default defineConfig(async env => {
  const config = await offline(env)
  return { ...config, server: { ...config.server, hmr: false, watch: null } }
})
