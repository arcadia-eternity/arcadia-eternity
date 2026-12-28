import { effectiveElements, resolveEnvironmentBattleOptions } from '@arcadia-eternity/const'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  emptyNpmContentHost,
  matchesShippedRecipe,
  prepareNpmProject,
  prepareShippedEnvironment,
  withShippedEnvironmentProject,
} from '@arcadia-eternity/pack-loader/node'
import {
  assertEnvironmentRequirements,
  assertEnvironmentTeam,
  prepareEnvironmentRules,
  prepareRulesForContent,
  resolveEnvironmentMechanics,
  validateEnvironmentRules,
} from '../src/environment-rules.ts'
import { environmentManifestDocument, environmentProjectDocument } from '../src/debug-environments.ts'
import { resolveOfficialWorkspaceManifest } from '../src/official-environment-packages.ts'
import { readInstalledEnvironmentDocument } from '../src/prepared-document.ts'
import { prepareBattleEnvironment } from '../src/environment.ts'
import { prepareContentPack } from '../src/testing.ts'
import { PreviewAutomation } from '../src/preview-control.ts'
import { drawRandomBattleTeams } from '@arcadia-eternity/battle/engine'

const pet = (species = 'sample:pet', values = {}) => ({ species, skills: ['sample:strike'], ...values })
const rules = values => ({ schemaVersion: 1, ...values })
const rejected = run => assert.throws(run, { code: 'ENVIRONMENT_TEAM_REJECTED' })

