import { expect, it } from 'vitest'
import {
  AttackTargetOpinion,
  BattleMessageType,
  BattlePhase,
  setGlobalLogger,
  type baseMarkId,
  type Battle,
} from '@arcadia-eternity/battle/engine'
import { createOfficialContent } from '@arcadia-eternity/data-pack-base/effects'
import { loadBasePrototypeData } from './base-metadata'
import input from '../fixtures/official-switch.input.json'
import { binding, shadowTag } from './selection-restriction-fixtures'

setGlobalLogger({ info() {}, warn() {}, error() {}, debug() {} })
const content = createOfficialContent(loadBasePrototypeData(), 'switch-skills/test')
const run = (battle: Battle, resume = false) =>
  (resume ? battle.resumeBattle() : battle.startBattle()).catch(error => {
    if (error.message !== 'Battle cancelled') throw error
  })

it('casts an affordable locked skill after an AI replacement enters', async () => {
  const teams = structuredClone(input.teams).map((team, index) => ({ ...team, id: String(index).repeat(21) }))
  teams[0].team[0].skills = ['skill_paida', 'skill_qili']
  teams[1].team[0].maxHp = 1
  teams[1].team[1].skills = ['skill_paida', 'skill_dixiulazhinu']
  const [a, b] = content.parsePlayers(teams, { aiPlayerIds: [teams[1].id] })
  const battle = content.createBattle(a, b, {
    simultaneousSwitchSkills: true,
    rngSeed: 201,
    timerConfig: { enabled: false },
  })
  b.currentRage = 100
  const running = run(battle)
  try {
    await battle.waitForInputReady()
    const move = battle.getAvailableSelection(a.id).find(action => action.type === 'use-skill')
    expect(battle.setSelection(move!)).toBe(true)
    await battle.waitForInputReady()
    expect(battle.currentPhase).toBe(BattlePhase.SwitchPhase)
    expect(b.activePet.isAlive).toBe(false)
    const reserve = b.team[1]
    expect(b.currentRage).toBe(100)
    expect(b.selection).toMatchObject({ type: 'switch-skill', pet: reserve.id, skill: reserve.skills[0].id, rage: 80 })
    const moves: string[] = []
    battle.registerListener(message => {
      if (message.type === BattleMessageType.SkillUse && message.data.user === reserve.id)
        moves.push(message.data.skill)
    })
    const plan = battle
      .getAvailableSelection(a.id)
      .find(action => action.type === 'switch-skill' && action.skill === a.activePet.skills[1].id)
    expect(battle.setSelection(plan!)).toBe(true)
    await battle.waitForInputReady()
    expect(b.activePet).toBe(reserve)
    expect(battle.currentTurn).toBe(2)
    expect(moves).toEqual([reserve.skills[0].id])
  } finally {
    await battle.cleanup()
    await running
  }
})

