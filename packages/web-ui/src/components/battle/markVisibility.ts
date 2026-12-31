import { inject, type InjectionKey } from 'vue'
import type { MarkMessage } from '@arcadia-eternity/const'
import { useGameDataStore } from '@/stores/gameData'
import { shieldLayers } from './shieldLayers'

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

export function useStatusMarks() {
  const hidden = inject(hiddenBattleMarks, undefined)
  const data = useGameDataStore()
  return (marks: readonly MarkMessage[]) => ({
    marks: hidden ? marks.filter(mark => !hidden.has(mark.baseId)) : marks,
    // Hidden icons still contribute to the shield bar.
    shields: shieldLayers(marks, id => data.getMark(id)?.presentation?.shieldColor),
  })
}
