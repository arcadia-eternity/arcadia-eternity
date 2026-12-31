import type { InjectionKey } from 'vue'

// A local mode can present its own bookkeeping marks in a dedicated control.
export const hiddenBattleMarks: InjectionKey<ReadonlySet<string>> = Symbol('hiddenBattleMarks')

export interface BattleMarkPresentation {
  icon: string
  name: string
  description: string
  active: boolean
}

export const battleMarkPresentation: InjectionKey<(id: string) => BattleMarkPresentation | undefined> =
  Symbol('battleMarkPresentation')
