import {
  BattleStartPhase,
  EffectContext,
  EffectTrigger,
  StatLevelMarkInstanceImpl,
  StatTypeWithoutHp,
  TurnContext,
  type Battle,
  executeTurnOperation,
  type Pet,
  type Player,
} from '@arcadia-eternity/battle/engine'
import { createOfficialContent } from '@arcadia-eternity/data-pack-base/effects'
import { afterEach, expect, it, vi } from 'vitest'
import { addStatStage } from '../../src/engine/phase/AddMarkPhase'
import { loadBasePrototypeData } from './base-metadata'

const data = loadBasePrototypeData()
const battles: Battle[] = []
afterEach(async () => {
  for (const battle of battles.splice(0)) await battle.cleanup()
  vi.restoreAllMocks()
})

const noTraining = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }

function start(skills: string[]) {
  const directory = createOfficialContent(data, 'shenbimaliang/test')
  const [a, b] = directory.parsePlayers([
    {
      name: 'A',
      team: [
        {
          name: '神笔马良',
          species: 'pet_shenbimaliang',
          skills,
          level: 60,
          evs: noTraining,
          ivs: noTraining,
          nature: 'Hardy',
          gender: 'Male',
          ability: 'mark_ability_tuya',
          emblem: 'mark_emblem_chuangyi',
        },
      ],
    },
    {
      name: 'B',
      team: [
        {
          name: '迪兰',
          species: 'pet_dilan',
          skills: ['skill_chongzhuang'],
          level: 60,
          evs: noTraining,
          ivs: noTraining,
          nature: 'Hardy',
          gender: 'Male',
          maxHp: 8000,
        },
      ],
    },
  ])
  const battle = directory.createBattle(a, b, {
    rngSeed: 'shenbimaliang',
    timerConfig: { enabled: false },
  })
  battles.push(battle)
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
  a.currentRage = 100
  expect(battle.phaseManager.run(new BattleStartPhase(battle)).success).toBe(true)
  return { battle, a, b }
}

function turn(battle: Battle, a: Player, b: Player, skill?: string) {
  const instance = a.activePet.skills.find(entry => entry.baseId === skill)
  if (skill && !instance) throw new Error(`Missing equipped skill ${skill}`)
  a.selection = instance
    ? { player: a.id, type: 'use-skill', skill: instance.id, target: instance.target }
    : { player: a.id, type: 'do-nothing' }
  b.selection = { player: b.id, type: 'do-nothing' }
  executeTurnOperation(new TurnContext(battle), battle)
}

function activeMark(pet: Pet, id: string) {
  return pet.marks.find(mark => mark.isActive && mark.baseId === id)
}

function positiveStages(pet: Pet) {
  return pet.marks
    .flatMap(mark => (mark instanceof StatLevelMarkInstanceImpl && mark.level > 0 ? [[mark.statType, mark.level]] : []))
    .sort()
}

it('requires pigment and inspiration to copy two positive stages without removing the originals', () => {
  const { battle, a, b } = start(['skill_jixiantuya', 'skill_tuyataocan'])
  const setup = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, b.activePet.skills[0])
  addStatStage(setup, b.activePet, StatTypeWithoutHp.atk, 2)
  addStatStage(setup, b.activePet, StatTypeWithoutHp.def, 3)
  addStatStage(setup, b.activePet, StatTypeWithoutHp.spd, 4)
  addStatStage(setup, b.activePet, StatTypeWithoutHp.spe, -1)
  const original = positiveStages(b.activePet)

  turn(battle, a, b, 'skill_jixiantuya')
  expect(positiveStages(a.activePet)).toEqual([])
  turn(battle, a, b, 'skill_tuyataocan')
  expect(activeMark(a.activePet, 'mark_ranliao')).toBeDefined()
  expect(activeMark(a.activePet, 'mark_linggan')).toBeDefined()
  a.currentRage = 100
  turn(battle, a, b, 'skill_jixiantuya')
  const copied = positiveStages(a.activePet)
  expect(copied).toHaveLength(2)
  expect(new Set(copied.map(([stat]) => stat)).size).toBe(2)
  for (const stage of copied) expect(original).toContainEqual(stage)
  expect(positiveStages(b.activePet)).toEqual(original)
})

it('gains 25 speed from inspiration and requires it for the 150-point shield', () => {
  const { battle, a, b } = start(['skill_tuyaqiangdun', 'skill_tuyataocan'])
  const speed = a.activePet.actualStat.spe
  turn(battle, a, b, 'skill_tuyaqiangdun')
  expect(activeMark(a.activePet, 'mark_xunihudun')).toBeUndefined()
  turn(battle, a, b, 'skill_tuyataocan')
  expect(a.activePet.actualStat.spe).toBe(speed + 25)
  a.currentRage = 100
  turn(battle, a, b, 'skill_tuyaqiangdun')
  expect(activeMark(a.activePet, 'mark_xunihudun')?.stack).toBe(150)
})

it('applies its own evasion mark only while the inspiration mark is active', () => {
  const { battle, a, b } = start(['skill_zihuaxiang', 'skill_tuyataocan'])
  const caster = a.activePet
  const evasion = caster.stat.evasion

  turn(battle, a, b, 'skill_zihuaxiang')
  expect(activeMark(caster, 'mark_fenshen_shanbi')).toBeUndefined()

  a.currentRage = 100
  turn(battle, a, b, 'skill_tuyataocan')
  turn(battle, a, b, 'skill_zihuaxiang')
  expect(activeMark(caster, 'mark_fenshen_shanbi')).toBeDefined()
  expect(activeMark(caster, 'mark_guibu')).toBeUndefined()
  expect(caster.stat.evasion).toBe(evasion)

  turn(battle, a, b)
  expect(activeMark(caster, 'mark_fenshen_shanbi')).toBeUndefined()
  expect(caster.stat.evasion).toBe(evasion)
})
