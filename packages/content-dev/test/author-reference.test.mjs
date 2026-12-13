import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { toJsonSchemaCompat } from '@modelcontextprotocol/sdk/server/zod-json-schema-compat.js'
import { NativeSpeciesSchema, NativeSkillSchema, NativeMarkSchema } from '@arcadia-eternity/battle/engine'
import { creatorPages } from '../src/creator-docs.ts'
import { authorReference, referenceTopics } from '../src/author-reference.ts'
import { teamDocument, TeamDocumentSchema } from '../src/project-teams.ts'
import { environmentDocument, EnvironmentDocumentSchema } from '../src/debug-environments.ts'
import YAML from 'yaml'

test('author references derive runtime fields from the installed parser and distinguish source linking', async () => {
  for (const [topic, schema] of Object.entries({
    species: NativeSpeciesSchema,
    skills: NativeSkillSchema,
    marks: NativeMarkSchema,
  })) {
    const result = await authorReference({ topic })
    assert.deepEqual(result.schema, toJsonSchemaCompat(schema))
    assert.equal(result.stage, 'linked-runtime')
    assert.match(result.notes.join('\n'), /not a validator for unlinked source/)
    assert.match(result.notes.join('\n'), /\$ref/)
    assert.equal(result.schema.properties.presentation, undefined)
  }
  const skill = await authorReference({ topic: 'skills' })
  assert.ok(skill.schema.properties.behaviors)
  assert.match(skill.examples[0].text, /\$ref:/)
  const mark = await authorReference({ topic: 'marks' })
  assert.ok(mark.schema.properties.config.properties.durationClock)
  assert.match(mark.notes.join('\n'), /scheduled normal action windows, including waiting and blocked actions/)
  assert.match(mark.notes.join('\n'), /Forced switches and nested casts add no windows/)
  assert.deepEqual(NativeMarkSchema.parse(YAML.parse(mark.examples[1].text)).config.durationClock, {
    kind: 'petAction',
    bind: 'owner',
  })
  assert.deepEqual(NativeMarkSchema.parse(YAML.parse(mark.examples[2].text)).config.durationClock, {
    kind: 'globalRound',
    start: 'nextRound',
  })
  assert.equal((await authorReference({ topic: 'marks', symbol: 'config.durationClock' })).path, '/api/mark-duration')
  const clock = await authorReference({ symbol: 'MarkDurationClock' })
  assert.match(clock.signature, /globalRound.+nextRound.+petAction.+playerAction/s)
  await assert.rejects(authorReference({ topic: '../../package.json' }), { code: 'REFERENCE_UNKNOWN' })
})

test('team and environment references share validators used by saved project documents', async () => {
  const team = await authorReference({ topic: 'team' })
  assert.equal(team.schema.properties.team.maxItems, 6)
  assert.equal(team.schema.properties.team.items.properties.id, undefined)
  assert.equal(team.schema.properties.team.items.additionalProperties, false)
  const validTeam = { schemaVersion: 1, id: 'blue', name: ' 蓝队 ', team: [] }
  assert.deepEqual(teamDocument(validTeam), TeamDocumentSchema.parse(validTeam))
  assert.equal(teamDocument(validTeam).name, '蓝队')
  assert.throws(() => teamDocument({ ...validTeam, id: null }), { code: 'TEAM_INVALID' })
  assert.throws(() => teamDocument({ ...validTeam, team: [{ id: '0'.repeat(21) }] }), { code: 'TEAM_INVALID' })
  const environment = await authorReference({ topic: 'environment' })
  assert.deepEqual(environment.schema, toJsonSchemaCompat(EnvironmentDocumentSchema))
  assert.equal(environmentDocument(JSON.parse(environment.examples[0].text)).schemaVersion, 2)
  const validEnvironment = { schemaVersion: 1, id: 'interaction', name: ' 测试 ', packages: {}, sources: [] }
  assert.deepEqual(environmentDocument(validEnvironment), EnvironmentDocumentSchema.parse(validEnvironment))
  for (const change of [
    { id: 'default' },
    { packages: { '@example/pack': 'file:../pack' } },
    { sources: ['pack', 'pack'] },
  ])
    assert.throws(() => environmentDocument({ ...validEnvironment, ...change }), { code: 'ENVIRONMENT_INVALID' })
})