for (const [mark, initial, estimate, actual, succeeds] of [
  [undefined, 50, 40, 40, true],
  [undefined, 5, 4, 4, false],
  ['mark_shuanghunxuanlv', 50, 40, 0, false],
  ['mark_feixuanzhen', 5, 4, 5, true],
] as const) {
  it(`settles a committed move against actual rage (${mark ?? 'ordinary'}, ${initial} rage)`, async () => {
    const [a, b] = content.parsePlayers(input.teams)
    let battle = content.createBattle(a, b, {
      simultaneousSwitchSkills: true,
      rngSeed: 5,
      timerConfig: { enabled: true },
    })
    b.activePet.isAlive = false
    b.activePet.currentHp = 0
    battle.lastKiller = a
    a.currentRage = initial
    if (mark) {
      const instance = content.getMark(mark as baseMarkId).createInstance()
      instance.setOwner(a.activePet, battle.emitter)
      a.activePet.marks.push(instance)
    }
    let running = run(battle)
    try {
      await battle.waitForInputReady()
      expect(battle.currentPhase).toBe(BattlePhase.SwitchPhase)
      const options = battle.getAvailableSelection(a.id)
      const plan = options.find(action => action.type === 'switch-skill' && action.pet === a.team[1].id)
      expect(plan).toMatchObject({ type: 'switch-skill', rage: estimate, skill: a.team[1].skills[0].id })
      expect(a.currentRage).toBe(initial)
      expect(a.activePet).toBe(a.team[0])
      if (mark) expect(a.activePet.marks.some(m => m.baseId === mark && m.isActive)).toBe(true)
      const opponent = battle.getAvailableSelection(b.id)
      expect(battle.setSelection(plan!)).toBe(true)
      expect(battle.setSelection(options[0])).toBe(false)
      expect(battle.getAvailableSelection(a.id)).toEqual([])
      expect(battle.getAvailableSelection(b.id)).toEqual(opponent)
      expect(a.activePet).toBe(a.team[0])
      const saved = content.snapshot(battle)
      await battle.cleanup()
      await running
      battle = content.restore(saved)
      const events: string[] = []
      const attempts: { skill: string; result: string }[] = []
      let balanceBeforeSkills: number | undefined
      battle.registerListener(m => {
        events.push(m.type)
        if (
          (m.type === BattleMessageType.SkillUse || m.type === BattleMessageType.SkillUseFail) &&
          m.data.user === a.team[1].id
        )
          attempts.push({ skill: m.data.skill, result: m.type === BattleMessageType.SkillUse ? 'used' : m.data.reason })
        if (m.type === BattleMessageType.TurnStart) balanceBeforeSkills = battle.playerA.currentRage
      })
      running = run(battle, true)
      await battle.waitForInputReady()
      expect(battle.getAvailableSelection(a.id)).toEqual([])
      expect(battle.getAvailableSelection(b.id)).toEqual(opponent)
      const enemyMove = opponent.find(o => o.type === 'switch-skill' && o.skill === b.team[1].skills[1].id)
      expect(battle.setSelection(enemyMove!)).toBe(true)
      await battle.waitForInputReady()
      expect(balanceBeforeSkills).toBe(actual)
      expect(battle.playerA.activePet.id).toBe(a.team[1].id)
      expect(battle.currentTurn).toBe(1)
      expect(events.filter(type => type === BattleMessageType.PetSwitch)).toHaveLength(2)
      expect(events.indexOf(BattleMessageType.TurnStart)).toBeGreaterThan(
        events.lastIndexOf(BattleMessageType.PetSwitch),
      )
      expect(events.slice(0, events.indexOf(BattleMessageType.TurnEnd))).not.toContain(BattleMessageType.TurnAction)
      expect(attempts).toEqual([{ skill: a.team[1].skills[0].id, result: succeeds ? 'used' : 'no_rage' }])
    } finally {
      await battle.cleanup()
      await running
    }
  })
}

it.each(['use-skill', 'switch-skill'] as const)(
  'locks a stay with %s until the opponent replaces its pet',
  async type => {
    const [a, b] = content.parsePlayers(input.teams)
    const battle = content.createBattle(a, b, { simultaneousSwitchSkills: true, timerConfig: { enabled: false } })
    b.activePet.isAlive = false
    b.activePet.currentHp = 0
    battle.lastKiller = a
    const lead = a.activePet
    const skill = lead.skills[1]
    const switches: string[] = []
    const moves: string[] = []
    battle.registerListener(m => {
      if (m.type === BattleMessageType.PetSwitch) switches.push(m.data.player)
      if (m.type === BattleMessageType.SkillUse) moves.push(m.data.skill)
    })
    const running = run(battle)
    try {
      await battle.waitForInputReady()
      const direct = { type: 'use-skill' as const, player: a.id, skill: skill.id, target: skill.target }
      const explicit = { type: 'switch-skill' as const, player: a.id, pet: lead.id, skill: skill.id }
      const away = battle.getAvailableSelection(b.id)
      expect(battle.setSelection({ ...direct, target: AttackTargetOpinion.opponent })).toBe(false)
      const reserve = a.team[1].skills[0]
      expect(battle.setSelection({ ...direct, skill: reserve.id, target: reserve.target })).toBe(false)
      const fainted = b.activePet.skills[0]
      expect(battle.setSelection({ ...direct, player: b.id, skill: fainted.id, target: fainted.target })).toBe(false)
      expect(battle.setSelection(type === 'use-skill' ? direct : explicit)).toBe(true)
      expect(battle.setSelection(type === 'use-skill' ? explicit : direct)).toBe(false)
      expect(battle.getAvailableSelection(b.id)).toEqual(away)
      expect(moves).toEqual([])
      expect(switches).toEqual([])
      expect(battle.setSelection(away[0])).toBe(true)
      await battle.waitForInputReady()
      expect(a.activePet).toBe(lead)
      expect(switches).toEqual([b.id])
      expect(moves.filter(id => id === skill.id)).toHaveLength(1)
    } finally {
      await battle.cleanup()
      await running
    }
  },
)