test('the official random pool resolves complete builds and treats universal attacks as neutral for drafting only', async context => {
  const read = async path => JSON.parse(await readFile(new URL('../../../packs/' + path, import.meta.url)))
  const manifest = await read('environment-random-battle/package.json')
  const document = environmentManifestDocument(
    resolveOfficialWorkspaceManifest(manifest, (await read('base/package.json')).version),
  )
  const prepared = await prepareShippedEnvironment(
    fileURLToPath(new URL('../../../packs/base', import.meta.url)),
    document.packages,
  )
  context.after(() => prepared.dispose())
  const data = structuredClone(prepared.data)
  const declaration = document.rules
  if (Object.keys(document.packages).length > 1) {
    assert.ok(prepared.verifiedShippedBase)
    assert.ok(await matchesShippedRecipe(document))
    assert.equal(await matchesShippedRecipe({ ...document, id: 'copy' }), false)
    assert.equal(await matchesShippedRecipe({ ...document, rules: { schemaVersion: 2 } }), false)
    const references = declaration.team.randomPool.flatMap(row => row.presets.map(item => item.preset))
    assert.deepEqual(
      references.filter(id => id.includes(':')).sort(),
      data.presets
        .map(row => row.id)
        .filter(id => id.includes(':'))
        .sort(),
    )
  }
  const { rules, requiredCapabilities } = prepareRulesForContent(declaration, data)
  assert.ok(requiredCapabilities.includes('team.random-lead.v1'))
  assert.ok(requiredCapabilities.includes('team.random-draft.v1'))
  assert.deepEqual(validateEnvironmentRules(rules), rules)
  const pool = rules.team.randomPool
  assert.ok(pool.length >= 6)
  const species = new Map(data.species.map(pet => [pet.id, pet]))
  for (const entry of pool) {
    assert.ok(entry.sets.length)
    assert.ok(!entry.presets)
    for (const set of entry.sets) {
      assert.ok(species.get(entry.species).emblem.includes(set.emblem), set.preset)
      assert.notEqual(set.emblem, 'mark_emblem_zhongji', set.preset)
      assert.equal(set.skills.length, 5)
      assert.deepEqual(set.ivs, { hp: 120, atk: 120, def: 120, spa: 120, spd: 120, spe: 120 })
      assert.equal(
        Object.values(set.evs).reduce((sum, value) => sum + value),
        508,
      )
    }
  }
  const cells = data.matchupTables[0].cells
  for (const attack of ['Miracle', 'Holy', 'ElfKing']) {
    assert.ok(pool.every(entry => !entry.weaknesses.includes(attack)))
    assert.ok(
      pool.every(entry => cells.find(cell => cell.attack === attack && cell.defense === entry.element).multiplier > 1),
    )
  }
  assert.ok(pool.some(entry => entry.element === 'Fire' && entry.weaknesses.includes('Water')))
  const { randomDraft } = rules.team
  assert.equal(randomDraft.minDistinctElements, 5)
  assert.equal(randomDraft.supportAttemptChance, 0.35)
  const builds = pool.flatMap(({ species, leadOnly, sets }) =>
    sets.map(set => ({ ...set, ...set.draft, species, leadOnly, retain: randomDraft.retain.includes(set.preset) })),
  )
  const leads = builds.filter(build => build.leadOnly)
  assert.deepEqual(
    leads.map(build => build.species),
    ['pet_leiaopade'],
  )
  assert.equal(leads[0].emblem, 'mark_emblem_zhuipo')
  assert.equal(leads[0].ability, 'mark_ability_shaqi')
  assert.ok(leads[0].skills.includes('skill_kuangben'))
  assert.ok(leads[0].offers.includes('mark_qiangliliuxie'))
  assert.ok(!leads[0].reliable.includes('mark_qiangliliuxie'))
  const light = builds.filter(build => build.species === 'pet_guangyite')
  const domains = light.filter(build => build.skills.includes('skill_guangzhilingyu'))
  assert.equal(domains.filter(build => build.self.includes('mark_yitelingyu')).length, 2)
  assert.ok(domains.every(build => !build.skills.includes('skill_tisu')))
  assert.ok(domains.some(build => build.skills.includes('skill_juguang') && build.needs.includes('mark_yitelingyu')))
  assert.ok(light.some(build => build.skills.includes('skill_tisu')))
  const psychic = builds.filter(build => build.species === 'pet_chaoyite')
  assert.ok(psychic.some(build => build.skills.includes('skill_chengshengzhuiji')))
  const psychicAreas = psychic.filter(build => build.skills.includes('skill_chaozhilingyu'))
  assert.ok(psychicAreas.some(build => build.self.includes('mark_yitelingyu')))
  assert.ok(psychicAreas.some(build => build.needs.includes('mark_yitelingyu')))
  assert.ok(psychicAreas.every(build => build.skills.includes('skill_chaonengzhan')))
  const electric = builds.filter(build => build.species === 'pet_dianyite')
  assert.ok(electric.some(build => build.offers.includes('mark_yitelingyu')))
  assert.ok(electric.some(build => !build.offers.includes('mark_yitelingyu')))
  assert.ok(electric.every(build => build.retain && !build.reliable.includes('mark_yitelingyu')))
  const rain = builds.filter(build => build.ability === 'mark_ability_chaoshi')
  assert.ok(
    rain.some(build => build.needs.includes('mark_global_yutian') && build.skills.includes('skill_shuiwenpingzhang')),
  )
  assert.ok(
    rain.some(build => build.reliable.includes('mark_global_yutian') && !build.needs.includes('mark_global_yutian')),
  )
  for (const [source, condition] of [
    ['skill_ruyudeshui', 'mark_global_yutian'],
    ['skill_dongqishenjie', 'mark_bingdong'],
    ['skill_wuxianbingjie', 'mark_bingdong'],
    ['skill_dupenwu', 'mark_zhongdu'],
    ['skill_dugulianji', 'mark_zhongdu'],
    ['mark_ability_dusu', 'mark_zhongdu'],
    ['skill_zhuoshao', 'mark_shaoshang'],
    ['mark_ability_jire', 'mark_shaoshang'],
    ['skill_siyao', 'mark_liuxie'],
    ['skill_cuimianshexian', 'mark_shuimian'],
    ['skill_yiguangchaonengbo', 'mark_shihua'],
  ]) {
    const matches = builds.filter(build => build.skills.includes(source) || build.ability === source)
    assert.ok(matches.length && matches.every(build => !build.offers.includes(condition)), source)
  }
  assert.ok(builds.some(build => build.ability === 'mark_ability_dusu' && build.needs.includes('mark_zhongdu')))
  const monster = builds.find(build => build.species === 'pet_maoguai')
  assert.ok(monster.reliable.includes('mark_jingxiaguodu') && !monster.needs.includes('mark_jingxiaguodu'))
  assert.ok(monster.needs.includes('mark_fangsongjingti') && monster.offers.includes('mark_emblem_huoban'))
  const partners = builds.filter(build => build.species === 'pet_dayanzai')
  assert.ok(
    partners.length &&
      partners.every(
        build => build.needs.includes('mark_jingxiaguodu') && build.reliable.includes('mark_fangsongjingti'),
      ),
  )
  const serialized = validateEnvironmentRules(JSON.parse(JSON.stringify(rules)))
  const draw = input => drawRandomBattleTeams(input, 42).map(team => team.map(({ id: _id, ...pet }) => pet))
  assert.deepEqual(draw(serialized), draw(rules))
  const invalid = structuredClone(declaration)
  const rainCondition = invalid.team.randomDraft.conditions.find(row => row.mark === 'mark_global_yutian')
  rainCondition.benefitsFrom.push({ allOf: ['skill_huanyu', 'skill_shuiwenpingzhang'] })
  assert.throws(() => prepareRulesForContent(invalid, data), /mark_global_yutian benefitsFrom/)
  rainCondition.benefitsFrom.pop()
  rainCondition.relay = ['skill_huanyu']
  assert.throws(() => prepareRulesForContent(invalid, data), /INVALID_RANDOM_DRAFT: mark_global_yutian/)
  const first = declaration.team.randomPool[0]
  const source = data.presets.find(row => row.id === first.presets[0].preset)
  source.requiredContent = { skills: ['missing:skill'] }
  assert.throws(() => prepareRulesForContent(declaration, data), /ENVIRONMENT_REFERENCE_MISSING/)
  source.species = 'incorrect'
  assert.throws(() => prepareRulesForContent(declaration, data), /INVALID_RANDOM_PRESET/)
})

