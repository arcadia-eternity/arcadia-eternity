import { BattleMessageType as Event, BattleStatus, type BattleMessage, type BattleState } from '@arcadia-eternity/const'
import type { arenaFight } from './arenaFighters'

import type { ArenaProp } from '../run/arenaSchema'
export type ArenaWinner = 'red' | 'blue' | 'draw'

/** The simulator and live settlement observe the same unfiltered battle messages. */
export function createArenaRecord(input: Pick<ReturnType<typeof arenaFight>, 'players'>, flipped: boolean) {
  const [red, blue] = input.players
  const featured = flipped ? blue : red
  const starter = featured.team[0].id
  const sideOf = (pet: string) => input.players.find(p => p.team.some(m => m.id === pet))
  let first: string | undefined
  let dice: string | undefined
  let form: string | undefined
  let switched = false
  let usedShoulder = false
  const hits = new Set<ArenaProp>()

  function observe(m: BattleMessage) {
    switch (m.type) {
      case Event.SkillUse:
        if (m.data.user !== starter) break
        if (m.turn === 5) hits.add('fifth')
        if (m.data.baseSkill === 'skill_quanlichongzhuang') usedShoulder = true
        break
      case Event.Transform:
        if (m.data.targetType === 'pet' && m.data.target === starter) form = m.data.toBase
        break
      case Event.PetSwitch:
        if (m.data.player === featured.id) switched = true
        break
      case Event.MarkApply:
        if (
          m.data.target === starter &&
          ['mark_yidui', 'mark_shunzi', 'mark_wudui', 'mark_baozi'].includes(m.data.baseMarkId)
        )
          dice ??= m.data.baseMarkId
        break
      case Event.Damage: {
        const { target, actorId, result, hpLoss, maxHp } = m.data
        if (!actorId || result?.origin.trigger !== 'skill' || !hpLoss || sideOf(target) === sideOf(actorId)) break
        first ??= sideOf(target)?.id
        if (2 * hpLoss >= maxHp) hits.add('heavy')
        break
      }
    }
  }
  function result(state: BattleState, victor: string | null) {
    const turns = state.currentTurn
    const alive = input.players.map(p => {
      const team = state.players.find(s => s.id === p.id)?.team
      if (!team || team.length !== p.team.length || !p.team.every(m => team.some(t => m.id === t.id)))
        throw Error('Arena participant mismatch')
      return team.filter(m => m.currentHp > 0)
    })
    if (
      state.status !== BattleStatus.Ended ||
      state.players.length !== 2 ||
      (victor !== null && victor !== red.id && victor !== blue.id)
    )
      throw Error('Invalid arena result')
    // The retreat objective stops the fight at the deadline with both teams still standing.
    const winner: ArenaWinner =
      victor === null || !!alive[0].length === !!alive[1].length ? 'draw' : victor === red.id ? 'red' : 'blue'
    const survivors = alive[winner === 'red' ? 0 : 1]
    if (winner !== 'draw') {
      if (!survivors.length) throw Error('Wrong arena winner')
      if (survivors.length === 1 && survivors[0].currentHp <= 5) hits.add('close')
      if (turns <= 5) hits.add('quick')
      if (victor === first) hits.add('comeback')
      if (victor === featured.id && !switched && featured.team.length > 1) hits.add('solo')
      if (dice === 'mark_yidui') hits.add('pair')
    }
    return {
      winner,
      turns,
      ...(form && { form }),
      ...(usedShoulder && { usedShoulder }),
      props: [...hits],
      rolled: !!dice,
      hp: survivors[0]?.currentHp ?? 0,
    }
  }
  return { observe, result }
}
