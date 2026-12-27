import assert from 'node:assert/strict'
import { PlayerSchema } from '@arcadia-eternity/schema'
import { individualValueSpread } from '@arcadia-eternity/const'
import {
  captureWindow,
  collect,
  experienceAt,
  launch,
  journeyBattleInput,
  roadWindow,
  standardCampaign,
  starterOptions,
  type ExpeditionContent,
  type Journey,
} from '../packages/expedition/src'
import { fullParty } from './verify-expedition-experience'
import { openSlots } from '../packages/expedition/src/world/contracts'
import { breaks } from '../packages/expedition/src/world/registry'
import { advanceMember, loadout } from '../packages/expedition/src/world/roster'
import { exits } from '../packages/expedition/src/world/schedule'

function withYida(content: ExpeditionContent) {
  const start = standardCampaign(content, 'knight-cards')
  start.profile = collect(
    content,
    start.profile,
    { family: 'yida', nature: 'Hardy', ivs: individualValueSpread(24) },
    'capture',
  )
  return start
}

export function tunnelChallenge(content: ExpeditionContent, ownYida: boolean) {
  const world = content.world!
  const start = ownYida ? withYida(content) : standardCampaign(content, 'tunnel')
  const picks = (ownYida ? ['yida', 'dilan'] : ['dilan']).map(k => starterOptions(content, start.profile, k).choice)
  for (let i = 0; i < 512; i++) {
    const seed = 'tunnel-' + i
    if (exits(world, seed, [])[0] !== 'fire') continue
    const c = launch(content, start, seed, picks)
    c.run.path = ['fire']
    c.run.team[0] = advanceMember(content, c.run.team[0], experienceAt(ownYida ? 12 : 48))
    for (const at of openSlots(world, c.run, 1)) {
      c.run.wins = at
      if (roadWindow(content, c).event?.id === 'time-traveler-yiluda') return c
    }
  }
  throw Error('Missing time traveler in the fire region')
}

export function knightChallenge(content: ExpeditionContent, level: number) {
  const world = content.world!
  const start = withYida(content)
  const choices = ['dilan', 'yida'].map(key => starterOptions(content, start.profile, key).choice)
  const seed = 'fourth-card'
  const state = launch(content, start, seed, choices)
  const path: string[] = []
  while (path.length < 3) path.push(exits(world, seed, path)[0])
  state.run.path = path
  state.run.wins = openSlots(world, state.run, breaks[2] + 1)[0]
  state.run.team = state.run.team.map(m => advanceMember(content, m, experienceAt(level)))
  return state
}

export function fullKnightParty(content: ExpeditionContent, state: Journey) {
  const extra = launch(content, { ...state, run: null }, 'spare', [
    starterOptions(content, state.profile, 'xiuxiu').choice,
  ])
  const full = fullParty(content, { ...state, run: { ...state.run, team: [...state.run.team, extra.run.team[0]] } })
  const level = state.run.team[0].level
  full.run.team = full.run.team.map(member => {
    const grown = advanceMember(content, member, experienceAt(level))
    return { ...grown, skills: loadout(content.index, grown.species, level, true) }
  })
  return full
}

