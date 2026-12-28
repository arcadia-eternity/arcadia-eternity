import {
  dealDamage,
  BattleStartPhase,
  BattleMessageType,
  DamageContext,
  executeTurnOperation,
  type Pet,
  SkillPhase,
  TurnContext,
  UseSkillContext,
  type Battle,
  type BattleMessage,
  type Player,
} from '@arcadia-eternity/battle/engine'
import { createOfficialContent } from '@arcadia-eternity/data-pack-base/effects'
import { DamageType, type baseMarkId, type StatOutBattle } from '@arcadia-eternity/const'
import { afterEach, expect } from 'vitest'
import { loadBasePrototypeData } from './base-metadata'

const catalog = createOfficialContent(loadBasePrototypeData(), 'original-pet-tests')
const battles: Battle[] = []
export const officialMark = (id: string) => catalog.getMark(id as baseMarkId)
export const snapshotPetBattle = (battle: Battle) => catalog.snapshot(battle)
export const restorePetBattle = (snapshot: unknown) => catalog.restore(snapshot)
afterEach(async () => {
  for (const battle of battles.splice(0)) await battle.cleanup()
})

export function waitTurn(battle: Battle) {
  for (const player of [battle.playerA, battle.playerB]) player.selection = { player: player.id, type: 'do-nothing' }
  executeTurnOperation(new TurnContext(battle), battle)
}

export function duringNextTurn<T>(battle: Battle, probe: () => T): T {
  const results: T[] = []
  const onStart = (message: BattleMessage) => {
    if (message.type === BattleMessageType.TurnStart) results.push(probe())
  }
  battle.registerListener(onStart)
  try {
    waitTurn(battle)
  } finally {
    battle.unregisterListener(onStart)
  }
  expect(results).toHaveLength(1)
  return results[0]
}

export function strike(battle: Battle, attacker: Pet, target: Pet, amount: number, type = DamageType.Physical) {
  const skill = attacker.skills[0]!
  const cast = new UseSkillContext(new TurnContext(battle), attacker.owner!, attacker, skill.target, skill)
  const damage = new DamageContext(cast, skill, target, amount, type)
  dealDamage(damage)
  return damage.result!
}

export function createPetBattle(
  species: string,
  skills: string[],
  emblem?: string,
  training?: {
    skinId?: string
    ivs: StatOutBattle
    ivMax?: StatOutBattle
    evs?: StatOutBattle
    individualValueMax: number
  },
  reserves: { species: string; skills: string[]; emblem?: string }[] = [],
  opponentTeam = [{ species: 'pet_dilan', skills: ['skill_paida'] }],
  options: { combineMultihitPower?: boolean; format?: 'singles' | 'doubles' } = {},
) {
  const stats = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }
  const defaults = { level: 100, nature: 'Hardy', evs: stats, ivs: stats }
  const [owner, opponent] = catalog.parsePlayers(
    [
      {
        name: 'A',
        team: [
          {
            ...defaults,
            name: species,
            species,
            skills,
            emblem,
            skinId: training?.skinId,
            ivs: training?.ivs ?? stats,
            evs: training?.evs ?? stats,
            ivMax: training?.ivMax,
          },
          ...reserves.map(pet => ({ ...defaults, ...pet, name: pet.species })),
        ],
      },
      { name: 'B', team: opponentTeam.map(pet => ({ ...defaults, ...pet, name: pet.species })) },
    ],
    { individualValueMax: training?.individualValueMax },
  )
  const battle = catalog.createBattle(owner, opponent, {
    individualValueMax: training?.individualValueMax,
    rngSeed: species,
    combineMultihitPower: options.combineMultihitPower,
    format: options.format,
    timerConfig: { enabled: false },
  })
  battles.push(battle)

  function use(id: string, actor: Player = owner, willHit: boolean | null = true) {
    const skill = actor.activePet.skills.find(candidate => candidate.baseId === id)
    if (!skill) throw new Error(`Missing equipped skill ${id}`)
    actor.currentRage = actor.maxRage
    const turn = new TurnContext(actor.battle!)
    const context = new UseSkillContext(turn, actor, actor.activePet, skill.target, skill)
    if (willHit !== null) context.hitOverrides.push({ willHit, priority: 1000 })
    const phase = new SkillPhase(context)
    expect(turn.battle.phaseManager.run(phase).success).toBe(true)
    return context
  }

  return { owner, opponent, battle, use }
}

export function petBattle(...args: Parameters<typeof createPetBattle>) {
  const fixture = createPetBattle(...args)
  expect(fixture.battle.phaseManager.run(new BattleStartPhase(fixture.battle)).success).toBe(true)
  return fixture
}
