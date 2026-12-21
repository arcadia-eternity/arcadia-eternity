import type { ContentIndex } from '@arcadia-eternity/battle/engine'
import { defineAction, openActionWindow } from '@arcadia-eternity/battle/systems'
import { z } from 'zod'
import type { ExpeditionContent } from '../content'
import { id } from '../profile/eggs'
import { refreshMarket } from '../rewards/market'
import type { Reward } from '../rewards/catalog'
import { identity } from '../run/party'
import type { Journey } from '../run/state'
import { learnable } from '../world/roster'
import { adjustMoves } from '../world/slots'

export function getRecallChoices(content: ExpeditionContent, c: Journey, key: string) {
  const m = c.run.team.find(p => p.id === key)
  if (!m) return []
  const family = content.forSpecies(m.species)
  if (!family) return []
  const hidden = c.profile.collection[family.id]?.hidden ?? []
  const ordinary = new Set(learnable(content, c, m))
  const pool = new Set([...(m.forgotten ?? []), ...hidden, ...ordinary])
  return [...pool].flatMap(move => {
    if (m.skills.includes(move)) return []
    const canEquipDirectly = !!adjustMoves(content.index, m, undefined, move)
    const equip = canEquipDirectly && !ordinary.has(move)
    const replace = m.skills.filter(old => adjustMoves(content.index, m, old, move))
    return equip || replace.length ? [{ move, equip, replace }] : []
  })
}

export function beginRecall(c: Journey, key: string, remaining: number): Journey {
  if (c.run.recall || remaining < 1 || remaining > 3 || !c.run.team.some(m => m.id === key))
    throw Error('Invalid recall')
  return { ...c, run: { ...c.run, recall: { member: key, remaining } } }
}
export function memoryRewards(index: ContentIndex): Reward[] {
  return [
    {
      id: 'memory-mushroom',
      supplyFrom: 25,
      supplyPrice: 4,
      category: 'memory',
      title: '回忆蘑菇',
      detail: '替换已装备招式，或回忆旧招和已解锁的隐技',
      rarity: 'rare',
      targets: r => r.team.map(m => m.id),
      validTargets: (c, content) => c.run.team.filter(m => getRecallChoices(content, c, m.id).length).map(m => m.id),
      apply(c, key, b, content) {
        if (!content || content.index !== index || !getRecallChoices(content, c, key).length)
          throw Error('No move to recall')
        return beginRecall(c, key, 1 + b.extraRecall)
      },
    },
  ]
}
export function recallWindow(content: ExpeditionContent, c: Journey) {
  const recall = c.run.recall
  const member = c.run.team.find(m => m.id === recall?.member)
  if (!recall || !member || !['road', 'reward'].includes(c.run.phase.kind)) throw Error('No recall')
  const choices = getRecallChoices(content, c, member.id)
  function finish(state: Journey): Journey {
    const { recall: _recall, ...run } = state.run
    return { ...state, run }
  }
  const stop = defineAction('recall.stop', z.tuple([]), finish)
  const learn = defineAction(
    'recall.learn',
    z.tuple([id, id.nullable()]),
    (state: Journey, move, old): Journey => {
      const next = adjustMoves(content.index, member, old ?? undefined, move)!
      const changed = refreshMarket(content, {
        ...state,
        run: { ...state.run, team: state.run.team.map(m => (m.id === next.id ? next : m)) },
      })
      const remaining = recall.remaining - 1
      if (!remaining || !getRecallChoices(content, changed, next.id).length) return finish(changed)
      return { ...changed, run: { ...changed.run, recall: { member: next.id, remaining } } }
    },
    {
      canExecute: (_, move, old) =>
        choices.some(x => x.move === move && (old === null ? x.equip : x.replace.includes(old))),
    },
  )
  const actions = openActionWindow(
    {
      window: identity(
        content.revision,
        c.run.seed,
        c.run.serial,
        c.run.wins,
        'recall',
        member.id,
        JSON.stringify(member.skills),
      ),
      sequence: 3 - recall.remaining,
      state: c,
    },
    [stop, learn],
    state => state.run.recall?.remaining !== recall.remaining,
  )
  return { actions, stop, learn, member, choices, remaining: recall.remaining }
}
