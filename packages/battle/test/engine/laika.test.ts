import { afterEach, expect, test } from 'vitest'
import { createOfficialContent } from '@arcadia-eternity/data-pack-base/effects'
import {
  AttackTargetOpinion,
  EffectTrigger,
  SkillPhase,
  TurnContext,
  UseSkillContext,
  type Battle,
} from '@arcadia-eternity/battle/engine'
import { loadBasePrototypeData } from './base-metadata'

const directory = createOfficialContent(loadBasePrototypeData(), 'laika/test')
const battles: Battle[] = []
afterEach(async () => {
  for (const battle of battles.splice(0)) await battle.cleanup()
})

function scenario(extra: string[] = []) {
  const stats = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }
  const pet = (skills: string[], emblem?: string) => ({
    name: 'Laika',
    species: 'pet_laikasiang',
    level: 100,
    evs: stats,
    ivs: stats,
    nature: 'Hardy',
    gender: 'Male',
    skills,
    emblem,
  })
  const [a, b] = directory.parsePlayers([
    {
      name: 'A',
      team: [pet(['skill_kunshouzhidou', 'skill_shoulie', 'skill_fennuzhixue', ...extra], 'mark_emblem_xianxue')],
    },
    { name: 'B', team: [pet(['skill_zhongji'])] },
  ])
  const battle = directory.createBattle(a, b, { rngSeed: 'laika', timerConfig: { enabled: false } })
  battles.push(battle)
  battle.applyEffects(battle, EffectTrigger.OnBattleStart)
  a.currentRage = 100
  function cast(id: string | number, target: AttackTargetOpinion) {
    const skill =
      typeof id === 'number' ? a.activePet.skills[id] : a.activePet.skills.find(candidate => candidate.baseId === id)
    if (!skill) throw new Error(`Missing skill ${id}`)
    const use = new UseSkillContext(new TurnContext(battle), a, a.activePet, target, skill)
    const phase = new SkillPhase(use)
    phase.initialize()
    phase.execute()
    return use
  }
  return { cast, owner: a.activePet, opponent: b.activePet }
}

test('lower current HP grants 50 power and higher HP grants 50 speed', () => {
  const { cast, owner, opponent } = scenario()
  owner.currentHp = 150
  opponent.currentHp = 150
  const baselineSpeed = owner.stat.spe
  opponent.currentHp = 149
  expect(owner.stat.spe).toBe(baselineSpeed + 50)
  opponent.currentHp = 151
  expect(owner.stat.spe).toBe(baselineSpeed)
  expect(cast('skill_kunshouzhidou', AttackTargetOpinion.opponent).power).toBe(125)
})

test.each([[149], [150]])('opponent current HP %i grants no power bonus at owner HP 150', opponentHp => {
  const { cast, owner, opponent } = scenario()
  owner.currentHp = 150
  opponent.currentHp = opponentHp
  expect(cast('skill_kunshouzhidou', AttackTargetOpinion.opponent).power).toBe(75)
})

test('狩猎 survives its own cast and is consumed by the next skill, which receives the emblem discount', () => {
  const { cast, owner } = scenario()
  cast('skill_shoulie', AttackTargetOpinion.self)
  expect(owner.marks.some(mark => mark.baseId === 'mark_shoulie' && mark.isActive)).toBe(true)
  expect(cast('skill_fennuzhixue', AttackTargetOpinion.self).rage).toBe(10)
  expect(owner.marks.some(mark => mark.baseId === 'mark_shoulie' && mark.isActive)).toBe(false)
})

test('回忆重现 shares consecutive uses with 愤怒之血 and grants each boost once per cast', () => {
  const { cast, owner } = scenario(['skill_huiyizhongxian'])
  const stages = () =>
    ['atk', 'spd'].map(stat => {
      const mark = owner.marks.find(entry => entry.baseId === `stat_stage_${stat}_up`) as { level?: number } | undefined
      return mark?.level ?? 0
    })
  cast('skill_fennuzhixue', AttackTargetOpinion.self)
  const first = stages()
  cast(3, AttackTargetOpinion.self)
  const second = stages()
  cast('skill_fennuzhixue', AttackTargetOpinion.self)
  expect([first, second, stages()]).toEqual([
    [1, 0],
    [2, 1],
    [3, 2],
  ])
})

test('天空烈冲 grants one attack stage on the second of three attempts including 回忆重现', () => {
  const { cast, owner, opponent } = scenario(['skill_huiyizhongxian', 'skill_tiankongliechong'])
  const stages = [4, 3, 4].map(slot => {
    opponent.currentHp = opponent.stat.maxHp
    cast(slot, AttackTargetOpinion.opponent)
    const mark = owner.marks.find(entry => entry.baseId === 'stat_stage_atk_up') as { level?: number } | undefined
    return mark?.level ?? 0
  })
  expect(stages).toEqual([0, 1, 1])
})

test('天空烈冲, 天空烈冲, 回忆重现, 天空烈冲 grants exactly two attack stages', () => {
  const { cast, owner, opponent } = scenario(['skill_huiyizhongxian', 'skill_tiankongliechong'])
  const stages: number[] = []
  for (const slot of [4, 4, 3, 4]) {
    opponent.currentHp = opponent.stat.maxHp
    cast(slot, AttackTargetOpinion.opponent)
    const mark = owner.marks.find(entry => entry.baseId === 'stat_stage_atk_up') as { level?: number } | undefined
    stages.push(mark?.level ?? 0)
  }
  expect(stages).toEqual([0, 1, 1, 2])
})

test('回忆重现 discards boosts from the previous copy when replaced or consumed', () => {
  const { cast, owner } = scenario(['skill_huiyizhongxian'])
  cast(2, AttackTargetOpinion.self)
  cast(1, AttackTargetOpinion.self)
  cast(3, AttackTargetOpinion.self)
  const memory = owner.skills[3]
  expect(memory.baseId).toBe('skill_huiyizhongxian')
  expect(memory.effects.map(effect => effect.id)).toEqual(memory.base.effects.map(effect => effect.id))
  expect((owner.marks.find(entry => entry.baseId === 'stat_stage_atk_up') as { level?: number })?.level).toBe(1)
})