test('description tags match the renderer and effects come from the shipped template', async () => {
  const result = await authorReference({ topic: 'descriptions' })
  const renderer = await readFile(new URL('../../web-ui/src/i18n/richDescription.ts', import.meta.url), 'utf8')
  const styleBlock = renderer.split('export const descriptionStyles')[1].split('\n}')[0]
  const tags = [...styleBlock.matchAll(/^ {2}(\w+):/gm)].map(match => match[1])
  assert.deepEqual(result.tags, [...tags, 'mark'])
  assert.match(result.notes.join('\n'), /preserve \{stack\}/)
  assert.match(result.notes.join('\n'), /not implemented/)
  const effects = await authorReference({ topic: 'effects' })
  assert.equal(
    effects.examples[0].text,
    await readFile(new URL('../template/src/effects/slow.effect.ts', import.meta.url), 'utf8'),
  )
  for (const [topic, file] of Object.entries({
    authoring: 'SKILL.md',
    'project-sources': 'references/project-sources.md',
    'tool-workflows': 'references/tool-workflows.md',
    workshop: 'references/workshop.md',
  })) {
    const guide = await authorReference({ topic })
    assert.equal(
      guide.instructions,
      await readFile(new URL('../../../docs/guides/ugc-authoring-agent/' + file, import.meta.url), 'utf8'),
    )
  }
  for (const topic of referenceTopics) assert.ok(JSON.stringify(await authorReference({ topic })).length < 32 * 1024)
})

test('the release skill dispatches both shipped workflows from the verified source branch', async () => {
  const { instructions } = await authorReference({ topic: 'release' })
  assert.match(instructions, /git remote get-url --push --all "\$remote"/)
  assert.match(instructions, /每个地址都必须指向用户授权的仓库。任何地址未经授权或无法确认时，停止发行推送/)
  assert.match(instructions, /arcadia-content release git "\$archive" --remote "\$remote" --push/)
  const dispatch = instructions.match(/```sh\n(gh workflow run [\s\S]+?)\n```/)?.[1]
  assert.match(dispatch ?? '', /release-pack\.yml --repo "\$repo" --ref "\$source_branch"/)
  const args = Object.fromEntries(
    Array.from(dispatch.matchAll(/-f (\w+)=([^\s]+)/g), ([, name, value]) => [name, value]),
  )
  assert.deepEqual(args, {
    source_commit: '"$source_commit"',
    expected_integrity: '"$integrity"',
    publish_github_release: 'false',
    publish_npm: 'false',
  })
  for (const template of ['template', 'environment-template']) {
    const path = new URL(`../${template}/.github/workflows/release-pack.yml`, import.meta.url)
    const { on, jobs } = YAML.parse(await readFile(path, 'utf8'))
    const { inputs } = on.workflow_dispatch
    assert.deepEqual(Object.keys(args).sort(), Object.keys(inputs).sort(), template)
    for (const name of ['publish_github_release', 'publish_npm']) assert.equal(inputs[name].default, false, name)
    assert.ok(
      jobs.prepare.steps.some(step => step.run?.includes('test "$GITHUB_REF_TYPE" = branch')),
      template,
    )
    for (const job of [jobs.verify, jobs.release]) {
      assert.ok([job.needs].flat().includes('prepare'), template)
      assert.equal(
        job.steps.find(step => step.uses?.startsWith('actions/checkout@')).with.ref,
        '${{ needs.prepare.outputs.source }}',
      )
    }
    assert.ok(
      jobs.release.steps.some(step => step.run?.includes('arcadia-content release git')),
      template,
    )
    assert.equal(jobs.github.if, 'inputs.publish_github_release')
    assert.equal(jobs.npm.if, 'inputs.publish_npm')
  }
})

test('each handbook page is linked from its installed MCP topic', async () => {
  const paths = new Set()
  const queries = new Set()
  for (const page of creatorPages) {
    assert.ok(!paths.has(page.path), page.path)
    paths.add(page.path)
    const topic = await authorReference({ topic: page.topic })
    assert.ok(
      topic.entries.some(entry => entry.path === page.path),
      page.path,
    )
    for (const symbol of page.symbols) {
      const key = page.topic + '/' + symbol
      assert.ok(!queries.has(key), key)
      queries.add(key)
      const result = await authorReference({ topic: page.topic, symbol })
      assert.equal(result.path, '/' + page.path)
      assert.ok(result.markdown.startsWith('# ' + page.title + '\n'))
      assert.equal(result.url, 'https://battle-docs.yuuinih.com/' + page.path)
      assert.equal(result.markdownUrl, 'https://battle-docs.yuuinih.com/reference/' + page.path + '.md')
      assert.ok(result.markdown.includes(result.markdownUrl))
    }
  }
})

