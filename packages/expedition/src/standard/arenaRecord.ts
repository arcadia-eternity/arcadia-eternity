import { BattleMessageType as Event, BattleStatus, type BattleMessage, type BattleState } from '@arcadia-eternity/const'
import { courtyardPolicy, type arenaFight } from './arenaFighters'

import type { ArenaProp } from '../run/arenaSchema'
export type ArenaWinner = 'red' | 'blue' | 'draw'

/** The simulator and live settlement observe the same unfiltered battle messages. */
export function createArenaRecord(
  input: Pick<ReturnType<typeof arenaFight>, 'players' | 'controllers'>,
  flipped: boolean,
) {
  const [red, blue] = input.players
  const featured = flipped ? blue : red
  const starter = featured.team[0].id
  const rival = (flipped ? red : blue).team[0].id
  const sideOf = (pet: string) => input.players.find(p => p.team.some(m => m.id === pet))
  let first: string | undefined
  let dice: string | undefined
  let form: string | undefined
  let switched = false
  let usedShoulder = false
  let threes = 0
  let letters = 0
  let relays = 0
  let firstRelay: string | undefined
  let mailMissed = false
  let reflected = false
  const courtyard = input.controllers[red.id] === courtyardPolicy && input.controllers[blue.id] === courtyardPolicy
  const calls = new Map<string, string>()
  const hits = new Set<ArenaProp>()

  function observe(m: BattleMessage) {
    switch (m.type) {
      case Event.SkillUse: {
        const { user, baseSkill, skill } = m.data
        // Count casts, never the individual hits of an envelope or a punch.
        if (user === rival && baseSkill === 'skill_danhansanfen' && ++threes === 2) hits.add('threePointer')
        if (user === rival && baseSkill === 'skill_xiezuojieli' && ++relays === 1) firstRelay = skill
        if (courtyard && m.turn === 3) {
          calls.set(user, baseSkill)
          if (calls.get(starter) === baseSkill && calls.get(rival) === baseSkill) hits.add('unison')
        }
        if (user !== starter) break
        if (baseSkill === 'skill_putongxinjian' && ++letters === 3) hits.add('thirdLetter')
        if (m.turn === 5) hits.add('fifth')
        if (baseSkill === 'skill_quanlichongzhuang') usedShoulder = true
        break
      }
      case Event.SkillUseEnd:
        if (m.data.user === rival) firstRelay = undefined
        break
      case Event.SkillMiss:
        if (m.turn === 2 && m.data.user === starter && featured.team[0].species === 'pet_tabiqiu') mailMissed = true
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
        if (target === rival && result?.origin.effectId === 'effect_mark_reflect_damage' && hpLoss) reflected = true
        if (!actorId || result?.origin.trigger !== 'skill' || !hpLoss || sideOf(target) === sideOf(actorId)) break
        if (firstRelay && m.data.source === firstRelay && target === starter && hpLoss > 24) hits.add('firstRelay')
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
      ...(reflected && { reflected }),
      ...(mailMissed && { mailMissed }),
      props: [...hits],
      rolled: !!dice,
      hp: survivors[0]?.currentHp ?? 0,
    }
  }
  return { observe, result }
}
