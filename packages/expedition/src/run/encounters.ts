import type { InitialMark, ContentIndex, HistoryOptions } from '@arcadia-eternity/battle/engine'
import type { BattleMessage } from '@arcadia-eternity/const'
import type { ExpeditionContent } from '../content'
import type { Journey, Member, Run } from './state'

export interface EncounterRules {
  policy?: string
  openingRage?: number
  /** Bounded public history for policies that use recent casts across decision windows. */
  history?: HistoryOptions
  /** Preferred battle-only moves, filled from the ordinary kit. The original recruit and saved encounter stay intact. */
  loadout?: (enemy: Member, slot: number, index: ContentIndex) => readonly string[]
  lead?: {
    fighter?: (
      baseHp: number,
    ) => Partial<Pick<Member, 'level' | 'skills' | 'nature' | 'ivs' | 'evs' | 'ability' | 'emblem'>> & { maxHp: number }
    emblem?: string
    extraSkills?: readonly string[]
    marks?: readonly InitialMark[]
    divisions?: number
  }
  recovery?: 'victory' | 'victory-or-continued-defeat'
  overlay?: { caster: string; skill: string; kind: string }
  continueOnDefeat?: boolean
  defeatNotice?: string
  /** Allocate observation state once per host, never on the shared event or saved stage. */
  start?: (run: Run) => {
    observe: (message: BattleMessage) => void
    settle: (content: ExpeditionContent, current: Journey) => Journey
  }
}