test('a copied lock and matching package version cannot approve modified shipped effects', async () => {
  const root = fileURLToPath(new URL('../../../packs/base', import.meta.url))
  const source = JSON.parse(
    await readFile(new URL('../../../packs/environment-random-battle/package.json', import.meta.url)),
  )
  const localBase = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
  const document = environmentManifestDocument(resolveOfficialWorkspaceManifest(source, localBase.version))
  const name = Object.keys(source.dependencies).find(name => name !== '@arcadia-eternity/data-pack-base')
  await withShippedEnvironmentProject(
    root,
    async directory => {
      const packageRoot = join(directory, 'node_modules', name)
      const manifest = JSON.parse(await readFile(join(packageRoot, 'package.json')))
      const file = join(packageRoot, manifest.arcadia.effectArtifact)
      const artifact = JSON.parse(await readFile(file))
      artifact.source += '\n'
      await writeFile(file, JSON.stringify(artifact))
      const prepared = await prepareNpmProject(directory, emptyNpmContentHost, { policy: { profile: 'official' } })
      try {
        assert.equal(prepared.verifiedShippedBase, undefined)
      } finally {
        await prepared.dispose()
      }
    },
    document.packages,
  )
})

test('official source recipes resolve to the same rules and exact base dependency as their release manifests', async () => {
  const base = '@arcadia-eternity/data-pack-base'
  for (const [directory, id, max] of [
    ['environment-default', 'builtin-server', 31],
    ['environment-training-120', 'training-120', 120],
    ['environment-random-battle', 'random-battle', 120],
  ]) {
    const source = JSON.parse(await readFile(new URL(`../../../packs/${directory}/package.json`, import.meta.url)))
    const document = environmentProjectDocument(source)
    assert.equal(document.id, id)
    const { dualElements } = resolveEnvironmentBattleOptions(document.rules)
    assert.deepEqual(effectiveElements({ element: 'Normal', elements: ['Fire', 'Electric'] }, dualElements), ['Normal'])
    assert.equal(document.rules.mechanics.individualValues.max, max)
    assert.equal(Object.keys(document.packages).length, 4)
    assert.ok(await matchesShippedRecipe(document))
    assert.equal(await matchesShippedRecipe({ ...document, id: 'copy' }), false)
    assert.equal(await matchesShippedRecipe({ ...document, rules: { schemaVersion: 2 } }), false)
    assert.deepEqual(document.packages, {
      ...source.dependencies,
      [base]: source.dependencies[base].slice('workspace:'.length),
    })
    const independent = {
      ...source,
      version: '92.0.0',
      dependencies: { ...source.dependencies, [base]: 'workspace:91.0.0' },
    }
    assert.equal(environmentProjectDocument(independent).packages[base], '91.0.0')
    const local = resolveOfficialWorkspaceManifest(independent, '93.0.0')
    assert.equal(environmentManifestDocument(local).packages[base], '93.0.0')
    assert.equal(environmentProjectDocument(independent).packages[base], '91.0.0')
    assert.deepEqual(document, environmentManifestDocument({ ...source, dependencies: document.packages }))
    assert.throws(() => environmentManifestDocument(source))
    assert.throws(() => environmentProjectDocument({ ...source, name: 'community-environment' }))
  }
})

test('supported rules are copied and unsupported policies fail before admission', () => {
  const input = rules({ tier: 'standard', team: { minSize: 2, maxSize: 4, uniqueSpecies: true } })
  const checked = validateEnvironmentRules(input)
  checked.team.maxSize = 5
  assert.equal(input.team.maxSize, 4)
  assert.deepEqual(validateEnvironmentRules(), rules({}))
  for (const input of [rules({ tier: 'unknown-tier' }), { schemaVersion: 3 }])
    assert.throws(() => validateEnvironmentRules(input), { code: 'ENVIRONMENT_RULES_UNSUPPORTED' })
  for (const input of [
    null,
    [],
    rules({ script: 'run.js' }),
    rules({ team: { minSize: 0 } }),
    rules({ team: { maxSize: 7 } }),
    rules({ team: { minSize: 4, maxSize: 2 } }),
    rules({ team: { uniqueSpecies: 'yes' } }),
    rules({ deny: { species: ['sample:pet', 'sample:pet'] } }),
  ])
    assert.throws(() => validateEnvironmentRules(input), { code: 'ENVIRONMENT_RULES_INVALID' })
})

test('capability requirements are explicitly supported or rejected, never ignored', () => {
  assert.doesNotThrow(() => assertEnvironmentRequirements())
  assert.doesNotThrow(() => assertEnvironmentRequirements({ capabilities: [] }))
  assert.doesNotThrow(() =>
    assertEnvironmentRequirements({ capabilities: ['rules.composition.v1', 'team.skill-slots.v1'] }),
  )
  assert.throws(() => assertEnvironmentRequirements({ capabilities: ['future-rules'] }), {
    code: 'ENVIRONMENT_CAPABILITY_UNSUPPORTED',
  })
  assert.doesNotThrow(() => assertEnvironmentRequirements({ engine: '4', sdk: '6' }))
  for (const input of [{ engine: '5' }, { sdk: '4' }])
    assert.throws(() => assertEnvironmentRequirements(input), { code: 'ENVIRONMENT_REQUIREMENT_UNSUPPORTED' })
  for (const input of [null, { engine: '' }, { sdk: 2 }, { capabilities: 'future' }, { command: 'execute' }])
    assert.throws(() => assertEnvironmentRequirements(input), { code: 'ENVIRONMENT_REQUIREMENT_INVALID' })
})

