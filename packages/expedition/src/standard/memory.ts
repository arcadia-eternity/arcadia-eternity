import { Category } from '@arcadia-eternity/const'
import type { ContentIndex } from '@arcadia-eternity/battle/engine'
import { defineAction, openActionWindow } from '@arcadia-eternity/battle/systems'
import { z } from 'zod'
import type { ExpeditionContent } from '../content'
import { id } from '../profile/eggs'
import { consumeEventMushroom } from '../world/events'
import { marketWindow, refreshMarket } from '../rewards/market'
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
  const hidden = c.profile.collection[family.id]?.hidden.filter(id => content.canInherit(m.species, id)) ?? []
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

export function transferChoices(content: ExpeditionContent, c: Journey, key: string) {
  const member = c.run.team.find(m => m.id === key)
  // An older save may already have paid for another transfer. Finish that open choice only.
  const inProgress = c.run.recall?.transfer && c.run.recall.member === key
  if (!member || (member.taught?.length && !inProgress)) return []
  const known = new Set([
    ...member.skills,
    ...(member.forgotten ?? []),
    ...(member.unequipped ?? []),
    ...learnable(content, c, member),
  ])
  const sources = new Map<string, string[]>()
  for (const teacher of c.run.team) {
    if (teacher.id === key) continue
    for (const move of teacher.skills) {
      if (known.has(move) || content.index.getSkill(move).category === Category.Climax) continue
      sources.set(move, [...(sources.get(move) ?? []), teacher.name])
    }
  }
  return [...sources].flatMap(([move, teachers]) => {
    const equip = !!adjustMoves(content.index, member, undefined, move)
    const replace = member.skills.filter(
      old => content.index.getSkill(old).category !== Category.Climax && adjustMoves(content.index, member, old, move),
    )
    return equip || replace.length ? [{ move, equip, replace, teachers }] : []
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
      id: 'skill-transfer',
      category: 'memory',
      title: '技能传授器',
      detail:
        '每只精灵每局限学一次。习得队友已装备的一招（含隐技，不含必杀）。队友保留原招，不复制宝石，本次远征可回忆。',
      rarity: 'legendary',
      targets: r => r.team.filter(m => !m.taught?.length).map(m => m.id),
      validTargets: (c, content) => c.run.team.filter(m => transferChoices(content, c, m.id).length).map(m => m.id),
      apply(c, key, _b, content) {
        if (c.run.recall || !content || content.index !== index || !transferChoices(content, c, key).length)
          throw Error('No move to transfer')
        return { ...c, run: { ...c.run, recall: { member: key, remaining: 1, transfer: true } } }
      },
    },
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
  const choices = (recall.transfer ? transferChoices : getRecallChoices)(content, c, member.id)
  function finish(state: Journey): Journey {
    const { recall: _recall, ...run } = state.run
    return { ...state, run }
  }
  const stop = defineAction('recall.stop', z.tuple([]), finish)
  const learn = defineAction(
    'recall.learn',
    z.tuple([id, id.nullable()]),
    (state: Journey, move, old): Journey => {
      if (recall.pending) {
        const base = finish(state)
        state =
          typeof recall.pending === 'string'
            ? marketWindow(content, base).consumeMushroom(recall.pending, member.id)
            : consumeEventMushroom(content, base, recall.pending)
        if (state.run.recall?.member !== member.id || state.run.recall.remaining !== recall.remaining)
          throw Error('Invalid recall')
      }
      const next = adjustMoves(content.index, member, old ?? undefined, move)!
      if (recall.transfer) next.taught = [...(member.taught ?? []), move]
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
        recall.transfer ? 'transfer' : 'recall',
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
