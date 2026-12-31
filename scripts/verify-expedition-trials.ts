import { reserve } from '../packages/expedition/src/world/contracts'
import { individualValueSpread, skillMarkRelationKey, type EffectMarkRelations } from '@arcadia-eternity/const'
import {
  collectionGuide,
  newProfile,
  launch,
  standardCampaign,
  starterOptions,
  createMember,
  collect,
  recordCapture,
} from '../packages/expedition/src'
import { originalTrialHints } from '../packages/expedition/src/profile/trials'
import { originalTrials, objectives } from '../packages/expedition/src/standard/originalTrials.generated'
import { fits } from '../packages/expedition/src/world/slots'
import assert from 'node:assert/strict'
import { type ExpeditionContent, type Encounter } from '../packages/expedition/src'
import { standardRoster } from '../packages/expedition/src/standard/roster.ts'
import { hiddenTiers } from '../packages/expedition/src/standard/trials.ts'

// Audit the shipped learnsets, not a hand-maintained list of branch moves.
// The battle schedules supply real opponents for all four king trials.
export function verifyTrialRoutes(
  content: ExpeditionContent,
  opponents: ReadonlyMap<string, Encounter>,
  relations: EffectMarkRelations,
) {
  verifyAcquisition(content)
  const { index } = content
  const trials = new Map(
    index.skills.flatMap(({ id }) => {
      const rule = content.trial(id)
      return rule ? [[id, rule] as const] : []
    }),
  )
  assert.deepEqual(
    content.families.map(f => [f.id, content.formsOf(f.id)]),
    Object.entries(standardRoster),
  )
  const roster = Object.values(standardRoster).flat().map(index.getSpecies)
  const guide = collectionGuide(content, newProfile('trial-audit'))
  const marks = new Set(index.marks.map(m => m.id))
  const forms = new Set<string>()
  const packages = new Map<string, Set<string>>()
  const ordinary = new Set(roster.flatMap(p => p.learnable_skills.filter(m => !m.hidden).map(m => m.skill_id)))
  const providers = new Map<string, Set<string>>()
  for (const s of roster) {
    for (const m of s.learnable_skills) {
      const skill = index.getSkill(m.skill_id)
      for (const k of [...(skill.effect ?? []), skillMarkRelationKey(skill.id)]) {
        for (const r of relations[k] ?? []) {
          if (r.relationType !== 'adds') continue
          const sources = providers.get(r.markId) ?? new Set<string>()
          sources.add(skill.id)
          providers.set(r.markId, sources)
        }
      }
    }
  }
  // The authoring relation table only enumerates skill effects. Check
  // ability triggers and the two pinned native behaviors on the actual owners.
  for (const [species, ability, effect, mark] of [
    [
      'pet_tuoniqiaoba',
      'mark_ability_qiaoba',
      'effect_ability_add_mark_self_baozou_when_lanbo_reaches_3_stacks',
      'mark_baozou',
    ],
    [
      'pet_miqilin',
      'mark_ability_mimi',
      'effect_ability_gain_tanli_on_hp_loss_and_add_benghuai_at_200',
      'mark_benghuai',
    ],
  ]) {
    assert(index.getSpecies(species).ability.includes(ability))
    assert(index.marks.find(m => m.id === ability)?.effect?.includes(effect))
    providers.set(mark, new Set([ability]))
  }
  const ns = 'seven-purgatories-community:'
  for (const [source, behavior] of [
    ['moji', 'inflict-demonic-sacrifice'],
    ['moguiqiyue', 'gain-devil-contract'],
  ]) {
    const skill = index.getSkill(ns + 'skill_' + source)
    assert(skill.behaviors?.some(b => b.definitionId === ns + behavior))
    providers.set(ns + 'mark_' + source, new Set([skill.id]))
  }
  const missing = new Set<string>()
  for (const pet of roster) {
    assert(!pet.battleOnly, 'Battle-only learner ' + pet.id)
    const family = content.forSpecies(pet.id)
    assert(family, 'Unregistered learner ' + pet.id)
    const learnset = new Set(pet.learnable_skills.map(m => m.skill_id))
    const available = new Set(pet.learnable_skills.filter(m => !m.hidden).map(m => m.skill_id))
    const page = guide.find(g => g.family === family.id)!
    const pending = new Map<string, string[][]>()
    for (const { skill_id: id, hidden } of pet.learnable_skills) {
      if (!hidden) continue
      const key = pet.id + '/' + id
      forms.add(key)
      const namespace = pet.id.includes(':') ? pet.id.split(':')[0] : 'base'
      const pairs = packages.get(namespace) ?? new Set<string>()
      pairs.add(family.id + '/' + id)
      packages.set(namespace, pairs)
      const rule = content.trial(id)
      const routes = rule?.original?.get(pet.id) ?? []
      const display = page.moves.find(m => m.id === id)!
      assert(!display.hint.includes('捕捉或招募'), key)
      assert.deepEqual(
        display.formHints.filter(m => m.species === pet.id).map(m => m.hint),
        rule ? originalTrialHints(rule, newProfile('check'), pet.id, id, x => x) : [],
        key,
      )
      const paths: string[][] = []
      if (rule?.hint && rule.learners?.includes(pet.id)) {
        for (const teammate of rule.teamForms ?? []) {
          assert(content.forSpecies(teammate), key + ' missing teammate ' + teammate)
          assert(
            index
              .getSpecies(teammate)
              .learnable_skills.some(m => !m.hidden && index.getSkill(m.skill_id).category === 'Climax'),
            key,
          )
        }
        assert((rule.teamForms?.length ?? 0) <= 6, key)
        if (rule.progress?.kind === 'casts') assert(learnset.has(rule.progress.id), key)
        if (rule.progress?.kind === 'spent') assert(marks.has(rule.progress.id), key)
        assert(display.hint.includes(rule.hint), key)
        paths.push([])
      }
      for (const route of routes) {
        assert(Number.isInteger(route.goal) && route.goal > 0, key)
        const deps: string[] = []
        const required: string[] = []
        if ('id' in route && route.id) deps.push(route.id)
        if ('moves' in route) deps.push(...route.moves)
        if ('mark' in route) required.push(route.mark)
        if (route.kind === 'objective') {
          assert(route.label && !/\d+级的对手|等级达到/.test(route.label), key)
          if (route.task === 'bomb') required.push('mark_jishengzhadan')
          if (route.task === 'fear') required.push('mark_haipa')
          if (route.task === 'feat' && route.args[0].startsWith('air')) required.push('mark_kongqichuliang')
          if (route.task === 'feat' && route.args[0] === 'stunned') required.push('mark_hunmi')
          if (route.task === 'reflect') {
            deps.push(route.args[0])
            assert(index.effectIds.includes(route.args[1]), key)
          } else if (route.task === 'species') {
            assert(opponents.has(route.args[0]), key)
          } else if (route.task === 'feat') {
            if (['Fire', 'Flying', 'Male', 'Female'].includes(route.args[0])) assert(opponents.has(route.args[0]), key)
          } else if (['selfMark', 'foeMark', 'anyMark', 'gain', 'bean'].includes(route.task))
            required.push(...route.args)
          else if (route.task !== 'without') deps.push(...route.args)
          else for (const skip of route.args) assert(learnset.has(skip), key)
        }
        for (const mark of required) {
          assert(marks.has(mark), key + ' ' + mark)
          const sources = providers.get(mark)
          if (!sources?.size) missing.add(mark)
          if (sources?.size === 1) {
            const [source] = sources
            if (learnset.has(source) && !ordinary.has(source)) deps.push(source)
          }
        }
        for (const dep of deps) {
          assert(learnset.has(dep) && dep !== id, key + ' ' + dep)
          const skill = index.getSkill(dep)
          if (route.kind === 'direct' || (route.kind === 'objective' && route.task.endsWith('Direct')))
            assert(skill.power > 0, key)
        }
        if (route.kind === 'objective' && ['sequence', 'combo', 'only'].includes(route.task))
          assert(fits(index, [...new Set(deps)]), key)
        paths.push(deps)
      }
      assert(paths.length, 'Missing active route ' + key)
      pending.set(id, paths)
    }
    while (pending.size) {
      const before = pending.size
      for (const [id, paths] of pending)
        if (paths.some(path => path.every(d => available.has(d)))) {
          pending.delete(id)
          available.add(id)
        }
      assert(pending.size < before, 'Circular trial ' + pet.id + ' ' + [...pending.keys()])
    }
  }
  for (const [id, rule] of trials) {
    for (const form of rule.learners ?? [])
      assert(forms.has(form + '/' + id), 'Orphan authored trial ' + form + '/' + id)
  }
  // Archived routes still validate saved progress, but have no active learner.
  const archivedSkills = new Set<string>()
  for (const [form, skill] of [...originalTrials, ...objectives]) {
    if (content.forSpecies(form)?.archived) {
      assert(trials.get(skill)?.original?.has(form), 'Missing archived route ' + form + '/' + skill)
      assert(index.getSpecies(form).learnable_skills.some(m => m.hidden && m.skill_id === skill))
      archivedSkills.add(skill)
      continue
    }
    assert(
      forms.has(form + '/' + skill) && trials.get(skill)?.original?.has(form),
      'Orphan route ' + form + '/' + skill,
    )
  }
  console.log(
    'Active form routes',
    forms.size,
    [...packages].map(([k, v]) => [k, v.size]),
    'unresolved marks',
    [...missing],
  )
  assert.equal(missing.size, 0)
  let total = 0
  const registered = new Set<string>()
  for (const family of content.families) {
    const skills = roster
      .filter(s => content.forSpecies(s.id) === family)
      .flatMap(s => s.learnable_skills.filter(m => m.hidden).map(m => m.skill_id))
    const sorted = [...new Set(skills)].sort()
    total += sorted.length
    const actual = { common: family.common, rare: family.rare, trial: family.trial }
    assert.deepEqual(
      [...family.common, ...family.rare, ...family.trial].sort(),
      sorted,
      'Missing hidden source: ' + family.id,
    )
    assert.deepEqual(hiddenTiers(index, skills.reverse()), actual, 'Order-sensitive hidden tier: ' + family.id)
    for (const id of family.trial) assert(content.trial(id)?.exclusive, 'Non-exclusive special move: ' + id)
    for (const id of [...family.common, ...family.rare]) assert(!content.trial(id)?.exclusive, 'Trial bypass: ' + id)
    for (const skill of sorted) if (trials.has(skill)) registered.add(skill)
  }
  assert.deepEqual(new Set([...registered, ...archivedSkills]), new Set(trials.keys()), 'Unlearnable expedition trial')
  const king = index.getSpecies('joseph-community:pet_yuese')
  assert(king.emblem.includes('joseph-community:mark_emblem_wangzhe'))
  const royal = content.forSpecies(king.id)!
  assert.equal(royal.trial.length, 4)
  for (const element of ['Psychic', 'Shadow', 'Wind', 'Light']) {
    assert(opponents.has(element), 'No reachable opponent for royal trial: ' + element)
  }
  console.log(
    'Hidden sources',
    total,
    'family moves,',
    [...trials.values()].filter(rule => rule.hint).length,
    'Expedition trials including four royal targets,',
    [...trials.values()].reduce((total, rule) => total + (rule.original?.size ?? 0), 0),
    'generated species/move pairs including adaptations',
  )
}

