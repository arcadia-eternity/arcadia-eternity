import { GameRng } from '@arcadia-eternity/battle/engine'
import { Category } from '@arcadia-eternity/const'
import { PublishedPetPresetSchema } from '@arcadia-eternity/schema'
import {
  drawStory,
  identity,
  launch,
  recordCapture,
  joiningMember,
  experienceAt,
  ordinaryMoves,
  fits,
  enterBattle,
  standardLength,
  type ExpeditionContent,
  type Member,
  type Reward,
} from '../../packages/expedition/src'
import { initialFamilies, standardCampaign, starterOptions } from '../../packages/expedition/src/standard/departure'
import { advanceMember, encounterFor } from '../../packages/expedition/src/world/roster'
import { chapterFor, exits, schedule } from '../../packages/expedition/src/world/schedule'
import { bestPreset } from './loadout'

export function teamGenerator(content: ExpeditionContent, raw: readonly unknown[]) {
  const world = content.world!
  const rows = raw.map(entry => PublishedPetPresetSchema.parse(entry))
  const stories = world.spec.stories.map(s => s.id)
  const { index, rewards } = content
  function train(target: Member) {
    const m = advanceMember(content, target, experienceAt(100))
    // Model choices during growth. Only ordinary moves and moves actually
    // carried at capture are candidates, never the entire hidden catalogue.
    const pool = new Set([...ordinaryMoves(index, m.species, m.level), ...target.skills])
    const preset = bestPreset(
      rows.filter(row => row.species === m.species),
      target.skills,
      pool,
    )
    const preferred = new Set(preset?.fields.skills)
    const attack = (id: string) => index.getSkill(id).power > 0 && index.getSkill(id).rage <= 20
    function value(id: string) {
      const s = index.getSkill(id)
      return (
        (s.power * (s.element === index.getSpecies(m.species).element ? 1.5 : 1) * (s.sureHit ? 1 : s.accuracy / 100)) /
        (1 + s.rage / 95)
      )
    }
    const ordered = [...pool].sort((a, b) => Number(preferred.has(b)) - Number(preferred.has(a)) || value(b) - value(a))
    const skills: string[] = []
    const opener = ordered.find(attack)
    for (const id of [...(opener ? [opener] : []), ...ordered]) {
      if (fits(index, [...skills, id])) skills.push(id)
    }
    skills.sort(
      (a, b) =>
        Number(index.getSkill(a).category === Category.Climax) - Number(index.getSkill(b).category === Category.Climax),
    )
    return { ...m, skills, forgotten: [...pool].filter(k => !skills.includes(k)), unequipped: [] }
  }
  return (key: string, story: string) => {
    if (!stories.includes(story)) throw Error('Unknown ending ' + story)
    let i = 0,
      seed = identity('team', key, i)
    while (drawStory(seed, stories) !== story) seed = identity('team', key, ++i)
    const rng = new GameRng(identity('roster', seed))
    const campaign = standardCampaign(content, seed)
    let c = launch(
      content,
      campaign,
      seed,
      initialFamilies.map(k => starterOptions(content, campaign.profile, k).choice),
    )
    const path: string[] = []
    for (let n = 0; n < 6; n++) path.push(rng.shuffle(exits(world, seed, path))[0])
    c.run.path = path
    // Sample early encounters without simulating travel, purchases or combat.
    const seen = new Set<string>(initialFamilies)
    const recruitment = []
    for (const wins of rng.shuffle(Array.from({ length: 40 }, (_, n) => n))) {
      const position = { ...c.run, wins }
      const [stop] = schedule(world, position, path.slice(0, chapterFor(wins) + 1))
      if (stop.kind !== 'wild' || !stop.capture) continue
      const f = content.forSpecies(stop.roster[0])
      if (!f || seen.has(f.id) || !content.canCapture(f, c.profile, 'wild')) continue
      seen.add(f.id)
      recruitment.push({ wins, battle: encounterFor(content, position, stop) })
      if (recruitment.length === 3) break
    }
    if (recruitment.length !== 3) throw Error('Not enough distinct wild encounters for ' + seed)
    for (const { wins, battle } of recruitment.sort((a, b) => a.wins - b.wins)) {
      const target = battle.enemies[0]
      c.run.wins = wins + 1
      c = recordCapture(content, c, target, 1, battle.capture?.hidden)
      c.run.team.push(joiningMember(content, target))
      c.run.phase = { kind: 'road' }
    }
    c.run.team = c.run.team.map(train)
    const [lead, previous] = rng.shuffle([...c.run.team])
    c.run.team = [lead, ...c.run.team.filter(m => m.id !== lead.id)]
    c.run.lead = lead.id
    c.run.previousLead = previous.id
    c.run.wins = standardLength - 1
    function grant(pool: readonly Reward[], count: number) {
      for (let n = 0; n < count; n++) {
        const choices = pool.flatMap(item => {
          const targets = item.targets(c.run).filter(t => !item.offerWhen || item.offerWhen(t))
          return targets.length ? [{ item, targets, weight: rewards.tierWeight(item.rarity) }] : []
        })
        if (!choices.length) break
        let roll = rng.next() * choices.reduce((s, x) => s + x.weight, 0)
        const { item, targets } = choices.find(x => (roll -= x.weight) < 0)!
        c = item.apply(c, rng.shuffle(targets)[0], rewards.benefits(c.run), content)
      }
    }
    const items = rewards.items.filter(item => !item.freeOnly && !item.counterOnly)
    for (const relic of rewards.relics) {
      for (const win of relic.milestones ?? []) {
        if (win <= c.run.wins) c.run = rewards.grantRelic(c.run, relic.id)
      }
    }
    // Match the opening-rage relic counts in the five reference journeys.
    // The battle entry still computes actual rage from the relics and leads.
    const battery = [0, 1, 1, 2, 1][rng.nextInt(0, 4)]
    for (const id of ['baton', 'baton', ...Array<string>(battery).fill('battery')])
      c.run = rewards.grantRelic(c.run, id)
    const fixed = Object.values(c.run.modifiers.relics).reduce((sum, n) => sum + n, 0)
    grant(
      items.filter(item => item.category === 'relic' && item.id !== 'battery'),
      rng.nextInt(31, 35) - fixed,
    )
    const emblem = rewards.item('emblem')
    const goal = rng.nextInt(5, 6)
    for (const m of rng.shuffle([...c.run.team])) {
      if (c.run.team.filter(p => p.emblem).length >= goal) break
      if (m.emblem) continue
      const target = emblem.targets(c.run).find(t => t.startsWith(m.id + '/'))
      if (target) c = emblem.apply(c, target, rewards.benefits(c.run), content)
    }
    grant(
      items.filter(item => item.gem),
      rng.nextInt(4, 10),
    )
    grant(
      items.filter(item => item.partnerGem),
      rng.nextInt(0, 2),
    )
    const [final] = schedule(world, c.run, path)
    return enterBattle(c, encounterFor(content, c.run, final))
  }
}