it.each([false, true])(
  'only fainted players combine a replacement with a move when rewards are off (double KO: %s)',
  async double => {
    const [a, b] = content.parsePlayers(input.teams)
    const battle = content.createBattle(a, b, {
      simultaneousSwitchSkills: true,
      allowFaintSwitch: false,
      timerConfig: { enabled: false },
    })
    for (const player of double ? [a, b] : [b]) {
      player.activePet.currentHp = 0
      player.activePet.isAlive = false
    }
    const running = run(battle)
    try {
      await battle.waitForInputReady()
      for (const player of [a, b]) {
        const target = player === b || double ? player.team[1] : player.activePet
        const options = battle.getAvailableSelection(player.id)
        expect(options.length).toBeGreaterThan(0)
        expect(options.filter(o => o.type === 'switch-skill').every(o => o.pet === target.id)).toBe(true)
        expect(options.filter(o => o.type === 'switch-pet')).toEqual(
          player === a && !double ? [{ type: 'switch-pet', player: a.id, pet: a.team[1].id }] : [],
        )
        expect(
          battle.setSelection({
            type: 'switch-skill',
            player: player.id,
            pet: target.id,
            skill: battle.getOpponent(player).team[1].skills[0].id,
          }),
        ).toBe(false)
        expect(battle.setSelection(options[0])).toBe(true)
      }
      await battle.waitForInputReady()
      expect(battle.currentTurn).toBe(1)
    } finally {
      await battle.cleanup()
      await running
    }
  },
)

it('keeps a paid switch sealed until both players lock and resolves it as the whole turn action', async () => {
  const [a, b] = content.parsePlayers(input.teams)
  let battle = content.createBattle(a, b, {
    simultaneousSwitchSkills: true,
    allowFaintSwitch: false,
    timerConfig: { enabled: true },
    rngSeed: 5,
  })
  b.activePet.isAlive = false
  b.activePet.currentHp = 0
  battle.lastKiller = a
  a.currentRage = 50
  let running = run(battle)
  try {
    await battle.waitForInputReady()
    const paid = { type: 'switch-pet' as const, player: a.id, pet: a.team[1].id }
    const away = battle.getAvailableSelection(b.id)
    expect(battle.getAvailableSelection(a.id)).toContainEqual(paid)
    expect(
      battle.setSelection({ type: 'switch-skill', player: a.id, pet: paid.pet, skill: a.team[1].skills[0].id }),
    ).toBe(false)
    expect(battle.setSelection({ ...paid, player: b.id, pet: b.team[1].id })).toBe(false)
    expect(battle.setSelection(paid)).toBe(true)
    expect(battle.getAvailableSelection(a.id)).toEqual([])
    expect(battle.getAvailableSelection(b.id)).toEqual(away)
    expect(a.activePet).toBe(a.team[0])
    expect(a.currentRage).toBe(50)
    const saved = content.snapshot(battle)
    await battle.cleanup()
    await running
    battle = content.restore(saved)
    const events: string[] = []
    battle.registerListener(m => {
      if (m.type === BattleMessageType.PetSwitch) events.push('switch ' + m.data.player)
      if (m.type === BattleMessageType.TurnStart) events.push('turn')
      if (m.type === BattleMessageType.SkillUse) events.push('cast ' + m.data.skill)
      if (m.type === BattleMessageType.RageChange && m.data.player === a.id && m.data.reason === 'switch')
        events.push('rage ' + m.data.after)
    })
    running = run(battle, true)
    await battle.waitForInputReady()
    expect(battle.getAvailableSelection(a.id)).toEqual([])
    const move = away.find(o => o.type === 'switch-skill' && o.skill === b.team[1].skills[0].id)!
    expect(battle.setSelection(move)).toBe(true)
    await battle.waitForInputReady()
    expect(events).toEqual(['switch ' + b.id, 'turn', 'switch ' + a.id, 'rage 40', 'cast ' + b.team[1].skills[0].id])
    expect(battle.playerA.activePet.id).toBe(paid.pet)
    expect(battle.playerA.activePet.currentHp).toBeLessThan(battle.playerA.activePet.stat.maxHp)
    expect(battle.currentTurn).toBe(1)
  } finally {
    await battle.cleanup()
    await running
  }
})