// Exercise the same result transition for all families requiring a first acquisition outside eggs, including
// gated finales and reserved recruits. Only stage prerequisites are seeded.
function verifyAcquisition(content: ExpeditionContent) {
  const campaign = standardCampaign(content, 'trial-acquisition')
  const start = launch(content, campaign, 'trial-acquisition', [
    starterOptions(content, campaign.profile, 'dilan').choice,
  ])
  for (const family of content.families.filter(f => !f.egg || f.egg.requiresCollection)) {
    const species = family.starter
    const target = createMember(content, species, {
      species,
      name: species,
      level: 10,
      skills: [content.index.getSpecies(species).learnable_skills.find(m => !m.hidden)!.skill_id],
      ivs: individualValueSpread(20),
      nature: 'Hardy',
    })
    let profile = start.profile
    if (family.finale)
      for (const id of new Set([...family.finale.roster, ...family.finale.required])) {
        profile = collect(content, profile, { family: id, nature: target.nature, ivs: target.ivs }, 'capture')
      }
    const contract = family.recruitFirst
      ? reserve(start.run, 'trial', 'invite', {
          stages: [{ at: 0, title: species, detail: species, location: species, roster: [species], recruit: species }],
        })
      : undefined
    const run = { ...start.run, contract, wins: family.finale ? 60 : 1 }
    for (const attempt of family.finale ? [1] : family.recruitFirst ? [0] : [0, 1]) {
      const first = recordCapture(content, { ...start, profile, run }, target, attempt)
      const repeat = recordCapture(content, first, target, attempt)
      for (const result of [first, repeat]) {
        assert.deepEqual(result.profile.collection[family.id].hidden, [], family.id)
        assert(result.run.phase.kind === 'recruit' && !result.run.phase.hidden, family.id)
      }
    }
  }
}
