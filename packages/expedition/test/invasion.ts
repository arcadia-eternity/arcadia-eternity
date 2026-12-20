import assert from 'node:assert/strict'
import { BattleStatus } from '@arcadia-eternity/const'
import { chooseAction, battlePolicies } from '@arcadia-eternity/battle/engine'
import { createHostBattle, LocalBattleSystem } from '@arcadia-eternity/battle/host'
import type { SandboxContent } from '@arcadia-eternity/battle/sandbox/effects'
import {
  captureWindow,
  checkpointFor,
  collect,
  journey,
  journeyBattleInput,
  launch,
  marketWindow,
  observeBattle,
  restore,
  roadWindow,
  standardCampaign,
  starterOptions,
  type ExpeditionContent,
  type Journey,
} from '../src'
import { phantom, invasion } from '../src/standard/expeditions'
import { openSlots } from '../src/world/contracts'
import { exits } from '../src/world/schedule'
import { GameRng } from '@arcadia-eternity/battle/engine'

const scope = { platform: 'lamp', account: 'energy-tree' } as const
function restored(content: ExpeditionContent, current: Journey) {
  const saved = checkpointFor(content, scope, current.run.wins, current)
  return journey(restore(content, scope, JSON.parse(JSON.stringify(saved))).campaign)
}

async function win(host: SandboxContent, content: ExpeditionContent, current: Journey) {
  host.beginSession()
  try {
    const battle = createHostBattle(host.content, journeyBattleInput(content, current))
    const system = new LocalBattleSystem(battle, host.content)
    const observation = observeBattle(content, current.run, system)
    try {
      await system.ready()
      let actions = 0
      for (;;) {
        await system.waitForPendingDecision()
        if (battle.status === BattleStatus.Ended) break
        assert(++actions < 100)
        await system.submitAction(chooseAction(battle.playerA, battlePolicies.offensive))
      }
      const next = (await observation.settle(current)).campaign
      assert.equal(next.run.wins, current.run.wins + 1)
      return restored(content, next)
    } finally {
      observation.dispose()
      await system.cleanup()
    }
  } finally {
    host.endSession()
  }
}