test('SDK symbols cover dispatched triggers and preserve the actual frame and domain capabilities', async () => {
  const { nativeEffectTriggers } = await import('@arcadia-eternity/battle/authoring')
  const enumeration = await authorReference({ symbol: 'EffectTrigger' })
  const native = []
  for (const symbol of enumeration.members) {
    const item = await authorReference({ symbol })
    if (item.kind !== '触发器') continue
    native.push(symbol.slice('EffectTrigger.'.length))
    assert.ok(item.description && item.example && item.dispatches.length, symbol)
    assert.ok(item.fields.length, symbol)
    for (const name of [item.parent, ...item.fields, ...item.methods.map(method => method.symbol)])
      assert.equal((await authorReference({ symbol: name })).symbol, name)
  }
  assert.deepEqual(native.sort(), [...nativeEffectTriggers].sort())
  const hit = await authorReference({ symbol: 'EffectTrigger.OnHit' })
  assert.equal(hit.parent, 'UseSkillContext')
  assert.match(hit.example, /ops\.addMark\(slow\)/)
  assert.match((await authorReference({ symbol: 'UseSkillContext.actualTarget' })).signature, /Pet \| undefined/)
  assert.match((await authorReference({ symbol: 'ops.addMark' })).signature, /BaseMark.*Operator/)
  assert.match(
    (await authorReference({ symbol: 'ops.bindAttribute' })).signature,
    /CheckedAttributeBinding.*Operator<Pet>/,
  )
  assert.match(
    (await authorReference({ symbol: 'attributeModifierPoints' })).signature,
    /number.*AttributeModifierPoints/,
  )
  assert.match((await authorReference({ symbol: 'ParameterCatalog.addressOf' })).signature, /string/)
  assert.match((await authorReference({ symbol: 'EffectFrame.ops.modifyDamage' })).signature, /DamageContext/)
  const before = await authorReference({ symbol: 'EffectTrigger.OnBeforeCalculateDamage' })
  assert.deepEqual(before.methods, [])
  for (const symbol of [
    'DamageContext.addModified',
    'ParameterCatalog.read',
    'heal',
    'Pet.addMark',
    'Pet.damage',
    'Pet.cleanupAttributeModifiers',
    'UseSkillContext.updateActualTarget',
    'NativeEffectContext.sourceActor',
  ])
    await assert.rejects(authorReference({ symbol }), { code: 'REFERENCE_UNKNOWN' })
  const a = await authorReference({ topic: 'sdk' })
  const b = await authorReference({ topic: 'sdk', offset: a.nextOffset })
  assert.equal(a.matches.length, 50)
  assert.ok(a.matches.at(-1).symbol < b.matches[0].symbol)
  const found = await authorReference({ query: 'addmark' })
  assert.ok(found.matches.some(item => item.symbol === 'ops.addMark'))
})

test('every trigger example type-checks against the content SDK entry', async () => {
  const { default: ts } = await import('typescript')
  const { nativeEffectTriggers } = await import('@arcadia-eternity/battle/authoring')
  const { fileURLToPath } = await import('node:url')
  const source = [
    "import { effect, on, EffectTrigger, type NativeEffectContext, type EffectModuleContext, attributeModifierPoints, conditions, defineCodeEffect, numberParam, targets, ops } from '@arcadia-eternity/content-sdk'",
  ]
  for (const trigger of nativeEffectTriggers) {
    const event = await authorReference({ symbol: 'EffectTrigger.' + trigger })
    source.push(event.example.replace('function readEvent(', 'function read' + trigger + '('))
  }
  const file = fileURLToPath(new URL('../test/trigger-examples.ts', import.meta.url))
  const options = {
    target: ts.ScriptTarget.ESNext,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    strict: true,
    skipLibCheck: true,
    types: [],
    paths: { '@arcadia-eternity/content-sdk': [fileURLToPath(new URL('../src/index.ts', import.meta.url))] },
  }
  const host = ts.createCompilerHost(options)
  const read = host.readFile.bind(host)
  host.readFile = name => (name === file ? source.join('\n') : read(name))
  const program = ts.createProgram([file], options, host)
  const unit = program.getSourceFile(file)
  assert.ok(unit)
  const errors = [...program.getSyntacticDiagnostics(unit), ...program.getSemanticDiagnostics(unit)]
  assert.equal(ts.formatDiagnostics(errors, host), '')
})
