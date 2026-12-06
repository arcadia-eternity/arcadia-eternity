/// <reference types="vite/client" />

declare const __BASE_BATTLE_UI__: import('./scripts/build-web-content.mjs').BaseBattleUi
declare const __HAS_BASE_SKINS__: boolean
declare const __RUFFLE_RUNTIME_SHA256__: Readonly<Record<string, string>>

interface ImportMetaEnv {
  readonly VITE_MAX_CONCURRENT_BATTLES?: string
  readonly VITE_MAX_IDLE_WORKERS?: string
  readonly VITE_MAX_QUEUED_BATTLES?: string
  readonly VITE_BATTLE_QUEUE_TIMEOUT_MS?: string
}

declare module 'virtual:workshop-runtime-url' {
  const url: string
  export default url
}
