import type { InjectionKey } from 'vue'
import type { createSwfPlayer } from '@/services/swf/adapter'

// Only the local host can provide a build-bound player for its own component subtree.
export const swfPlayerKey: InjectionKey<typeof createSwfPlayer> = Symbol('swf-player')