test('team size, species uniqueness and allow/deny policies cover all selected content', () => {
  assert.doesNotThrow(() => assertEnvironmentTeam(undefined, [pet('sample:folder/pet', { ability: '', emblem: '' })]))
  rejected(() => assertEnvironmentTeam(undefined, []))
  rejected(() =>
    assertEnvironmentTeam(
      undefined,
      Array.from({ length: 7 }, () => pet()),
    ),
  )
  rejected(() => assertEnvironmentTeam(rules({ team: { minSize: 2 } }), [pet()]))
  rejected(() => assertEnvironmentTeam(rules({ team: { maxSize: 1 } }), [pet(), pet('sample:other')]))
  rejected(() => assertEnvironmentTeam(rules({ team: { uniqueSpecies: true } }), [pet(), pet()]))
  assert.doesNotThrow(() =>
    assertEnvironmentTeam(rules({ team: { uniqueSpecies: true } }), [pet(), pet('sample:other')]),
  )
  for (const [kind, id, team] of [
    ['species', 'sample:pet', [pet()]],
    ['skills', 'sample:strike', [pet()]],
    ['marks', 'sample:ability', [pet('sample:pet', { ability: 'sample:ability' })]],
    ['marks', 'sample:emblem', [pet('sample:pet', { emblem: 'sample:emblem' })]],
  ]) {
    assert.doesNotThrow(() => assertEnvironmentTeam(rules({ allow: { [kind]: [id] } }), team))
    rejected(() => assertEnvironmentTeam(rules({ allow: { [kind]: [] } }), team))
    rejected(() => assertEnvironmentTeam(rules({ deny: { [kind]: [id] } }), team))
    rejected(() => assertEnvironmentTeam(rules({ allow: { [kind]: [id] }, deny: { [kind]: [id] } }), team))
  }
})

test('package participation is resolved for each catalog without restricting borrowed moves or marks', () => {
  const declaration = {
    schemaVersion: 2,
    speciesLimits: [
      { namespace: 'ice', allow: ['ice:guest'] },
      { namespace: 'base', allow: [] },
    ],
    deny: { species: ['other:boss'] },
  }
  const data = {
    species: ['ice:guest', 'ice:boss', 'iceberg:pet', 'other:boss', 'pet_base'].map(id => ({ id })),
    skills: [{ id: 'ice:strike' }],
    marks: [{ id: 'ice:mark' }],
  }
  const result = prepareRulesForContent(declaration, data).rules
  assert.deepEqual(result, { schemaVersion: 2, deny: { species: ['ice:boss', 'other:boss', 'pet_base'] } })
  for (const id of ['ice:guest', 'iceberg:pet'])
    assertEnvironmentTeam(result, [pet(id, { skills: ['ice:strike'], ability: 'ice:mark' })])
  for (const id of result.deny.species) rejected(() => assertEnvironmentTeam(result, [pet(id)]))
  data.species.push({ id: 'ice:new' })
  const updated = prepareRulesForContent(declaration, data).rules
  rejected(() => assertEnvironmentTeam(updated, [pet('ice:new')]))
  assert.deepEqual(declaration.deny.species, ['other:boss'])
  assert.deepEqual(result.deny.species, ['ice:boss', 'other:boss', 'pet_base'])

  for (const extra of [{ allow: { species: [] } }, { deny: { species: ['ice:guest'] } }])
    rejected(() =>
      assertEnvironmentTeam(prepareRulesForContent({ ...declaration, ...extra }, data).rules, [pet('ice:guest')]),
    )
  for (const [allow, code] of [
    [['ice:missing'], 'ENVIRONMENT_REFERENCE_MISSING'],
    [['other:boss'], 'ENVIRONMENT_RULES_INVALID'],
  ])
    assert.throws(
      () => prepareRulesForContent({ schemaVersion: 2, speciesLimits: [{ namespace: 'ice', allow }] }, data),
      { code },
    )
  assert.throws(() => prepareEnvironmentRules(declaration), { code: 'ENVIRONMENT_SPECIES_CATALOG_REQUIRED' })
})

test('large package bans fit the published selection format using the remaining eligible species', () => {
  const data = { species: Array.from({ length: 10001 }, (_, i) => ({ id: 'pack:p' + i })), skills: [], marks: [] }
  data.species.push({ id: 'guest' }, { id: 'another' })
  const declaration = {
    schemaVersion: 2,
    speciesLimits: [{ namespace: 'pack', allow: [] }],
    deny: { species: ['another'] },
  }
  const { rules } = prepareRulesForContent(declaration, data)
  assert.deepEqual(rules.allow.species, ['guest'])
  rejected(() => assertEnvironmentTeam(rules, [pet('pack:p10000')]))
  assertEnvironmentTeam(rules, [pet('guest')])
})

