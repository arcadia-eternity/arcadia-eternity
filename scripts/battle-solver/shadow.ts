import assert from 'node:assert/strict'
import { GameRng, setGlobalLogger } from '@arcadia-eternity/battle/engine'
import { BattleMessageType as Event } from '@arcadia-eternity/const'
import { PublishedPetPresetSchema } from '@arcadia-eternity/schema'
import {
  initialFamilies,
  launch,
  standardCampaign,
  starterOptions,
  roadWindow,
  joiningMember,
  ordinaryMoves,
  type Journey,
} from '../../packages/expedition/src'
import { guardian, guardianBoss } from '../../packages/expedition/src/standard/guardians'
import { breaks } from '../../packages/expedition/src/world/registry'
import { regionalTrial } from '../../packages/expedition/src/world/regionalTrial'
import { chapterFor, exits, schedule } from '../../packages/expedition/src/world/schedule'
import { grow, encounterFor } from '../../packages/expedition/src/world/roster'
import { selectLoadout } from '../../packages/expedition/src/world/slots'
import { withExpeditionSolver } from './expedition'
import { bestPreset } from './loadout'
import { tacticalPolicy } from './tactics'
import { solve } from './solver'

setGlobalLogger({ debug() {}, info() {}, warn: console.warn, error: console.error })
const pursuit = 'expedition-phantom:mark_anyingzhuizong'
await withExpeditionSolver({}, async lab => {
  const { content } = lab
  const world = content.world!
  const presets = lab.presets.map(p => PublishedPetPresetSchema.parse(p))
  const party = standardCampaign(content, 'shadow-sample')
  const starters = initialFamilies.map(f => starterOptions(content, party.profile, f).choice)
  function prepare(seed: string, chapter: number) {
    const rng = new GameRng(seed)
    const path: string[] = []
    for (let i = 0; i < chapter; i++) {
      const next = exits(world, seed, path)
      if (i === chapter - 1) {
        if (!next.includes('shadow')) return
        path.push('shadow')
      } else {
        const choice = rng.shuffle(next.filter(x => x !== 'shadow'))[0]
        if (!choice) return
        path.push(choice)
      }
    }
    const c = launch(content, party, seed, starters)
    const plan = regionalTrial(content, c.run, path)?.plan
    if (!plan) return
    const seen = new Set<string>(initialFamilies)
    const candidates = new Set<number>()
    const prior = breaks[chapter - 1]
    for (const wins of rng.shuffle(Array.from({ length: prior }, (_, k) => k))) {
      const [stop] = schedule(world, { ...c.run, wins }, path.slice(0, chapterFor(wins) + 1))
      if (stop.kind !== 'wild' || !stop.capture) continue
      const f = content.forSpecies(stop.roster[0])
      if (!f || seen.has(f.id) || !content.canCapture(f, c.profile, 'wild')) continue
      seen.add(f.id)
      candidates.add(wins)
      if (candidates.size === 3) break
    }
    assert.equal(candidates.size, 3)
    // Allocate ordinary experience without simulating the journey's attrition.
    for (let wins = 0; wins < plan.battle; wins++) {
      const [stop] = schedule(world, c.run, path.slice(0, chapterFor(wins) + 1))
      const e = encounterFor(content, c.run, stop)
      const member = rng.shuffle(c.run.team.slice())[0].id
      c.run = grow(
        content,
        { ...c.run, wins: wins + 1 },
        [{ member, defeats: 0, direct: [], indirect: 0, shieldDamage: 0, moves: [] }],
        e,
      )
      if (candidates.has(wins)) c.run.team.push(joiningMember(content, e.enemies[0]))
    }
    const team = rng.shuffle(c.run.team).map(m => {
      const pool = new Set([...ordinaryMoves(content.index, m.species, m.level), ...m.skills])
      const preset = bestPreset(
        presets.filter(p => p.species === m.species),
        m.skills,
        pool,
      )
      const preferred = (preset?.fields.skills ?? []).filter(id => pool.has(id))
      const ordered = [...preferred, ...[...pool].reverse()]
      const cheap = ordered.find(id => content.index.getSkill(id).power > 0 && content.index.getSkill(id).rage <= 20)
      const skills = selectLoadout(content.index, ordered, cheap ? [cheap] : [])
      return { ...m, hp: 1, skills, forgotten: [...pool].filter(k => !skills.includes(k)), unequipped: [] }
    })
    c.run = {
      ...c.run,
      team,
      lead: team[0].id,
      path,
      wins: plan.at,
      trialPlan: plan,
      eventPace: { gap: 0, history: Array.from({ length: Math.round(plan.at / 6) }, () => 'story' as const) },
    }
    for (const relic of content.rewards.relics)
      for (const win of relic.milestones ?? [])
        if (win <= plan.battle) c.run = content.rewards.grantRelic(c.run, relic.id)
    for (const category of ['relic', 'gem'] as const) {
      const count = Math.floor(plan.battle / { relic: 3, gem: 8 }[category])
      for (let i = 0; i < count; i++) {
        const options = content.rewards.items.filter(
          item => !item.freeOnly && !item.counterOnly && item.category === category,
        )
        for (const item of rng.shuffle(options)) {
          const target = rng.shuffle(item.targets(c.run).filter(t => !item.offerWhen || item.offerWhen(t)))[0]
          if (!target) continue
          const updated = item.apply(c, target, content.rewards.benefits(c.run), content)
          c.run = updated.run
          break
        }
      }
    }
    function choose(state: Journey, key: string) {
      const road = roadWindow(content, state)
      road.actions.execute(road.choose(key))
      return road.actions.checkpoint.state
    }
    const tracked = choose(c, 'track')
    return choose({ ...tracked, run: { ...tracked.run, wins: plan.battle } }, 'accept')
  }
  for (const chapter of [3, 4, 5, 6]) {
    let n = 0
    for (let i = 0; n < 24 && i < 10000; i++) {
      const seed = 'shadow-trial-' + chapter + '-' + i
      const c = prepare(seed, chapter)
      if (!c) continue
      const scenario = lab.scenario(c)
      const casts: string[] = []
      const announced: string[] = []
      const turns: number[] = []
      const phases: number[] = []
      const changes: string[] = []
      const { create } = scenario
      scenario.create = () => {
        const b = create()
        b.registerListener(m => {
          const boss = b.playerB.activePet
          if (m.type === Event.SkillUse && m.data.user === boss.id) {
            const plan = boss.marks.find(x => x.baseId === guardian)!
            const trial = guardianBoss(boss.species.id)!
            announced.push(trial.plannedSkill(plan.stack))
            turns.push(b.currentTurn)
            phases.push(trial.status(plan.stack).phase)
            casts.push(m.data.baseSkill.split('_').at(-1)!)
          }
          if ((m.type === Event.MarkApply || m.type === Event.MarkUpdate) && m.data.mark.baseId === pursuit)
            changes.push(b.currentTurn + '/' + m.type + '/' + m.data.mark.stack)
          if (m.type === Event.MarkDestroy && m.data.baseMarkId === pursuit) changes.push(b.currentTurn + '/end')
        })
        return b
      }
      const { baseline: r } = await solve(scenario, {
        branches: 0,
        policy: tacticalPolicy({ actionValue: true }),
        fullEvents: true,
      })
      assert.deepEqual(announced, r.opponentMoves)
      assert.equal(new Set(turns).size, turns.length)
      console.log(
        JSON.stringify({
          chapter,
          seed,
          slot: c.run.wins + 1,
          team: c.run.team.map(m => m.name + ' ' + m.level),
          result: r.result,
          turns: r.turns,
          casts,
          changes,
          phases,
          castTurns: turns,
        }),
      )
      n++
    }
    assert.equal(n, 24)
  }
})
