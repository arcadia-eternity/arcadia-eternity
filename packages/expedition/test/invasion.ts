import assert from 'node:assert/strict'
import { BattleStatus } from '@arcadia-eternity/const'
import { chooseAction, battlePolicies } from '@arcadia-eternity/battle/engine'
import { createHostBattle, LocalBattleSystem } from '@arcadia-eternity/battle/host'
import type { SandboxContent } from '@arcadia-eternity/battle/sandbox/effects'
import {
  captureWindow,
  joiningMember,
  experienceAt,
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
  const slots = [22, 23, 24]
  const kaiser = content.forSpecies('pet_kaisa')!
  const context = {
    content,
    world,
    current,
    region: 'grass',
    camp: false,
    chapter: 2,
    openSlots: slots,
    rng: new GameRng('invasion'),
  }
  for (const chapter of [0, 1]) assert(!invasion.offer({ ...context, chapter }))
  assert(!invasion.offer({ ...context, openSlots: slots.slice(0, 2) }))
  assert.deepEqual(
    invasion.offer(context)!.options[0].contract!.stages.map(s => s.at),
    [22, 24],
  )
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
  // Generate pre-trial saves, then restore them with the current event registry.
  const legacy = { ...content, events: [invasion] }
  const reached = new Set<string>()
  for (let n = 0; n < 128 && reached.size < world.spec.stories.length; n++) {
    const c = launch(route, profile, 'energy-tree-' + n, starters)
    if (reached.has(c.run.story)) continue
    c.run.path = exits(world, c.run.seed, [])
    while (c.run.path.length < 3) c.run.path.push(exits(world, c.run.seed, c.run.path)[0])
    // A rescue can immediately precede a trainer. Use a full starter party for the pursuit.
    c.run.team = c.run.team.map(m => joiningMember(route, { ...m, level: 100, experience: experienceAt(100) }))
    for (let i = 22; i <= 26; i++) {
      c.run.wins = i
      const available = openSlots(world, c.run)
      if (available[0] !== i || !available.some(at => at >= i + 2)) continue
      const actions = roadWindow(legacy, c)
      if (actions.event?.id !== 'invasion') continue
      assert(!roadWindow(route, c).event)
      const inspect = roadWindow(legacy, c)
      inspect.actions.execute(inspect.choose('hooks'))
      const page = restored(route, inspect.actions.checkpoint.state)
      assert.equal(page.run.wins, i)
      const hooks = roadWindow(route, page)
      hooks.actions.execute(hooks.choose('sever'))
      const severed = restored(route, hooks.actions.checkpoint.state)
      assert.equal(severed.run.contract?.stages.length, 1)
      assert.equal(severed.run.modifiers.rally, true)
      assert.equal(route.rewards.benefits(severed.run).openingRage, 30)
      assert.equal(severed.run.phase.kind, 'battle')
      const refusal = roadWindow(legacy, c)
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
      let decision = restored(route, market.actions.checkpoint.state)
      const destination = start.run.contract!.stages[1].at
      assert(destination >= i + 2)
      while (decision.run.wins < destination) {
        const travel = roadWindow(route, decision)
        assert(!travel.event)
        travel.actions.execute(travel.proceed(travel.offers[0].key))
        let result = await win(host, route, restored(route, travel.actions.checkpoint.state))
        if (result.run.phase.kind === 'capture') {
          const capture = captureWindow(route, result)
          capture.actions.execute(capture.pass())
          result = restored(route, capture.actions.checkpoint.state)
        }
        const reward = marketWindow(route, result)
        reward.actions.execute(reward.pass())
        decision = restored(route, reward.actions.checkpoint.state)
        assert.deepEqual(decision.run.contract, start.run.contract)
      }
      const decline = roadWindow(route, decision)
      decline.actions.execute(decline.choose('decline'))
      const normal = restored(route, decline.actions.checkpoint.state)
      assert(!normal.run.contract)
      assert.deepEqual(normal.profile, decision.profile)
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
  assert.deepEqual(reached, new Set(world.spec.stories.map(s => s.id)))
}