test('environment rules reject rule-set references and constraint amendments', () => {
  const base = { id: 'base:cup', rules: { schemaVersion: 2, team: { maxSize: 2 } } }
  const local = { schemaVersion: 2, team: { minSize: 1 } }
  assert.deepEqual(prepareEnvironmentRules(local, [base]).rules, local)
  for (const field of [{ include: [base.id] }, { include: [] }, { constraintEdits: {} }])
    assert.throws(() => prepareEnvironmentRules({ schemaVersion: 2, ...field }, [base]), {
      code: 'ENVIRONMENT_RULES_INVALID',
    })
})

test('environment rules validate equipped skills and species enhancement eligibility', async () => {
  const { assertPlayableTeam } = await import('../src/environment-rules.ts')
  const draft = { species: 'x:a', nature: 'Hardy', level: 10, skills: ['x:other'] }
  const species = {
    id: draft.species,
    learnable_skills: [{ level: 1, skill_id: 'x:strike' }],
    enhancementBranches: ['divine'],
  }
  const check = (rules, pet) =>
    assertPlayableTeam(
      rules,
      [pet],
      () => species,
      () => ({ generation: 1 }),
      () => ({ branch: 'demonic' }),
      () => ({}),
    )
  for (const schemaVersion of [1, 2]) assert.throws(() => check({ schemaVersion }, draft), /不能学习/)
  const trained = { ...draft, skills: [], enhancement: 'x:stage' }
  assert.throws(() => check({ schemaVersion: 2, mechanics: { enhancement: { mode: 'active' } } }, trained), /强化阶段/)
  check({ schemaVersion: 1 }, trained)
  for (const mode of ['forbidden', 'suppressed'])
    check({ schemaVersion: 2, mechanics: { enhancement: { mode, stages: [mode] } } }, trained)
  assert.equal(trained.enhancement, 'x:stage')
})

test('new species inherit the environment enhancement branches at the required level', async () => {
  const { assertPlayableTeam } = await import('../src/environment-rules.ts')
  const pet = { species: 'new:pet', nature: 'Hardy', level: 100, skills: [], enhancement: 'new:stage' }
  const policy = { mode: 'active', minLevel: 100, defaultBranches: ['divine', 'demonic'] }
  const check = (branch, { level = 100, branches, enhancement = policy } = {}) =>
    assertPlayableTeam(
      { schemaVersion: 2, mechanics: { enhancement } },
      [{ ...pet, level }],
      () => ({ id: pet.species, learnable_skills: [], enhancementBranches: branches }),
      () => ({ generation: 1 }),
      () => ({ branch }),
    )
  for (const branch of policy.defaultBranches) check(branch)
  rejected(() => check('divine', { level: 99 }))
  rejected(() => check('divine', { enhancement: { ...policy, species: [] } }))
  rejected(() => check('demonic', { enhancement: { ...policy, stages: [] } }))
  assert.throws(() => check('demonic', { branches: ['divine'] }), /强化阶段/)
  assert.throws(() => check('divine', { branches: [] }), /强化阶段/)
  assert.throws(() => check('divine', { enhancement: { mode: 'active' } }), /强化阶段/)
  check('divine', { level: 99, enhancement: { ...policy, mode: 'suppressed' } })
})

