import type { InjectionKey } from 'vue'

// A local mode can present its own bookkeeping marks in a dedicated control.
export const hiddenBattleMarks: InjectionKey<ReadonlySet<string>> = Symbol('hiddenBattleMarks')
