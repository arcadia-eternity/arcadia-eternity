import assert from 'node:assert/strict'
import {
  checkpointFor,
  journey,
  launch,
  marketWindow,
  restore,
  roadWindow,
  standardCampaign,
  starterOptions,
  type ExpeditionContent,
  type Journey,
} from '../packages/expedition/src'
import { breaks } from '../packages/expedition/src/world/registry'
import { eventCursor, grassReward } from '../packages/expedition/src/world/events'
import { exits, schedule } from '../packages/expedition/src/world/schedule'
import { promisedMember } from '../packages/expedition/src/world/contracts'

// Enumerate actual seeded event choices separately from ordinary wild pools.
// Stage the same legal starter with a wound and a forgotten move so both
// healing and memory offers have a valid target. No special recruit is seeded.
export function verifyInvitations(content: ExpeditionContent) {
  const world = content.world!
  const targets = new Set([
    ...world.spec.invitations.map(s => s.species),
    ...world.spec.regions.flatMap(r => (r.trial ? [r.trial.species] : [])),
    ...content.events.filter(e => e.id === 'invasion').flatMap(e => e.recruits?.map(r => r.species) ?? []),
  ])
  const seen = new Set<string>()
  const doors = new Set<string>()
  const starter = standardCampaign(content, 'schedule-invitations')
  const pick = starterOptions(content, starter.profile, 'dilan').choice
  const owner = { account: 'invitations', platform: 'lamp' } as const
  function restored(state: Journey) {
    return journey(
      restore(content, owner, JSON.parse(JSON.stringify(checkpointFor(content, owner, 0, state)))).campaign,
    )
  }
  for (let i = 0; i < 4096 && (seen.size < targets.size || doors.size < 2); i++) {
    const seed = 'invitation-' + i
    const staged = launch(content, starter, seed, [pick])
    staged.run.coins = 1000
    const member = staged.run.team[0]
    member.hp = 0.7
    if (member.skills.length > 1) member.forgotten = member.skills.splice(1, 1)
    assert(staged.run.contracts)
    const path: string[] = []
    for (let chapter = 0; chapter < 6; chapter++) {
      const options = exits(world, seed, path)
      const region = options[i % options.length]
      path.push(region)
      const wins = eventCursor(world, { ...staged.run, path }, chapter)
      if (wins === undefined) continue
      const c = { ...staged, run: { ...staged.run, path: [...path], wins } }
      const road = roadWindow(content, c)
      const reward: Journey = { ...c, run: { ...c.run, phase: { kind: 'reward', round: 0, sequence: 0 } } }
      const page = region === 'grass' ? grassReward(content, reward) : undefined
      let selected: Journey
      if (page) {
        const market = marketWindow(content, reward)
        const before = market.actions.checkpoint.state.run.phase
        assert(before.kind === 'reward' && before.offers)
        assert(market.actions.canExecute(market.track()))
        market.actions.execute(market.track())
        const taken = restored(market.actions.checkpoint.state)
        assert.equal(taken.run.forfeitPick, wins)
        assert(taken.run.phase.kind === 'reward' && taken.run.phase.offers)
        assert.deepEqual(taken.run.phase.offers.free, [])
        assert.deepEqual(taken.run.phase.offers.shelf, before.offers.shelf)
        const resumed = marketWindow(content, taken)
        assert(!resumed.actions.canExecute(resumed.track()))
        const supply = resumed.buy('potion', taken.run.team[0].id, 'supply')
        assert(resumed.actions.canExecute(supply))
        resumed.actions.execute(supply)
        resumed.actions.execute(resumed.pass())
        selected = restored(resumed.actions.checkpoint.state)
      } else {
        const e = road.event
        if (!e || !(e.id.startsWith('trace-') || ['purgatory-invitation', 'tree-keeper', 'invasion'].includes(e.id)))
          continue
        const option = e.options.find(o => ['accept', 'track', 'rescue'].includes(o.key))
        assert(option)
        road.actions.execute(road.choose(option.key))
        selected = road.actions.checkpoint.state
        if (e.id === 'purgatory-invitation') doors.add(e.title)
      }
      const stages = selected.run.contract!.stages
      const target = stages.at(-1)!
      assert(target.recruit)
      if (seen.has(target.recruit)) continue
      const cursor = restored(selected)
      assert(target.at < breaks[chapter + 1] - 1)
      if (region === 'fire' && cursor.run.contract?.id === 'trace-fire') assert.equal(cursor.run.nextRageCost, 15)
      if (region === 'bug' && cursor.run.contract?.id === 'trace-bug') assert(target.at >= wins + 2)
      let action = cursor
      if (cursor.run.wins !== target.at || cursor.run.phase.kind === 'road') {
        const arrival: Journey = { ...cursor, run: { ...cursor.run, wins: target.at, phase: { kind: 'road' } } }
        const decision = roadWindow(content, arrival)
        if (target.optional) {
          const decline = roadWindow(content, restored(arrival))
          decline.actions.execute(decline.choose('decline'))
          const original = restored(decline.actions.checkpoint.state)
          assert.deepEqual(roadWindow(content, original).offers[0].stop, schedule(world, original.run, path)[0])
          decision.actions.execute(decision.choose('accept'))
        } else decision.actions.execute(decision.proceed(decision.offers[0].key))
        action = restored(decision.actions.checkpoint.state)
      }
      assert(action.run.phase.kind === 'battle')
      const encounter = action.run.phase.encounter
      assert(!encounter.capture)
      assert.deepEqual(
        encounter.enemies.map(m => m.species),
        target.roster,
      )
      const promised = promisedMember(content, action.run)
      assert.equal(promised?.species, target.recruit)
      const actual = target.roster[0]
      if (action.run.contract?.id === 'purgatory-invitation') {
        assert.equal(world.form(actual, promised!.level), target.recruit)
        assert(action.run.spentInvites?.includes('seven-sins'))
      }
      assert(targets.has(actual), actual)
      seen.add(actual)
    }
  }
  assert.deepEqual(doors, new Set(['地月 · 炼狱入口', '约瑟之钥']))
  verifySharedPurgatoryProgress(content, restored)
  assert.deepEqual(seen, targets)
  console.log('Verified seeded event challenges', seen.size, 'including both purgatory entrances')
  return new Set([...seen].map(id => content.forSpecies(id)!.id))
}