async function fixture(t, definition) {
  const root = await mkdtemp(join(tmpdir(), 'arcadia-rules-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  await mkdir(join(root, 'debug/environments'), { recursive: true })
  await mkdir(join(root, 'dist'))
  await writeFile(
    join(root, 'package.json'),
    JSON.stringify({
      name: '@sample/rules-test',
      version: '1.0.0',
      files: ['dist'],
      arcadia: { formatVersion: 1, projectId: 'rules-test', namespace: 'rules-test', content: 'dist/content.json' },
    }),
  )
  await writeFile(
    join(root, 'dist/content.json'),
    JSON.stringify({ data: { species: [], skills: [], marks: [], behaviors: [] } }),
  )
  await writeFile(join(root, 'arcadia.config.mjs'), "export default { teams: ['blue', 'orange'] }\n")
  const document = {
    schemaVersion: 2,
    id: 'restricted',
    name: 'Restricted',
    packages: {},
    sources: [],
    rules: rules({}),
    requires: {},
    ...definition,
  }
  await writeFile(join(root, 'debug/environments/restricted.json'), JSON.stringify(document))
  return root
}

test('author preparation rejects unsupported environment rules and requirements', async t => {
  const root = await fixture(t, { requires: { capabilities: ['future'] } })
  await assert.rejects(prepareBattleEnvironment(root, { environmentId: 'restricted' }), {
    code: 'ENVIRONMENT_CAPABILITY_UNSUPPORTED',
  })
  const second = await fixture(t, { rules: rules({ tier: 'unsupported' }) })
  await assert.rejects(prepareBattleEnvironment(second, { environmentId: 'restricted' }), {
    code: 'ENVIRONMENT_INVALID',
  })
})

test('reference and worker author battles enforce the selected frozen environment rules', async t => {
  const root = await fixture(t, { rules: rules({ deny: { species: ['sample:pet'] } }) })
  const prepared = await prepareContentPack(root, {
    environmentId: 'restricted',
    cache: join(root, '.arcadia/npm-cache'),
  })
  t.after(() => prepared.dispose())
  assert.deepEqual(prepared.environmentDocument.rules, rules({ deny: { species: ['sample:pet'] } }))
  prepared.environmentDocument.rules.deny.species = []
  const players = [
    { name: 'One', team: [pet()] },
    { name: 'Two', team: [pet()] },
  ]
  await assert.rejects(prepared.createBattle('rejected-reference', { players }), { code: 'ENVIRONMENT_TEAM_REJECTED' })
  await assert.rejects(prepared.createBattleSession('rejected-worker', { players }), {
    code: 'ENVIRONMENT_TEAM_REJECTED',
  })
  const saved = { id: 'blue', version: 'a'.repeat(64), team: players[0].team }
  const control = new PreviewAutomation(prepared, { readTeams: async () => [saved] })
  t.after(() => control.close())
  const result = await control.call('team-validate', { teamId: saved.id })
  assert.equal(result.valid, false)
  assert.equal(result.teamVersion, saved.version)
  assert.equal(result.environmentId, 'restricted')
  assert.equal(result.environmentRevision, prepared.candidate.environmentRevision)
  assert.equal(result.diagnostic.code, 'ENVIRONMENT_TEAM_REJECTED')
  assert.match(result.diagnostic.message, /deny\.species.*sample:pet/)
  saved.version = 'b'.repeat(64)
  saved.team = []
  const changed = await control.call('team-validate', { teamId: saved.id })
  assert.equal(changed.teamVersion, saved.version)
  assert.match(changed.diagnostic.message, /当前为 0 只/)
  await assert.rejects(control.call('team-validate', { teamId: 'absent' }), { code: 'TEAM_MISSING' })
})

test('the legacy default author environment keeps working with an explicit empty rule policy', async t => {
  const root = await fixture(t, {})
  const prepared = await prepareContentPack(root, { cache: join(root, '.arcadia/npm-cache') })
  t.after(() => prepared.dispose())
  assert.equal(prepared.environmentDocument.schemaVersion, 2)
  assert.equal(prepared.environmentDocument.id, 'default')
  assert.deepEqual(prepared.environmentDocument.rules, { schemaVersion: 1 })
  assert.deepEqual(prepared.environmentDocument.requires, {})
  assert.ok(prepared.environment.revision)
})

test('scopes combinations, exceptions and member quotas to the selected environment', () => {
  const pet = { species: 'pet_a', skills: ['fire', 'water'], emblem: 'ward' }
  const other = { species: 'pet_b', skills: ['ice', 'fire'] }
  const allOf = [
    { kind: 'species', ids: ['pet_a'] },
    { kind: 'skill', ids: ['ice'] },
  ]
  const rule = { id: 'custom:ice', kind: 'ban', scope: 'pet', allOf }
  const admitted = constraints => ({ schemaVersion: 2, constraints })
  assert.doesNotThrow(() => assertEnvironmentTeam(admitted([rule]), [pet, other]))
  assert.throws(() => assertEnvironmentTeam(admitted([rule]), [{ ...pet, skills: ['ice'] }]), {
    code: 'ENVIRONMENT_TEAM_REJECTED',
  })
  const teamBan = { ...rule, scope: 'team' }
  assert.throws(() => assertEnvironmentTeam(admitted([teamBan]), [pet, other]), {
    code: 'ENVIRONMENT_TEAM_REJECTED',
    detail: /custom:ice/,
  })
  const exception = { ...teamBan, exceptWhen: [{ kind: 'mark', ids: ['ward'] }] }
  assert.doesNotThrow(() => assertEnvironmentTeam(admitted([exception]), [pet, other]))
  const quota = { id: 'custom:quota', kind: 'memberLimit', max: 1, allOf: [{ kind: 'skill', ids: ['fire', 'water'] }] }
  assert.doesNotThrow(() => assertEnvironmentTeam(admitted([quota]), [pet]))
  assert.throws(() => assertEnvironmentTeam(admitted([exception, quota]), [pet, other]), {
    code: 'ENVIRONMENT_TEAM_REJECTED',
  })
  assert.throws(() => validateEnvironmentRules(admitted([rule, rule])), { code: 'ENVIRONMENT_RULES_INVALID' })
})

test('preparation expands typed collections in limits and exceptions against the selected version', async () => {
  const collection = { id: 'league:starters', kind: 'species', ids: ['sample:pet'] }
  const condition = { kind: 'species', ids: ['sample:other'], fromCollections: [collection.id] }
  const rule = { id: 'league:quota', kind: 'memberLimit', allOf: [condition], max: 1 }
  const root = { schemaVersion: 2, constraints: [rule], collections: [collection] }
  const prepared = prepareEnvironmentRules(root).rules
  assert.deepEqual(prepared.constraints[0].allOf[0], { kind: 'species', ids: ['sample:other', 'sample:pet'] })
  assert.equal(prepared.collections, undefined)
  rejected(() => assertEnvironmentTeam(prepared, [pet(), pet('sample:other')]))
  const changed = prepareEnvironmentRules({ ...root, collections: [{ ...collection, ids: ['sample:third'] }] }).rules
  assert.doesNotThrow(() => assertEnvironmentTeam(changed, [pet(), pet('sample:other')]))
  assert.throws(
    () => prepareEnvironmentRules({ ...root, collections: [{ ...collection, kind: 'skill' }] }),
    /COLLECTION_KIND/,
  )
  assert.throws(() => prepareEnvironmentRules({ schemaVersion: 2, constraints: [rule] }), /COLLECTION_MISSING/)
})

test('host slot rules classify equipped skills against captured content and preserve older formats', async () => {
  const { assertLearningChoices } = await import('../src/environment-rules.ts')
  const rules = validateEnvironmentRules({
    schemaVersion: 2,
    mechanics: { skillSlots: { normalMax: 2, climaxMax: 3, climaxMin: 1 } },
  })
  const inspect = (policy, skills) =>
    assertLearningChoices(
      policy,
      [{ species: 'cup:pet', nature: 'cup:nature', level: 100, skills }],
      () => ({ id: 'cup:pet', learnable_skills: skills.map(skill_id => ({ skill_id, level: 1 })) }),
      () => ({ generation: 1 }),
      () => undefined,
      id => (id.startsWith('climax') ? { category: 'Climax' } : { category: 'Physical' }),
    )
  assert.doesNotThrow(() => inspect(rules, ['a', 'b', 'climax-1', 'climax-2', 'climax-3']))
  assert.throws(() => inspect(rules, ['a', 'b', 'c', 'climax-1']), /普通技能最多/)
  assert.throws(() => inspect(rules, ['a']), /必杀技能至少/)
  assert.doesNotThrow(() => inspect({ schemaVersion: 1 }, ['a', 'b', 'c', 'd', 'e']))
  assert.throws(() =>
    validateEnvironmentRules({ schemaVersion: 2, mechanics: { skillSlots: { normalMax: 3, climaxMax: 3 } } }),
  )
})

test('new-pet IV defaults are configured independently of the admission limit', () => {
  const cap = { schemaVersion: 2, mechanics: { individualValues: { max: 120 } } }
  const defaults = { schemaVersion: 2, mechanics: { individualValueDefault: 60 } }
  const prepared = prepareEnvironmentRules({ schemaVersion: 2, mechanics: { ...cap.mechanics, ...defaults.mechanics } })
  assert.deepEqual(resolveEnvironmentMechanics(prepared.rules).individualValues, { max: 120, defaultValue: 60 })
  assert.equal(resolveEnvironmentMechanics(cap).individualValues.defaultValue, 31)
  assert.equal(
    resolveEnvironmentMechanics({ mechanics: { individualValues: { max: 12 } } }).individualValues.defaultValue,
    12,
  )
  assert.throws(() => prepareEnvironmentRules(defaults), /IV_DEFAULT_EXCEEDS_MAX/)
  assert.throws(() => validateEnvironmentRules(defaults), /IV_DEFAULT_EXCEEDS_MAX/)
  assertEnvironmentTeam(prepared.rules, [pet('sample:pet', { ivs: { hp: 120 } })])
})

test('a plain npm project selects one direct environment package and rejects ambiguous rules', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'arcadia-npm-preset-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const base = '@arcadia-eternity/data-pack-base'
  const names = ['environment-default', 'environment-training-120']
  for (const name of names) {
    const root = join(directory, 'node_modules', name)
    await mkdir(root, { recursive: true })
    await writeFile(
      join(root, 'package.json'),
      JSON.stringify({
        name,
        dependencies: { [base]: '4.12.0' },
        arcadiaEnvironment: {
          schemaVersion: 2,
          id: name,
          name,
          sources: [],
          rules: { schemaVersion: 2 },
          requires: {},
        },
      }),
    )
  }
  const select = dependencies => writeFile(join(directory, 'package.json'), JSON.stringify({ dependencies }))
  await select({})
  assert.equal(await readInstalledEnvironmentDocument(directory), undefined)
  await select({ [names[1]]: '^4.12.0' })
  const selected = await readInstalledEnvironmentDocument(directory)
  assert.equal(selected.id, names[1])
  assert.deepEqual(selected.packages, { [base]: '4.12.0' })
  await select(Object.fromEntries(names.map(name => [name, '^4.12.0'])))
  await assert.rejects(readInstalledEnvironmentDocument(directory), { code: 'ENVIRONMENT_PRESET_AMBIGUOUS' })
})

test('offline consumers bind prepared declarations to the captured material and its references', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'arcadia-applied-rules-'))
  try {
    const document = {
      schemaVersion: 2,
      id: 'custom',
      name: 'Custom',
      sources: [],
      packages: {},
      requires: {},
      rules: { schemaVersion: 2, allow: { skills: ['custom:move'] } },
    }
    await writeFile(join(directory, 'package.json'), JSON.stringify({ name: 'editable', private: true }))
    await writeFile(
      join(directory, '.arcadia-prepared.json'),
      JSON.stringify({
        format: 'arcadia.environment-installation/1',
        installationId: 'custom',
        contentRevision: 'A',
        document,
      }),
    )
    await assert.rejects(readInstalledEnvironmentDocument(directory, 'B'), { code: 'ENVIRONMENT_PREPARATION_REQUIRED' })
    const applied = await readInstalledEnvironmentDocument(directory, 'A')
    const data = { species: [], skills: [], marks: [] }
    assert.throws(() => prepareRulesForContent(applied.rules, data), { code: 'ENVIRONMENT_REFERENCE_MISSING' })
    data.skills.push({ id: 'custom:move' })
    assert.deepEqual(prepareRulesForContent(applied.rules, data).rules.allow.skills, ['custom:move'])
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('battle clocks and team selection are independent environment rules and constrain roster admission', () => {
  const mechanics = {
    timer: { enabled: true, turnTimeLimit: 15, totalTimeLimit: 0 },
    teamSelection: { enabled: true, minTeamSize: 2, maxTeamSize: 3 },
  }
  const direct = { schemaVersion: 2, mechanics }
  const prepared = prepareEnvironmentRules(direct)
  assert.deepEqual(prepared.rules.mechanics, mechanics)
  assert.ok(prepared.requiredCapabilities.includes('battle.timer.v1'))
  assert.ok(prepared.requiredCapabilities.includes('battle.team-selection.v1'))
  rejected(() => assertEnvironmentTeam(prepared.rules, [pet()]))
  const changed = prepareEnvironmentRules({ ...direct, mechanics: { ...mechanics, teamSelection: { enabled: false } } })
  assert.deepEqual(changed.rules.mechanics, { timer: mechanics.timer, teamSelection: { enabled: false } })
  assert.doesNotThrow(() => assertEnvironmentTeam(changed.rules, [pet()]))
  assert.throws(() => prepareEnvironmentRules({ ...direct, team: { maxSize: 1 } }), {
    code: 'ENVIRONMENT_TEAM_SELECTION_EXCEEDS_ROSTER',
  })
  for (const invalid of [
    { timer: { enabled: true, turnTimeLimit: -1 } },
    { teamSelection: { enabled: true, minTeamSize: 4, maxTeamSize: 2 } },
    { teamSelection: { enabled: true, maxTeamSize: 7 } },
  ])
    assert.throws(() => validateEnvironmentRules({ schemaVersion: 2, mechanics: invalid }), {
      code: 'ENVIRONMENT_RULES_INVALID',
    })
})

test('base evasion and combined multihit power are independent portable rules', () => {
  const rule = mechanics => ({ schemaVersion: 2, mechanics })
  for (const mechanics of [
    { baseEvasion: 0 },
    { baseEvasion: 5 },
    { combineMultihitPower: true },
    { combineMultihitPower: false },
  ]) {
    assert.deepEqual(validateEnvironmentRules(rule(mechanics)), rule(mechanics))
  }
  for (const mechanics of [{ baseEvasion: -1 }, { baseEvasion: 101 }, { combineMultihitPower: 1 }]) {
    assert.throws(() => validateEnvironmentRules(rule(mechanics)), { code: 'ENVIRONMENT_RULES_INVALID' })
  }
})

test('battle format is optional and a doubles environment admits only viable rosters', () => {
  const rule = { schemaVersion: 2, mechanics: { format: 'doubles' } }
  const prepared = prepareEnvironmentRules(rule)
  assert.ok(prepared.requiredCapabilities.includes('battle.format.v1'))
  assert.equal(resolveEnvironmentMechanics(prepared.rules).allowFaintSwitch, false)
  rejected(() => assertEnvironmentTeam(prepared.rules, [pet()]))
  assert.doesNotThrow(() => assertEnvironmentTeam(prepared.rules, [pet(), pet()]))
  assert.throws(() => prepareEnvironmentRules({ ...rule, team: { maxSize: 1 } }), {
    code: 'ENVIRONMENT_TEAM_SELECTION_EXCEEDS_ROSTER',
  })
  assert.throws(() => validateEnvironmentRules({ schemaVersion: 2, mechanics: { format: 'triples' } }), {
    code: 'ENVIRONMENT_RULES_INVALID',
  })
  assert.throws(
    () =>
      validateEnvironmentRules({
        schemaVersion: 2,
        mechanics: { format: 'doubles', teamSelection: { enabled: true } },
      }),
    { code: 'ENVIRONMENT_RULES_INVALID' },
  )
  for (const input of [{ schemaVersion: 1 }, { schemaVersion: 2, mechanics: { format: 'singles' } }]) {
    assert.doesNotThrow(() => assertEnvironmentTeam(input, [pet()]))
  }
})

test('dual elements opt in per environment while fusion is available directly to effects', () => {
  const prepared = prepareEnvironmentRules({ schemaVersion: 2, mechanics: { dualElements: true } })
  assert.ok(prepared.requiredCapabilities.includes('battle.dual-elements.v1'))
  assert.equal(resolveEnvironmentBattleOptions(prepared.rules).dualElements, true)
  assert.doesNotThrow(() => assertEnvironmentRequirements({ capabilities: ['battle.fusion.v1'] }))
  for (const mechanics of [{ dualElements: 1 }, { fusion: true }, { fusion: false }]) {
    assert.throws(() => validateEnvironmentRules({ schemaVersion: 2, mechanics }), {
      code: 'ENVIRONMENT_RULES_INVALID',
    })
  }
})
