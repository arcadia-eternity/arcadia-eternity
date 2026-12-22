import { PublishedPetPresetSchema, type PublishedPetPreset } from '@arcadia-eternity/schema'
import type { ExpeditionContent, Journey, roadWindow } from '../../packages/expedition/src'
import { learnable } from '../../packages/expedition/src/world/roster'

type Member = Journey['run']['team'][number]
type Road = ReturnType<typeof roadWindow>

// Rank whole builds, never pool individual moves from incompatible presets.
export function bestPreset(
  rows: readonly PublishedPetPreset[],
  equipped: readonly string[],
  available: ReadonlySet<string>,
) {
  let best: PublishedPetPreset | undefined
  let reachable = 0,
    kept = 0
  for (const row of rows) {
    const skills = row.fields.skills ?? []
    const count = skills.filter(id => available.has(id)).length
    const present = skills.filter(id => equipped.includes(id)).length
    if (count > reachable || (count === reachable && present > kept)) {
      best = row
      reachable = count
      kept = present
    }
  }
  return best
}

export function presetBaseline(raw: readonly unknown[]) {
  const bySpecies = new Map<string, PublishedPetPreset[]>()
  for (const entry of raw) {
    const preset = PublishedPetPresetSchema.parse(entry)
    const group = bySpecies.get(preset.species) ?? []
    group.push(preset)
    bySpecies.set(preset.species, group)
  }
  // Only advise the growth driver. It must submit replacements through the
  // road actions; a preset never grants a move, an inheritance or a recall.
  return (content: ExpeditionContent, state: Journey, member: Member, road: Road) => {
    let species = member.species
    while (!bySpecies.has(species)) {
      const next = content.world?.evolution(species)
      if (!next) return
      species = next.to
    }
    const pool = learnable(content, state, member)
    const legal = pool.filter(move => {
      const options = road.moveOptions(member, move)
      return options.equip || options.replace.length > 0
    })
    return bestPreset(bySpecies.get(species)!, member.skills, new Set([...member.skills, ...legal]))
  }
}

// Apply one member's growth decisions at an open road window. The caller
// supplies the same matchup evaluation as its non-preset control arm.
export function equipFromPreset(
  content: ExpeditionContent,
  road: Road,
  member: Member,
  preset: PublishedPetPreset | undefined,
  evaluate: (id: string) => { strength: number; rage: number },
) {
  const wanted = new Set(preset?.fields.skills)
  const { actions } = road
  const pool = learnable(content, actions.checkpoint.state, member)
  const element = content.index.getSpecies(member.species).element
  function fallback(id: string) {
    const k = content.index.getSkill(id)
    return (
      (k.power *
        (k.element === element ? 1.5 : 1) *
        (k.sureHit ? 1 : (k.accuracy ?? 100) / 100) *
        (typeof k.multihit === 'number' ? k.multihit : 1) +
        Math.max(0, k.priority ?? 0) * 6) /
      (1 + (k.rage ?? 0) / 95)
    )
  }
  for (const move of pool.sort((a, b) => Number(wanted.has(b)) - Number(wanted.has(a)))) {
    const equip = road.equip(member.id, move)
    if ((wanted.has(move) || evaluate(move).strength > 0) && actions.canExecute(equip)) {
      actions.execute(equip)
      continue
    }
    const current = actions.checkpoint.state.run.team.find(m => m.id === member.id)!
    const old = road
      .moveOptions(current, move)
      .replace.filter(id => !wanted.has(id) && (wanted.has(move) || fallback(id) < fallback(move)))
      .filter(id =>
        [move, ...current.skills.filter(k => k !== id)].some(k => {
          const s = evaluate(k)
          return s.rage <= 20 && s.strength > 0
        }),
      )
      .sort((a, b) => fallback(a) - fallback(b))[0]
    if (old) actions.execute(road.replaceNewMove(member.id, move, old))
  }
}
