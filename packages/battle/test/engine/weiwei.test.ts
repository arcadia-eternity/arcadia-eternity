import { afterEach, expect, test } from 'vitest'
import { createOfficialContent } from '@arcadia-eternity/data-pack-base/effects'
import {
  AttackTargetOpinion,
  SkillPhase,
  TurnContext,
  UseSkillContext,
  type Battle,
} from '@arcadia-eternity/battle/engine'
import { loadBasePrototypeData } from './base-metadata'

const directory = createOfficialContent(loadBasePrototypeData(), 'weiwei/test')
const battles: Battle[] = []
afterEach(async () => {
  for (const battle of battles.splice(0)) await battle.cleanup()
})

function scenario(skills: string[]) {
  const stats = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }
  const pet = (species: string, moves: string[]) => ({
    name: species,
    species,
    skills: moves,
    level: 100,
    evs: stats,
    ivs: stats,
    nature: 'Hardy',
    gender: 'Male',
  })
  const [a, b] = directory.parsePlayers([
    { name: 'A', team: [pet('pet_weikeduo', skills)] },
    { name: 'B', team: [pet('pet_weikeduo', ['skill_chaosu'])] },
  ])
  const battle = directory.createBattle(a, b, { rngSeed: 'weiwei', timerConfig: { enabled: false } })
  battles.push(battle)
  function use(skillId: string, target: AttackTargetOpinion) {
    const skill = a.activePet.skills.find(candidate => candidate.baseId === skillId)
    if (!skill) throw new Error(`Missing skill ${skillId}`)
    const cast = new UseSkillContext(new TurnContext(battle), a, a.activePet, target, skill)
    const phase = new SkillPhase(cast)
    phase.initialize()
    phase.execute()
    return cast
  }
  return { a, b, use }
}

test('美食主义 grants its mark and raises the next attack skill power by five', () => {
  const { a, use } = scenario(['skill_meishizhuyi', 'skill_dachisifang'])
  a.currentRage = 100
  expect(use('skill_meishizhuyi', AttackTargetOpinion.opponent).power).toBe(65)
  expect(a.activePet.marks.some(mark => mark.baseId === 'mark_meishizhuyi')).toBe(true)
  const attack = use('skill_dachisifang', AttackTargetOpinion.opponent)
  expect(attack.power).toBe(105)
  expect(attack.hitResult).toBe(true)
})

test('怒气食物 halves the gain only when consecutive', () => {
  const { a, use } = scenario(['skill_nuqishiwu', 'skill_chaosu'])
  function rageFood() {
    a.currentRage = 0
    use('skill_nuqishiwu', AttackTargetOpinion.self)
    return a.currentRage
  }
  expect(rageFood()).toBe(60)
  expect(rageFood()).toBe(30)
  a.currentRage = 100
  use('skill_chaosu', AttackTargetOpinion.self)
  expect(rageFood()).toBe(60)
})
