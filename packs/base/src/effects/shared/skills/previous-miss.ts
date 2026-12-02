import { defineEffectState } from '@arcadia-eternity/battle/authoring'

/** Empty before the first completed use and after a hit. Each equipped reader has its own copy. */
export const previousMiss = defineEffectState({ id: 'base:previous-missed-skill', type: 'string', default: '' })