it.each(['before', 'on entry'] as const)('respects a normal switch restriction applied %s', async timing => {
  const [a, b] = content.parsePlayers(input.teams)
  const battle = content.createBattle(a, b, {
    simultaneousSwitchSkills: true,
    allowFaintSwitch: false,
    timerConfig: { enabled: false },
  })
  b.activePet.isAlive = false
  b.activePet.currentHp = 0
  battle.lastKiller = a
  const owner = timing === 'before' ? a.activePet : b.team[1]
  const mark = (timing === 'before' ? binding : shadowTag).createInstance()
  mark.setOwner(owner, battle.emitter)
  owner.marks.push(mark)
  const rejected: string[] = []
  battle.registerListener(m => {
    if (m.type === BattleMessageType.InvalidAction) rejected.push(m.data.action)
  })
  const running = run(battle)
  try {
    await battle.waitForInputReady()
    const paid = { type: 'switch-pet' as const, player: a.id, pet: a.team[1].id }
    expect(battle.setSelection(paid)).toBe(timing === 'on entry')
    if (timing === 'before') expect(battle.setSelection(battle.getAvailableSelection(a.id)[0])).toBe(true)
    expect(battle.setSelection(battle.getAvailableSelection(b.id)[0])).toBe(true)
    await battle.waitForInputReady()
    expect(a.activePet).toBe(a.team[0])
    expect(battle.currentTurn).toBe(1)
    expect(rejected).toEqual(timing === 'on entry' ? ['switch-pet'] : [])
  } finally {
    await battle.cleanup()
    await running
  }
})

it('asks for another replacement on entry KO while preserving the other committed move', async () => {
  const teams = structuredClone(input.teams)
  teams[1].team.push({ ...teams[1].team[1], maxHp: 300 })
  const [a, b] = content.parsePlayers(teams)
  const battle = content.createBattle(a, b, { simultaneousSwitchSkills: true, timerConfig: { enabled: false } })
  b.activePet.currentHp = 0
  b.activePet.isAlive = false
  battle.lastKiller = a
  const mine = content.getMark('mark_qiandidan' as baseMarkId).createInstance()
  mine.setOwner(b.activePet, battle.emitter)
  b.activePet.marks.push(mine)
  const running = run(battle)
  try {
    await battle.waitForInputReady()
    const home = battle
      .getAvailableSelection(a.id)
      .find(o => o.type === 'switch-skill' && o.pet === a.activePet.id && o.skill)
    const away = battle.getAvailableSelection(b.id).find(o => o.type === 'switch-skill' && o.pet === b.team[1].id)
    expect(away).toMatchObject({ skill: b.team[1].skills[0].id })
    expect(battle.setSelection(home!)).toBe(true)
    expect(battle.setSelection(away!)).toBe(true)
    await battle.waitForInputReady()
    expect(battle.currentPhase).toBe(BattlePhase.SwitchPhase)
    expect(battle.getAvailableSelection(a.id)).toEqual([])
    const replacement = battle.getAvailableSelection(b.id)[0]
    expect(replacement).toMatchObject({ type: 'switch-pet', pet: b.team[2].id })
    expect(content.snapshot(battle).boundary).toBe('switch')
    const moves: string[] = []
    battle.registerListener(event => {
      if (event.type === BattleMessageType.SkillUse) moves.push(event.data.skill)
    })
    expect(battle.setSelection(replacement)).toBe(true)
    await battle.waitForInputReady()
    expect(moves).toEqual([home!.type === 'switch-skill' && home!.skill])
  } finally {
    await battle.cleanup()
    await running
  }
})

it('rejects a committed status move blocked by silence without substituting another skill', async () => {
  const [a, b] = content.parsePlayers(input.teams)
  const battle = content.createBattle(a, b, { simultaneousSwitchSkills: true, timerConfig: { enabled: false } })
  b.activePet.currentHp = 0
  b.activePet.isAlive = false
  battle.lastKiller = a
  const silence = content.getMark('mark_chenmo' as baseMarkId).createInstance()
  silence.setOwner(b.team[1], battle.emitter)
  b.team[1].marks.push(silence)
  b.currentRage = 0
  const attempts: string[] = []
  battle.registerListener(m => {
    if (m.type === BattleMessageType.SkillUse && m.data.user === b.team[1].id) attempts.push('used')
    if (m.type === BattleMessageType.SkillUseFail && m.data.user === b.team[1].id) attempts.push(m.data.reason)
  })
  const running = run(battle)
  try {
    await battle.waitForInputReady()
    const silenced = battle
      .getAvailableSelection(b.id)
      .find(o => o.type === 'switch-skill' && o.skill === b.team[1].skills[1].id)
    expect(silenced).toMatchObject({ rage: 0 })
    expect(battle.setSelection(silenced!)).toBe(true)
    expect(battle.setSelection(battle.getAvailableSelection(a.id)[0])).toBe(true)
    await battle.waitForInputReady()
    expect(battle.currentTurn).toBe(1)
    expect(attempts).toEqual(['disabled'])
  } finally {
    await battle.cleanup()
    await running
  }
})