export function verifyKnights(content: ExpeditionContent, restore: (state: Journey) => Journey) {
  const starter = restore(tunnelChallenge(content, true))
  assert.equal(content.family('yida').cost, 4)
  assert.equal(content.family('yida').egg?.tier, 'epic')
  assert(!content.family('yida').egg?.requiresCollection)
  assert.equal(starter.run.team[0].species, 'pet_yida')
  const skip = roadWindow(content, starter)
  assert.match(skip.event!.text, /你的伊达/)
  skip.actions.execute(skip.choose('pass'))
  const skipped = restore(skip.actions.checkpoint.state)
  const battle = roadWindow(content, starter)
  battle.actions.execute(battle.choose('fight'))
  const entered = restore(battle.actions.checkpoint.state)
  const input = journeyBattleInput(content, entered)
  assert.equal(input.options?.format, 'doubles')
  assert.equal(input.alliedPet, undefined)
  const players = input.players.map(p => PlayerSchema.parse(p))
  assert.deepEqual(
    players.map(p => p.team.map(m => m.species)),
    [
      ['pet_yida', 'pet_yiluda'],
      ['pet_huanyiyouming', 'pet_chiyiyouming'],
    ],
  )
  assert.equal(players[0].team[0].id, starter.run.team[0].id)
  const evolved = structuredClone(starter)
  evolved.run.team[0] = advanceMember(content, evolved.run.team[0], experienceAt(36))
  const own = evolved.run.team[0]
  const tunnel = roadWindow(content, restore(evolved))
  assert.doesNotMatch(tunnel.event!.text, /另一个伊鲁达/)
  assert.deepEqual(tunnel.event!.options[0].lineup, { fixedLead: own.id, limit: 2, starters: 2 })
  tunnel.actions.execute(tunnel.choose('fight'))
  const pair = journeyBattleInput(content, restore(tunnel.actions.checkpoint.state))
  assert.equal(pair.options?.format, 'doubles')
  assert.deepEqual(
    PlayerSchema.parse(pair.players[0]).team.map(m => m.id),
    evolved.run.team.map(m => m.id),
  )
  const state = restore(knightChallenge(content, 48))
  const later = (s: Journey) =>
    roadWindow(
      content,
      restore({
        ...state,
        run: { ...state.run, storyFlags: s.run.storyFlags },
      }),
    ).event!
  assert.doesNotMatch(later(skipped).text, /上次在幻空通道/)
  assert.match(later(entered).text, /上次在幻空通道/)
  const id = 'phantom-knights'
  const road = roadWindow(content, state)
  assert.equal(road.event?.id, id)
  road.actions.execute(road.choose('pass'))
  const passed = restore(road.actions.checkpoint.state)
  assert.equal(passed.run.wins, state.run.wins)
  assert(!roadWindow(content, passed).event)
  const fight = roadWindow(content, state)
  fight.actions.execute(fight.choose('guard'))
  const { run, profile } = restore(fight.actions.checkpoint.state)
  assert(run.phase.kind === 'battle' && run.visit)
  const { ally, enemies, escortTurns } = run.phase.encounter
  const [other, lead] = state.run.team
  assert.equal(ally, undefined)
  assert.equal(escortTurns, undefined)
  assert.deepEqual(run.phase.encounter.lineup, [lead.id, other.id])
  const wrongOrder = structuredClone(run)
  assert(wrongOrder.phase.kind === 'battle')
  wrongOrder.phase.encounter.lineup!.reverse()
  assert.throws(() => restore({ ...state, run: wrongOrder }), /Invalid escort lineup/)
  const solo = structuredClone(state)
  solo.run.team[0].hp = 0
  const assist = roadWindow(content, restore(solo))
  assist.actions.execute(assist.choose('guard'))
  const soloInput = journeyBattleInput(content, restore(assist.actions.checkpoint.state))
  assert.equal(soloInput.options?.format, 'doubles')
  const soloTeam = PlayerSchema.parse(soloInput.players[0]).team
  assert.equal(soloTeam[0].id, lead.id)
  assert.deepEqual(
    soloTeam.map(m => m.species),
    ['pet_yiluda', 'pet_yida'],
  )
  const bench = fullKnightParty(content, state)
  const [yiluda] = bench.run.team.splice(1, 1)
  yiluda.hp = 0.5
  bench.run.team.push(yiluda)
  const select = roadWindow(content, restore(bench))
  assert.deepEqual(select.event!.options[0].lineup, { fixedLead: yiluda.id, limit: 6, starters: 2 })
  const order = bench.run.team.map(m => m.id).reverse()
  select.actions.execute(select.choose('guard', order))
  const active = restore(select.actions.checkpoint.state)
  const controlled = journeyBattleInput(content, active)
  assert.equal(controlled.options?.format, 'doubles')
  assert.equal(controlled.alliedPet, undefined)
  const team = PlayerSchema.parse(controlled.players[0]).team
  assert.deepEqual(
    team.map(m => m.id),
    order,
  )
  assert.deepEqual(team[0].skills, yiluda.skills)
  assert.deepEqual(controlled.options.opening?.pets?.[yiluda.id]?.hp, { ratio: 0.5 })
  assert.deepEqual(active.run.team, bench.run.team)
  assert.deepEqual(
    enemies.map(m => m.name),
    ['幻影飓风', '幻齿骤雨', '幻蹄雷电', '幻翼幽冥'],
  )
  const won = restore({ ...state, run: { ...run, phase: { kind: 'road' }, visit: { ...run.visit, result: 'won' } } })
  const leave = roadWindow(content, won)
  assert.deepEqual(
    leave.event?.options.map(o => o.key),
    [...enemies.map(m => content.forSpecies(m.species)!.starter), 'leave'],
  )
  leave.actions.execute(leave.choose('leave'))
  assert.deepEqual(restore(leave.actions.checkpoint.state).profile, profile)

  // A full team must still be able to collect the selected family without swapping.
  const full = fullKnightParty(content, won)
  const pick = roadWindow(content, full)
  const family = content.forSpecies(enemies[0].species)!
  pick.actions.execute(pick.choose(family.starter))
  const pending = restore(pick.actions.checkpoint.state)
  assert.equal(pending.run.phase.kind, 'recruit')
  const keep = captureWindow(content, pending)
  keep.actions.execute(keep.recruit('keep'))
  const kept = restore(keep.actions.checkpoint.state)
  assert.deepEqual(kept.run.team, full.run.team)
  assert.equal(kept.profile.collection[family.id].captured, 1)
  const acquired = new Set<string>()
  for (const enemy of enemies) {
    const family = content.forSpecies(enemy.species)!
    const youming = family.id === 'youming'
    assert.deepEqual(
      content.formsOf(family.id).map(key => content.world!.evolution(key)?.level),
      youming ? [18, 38, undefined] : [20, 40, undefined],
    )
    assert.equal(content.canCapture(family, profile, 'wild'), youming)
    assert.equal(family.egg?.tier, 'epic')
    assert.equal(family.egg.requiresCollection, youming ? undefined : true)
    assert.equal(family.cost, 4)
    const choice = roadWindow(content, won)
    choice.actions.execute(choice.choose(family.starter))
    const joined = restore(choice.actions.checkpoint.state)
    assert.equal(joined.run.team.at(-1)?.species, enemy.species)
    assert.equal(joined.profile.collection[family.id].captured, 1)
    assert.equal(Object.keys(joined.profile.collection).length, Object.keys(profile.collection).length + 1)
    assert(!roadWindow(content, joined).event)
    assert.equal(joined.run.wins, state.run.wins)
    acquired.add(family.id)
  }
  console.log('Verified all four knight choices, full party and departure without a recruit')
  return acquired
}
