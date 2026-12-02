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

function scenario() {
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
    { name: 'A', team: [pet(['skill_kunshouzhidou', 'skill_shoulie', 'skill_fennuzhixue'], 'mark_emblem_xianxue')] },
    { name: 'B', team: [pet(['skill_zhongji'])] },
  ])
  const battle = directory.createBattle(a, b, { rngSeed: 'laika', timerConfig: { enabled: false } })
  battles.push(battle)
  battle.applyEffects(battle, EffectTrigger.OnBattleStart)
  a.currentRage = 100
  function cast(id: string, target: AttackTargetOpinion) {
    const skill = a.activePet.skills.find(candidate => candidate.baseId === id)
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
