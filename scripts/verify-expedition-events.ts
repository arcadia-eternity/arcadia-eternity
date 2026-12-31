import assert from 'node:assert/strict'
import { launch, standardCampaign, starterOptions, type ExpeditionContent, type Run } from '../packages/expedition/src'
import { drawStory } from '../packages/expedition/src/run/party'
import { regionalTrial } from '../packages/expedition/src/world/regionalTrial'
import { roadWindow } from '../packages/expedition/src/world/road'
import { eventActions } from '../packages/expedition/src/world/events'
import { breaks } from '../packages/expedition/src/world/registry'
import { exits, schedule } from '../packages/expedition/src/world/schedule'
import { encounterFor, grow } from '../packages/expedition/src/world/roster'

// Seeded exposure test. Record the draw but do not accept contracts or
// follow-ups. This isolates pacing from team composition and player choices.
export function sampleEvents(content: ExpeditionContent, samples: number) {
  assert(Number.isSafeInteger(samples) && samples > 0)
  const world = content.world!
  const campaign = standardCampaign(content, 'freq')
  const base = launch(content, campaign, 'audit', [starterOptions(content, campaign.profile, 'dilan').choice])
  const stories = world.spec.stories.map(s => s.id)

  const totals: Record<string, number> = {}
  const add = (key: string, n = 1) => {
    totals[key] = (totals[key] ?? 0) + n
  }
  for (let i = 0; i < samples; i++) {
    const seed = 'frequency-' + i
    const path: string[] = []
    let run: Run = {
      ...base.run,
      seed,
      story: drawStory(seed, stories),
      path,
      team: base.run.team.map(m => ({ ...m, hp: 0.7 })),
    }
    let trials = 0
    const hits = new Set<number>()
    const guests = new Set<string>()
    let last = -1,
      longest = 0,
      eligible = 0
    for (let chapter = 0; chapter < 6; chapter++) {
      const region = exits(world, seed, path)[0]
      path.push(region)
      run.trialPlan = regionalTrial(content, run, path)?.plan

      const start = hits.size
      for (let wins = breaks[chapter] + 1; wins < breaks[chapter + 1]; wins++) {
        run = { ...run, wins }
        if (run.trialPlan?.at === wins) {
          const road = roadWindow(content, { ...base, run })
          assert.equal(road.event?.id, run.trialPlan.id)
          road.actions.execute(road.choose('decline'))
          run = road.actions.checkpoint.state.run
          trials++
          add('trial/' + region)
          add('trials')
        }
        const a = eventActions(content, world, { ...base, run }, () => {
          throw Error('Preview only')
        })
        const previous = run
        run = a.skip(run)
        if (run.eventPace !== previous.eventPace) eligible++
        const id = a.event?.id ?? (run.seenEvents !== previous.seenEvents ? run.seenEvents?.at(-1) : undefined)
        if (!id) continue
        // A guaranteed invitation can appear during cooldown without consuming a random draw.
        if (!a.ordinary) {
          add('nonordinary/' + id)
          continue
        }
        assert(!id.startsWith('trace-'))
        hits.add(wins)
        longest = Math.max(longest, wins - last - 1)
        last = wins
        add('event/' + id)
        const prefix = 'chapterDraw/' + (chapter + 1) + '/'
        add(prefix + 'group/' + run.eventPace!.history.at(-1))
        add(prefix + 'event/' + id)
        if (id === 'guest-stories') add(prefix + 'guest/' + a.event!.title)
        if (id === 'guest-stories') {
          const title = a.event!.title
          assert(!guests.has(title))
          guests.add(title)
          add('guest/' + title)
        }
      }
      add('chapter/' + (hits.size - start))
    }
    assert.equal(run.eventPace!.history.length, hits.size)
    for (const group of run.eventPace!.history) add('group/' + group)
    add('trialsPerRun/' + trials)
    add('eligible/' + eligible)
    add('total', hits.size)
    add('count/' + hits.size)
    add('guests/' + guests.size)
    add('gap/' + Math.max(longest, 55 - last))
    if (i < Math.min(256, samples)) {
      // Bound the cost of missed XP by replacing every random event
      // slot with a peaceful stop. All other battles use the scheduled foe.
      let team = base.run.team
      for (let wins = 0; wins < 56; wins++) {
        if (hits.has(wins)) continue
        const route = path.slice(0, breaks.filter(n => n <= wins).length)
        const r = { ...run, path: route, team, wins }
        const battle = encounterFor(content, r, schedule(world, r, route)[0])
        const defeated = battle.enemies.map(e => e.id)
        const facts = [
          {
            member: team[0].id,
            defeats: defeated.length,
            defeated,
            direct: [],
            indirect: 0,
            shieldDamage: 0,
            moves: [],
          },
        ]
        team = grow(content, { ...r, wins: wins + 1 }, facts, battle).team
        if (breaks.includes((wins + 1) as (typeof breaks)[number])) add('level/' + (wins + 1), team[0].level)
      }
    }
    if ((i + 1) % 10000 === 0 || i + 1 === samples)
      console.log(JSON.stringify({ samples: i + 1, levelSamples: Math.min(i + 1, 256), totals }))
  }
}
