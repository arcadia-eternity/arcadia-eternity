import { verifyKnights } from './verify-expedition-knights'
import { collect } from '../packages/expedition/src/profile/profile'
import { individualValueSpread } from '@arcadia-eternity/const'
import assert from 'node:assert/strict'
import {
  checkpointFor,
  captureWindow,
  recordCapture,
  joiningMember,
  journey,
  launch,
  recallWindow,
  restore,
  roadWindow,
  standardCampaign,
  starterOptions,
  type ExpeditionContent,
  type Journey,
} from '../packages/expedition/src'
import { breaks } from '../packages/expedition/src/world/registry'
import { regionalTrial } from '../packages/expedition/src/world/regionalTrial'
import { exits, firstTrialChapter, schedule } from '../packages/expedition/src/world/schedule'
import { advanceMember } from '../packages/expedition/src/world/roster'
import { experienceAt } from '../packages/expedition/src/run/experience'
import { openSlots, promisedMember, resolveContract } from '../packages/expedition/src/world/contracts'

// Enumerate actual seeded event choices separately from ordinary wild pools.
// Stage the same legal starter with a wound and a forgotten move so both
// healing and memory offers have a valid target. No special recruit is seeded.
export function verifyInvitations(content: ExpeditionContent) {
  const world = content.world!
  function evolved(species: string, level: number) {
    for (let edge = world.evolution(species); edge && level >= edge.level; edge = world.evolution(species))
      species = edge.to
    return species
  }
  assert.deepEqual(world.region('shadow').trial, {
    species: 'expedition-phantom:pet_yinglingdehuanshi',
    location: '能源之潮',
  })
  const targets = new Set([
    ...world.spec.invitations.map(s => s.species),
    ...world.spec.regions.flatMap(r => (r.trial ? [r.trial.species] : [])),
  ])
  const guests = new Set(content.events.find(e => e.id === 'guest-stories')?.recruits?.map(r => r.species))
  assert.equal(guests.size, 53)
  const routes = new Map([
    ['trace-fire', ['lid', 'ash']],
    ['trace-fly', ['feathers', 'dive']],
    ['trace-psychic', ['voice', 'echo-']],
  ])
  let patrol = false
  const leadsSeen = new Set<string>()
  const seen = new Set<string>()
  const doors = new Set<string>()
  const starter = standardCampaign(content, 'schedule-invitations')
  // Each seed samples one stop per region. On a first visit the guaranteed
  // arena takes Sand's stop before ordinary partner offers can be drawn.
  starter.profile.sandArenaInvited = true
  const pick = starterOptions(content, starter.profile, 'dilan').choice
  const fala = content.forSpecies('pet_fala')!.id
  const withFala = {
    ...starter,
    profile: collect(
      content,
      starter.profile,
      { family: fala, nature: 'Hardy', ivs: individualValueSpread(24) },
      'capture',
    ),
  }
  const guide = starterOptions(content, withFala.profile, fala).choice
  const owner = { account: 'invitations', platform: 'lamp' } as const
  function restored(state: Journey) {
    return journey(
      restore(content, owner, JSON.parse(JSON.stringify(checkpointFor(content, owner, 0, state))), 'audit').campaign,
    )
  }
  for (
    let i = 0;
    i < 4096 && (seen.size < targets.size || doors.size < 2 || guests.size > 0 || !patrol || routes.size > 0);
    i++
  ) {
    const seed = 'invitation-' + i
    const staged = launch(content, withFala, seed, i % 2 ? [pick, guide] : [pick])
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
      const dream = region === 'grass' ? 'pet_gusi' : region === 'water' ? 'pet_hema' : undefined
      if (dream && guests.has(dream) && staged.run.team[1]?.species === 'pet_fala') {
        const camp = { ...staged, run: { ...staged.run, path: [...path], wins: breaks[chapter + 1] } }
        const choose = (state: Journey, key: string) => {
          const window = roadWindow(content, state)
          window.actions.execute(window.choose(key))
          return restored(window.actions.checkpoint.state)
        }
        for (const profile of [starter.profile, withFala.profile]) {
          const without = { ...camp, profile, run: { ...camp.run, team: camp.run.team.slice(0, 1) } }
          assert(!roadWindow(content, without, 'camp').event?.options.some(o => o.key === 'night'))
        }
        const atCamp = roadWindow(content, camp).event?.id === 'seahorse' ? choose(camp, 'guide') : camp
        const scene = choose(atCamp, 'night')
        assert.equal(roadWindow(content, scene).event?.title, dream === 'pet_gusi' ? '小小葵的梦境' : '乌达的梦境')
        assert.deepEqual(choose(scene, 'back').run, restored(atCamp).run)
        const alternative = choose(scene, dream === 'pet_gusi' ? 'rest' : 'watch')
        assert.equal(alternative.run.dream, undefined)
        assert.equal(roadWindow(content, alternative).event, undefined)
        if (dream === 'pet_gusi') assert.equal(alternative.run.team[0].hp, 1)
        else assert.equal(alternative.run.modifiers.scout, breaks[chapter + 2])
        const selected = choose(scene, dream)
        const next = roadWindow(content, selected)
        assert(!next.event && next.offers.length)
        for (const offer of next.offers) {
          assert.deepEqual(offer.stop.roster, [dream])
          const window = roadWindow(content, selected)
          window.actions.execute(window.proceed(offer.key))
          const { phase } = restored(window.actions.checkpoint.state).run
          assert(phase.kind === 'battle' && phase.encounter.capture)
          assert.equal(phase.encounter.enemies[0].species, dream)
        }
        guests.delete(dream)
      }
      const trialPlan = regionalTrial(content, staged.run, path)?.plan
      if (chapter < firstTrialChapter) assert.equal(trialPlan, undefined)
      const wins = trialPlan?.at ?? openSlots(world, { ...staged.run, path }, breaks[chapter] + 2)[0]
      if (wins === undefined) continue
      const c = { ...staged, run: { ...staged.run, path: [...path], wins, trialPlan } }
      const road = roadWindow(content, c)
      if (chapter < firstTrialChapter) assert(!road.event?.id.startsWith('trace-'))
      if (road.event?.id === 'quest-leads') {
        const title = road.event.title
        const declined = roadWindow(content, c)
        declined.actions.execute(declined.choose('pass'))
        assert.deepEqual(restored(declined.actions.checkpoint.state).profile.discoveries, c.profile.discoveries)
        road.actions.execute(road.choose('complete'))
        const unlocked = restored(road.actions.checkpoint.state)
        assert(unlocked.profile.discoveries?.some(d => d.source === title))
        withFala.profile = unlocked.profile
        leadsSeen.add(title)
        continue
      }
      let selected: Journey
      if (road.event?.id === 'trace-grass') {
        if (!patrol && road.event.options.some(o => o.key === 'patrol')) {
          const alt = roadWindow(content, c)
          alt.actions.execute(alt.choose('patrol'))
          const route = restored(alt.actions.checkpoint.state)
          assert.equal(route.run.modifiers.scout, breaks[chapter + 1])
          assert.equal(route.run.modifiers.forfeit, undefined)
          assert(route.run.trialBooking!.stages[0].at > trialPlan!.battle)
          patrol = true
        }
        road.actions.execute(road.choose('track'))
        selected = restored(road.actions.checkpoint.state)
        assert.equal(selected.run.wins, wins)
        assert.equal(selected.run.modifiers.forfeit, undefined)
      } else {
        const e = road.event
        if (e?.id === 'guest-stories') {
          if (e.title === '水脉守卫战' && guests.has('pet_naipu')) {
            assert.deepEqual(
              e.options.map(o => o.key),
              ['guard', 'pass'],
            )
            road.actions.execute(road.choose('guard'))
            const entered = restored(road.actions.checkpoint.state)
            const { phase, visit } = entered.run
            assert(phase.kind === 'battle' && visit)
            assert.equal(phase.encounter.ally?.species, 'pet_naiputulong')
            assert.equal(phase.encounter.escortTurns, 3)
            const level = schedule(world, c.run, path)[0].level
            assert.deepEqual(
              phase.encounter.enemies.map(m => m.species),
              ['pet_haikui', evolved('pet_haixiaokui', level)],
            )
            const victory = restored({
              ...entered,
              run: { ...entered.run, phase: { kind: 'road' }, visit: { ...visit, result: 'won' } },
            })
            const reward = roadWindow(content, victory)
            reward.actions.execute(reward.choose('join'))
            const joined = restored(reward.actions.checkpoint.state)
            const partner = joined.run.team.at(-1)!
            assert.equal(partner.species, evolved('pet_naipu', partner.level))
            assert.equal(joined.run.wins, wins)
            guests.delete('pet_naipu')
            continue
          }
          for (const { key } of e.options) {
            if (!guests.has(key)) continue
            assert(key !== 'pet_gusi' && key !== 'pet_hema')
            if (key === 'pet_zhanmu') assert.equal(e.title, '坚强的真正含义')
            if (key === 'pet_huohuazai') {
              const source = '钓鱼爱好者'
              assert(c.profile.discoveries)
              assert(c.profile.discoveries.some(d => d.source === source))
              const locked = roadWindow(content, {
                ...c,
                profile: { ...c.profile, discoveries: c.profile.discoveries.filter(d => d.source !== source) },
              })
              assert(!locked.event?.options.some(o => o.key === key))
            }
            if (key === 'pet_xiaoyuetu') {
              if (c.run.team.length > 1) continue
              assert.equal(e.title, '暗夜的诅咒')
            }
            const branch = roadWindow(content, c)
            branch.actions.execute(branch.choose(key))
            const result = restored(branch.actions.checkpoint.state)
            const phase = result.run.phase
            if (phase.kind === 'battle') {
              assert.notEqual(key, 'pet_xiaoyuetu')
              const stage = result.run.contract!.stages[0]
              const opponents: Record<string, string> = {
                pet_haixiaokui: 'pet_haikui',
                pet_fenfen: 'pet_geleifen',
                pet_sasa: 'pet_saber',
              }
              // A returning route can reach the same guest after an evolution threshold.
              const fixed = key === 'pet_jiujiu' || key === 'pet_xiongji'
              assert.equal(stage.form, fixed ? 'fixed' : 'natural')
              const level = schedule(world, c.run, path)[0].level
              assert.equal(phase.encounter.enemies[0].level, level)
              const foe = fixed ? key : evolved(opponents[key] ?? key, level)
              assert.equal(phase.encounter.enemies[0].species, foe)
              assert.equal(!!phase.encounter.capture, !!stage.wild)
              const promised = promisedMember(content, result.run)
              const recruitSpecies = stage.wild ? foe : key
              assert.equal(stage.recruit, recruitSpecies)
              assert.equal(promised?.species, recruitSpecies)
              if (key === 'pet_fenfen' || key === 'pet_sasa') {
                assert.deepEqual(
                  phase.encounter.enemies.map(m => m.species),
                  Array(6).fill(foe),
                )
                const middle = key === 'pet_fenfen' ? 'pet_leifen' : 'pet_sabo'
                // Late recruits can cross both thresholds without gaining another level.
                for (const level of [20, 21, 40, 41, 100]) {
                  const experience = experienceAt(level)
                  const grown = advanceMember(content, { ...promised!, level, experience }, experience)
                  const recruit: ReturnType<typeof joiningMember> = { ...promised!, level, experience }
                  const pending = recordCapture(
                    content,
                    { ...result, run: { ...result.run, wins: wins + 1 } },
                    recruit,
                    0,
                  )
                  const window = captureWindow(content, pending)
                  window.actions.execute(window.recruit('append'))
                  const joined = window.actions.checkpoint.state.run.team.at(-1)!
                  assert.deepEqual(joined, joiningMember(content, recruit))
                  assert.equal(joined.species, level < 21 ? key : level < 41 ? middle : foe)
                  assert.equal(joined.experience, experience)
                  assert.equal(recruit.species, key)
                  assert.equal(grown.level, level)
                  assert.equal(grown.species, level < 21 ? key : level < 41 ? middle : foe)
                }
              }
              if (stage.wild) assert.deepEqual(promised, phase.encounter.enemies[0])
            } else {
              assert(result.profile.collection[content.forSpecies(key)!.id], key)
              const guest = result.run.team.at(-1)!
              assert.equal(guest.species, evolved(key, guest.level), key)
            }
            guests.delete(key)
          }
          continue
        }
        if (!e || !(e.id.startsWith('trace-') || ['purgatory-invitation', 'tree-keeper'].includes(e.id))) continue
        const route = routes.get(e.id)
        if (route && e.options.some(o => o.key === route[0])) {
          const alt = roadWindow(content, c)
          alt.actions.execute(alt.choose(route[0]))
          const branch = roadWindow(content, restored(alt.actions.checkpoint.state))
          const option = branch.event!.options.find(o => o.key.startsWith(route[1]))!
          branch.actions.execute(branch.choose(option.key))
          let booked = restored(branch.actions.checkpoint.state)
          if (region === 'psychic') {
            // The invitation and rage cost commit only when a move is learned.
            assert.equal(booked.run.trialBooking, undefined)
            const cancel = recallWindow(content, booked)
            cancel.actions.execute(cancel.stop())
            const cancelled = restored(cancel.actions.checkpoint.state)
            assert.equal(cancelled.run.trialBooking, undefined)
            assert.equal(cancelled.run.modifiers.fatigue, undefined)
            const recall = recallWindow(content, booked)
            const choice = recall.choices.find(o => o.move === option.skill)
            assert(choice)
            recall.actions.execute(recall.learn(choice.move, choice.equip ? null : choice.replace[0]))
            booked = restored(recall.actions.checkpoint.state)
          }
          assert.equal(booked.run.trialBooking?.id, e.id)
          if (region === 'fire') {
            assert.equal(booked.run.modifiers.fatigue, undefined)
            assert(booked.run.trialBooking!.stages[0].at > wins + 1)
          } else if (region === 'fly') {
            assert.equal(booked.run.phase.kind, 'battle')
            assert.equal(booked.run.modifiers.tailwind, true)
          } else {
            assert.equal(booked.run.modifiers.fatigue, true)
            assert.equal(booked.run.recall, undefined)
          }
          routes.delete(e.id)
        }
        const option = e.options.find(o => ['accept', 'track'].includes(o.key))
        assert(option)
        road.actions.execute(road.choose(option.key))
        selected = road.actions.checkpoint.state
        if (e.id === 'purgatory-invitation') doors.add(e.title)
      }
      const stages = (selected.run.trialBooking ?? selected.run.contract)!.stages
      const target = stages.at(-1)!
      assert(target.recruit)
      if (seen.has(target.recruit)) continue
      const cursor = restored(selected)
      assert(target.at < breaks[chapter + 1] - 1)
      if (region === 'fire' && cursor.run.trialBooking?.id === 'trace-fire')
        assert.equal(cursor.run.modifiers.fatigue, true)
      if (region === 'bug' && cursor.run.trialBooking?.id === 'trace-bug') assert(target.at >= wins + 2)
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
  assert(patrol)
  assert.deepEqual([...routes.keys()], [])
  assert.deepEqual(guests, new Set(), 'Unreached activity partners')
  assert.deepEqual(leadsSeen, new Set(['钓鱼爱好者']))
  console.log('Verified 53 regional activity partners through seeded choices and checkpoint restore')
  assert.deepEqual(doors, new Set(['地月 · 炼狱入口', '约瑟之钥']))
  verifyProphecy(content, restored)
  verifySharedPurgatoryProgress(content, restored)
  assert.deepEqual(seen, targets)
  console.log('Verified seeded event challenges', seen.size, 'including both purgatory entrances')
  const families = verifyKnights(content, restored)
  families.add(verifyOfficerReturn(content, restored))
  for (const id of seen) families.add(content.forSpecies(id)!.id)
  return families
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
      const wins = openSlots(world, { ...base.run, path }, breaks[chapter] + 2)[0]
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

// Use the shipped guardian and legal exits. Force only the initial event draw.
function verifyProphecy(content: ExpeditionContent, restored: (state: Journey) => Journey) {
  const world = content.world!
  const start = standardCampaign(content, 'prophecy')
  const pick = starterOptions(content, start.profile, 'dilan').choice
  function choose(c: Journey, key: string, forced?: string) {
    const road = roadWindow(content, c, forced)
    road.actions.execute(road.choose(key))
    return restored(road.actions.checkpoint.state)
  }
  for (let i = 0; i < 256; i++) {
    const seed = 'prophecy-' + i
    const path = ['fire', 'water']
    if (
      !exits(world, seed, []).includes('fire') ||
      !exits(world, seed, ['fire']).includes('water') ||
      !exits(world, seed, path, true).includes('grass')
    )
      continue
    const c = launch(content, start, seed, [pick])
    c.run.path = path
    c.run.team[0].hp = 0.25
    const wins = openSlots(world, c.run, breaks[1] + 2)[0]
    if (wins === undefined) continue
    c.run.wins = wins
    const id = 'prophecy-fragments'
    const page = choose(c, 'ink', id)
    assert.equal(page.run.wins, wins)
    assert(!page.run.routeErrand)
    const power = choose(page, 'power')
    const cure = choose(c, 'restore', id)
    assert.equal(power.run.wins, wins + 1)
    assert.equal(cure.run.wins, wins + 1)
    assert(!choose(c, 'trade', id).run.routeErrand)
    function arrival(state: Journey, grass: boolean) {
      const road = roadWindow(content, restored({ ...state, run: { ...state.run, wins: 20 } }))
      const target = road.offers.find(o => (o.path.at(-1) === 'grass') === grass)!
      road.actions.execute(road.proceed(target.key))
      const entered = restored(road.actions.checkpoint.state)
      const arrived = restored({ ...entered, run: { ...entered.run, wins: 21, phase: { kind: 'road' } } })
      assert.equal(roadWindow(content, arrived).event?.id, 'prophecy-arrival')
      return arrived
    }
    const altar = arrival(power, true)
    const trial = choose(altar, 'track')
    assert(trial.run.spentInvites?.includes('trace-grass'))
    assert.equal(trial.run.contract?.stages[0].recruit, world.region('grass').trial!.species)
    assert(trial.run.contract?.stages[0].optional)
    assert(!trial.run.modifiers.rally)
    const strong = choose(altar, 'rage')
    assert(!strong.run.contract)
    assert.equal(strong.run.modifiers.rally, true)
    assert.equal(strong.run.wins, 21)
    assert(!roadWindow(content, strong).event)
    const claimed = restored({
      ...altar,
      run: { ...altar.run, spentInvites: [...(altar.run.spentInvites ?? []), 'trace-grass'] },
    })
    assert(!roadWindow(content, claimed).event!.options.some(o => o.key === 'track'))
    const detour = arrival(cure, false)
    assert(!roadWindow(content, detour).event!.options.some(o => ['track', 'rage'].includes(o.key)))
    assert.equal(choose(detour, detour.run.team[0].id).run.team[0].hp, 0.75)
    console.log('Verified both prophecy wishes, shared trial and detour')
    return
  }
  throw Error('Missing fire-water-grass journey')
}

// Exercise the actual first-recruit prerequisite rather than seeding a
// collection entry or counting a catalog listing as an obtainable species.
function verifyOfficerReturn(content: ExpeditionContent, restored: (state: Journey) => Journey) {
  const world = content.world!
  const start = standardCampaign(content, 'officer-return')
  const pick = starterOptions(content, start.profile, 'dilan').choice
  for (let i = 0; i < 256; i++) {
    const seed = 'officer-' + i
    const base = launch(content, start, seed, [pick])
    const path = ['water']
    if (!exits(world, seed, []).includes('water')) continue
    const wins = openSlots(world, { ...base.run, path }, 2)[0]
    if (wins === undefined) continue
    const c = { ...base, run: { ...base.run, path, wins } }
    const road = roadWindow(content, c, 'water-source')
    if (road.event?.id !== 'water-source') continue
    road.actions.execute(road.choose('mouth'))
    const first = restored(road.actions.checkpoint.state)
    assert(first.run.phase.kind === 'battle')
    const won = resolveContract(content, first.run, { ...c, run: { ...c.run, wins: wins + 1 } })
    const next = [...path]
    while (next.length < 3) next.push(exits(world, seed, next)[0])
    const at = openSlots(world, { ...won.run, path: next }, breaks[2] + 1)[0]
    if (at === undefined) continue
    const state = restored({ ...won, run: { ...won.run, path: next, wins: at } })
    const offer = roadWindow(content, state)
    if (offer.event?.id !== 'officer-return') continue
    offer.actions.execute(offer.choose('fight'))
    const battle = restored(offer.actions.checkpoint.state)
    assert(battle.run.phase.kind === 'battle')
    assert.equal(battle.run.phase.encounter.enemies[0].species, 'pet_wuzhuangxiluo')
    const guest = promisedMember(content, battle.run)!
    assert.equal(guest.species, 'pet_xiluo')
    const reward = restored(
      recordCapture(content, { ...battle, run: { ...battle.run, wins: at + 1, phase: { kind: 'road' } } }, guest, 0),
    )
    assert.equal(reward.profile.collection.xiluo.captured, 1)
    return content.forSpecies(guest.species)!.id
  }
  throw Error('Missing officer rematch')
}