// Find both orders on legal paths, then carry the actual choice and save
// through the intervening route cursors. Isolate the invitation draw so a
// competing event cannot make a missing once-check look like a pass.
function verifySharedPurgatoryProgress(content: ExpeditionContent, restored: (state: Journey) => Journey) {
  const world = content.world!
  const game = { ...content, events: content.events.filter(e => e.id === 'purgatory-invitation') }
  assert.equal(game.events.length, 1)
  const campaign = standardCampaign(game, 'shared-purgatory')
  const starter = starterOptions(game, campaign.profile, 'dilan').choice
  const tested = new Set<string>()
  for (let i = 0; i < 512 && tested.size < 2; i++) {
    const seed = 'purgatory-progress-' + i
    const base = launch(game, campaign, seed, [starter])
    const path: string[] = []
    const openings = new Map<string, Journey>()
    for (let chapter = 0; chapter < 6; chapter++) {
      const options = exits(world, seed, path)
      const region = options[(i + chapter) % options.length]
      path.push(region)
      const wins = eventCursor(world, { ...base.run, path }, chapter)
      if (wins === undefined) continue
      const candidate = {
        ...base,
        run: { ...base.run, path: [...path], wins },
      }
      const door = roadWindow(game, candidate).event
      if (!door) continue
      const first = [...openings.values()].find(c => (c.run.path!.at(-1) === 'ground') !== (region === 'ground'))
      if (first) {
        const { event } = roadWindow(game, first)
        if (!tested.has(event!.title)) {
          for (const key of ['accept', 'decline']) {
            const start = roadWindow(game, first)
            start.actions.execute(start.choose(key))
            const chosen = restored(start.actions.checkpoint.state)
            assert.deepEqual(chosen.run.spentInvites, ['seven-sins'])
            const later = restored({
              ...chosen,
              run: { ...chosen.run, path: candidate.run.path, wins: candidate.run.wins, phase: { kind: 'road' } },
            })
            assert.equal(roadWindow(game, later).event, undefined)
          }
          tested.add(event!.title)
        }
      }
      openings.set(door.title, candidate)
    }
  }
  assert.deepEqual(tested, new Set(['地月 · 炼狱入口', '约瑟之钥']))
}
