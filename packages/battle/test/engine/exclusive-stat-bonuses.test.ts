import { expect, it, vi } from 'vitest'
import { BattleMessageType, type Battle, type Player } from '@arcadia-eternity/battle/engine'
import { createOfficialContent } from '@arcadia-eternity/data-pack-base/effects'
import { loadBasePrototypeData } from './base-metadata'

const APPLY_SPEED = 'fixture_exclusive_speed'
const APPLY_DEFENSE = 'fixture_exclusive_defense'
const FORCE_REPEAT = 'fixture_repeat_enabler'
const FILLER = 'fixture_filler'
const emblemId = 'mark_emblem_jiadou'
const repeatMark = 'mark_zidongsheji'
const speedMark = 'mark_xunjiedou'
const defenseMark = 'mark_jianqiangdou'
const ability = 'mark_ability_budou'

const data = loadBasePrototypeData()
const catalog = createOfficialContent(
  {
    ...data,
    skills: [
      ...data.skills,
      fixtureSkill(APPLY_SPEED, ['effect_skill_add_mark_self_exclusive_flat_speed_bonus']),
      fixtureSkill(APPLY_DEFENSE, ['effect_skill_add_mark_self_exclusive_flat_physical_defense_bonus']),
      fixtureSkill(FORCE_REPEAT, ['effect_skill_add_mark_self_force_repeat_for_3_rounds']),
      fixtureSkill(FILLER),
    ],
  },
  'exclusive-stat-bonuses/test',
)

function fixtureSkill(id: string, effect: string[] = []) {
  return { id, effect, power: 1, rage: 0, element: 'Normal', category: 'Physical', target: 'opponent', accuracy: 100 }
}

async function withBattle(emblem: boolean, run: (battle: Battle) => Promise<void>) {
  const spread = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }
  const defaults = { species: 'pet_dilan', level: 100, nature: 'Hardy', evs: spread, ivs: spread, maxHp: 9999 }
  const [owner, opponent] = catalog.parsePlayers([
    {
      name: 'A',
      team: [
        {
          ...defaults,
          name: 'A',
          ability,
          emblem: emblem ? emblemId : undefined,
          skills: [APPLY_SPEED, APPLY_DEFENSE, FORCE_REPEAT, FILLER],
        },
      ],
    },
    { name: 'B', team: [{ ...defaults, name: 'B', skills: [FILLER] }] },
  ])
  const battle = catalog.createBattle(owner, opponent, {
    rngSeed: 'exclusive-bonuses',
    timerConfig: { enabled: false },
  })
  const rng = vi.spyOn(battle, 'random').mockReturnValue(0.5)
  const running = battle.startBattle().catch((error: unknown) => {
    if (!(error instanceof Error) || error.message !== 'Battle cancelled') throw error
  })
  try {
    await battle.waitForInputReady()
    await run(battle)
  } finally {
    rng.mockRestore()
    await battle.cleanup()
    await running
  }
}

function choose(battle: Battle, player: Player, baseId: string) {
  const skill = player.activePet.skills.find(entry => entry.baseId === baseId)
  const selection = battle
    .getAvailableSelection(player.id)
    .find(entry => entry.type === 'use-skill' && entry.skill === skill?.id)
  if (!selection) throw new Error(`Cannot choose ${baseId}`)
  expect(battle.setSelection(selection)).toBe(true)
}

async function turn(battle: Battle, baseId: string) {
  const end = new Promise<void>(resolve => {
    battle.registerListener(function listener(message) {
      if (message.type !== BattleMessageType.TurnEnd) return
      battle.unregisterListener(listener)
      resolve()
    })
  })
  choose(battle, battle.playerA, baseId)
  choose(battle, battle.playerB, FILLER)
  await end
  await battle.waitForInputReady()
}

it.each([false, true])(
  'replaces the previous stat bonus, heals once and respects the equipped bonus (%s)',
  async emblem => {
    await withBattle(emblem, async battle => {
      const pet = battle.playerA.activePet
      const { spe, def } = pet.stat
      pet.currentHp -= 1000
      const healed: number[] = []
      battle.registerListener(message => {
        if (message.type === BattleMessageType.Heal && message.data.target === pet.id) healed.push(message.data.amount)
      })
      const increment = emblem ? 90 : 75

      await turn(battle, FILLER)
      expect(healed).toEqual([])
      await turn(battle, APPLY_SPEED)
      expect(pet.stat.spe).toBe(spe + increment)
      expect(pet.marks.some(mark => mark.isActive && mark.baseId === speedMark)).toBe(true)
      await turn(battle, APPLY_DEFENSE)
      expect(pet.stat.spe).toBe(spe)
      expect(pet.stat.def).toBe(def + increment)
      expect(pet.marks.some(mark => mark.isActive && mark.baseId === speedMark)).toBe(false)
      expect(pet.marks.some(mark => mark.isActive && mark.baseId === defenseMark)).toBe(true)
      expect(healed).toEqual([35, 35])
    })
  },
)

it('replaces three later selections and expires without refreshing itself', async () => {
  await withBattle(false, async battle => {
    const pet = battle.playerA.activePet
    const used: string[] = []
    battle.registerListener(message => {
      if (message.type === BattleMessageType.SkillUse && message.data.user === pet.id) used.push(message.data.baseSkill)
    })
    await turn(battle, FORCE_REPEAT)
    for (let round = 0; round < 3; round++) await turn(battle, FILLER)
    expect(pet.marks.some(mark => mark.isActive && mark.baseId === repeatMark)).toBe(false)
    await turn(battle, FILLER)
    expect(used).toEqual([FORCE_REPEAT, FORCE_REPEAT, FORCE_REPEAT, FORCE_REPEAT, FILLER])
  })
})
