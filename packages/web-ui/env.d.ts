/// <reference types="vite/client" />

declare module 'virtual:expedition/effects' {
  const bundle:import('@arcadia-eternity/battle/sandbox/effects').BundledEffects
  export default bundle
}
declare module 'virtual:expedition/purgatory-groups' {
  const groups: unknown
  export default groups
}
declare module 'virtual:expedition/manifest' {
  export const movies:readonly string[]
  export const digest:string
}
declare const __BUNDLED_ARCHIVES__: Readonly<Record<string, string>>
declare const __HAS_BASE_SKINS__: boolean
declare const __RUFFLE_RUNTIME_SHA256__: Readonly<Record<string, string>>

interface ImportMetaEnv {
  readonly VITE_MAX_CONCURRENT_BATTLES?: string
  readonly VITE_MAX_IDLE_WORKERS?: string
  readonly VITE_MAX_QUEUED_BATTLES?: string
  readonly VITE_BATTLE_QUEUE_TIMEOUT_MS?: string
}

declare const __SWF_CONTAINER_SHA256__: Readonly<{ movie: string; timeline: string }>