// This is a release-host check, not a mock of the extension's species or effects.
export async function verifyInvasion(content: ExpeditionContent, host: SandboxContent) {
  const world = content.world!
  const profile = standardCampaign(content, 'energy-tree')
  const starters = ['dilan', 'xiuxiu', 'laao'].map(key => starterOptions(content, profile.profile, key).choice)
  const current = launch(content, profile, 'trees', starters.slice(0, 1))
  const slots = [2, 4]
  const kaiser = content.forSpecies('pet_kaisa')!
  const context = {
    content,
    world,
    current,
    region: 'grass',
    camp: false,
    chapter: 0,
    openSlots: slots,
    rng: new GameRng('invasion'),
  }
  assert(!invasion.offer({ ...context, openSlots: [slots[0]] }))
  const past = collect(
    content,
    current.profile,
    { family: kaiser.id, nature: 'Hardy', ivs: current.run.team[0].ivs },
    'capture',
  )
  const scene = (campaign: Journey, seed: string) =>
    invasion.offer({ ...context, current: campaign, rng: new GameRng(seed) })!.options[0].contract!.stages[0]
  const seed = Array.from({ length: 64 }, (_, i) => String(i)).find(s => scene(current, s).roster[0] === 'pet_kaisa')
  assert(seed)
  assert.equal(scene({ ...current, profile: past }, seed).roster[0], 'pet_kaisa')
  assert.equal(
    scene({ ...current, profile: past, run: { ...current.run, recruited: [kaiser.id] } }, seed).title,
    '暗影替身',
  )
  const route = { ...content, events: content.events.filter(e => e.id === 'invasion') }
  assert.equal(route.events.length, 1)
  const reached = new Set<string>()
  for (let n = 0; n < 128 && reached.size < 2; n++) {
    const c = launch(route, profile, 'energy-tree-' + n, starters.slice(0, 1))
    if (reached.has(c.run.story)) continue
    c.run.path = exits(world, c.run.seed, [])
    // Use the real ordinary-slot schedule, with only a test-team level advantage.
    c.run.team[0].level = 100
    for (let i = 2; i <= 5; i++) {
      c.run.wins = i
      const available = openSlots(world, c.run)
      if (available[0] !== i || available[1] !== i + 1) continue
      const actions = roadWindow(route, c)
      if (actions.event?.id !== 'invasion') continue
      const refusal = roadWindow(route, c)
      refusal.actions.execute(refusal.choose('pass'))
      const safe = restored(route, refusal.actions.checkpoint.state)
      assert(!safe.run.contract)
      // Passing a regular road event spends one peaceful stop. Compare the
      // entire next offer with an independent cursor on the same seed and path.
      assert.equal(safe.run.wins, i + 1)
      assert.equal(safe.run.peacefulStops, (c.run.peacefulStops ?? 0) + 1)
      assert.deepEqual(safe.profile, c.profile)
      const expected = roadWindow(route, { ...c, run: { ...c.run, wins: i + 1 } })
      assert.deepEqual(roadWindow(route, safe).offers, expected.offers)
      actions.actions.execute(actions.choose('rescue'))
      const start = restored(route, actions.actions.checkpoint.state)
      const rescued = await win(host, route, start)
      assert.equal(rescued.profile.tickets.regular, c.profile.tickets.regular + 1)
      const market = marketWindow(route, rescued)
      market.actions.execute(market.pass())
      const decision = restored(route, market.actions.checkpoint.state)
      const decline = roadWindow(route, decision)
      decline.actions.execute(decline.choose('decline'))
      const normal = restored(route, decline.actions.checkpoint.state)
      assert(!normal.run.contract)
      assert.deepEqual(normal.profile, rescued.profile)
      assert(roadWindow(route, normal).offers[0].stop.ordinary)
      const proceed = roadWindow(route, decision)
      proceed.actions.execute(proceed.proceed(proceed.offers[0].key))
      const ordinary = restored(route, proceed.actions.checkpoint.state)
      assert(!ordinary.run.contract)
      assert(ordinary.run.phase.kind === 'battle' && ordinary.run.phase.encounter.kind === 'wild')
      const pursue = roadWindow(route, decision)
      assert.equal(pursue.event?.options[0].label, '追踪影灵兽')
      pursue.actions.execute(pursue.choose('accept'))
      const chase = restored(route, pursue.actions.checkpoint.state)
      assert(chase.run.phase.kind === 'battle')
      assert.equal(chase.run.phase.encounter.enemies[0].species, phantom)
      assert.deepEqual(
        chase.run.phase.encounter.enemies[0].skills,
        ['anyingbianta', 'jingxianghongmo', 'anyingzhuizong', 'gouhunlueduo'].map(k => 'expedition-phantom:skill_' + k),
      )
      const won = await win(host, route, chase)
      assert(won.run.phase.kind === 'recruit')
      assert.equal(won.run.phase.target.species, phantom)
      assert.equal(won.profile.collection[content.forSpecies(phantom)!.id].captured, 1)
      assert.equal(won.run.story, c.run.story)
      assert.equal(won.profile.tickets.regular, rescued.profile.tickets.regular)
      const recruit = captureWindow(route, won)
      recruit.actions.execute(recruit.recruit('append'))
      const joined = restored(route, recruit.actions.checkpoint.state)
      assert.equal(joined.run.team.filter(m => m.species === phantom).length, 1)
      const exit = marketWindow(route, joined)
      exit.actions.execute(exit.pass())
      const finished = restored(route, exit.actions.checkpoint.state)
      assert(!finished.run.contract)
      assert.deepEqual(finished.profile, won.profile)
      assert.equal(finished.run.team.filter(m => m.species === phantom).length, 1)
      reached.add(c.run.story)
      break
    }
  }
  assert.deepEqual(reached, new Set(['joseph', 'satan']))
}
