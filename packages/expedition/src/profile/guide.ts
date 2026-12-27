import type { ExpeditionContent } from '../content'
import type { Profile } from './profile'
import { hiddenCandyPrice } from './progression'
import { acquisitionHint, originalTrialHints, trialDefinition, trialHint } from './trials'
import { initialFamilies } from '../standard/departure'
import { trainerEggDenominator } from './eggs'

const tiers = { common: '普通', rare: '稀有', epic: '史诗', legendary: '传说', special: '特殊' }

export function collectionGuide(
  content: ExpeditionContent,
  profile: Profile,
  skillName: (id: string) => string = id => id,
) {
  const world = content.world
  if (!world) throw Error('Missing expedition schedule')
  const entries = new Map(content.families.map(f => [f.id, { forms: [f.starter], sources: new Set<string>() }]))
  for (const s of content.index.species) {
    const f = content.forSpecies(s.id)
    if (f && s.id !== f.starter) entries.get(f.id)!.forms.push(s.id)
  }
  function add(species: string, source: string) {
    const family = content.forSpecies(species)
    if (!family) throw Error('Unknown recruitment source: ' + species)
    entries.get(family.id)!.sources.add(source)
  }
  for (const region of world.spec.regions) {
    for (const site of [...region.common, ...region.uncommon]) add(site.species, region.name + ' · ' + site.location)
    for (const site of region.leaders) add(site.species, region.name + '首领 · ' + site.location)
    if (region.trial) add(region.trial.species, region.name + '试炼 · ' + region.trial.location)
  }
  for (const site of world.spec.invitations) add(site.species, '邀战 · ' + site.location)
  for (const event of content.events) for (const r of event.recruits ?? []) add(r.species, r.source)
  for (const s of world.spec.stories) {
    for (const site of s.rare) add(site.species, s.title + ' · ' + site.location)
    add(s.final.species, s.title + ' · ' + s.final.location)
  }
  return content.families.map(f => {
    const { forms, sources } = entries.get(f.id)!
    if (initialFamilies.some(k => k === f.id)) {
      sources.add('初始伙伴')
      if (f.egg) sources.add(`击败携带该进化线精灵的训练师 · 首次必掉精元蛋，之后 ${100 / trainerEggDenominator}%`)
    }
    if (f.egg)
      sources.add(
        (f.egg.requiresCollection && !profile.collection[f.id] ? '收集后 · ' : '') + tiers[f.egg.tier] + '精元蛋',
      )
    const moves = familyLearning(content, profile, f.starter, skillName)
    const gate = f.finale
    const keys = gate ? [...new Set([...gate.required, ...gate.roster])] : []
    const missing = keys.filter(k => !profile.collection[k])
    return {
      family: f.id,
      forms,
      sources: [...sources],
      moves,
      gate: gate
        ? {
            owned: keys.length - missing.length,
            total: keys.length,
            missing,
            ready: content.canCapture(f, profile, 'final'),
          }
        : undefined,
    }
  })
}

export function familyLearning(
  content: ExpeditionContent,
  profile: Profile,
  species: string,
  skillName: (id: string) => string,
) {
  const f = content.forSpecies(species)
  if (!f) return []
  const forms = content.formsOf(f.id).filter(id => content.forSpecies(id) === f)
  const hidden = profile.collection[f.id]?.hidden ?? []
  return [...f.common, ...f.rare, ...f.trial].map(id => {
    const rule = f.trial.includes(id) || content.trial(id) ? trialDefinition(content, id) : undefined
    const acquisition = acquisitionHint(content, f, id)
    const hint = [acquisition, rule && !hidden.includes(id) ? trialHint(rule, profile) : rule?.hint]
      .filter(Boolean)
      .join('；或')
    const formHints = rule
      ? forms.flatMap(species =>
          originalTrialHints(
            rule,
            profile,
            species,
            id,
            skillName,
            !!profile.collection[f.id] && !hidden.includes(id),
          ).map(hint => ({ species, hint })),
        )
      : []
    return {
      id,
      hint,
      forms: content.hiddenForms(f.id, id),
      formHints,
      conditions: [...new Set(formHints.map(item => item.hint))],
      candyPrice: hiddenCandyPrice(content, f.id, id),
      unlocked: hidden.includes(id),
    }
  })
}
