import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { LineCounter, parseDocument } from 'yaml'
import {
  actionMigrations,
  clockDecision,
  conditionalDenials,
  expectedCurrentMark,
  nextRoundMigrations,
  roundClocks,
  unconditionalDenialMigrations,
  unresolvedClocks,
} from './audit-decisions.mjs'
import { verifyNextRoundMigration, verifyRuntimeEdges, verifySharedSourceWindow } from './audit-runtime.mjs'
import { formatAuditSource } from './audit-format.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const baseline = 'cd4429a36b75f6c3beba11e84079b028fd9c2403'
const pack = 'packs/base'
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })
const read = path => git('show', `${baseline}:${path}`)
const files = git('ls-tree', '-r', '--name-only', baseline, '--', pack).trim().split('\n')
const manifest = JSON.parse(read(`${pack}/pack.json`))
const unique = items => [...new Set(items)]
const location = (path, line) =>
  `[${path.replace(`${pack}/`, '')}:${line}](https://github.com/arcadia-eternity/arcadia-eternity/blob/${baseline}/${path}#L${line})`
const display = value =>
  String(value ?? '')
    .replaceAll('|', '\\|')
    .replace(/\r?\n/g, '<br>')
const code = value => `\`${display(value).replaceAll('`', '&#96;')}\``
const ids = items => unique(items).map(code).join('、') || '—'
const byId = rows => {
  const result = new Map(rows.map(row => [row.id, row]))
  assert.equal(result.size, rows.length, 'ID 重复')
  return result
}

function yaml(path, source = read(path)) {
  const lineCounter = new LineCounter()
  const document = parseDocument(source, { lineCounter, merge: true })
  assert.deepEqual(document.errors, [])
  const data = document.toJS({ maxAliasCount: -1 })
  return {
    data,
    line: index => {
      const item = document.contents.items[index]
      return lineCounter.linePos((item.range ?? item.key.range)[0]).line
    },
  }
}

function records(key) {
  return manifest.data[key].flatMap(name => {
    const path = `${pack}/data/${name}`
    const { data, line } = yaml(path)
    return data.map((row, index) => ({ ...row, path, line: line(index) }))
  })
}

const marks = byId(records('marks'))
const skills = byId(records('skills'))
const species = byId(records('species'))
const behaviors = byId(records('behaviors'))
const timed = [...marks.values()].filter(row => row.config?.persistent === false)
const pentiMarks = [...marks.values()].filter(row => row.config?.mutexGroup === 'penti_marks')
assert.equal(timed.length, 136)
assert.equal(marks.size, 574)
assert.deepEqual(
  pentiMarks.map(row => row.id),
  ['mark_penti', 'mark_qianglipenti', 'mark_chaojipenti'],
)
assert(pentiMarks.every(row => row.config.destroyable && row.config.stackStrategy === 'refresh'))
const clockDecisions = [
  ...roundClocks.keys(),
  ...nextRoundMigrations.keys(),
  ...actionMigrations.keys(),
  ...unresolvedClocks.keys(),
]
assert.equal(new Set(clockDecisions).size, clockDecisions.length, '计时印记重复分类')
assert.deepEqual(new Set(clockDecisions), new Set(timed.map(row => row.id)), '计时印记分类与基线不一致')

const currentMarks = new Map()
for (const name of manifest.data.marks) {
  const path = `${pack}/data/${name}`
  const { data } = yaml(path, readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8'))
  const expected = yaml(path).data.map(expectedCurrentMark)
  assert.deepEqual(data, expected, `${path} 存在未列入账本的更改`)
  for (const row of data) currentMarks.set(row.id, row)
}

const locales = new Map()
const localeFiles = files.filter(path => /\/locales\/[^/]+\/(mark[^/]*|skill|species)\.yaml$/.test(path))
for (const path of [...localeFiles, ...manifest.data.skills.map(name => `${pack}/data/${name}`)]) {
  assert.equal(readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8'), read(path), path)
}
const localizedNextRound = new Set()
const localeCounts = new Map()
for (const path of localeFiles) {
  const { data, line } = yaml(path)
  localeCounts.set(path, Object.keys(data).length)
  for (const [index, [id, text]] of Object.entries(data).entries()) {
    if (
      /下(?:一[个個]?)?回合|次回合|(?:next|following) (?:round|turn)/iu.test(
        `${text.name ?? ''} ${text.description ?? ''}`,
      )
    )
      localizedNextRound.add(id)
    const lang = path.split('/').at(-2)
    const dictionary = locales.get(id) ?? new Map()
    assert(!dictionary.has(lang), `${lang} locale 重复 ${id}`)
    dictionary.set(lang, { ...text, path, line: line(index) })
    locales.set(id, dictionary)
  }
}
assert.deepEqual(
  localizedNextRound,
  new Set([
    'mark_yishouzhuangong',
    'mark_meijiuyouhuo',
    'mark_shiqieshi',
    'mark_tefongfantan_atongtie',
    'mark_wugongjianban_atongtie',
    'mark_shuxingshixiao_atongtie',
    'mark_guangwulingtong',
    'mark_emblem_meihuo',
  ]),
)
for (const id of localizedNextRound) {
  assert(
    nextRoundMigrations.has(id) ||
      (['mark_guangwulingtong', 'mark_emblem_meihuo'].includes(id) &&
        currentMarks.get(id).config?.persistent !== false),
    id,
  )
}

const tsFiles = files.filter(path => path.startsWith(`${pack}/src/effects/`) && path.endsWith('.ts'))
const sourceFiles = new Map(
  tsFiles.map(path => [path, ts.createSourceFile(path, read(path), ts.ScriptTarget.Latest, true)]),
)
const host = ts.createCompilerHost({ noResolve: true })
host.getSourceFile = path => sourceFiles.get(path)
const checker = ts.createProgram(tsFiles, { noResolve: true }, host).getTypeChecker()
const nodeLine = node => node.getSourceFile().getLineAndCharacterOfPosition(node.getStart()).line + 1
const nodeLink = node => location(node.getSourceFile().fileName, nodeLine(node))
const short = text => text.replace(/\s+/g, ' ').trim()
const find = (node, predicate) => {
  const out = []
  const visit = item => {
    if (predicate(item)) out.push(item)
    ts.forEachChild(item, visit)
  }
  visit(node)
  return out
}
const isName = (node, name) =>
  (ts.isIdentifier(node) && node.text === name) || (ts.isPropertyAccessExpression(node) && node.name.text === name)
const initializers = new WeakMap()
function initializer(node) {
  if (!initializers.has(node)) initializers.set(node, resolveInitializer(node))
  return initializers.get(node)
}

function resolveInitializer(node) {
  if (!ts.isIdentifier(node)) return node
  const declaration = checker.getSymbolAtLocation(node)?.valueDeclaration
  if (declaration && ts.isVariableDeclaration(declaration)) return declaration.initializer ?? node
  if (declaration && ts.isFunctionDeclaration(declaration)) return declaration.body ?? node
  const importSpecifier = checker.getSymbolAtLocation(node)?.declarations?.find(ts.isImportSpecifier)
  if (!importSpecifier) return node
  const importDeclaration = importSpecifier.parent.parent.parent
  const path = importDeclaration.moduleSpecifier.text
  if (!path.startsWith('.')) return node
  const url = new URL(`${path}.ts`, `file:///${node.getSourceFile().fileName}`)
  const file = sourceFiles.get(url.pathname.slice(1))
  if (!file) return node
  const imported = (importSpecifier.propertyName ?? importSpecifier.name).text
  const binding = find(
    file,
    item =>
      (ts.isVariableDeclaration(item) || ts.isFunctionDeclaration(item)) && item.name && isName(item.name, imported),
  )[0]
  if (binding && ts.isFunctionDeclaration(binding)) return binding.body ?? node
  if (binding && ts.isVariableDeclaration(binding)) return binding.initializer ?? node
  return node
}
const effects = new Map()
for (const file of sourceFiles.values()) {
  assert.deepEqual(file.parseDiagnostics, [], file.fileName)
  for (const call of find(file, node => ts.isCallExpression(node) && isName(node.expression, 'defineEffects'))) {
    const definitions = initializer(call.arguments[0])
    if (file.fileName.endsWith('/named-parameters.effect.ts')) {
      const table = find(file, node => ts.isVariableDeclaration(node) && isName(node.name, 'definitions'))[0]
        .initializer.expression
      for (const entry of table.elements) {
        const id = entry.properties.find(item => ts.isPropertyAssignment(item) && isName(item.name, 'id')).initializer
          .text
        assert(!effects.has(id), `TS effect 重复 ${id}`)
        effects.set(id, { id, node: entry, template: definitions })
      }
      continue
    }
    assert(ts.isObjectLiteralExpression(definitions), call.getText())
    for (const definition of definitions.properties) {
      if (!ts.isPropertyAssignment(definition) || !definition.name) continue
      const id = ts.isComputedPropertyName(definition.name)
        ? undefined
        : definition.name.getText().replace(/^['"]|['"]$/g, '')
      if (id) {
        assert(!effects.has(id), `TS effect 重复 ${id}`)
        effects.set(id, { id, node: definition.initializer })
      }
    }
  }
  for (const call of find(
    file,
    node => ts.isCallExpression(node) && ['defineEffect', 'compileEffect'].some(name => isName(node.expression, name)),
  )) {
    const definition = call.arguments[0]
    if (!definition || !ts.isObjectLiteralExpression(definition)) continue
    const property = definition.properties.find(
      item => (ts.isPropertyAssignment(item) || ts.isShorthandPropertyAssignment(item)) && item.name.getText() === 'id',
    )
    const id =
      property &&
      (ts.isPropertyAssignment(property)
        ? initializer(property.initializer)
        : checker.getShorthandAssignmentValueSymbol(property)?.valueDeclaration?.initializer)
    if (!id || !ts.isStringLiteral(id)) continue
    assert(!effects.has(id.text), `TS effect 重复 ${id.text}`)
    effects.set(id.text, { id: id.text, node: definition })
  }
}

const skillDenialMounts = new Map([
  ['effect_mark_stun', new Set(unconditionalDenialMigrations.keys())],
  ...[...conditionalDenials].map(([id, { effect }]) => [effect, new Set([id])]),
])
function isSkillDenialCall(node) {
  if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression)) return false
  const { expression: context, name } = node.expression
  const [operation] = node.arguments
  return (
    name.text === 'apply' &&
    ts.isPropertyAccessExpression(context) &&
    context.name.text === 'skillUse' &&
    ts.isIdentifier(context.expression) &&
    context.expression.text === 'contexts' &&
    operation &&
    ts.isCallExpression(operation) &&
    ts.isPropertyAccessExpression(operation.expression) &&
    operation.expression.name.text === 'disableContext' &&
    ts.isIdentifier(operation.expression.expression) &&
    operation.expression.expression.text === 'ops'
  )
}

const sourceDir = `${pack}/src/`
const currentSkillDenials = new Map()
for (const entry of readdirSync(new URL(`../../${sourceDir}`, import.meta.url), { recursive: true })) {
  if (!entry.endsWith('.ts')) continue
  const path = `${sourceDir}${entry.replaceAll(sep, '/')}`
  const text = readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true)
  assert.deepEqual(file.parseDiagnostics, [], path)
  for (const call of find(file, isSkillDenialCall)) {
    let definition = call.parent
    while (
      definition &&
      !(
        ts.isPropertyAssignment(definition) &&
        ts.isObjectLiteralExpression(definition.parent) &&
        ts.isCallExpression(definition.parent.parent) &&
        isName(definition.parent.parent.expression, 'defineEffects')
      )
    )
      definition = definition.parent
    assert(
      definition && (ts.isIdentifier(definition.name) || ts.isStringLiteralLike(definition.name)),
      `${path}:${nodeLine(call)} 技能禁招调用缺少可识别的效果 ID`,
    )
    const id = definition.name.text
    currentSkillDenials.set(id, (currentSkillDenials.get(id) ?? 0) + 1)
  }
}
assert.deepEqual(
  currentSkillDenials,
  new Map([...skillDenialMounts.keys()].map(id => [id, 1])),
  '当前技能禁招效果 ID 或调用次数不一致',
)
for (const [effect, expected] of skillDenialMounts) {
  assert.deepEqual(
    new Set([...currentMarks.values()].filter(mark => mark.effect?.includes(effect)).map(mark => mark.id)),
    expected,
    effect,
  )
}

const nextRoundEffects = new Set([...effects.keys()].filter(id => /_(?:next_turn|on_last_turn)$/u.test(id)))
const nextRoundEffectMarks = new Set(
  timed.filter(mark => mark.effect?.some(id => nextRoundEffects.has(id))).map(mark => mark.id),
)
assert.deepEqual(
  nextRoundEffectMarks,
  new Set([...nextRoundMigrations.keys()].filter(id => id !== 'mark_guanghuizhiying' && id !== 'mark_anhunqu')),
)
assert.deepEqual(
  [...skills.values()]
    .filter(skill => skill.effect?.includes('effect_skill_add_mark_opponent_pofang_50'))
    .map(skill => skill.id),
  ['skill_pofangyiji'],
)
assert(!marks.get('mark_pofang').tags?.includes('status'))

const markLiteral = node => ts.isStringLiteralLike(node) && marks.has(node.text)
const snippets =
  /^(addMark|addStacks|addMarkStacks|addTemporaryEffect|refreshMarkDuration|setMarkDuration|setMarkMaxStack|consumeStacks?|destroyMark|removeMark|transferMarks|suppressMark|transformByMark|setStackDuration|setStackAmount)$/
const time =
  /^(duration|persistent|firstSkillThisTurn|lastSkillThisTurn|afterOpponentSkill|firstMove|whenMovingFirst|appledContexts|contextQueue|sourceMarkOnLastTurn|markDuration)$/
const removal =
  /(?:destroy|consume|remove|clear|transfer|suppress).*mark|mark.*(?:destroy|consume|remove|clear|transfer|suppress)/i
const literalMarks = new Map()
const durationOverrides = []
const durationSetters = []
const initiativeEffects = []
for (const file of sourceFiles.values()) {
  for (const literal of find(file, markLiteral)) {
    const links = literalMarks.get(literal.text) ?? []
    links.push(nodeLink(literal))
    literalMarks.set(literal.text, links)
  }
  for (const call of find(file, node => ts.isCallExpression(node))) {
    if (isName(call.expression, 'setMarkDuration')) durationSetters.push(call)
    if (!isName(call.expression, 'addMark')) continue
    const options = call.arguments[1]
    if (!options || !ts.isObjectLiteralExpression(options)) continue
    const duration = options.properties.find(property => property.name && isName(property.name, 'duration'))
    if (duration) durationOverrides.push({ call, duration })
  }
}
assert.equal(durationOverrides.length, 20)
assert.equal(durationSetters.length, 17)

for (const row of effects.values()) {
  const seen = new Set()
  const references = new Set()
  const operations = new Set()
  const predicates = new Set()
  const phases = new Set()
  const helpers = new Set()
  const visit = node => {
    if (seen.has(node)) return
    seen.add(node)
    if (markLiteral(node)) references.add(node.text)
    if (ts.isCallExpression(node)) {
      const name = ts.isPropertyAccessExpression(node.expression)
        ? node.expression.name.text
        : node.expression.getText()
      if (snippets.test(name) || removal.test(name)) operations.add(node)
    }
    if (ts.isPropertyAccessExpression(node) && isName(node.expression, 'EffectTrigger')) phases.add(node.name.text)
    if (ts.isIdentifier(node)) {
      if (time.test(node.text)) predicates.add(node)
      const target = initializer(node)
      if (target !== node) {
        visit(target)
        if (
          find(target, markLiteral).length ||
          find(target, item => ts.isIdentifier(item) && time.test(item.text)).length
        )
          helpers.add(target)
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(row.node)
  if (row.template) visit(row.template)
  if (
    [...predicates].some(node =>
      /^(firstSkillThisTurn|lastSkillThisTurn|afterOpponentSkill|firstMove|whenMovingFirst)$/.test(node.text),
    )
  ) {
    initiativeEffects.push(row.id)
  }
  Object.assign(row, {
    references: [...references],
    operations: [...operations],
    predicates: [...predicates],
    phases: [...phases],
    helpers: [...helpers],
  })
}

const sources = new Map()
for (const row of [...marks.values(), ...skills.values()]) {
  for (const id of row.effect ?? []) {
    assert(effects.has(id), `${row.id} 引用了未索引的 effect ${id}`)
    const entries = sources.get(id) ?? []
    entries.push(row)
    sources.set(id, entries)
  }
  for (const use of row.behaviors ?? []) assert(behaviors.has(use.definitionId), JSON.stringify(use))
}

const equipment = new Map()
const learners = new Map()
for (const row of species.values()) {
  for (const id of [...(row.ability ?? []), ...(row.emblem ?? [])]) {
    assert(marks.has(id), `${row.id} 引用了不存在的印记 ${id}`)
    const entries = equipment.get(id) ?? []
    entries.push(row)
    equipment.set(id, entries)
  }
  for (const { skill_id: id } of row.learnable_skills ?? []) {
    assert(skills.has(id), `${row.id} 引用了不存在的技能 ${id}`)
    const entries = learners.get(id) ?? []
    entries.push(row)
    learners.set(id, entries)
  }
}

const reverse = new Map()
for (const row of effects.values()) {
  for (const id of row.references) {
    const entries = reverse.get(id) ?? []
    entries.push(row.id)
    reverse.set(id, entries)
  }
}

const temporaryEffect = effects.get('effect_skill_random_xifa_effect')
const temporarySource = skills.get('skill_xifalingshi')
assert.deepEqual(sources.get(temporaryEffect.id), [temporarySource])
const admission = temporaryEffect.operations.find(node => isName(node.expression, 'addTemporaryEffect'))
assert.equal(
  short(admission.parent.getText()),
  'targets.sourceSkill.apply(ops.addTemporaryEffect(selectFrom(choices).shuffled().first()))',
)
const choices = find(admission, node => isName(node, 'choices'))[0]
const lookup = initializer(choices)
assert.equal(
  short(lookup.getText()),
  'randomTemporaryEffectDependencies.map(id => { const effect = effects.get(id) if (!(effect instanceof Effect) || effect.id !== id) throw new Error(`Missing or mismatched native effect dependency: ${id}`) return effect })',
)
const dependency = initializer(find(lookup, node => isName(node, 'randomTemporaryEffectDependencies'))[0])
const candidates = find(dependency, ts.isStringLiteral).map(node => node.text)
const temporaryEdges = [
  {
    id: 'effect_skill_add_mark_shanbi_if_first_below_eighth_hp',
    phase: 'OnHit',
    targets: ['ownerPet'],
    mark: 'mark_shanbi',
    stack: 1,
    condition: '命中且首个技能尝试，施加时生命严格低于 1/8',
    predicates: ['conditions.firstSkillThisTurn', 'pet.currentHp * 8 < pet.stat.maxHp'],
  },
  {
    id: 'effect_skill_add_mark_both_shanghaizengjia_50',
    phase: 'OnHit',
    targets: ['opponentActive', 'ownerPet'],
    mark: 'mark_shanghaizengjia',
    stack: 50,
    condition: '命中时给对手及自己各施加 50 层',
    predicates: ['conditions.selfUsesSkill'],
  },
  {
    id: 'effect_skill_add_mark_opponent_mingzhongxiajiang_15',
    phase: 'OnHit',
    targets: ['opponentActive'],
    mark: 'mark_mingzhongxiajiang',
    stack: 15,
    condition: '命中时给对手施加默认 15 层',
    predicates: ['conditions.selfUsesSkill', 'default: 15'],
  },
  {
    id: 'effect_skill_priority_plus_1',
    phase: 'BeforeSort',
    targets: [],
    condition:
      '可抽中并挂入技能，但当前 BeforeSort 已收集队列，本次分派不重播；通常到当回合结束时移除，未给这次排序加先制',
    predicates: ["contexts.skillUse.property('priority').apply(ops.add(1))"],
  },
]
assert.deepEqual(
  candidates,
  temporaryEdges.map(edge => edge.id),
  '抽样顺序或候选变化',
)
assert.deepEqual(temporaryEffect.phases, ['BeforeSort'])
assert(temporaryEffect.node.getText().includes('when: conditions.selfUsesSkill'))
for (const edge of temporaryEdges) {
  const row = effects.get(edge.id)
  assert.deepEqual(row.phases, [edge.phase], edge.id)
  assert.deepEqual(row.references, edge.mark ? [edge.mark] : [], edge.id)
  for (const predicate of edge.predicates) assert(row.node.getText().includes(predicate), `${edge.id}: ${predicate}`)
  assert.deepEqual(
    row.operations
      .filter(node => isName(node.expression, 'addMark'))
      .map(node => {
        assert.equal(find(node.arguments[0], markLiteral)[0]?.text, edge.mark)
        assert([`stack: ${edge.stack}`, 'stack: parameters.stack'].some(text => node.getText().includes(text)))
        return node.parent.expression.expression.name.text
      }),
    edge.targets,
    edge.id,
  )
}

const nativeFile = sourceFiles.get(`${pack}/src/effects/max-hp-excess.effect.ts`)
const nativeFormulas = new Map([
  ['power-from-max-hp-excess', ['威力加 E', 'sdk.ops.addPower(excess)']],
  ['damage-from-max-hp-excess', ['伤害固定量加 E', 'sdk.ops.modifyDamage({ percent: 0, delta: excess })']],
  [
    'mark-from-max-hp-excess',
    [
      '给持有人施加指定印记，层数 floor(E × scale)，期限走印记缺省',
      'sdk.ops.addMark(mark, { stack: excess.map(n => Math.floor(n * scale)) })',
    ],
  ],
])
const nativeShared = find(nativeFile, node => ts.isFunctionDeclaration(node) && isName(node.name, 'hpExcess'))[0]
assert(nativeShared.getText().includes("sdk.targets.ownerPet.first().attribute('maxHp')"))
assert(nativeShared.getText().includes('(maximum, threshold) => maximum - threshold'))
assert(nativeShared.getText().includes('sdk.conditions.selfUsesSkill, frame => (frame.read(excess) ?? 0) > 0'))
const nativeUses = [...marks.values(), ...skills.values()].flatMap(source =>
  (source.behaviors ?? []).map(use => {
    const definition = behaviors.get(use.definitionId)
    const kind = skills.has(source.id) ? 'skill' : 'petMark'
    assert.equal(definition.sourceKind, kind, source.id)
    const declarator = find(
      nativeFile,
      node =>
        ts.isCallExpression(node) &&
        isName(node.expression, 'defineNativeBehavior') &&
        node.arguments[0].getText().includes(`id: id('${definition.implementation.exportId}')`),
    )[0]
    assert(declarator, `${source.id}: 缺少原生行为导出`)
    const build = find(declarator, node => ts.isCallExpression(node) && isName(node.expression, 'defineEffect'))[0]
    const [phase] = find(
      build,
      node => ts.isPropertyAccessExpression(node) && isName(node.expression, 'EffectTrigger'),
    ).map(node => node.name.text)
    const [formula, operation] = nativeFormulas.get(definition.id)
    assert(build.getText().includes(operation), `${source.id}: 原生操作变化`)
    const params = Object.fromEntries(
      Object.entries(definition.parameters).map(([name, spec]) => [name, use.params?.[name] ?? spec.default]),
    )
    const affectedMarks = Object.entries(definition.parameters)
      .filter(([, spec]) => spec.reference === 'mark')
      .map(([name]) => params[name])
    for (const mark of affectedMarks) assert(marks.has(mark), `${source.id}: 找不到原生行为印记 ${mark}`)
    if (affectedMarks.length) assert(declarator.getText().includes('marks.get(params.mark as string)'), source.id)
    return {
      source,
      use,
      definition,
      build,
      phase,
      params,
      affectedMarks,
      formula,
      id: `ae:behavior:${JSON.stringify([kind, source.id, use.useId])}`,
    }
  }),
)
assert.equal(nativeUses.length, 4)

const timingText =
  /回合|先手|后手|下一次|下次|先出手|后出手|先行动|后行动|\bturns?\b|\brounds?\b|\bmoves? (?:first|last)\b/i
const timingLocalized = id =>
  [...(locales.get(id)?.values() ?? [])].some(text => timingText.test(text.description ?? ''))
const localeText = id =>
  [...(locales.get(id) ?? [])]
    .map(
      ([lang, text]) =>
        `${lang} ${display(text.name)} · ${text.description ? display(text.description) : '∅'} ${location(text.path, text.line)}`,
    )
    .join('<br>') || '∅'
const sourceLink = row => location(row.path, row.line)
const sourceLinks = rows =>
  unique(rows)
    .map(row => `${code(row.id)} ${sourceLink(row)}`)
    .join('、') || '—'
const effectLink = id => `[\`${id}\`](audit-effects.md#${id.toLowerCase()})`
const effectLinks = entries => unique(entries).map(effectLink).join('、') || '—'
const configText = mark => {
  const config = mark.config ?? {}
  return (
    Object.entries(config)
      .map(([key, value]) => `${key}=${JSON.stringify(value)}`)
      .join('；') || '∅'
  )
}
const baselineDuration = mark => {
  const persistent = mark.config?.persistent ?? true
  const duration = persistent ? -1 : (mark.config?.duration ?? -1)
  return { persistent, duration }
}

const dynamic = new Map()
function addDynamic(related, note) {
  for (const mark of related) {
    const entries = dynamic.get(mark.id) ?? []
    entries.push(note)
    dynamic.set(mark.id, entries)
  }
}
const statuses = [...marks.values()].filter(row => row.tags?.includes('status'))
addDynamic(
  statuses,
  `按 status 标签动态选择：${effectLinks([
    'effect_mark_curse_add_random_status',
    'effect_skill_transfer_status_marks_to_opponent',
    'effect_skill_clear_status',
    'effect_skill_clear_status_hit_or_miss',
    'effect_skill_clear_status_if_has_niliu',
  ])}`,
)
for (const edge of temporaryEdges) {
  if (edge.mark)
    addDynamic(
      [marks.get(edge.mark)],
      `${sourceLinks([temporarySource])} → ${effectLink(temporaryEffect.id)} → ${effectLink(edge.id)} · ${edge.condition}`,
    )
}
for (const row of nativeUses) {
  addDynamic(
    row.affectedMarks.map(id => marks.get(id)),
    `${sourceLinks([row.source])} → ${code(row.id)} · ${code(JSON.stringify(row.params))} · ${row.formula}`,
  )
}

const headers = {
  marks: `# 基础包印记迁移账本\n\n基线 \`${baseline}\`。每个印记一行。配置、期限、策略、挂载与 TS 反查记录基线，配置已展开 YAML 锚点。迁移列记录当前时钟与决定。逐条操作与施加参数见[基线效果索引](audit-effects.md)。当前实现、例外与实战边界见[批次迁移](batch-migration.md)。\n`,
  effects: `# 基础包效果与技能索引\n\n基线 \`${baseline}\`。每个静态旧式效果有定义位置；印记、时序相关效果另列主体及可解析的直接表达式。标记字面量可能属于查询、施加或移除。共享函数与动态来源见[审计结论](audit.md)。技能索引覆盖全部技能定义，并保留涉及印记或时序的技能原文。\n`,
}

const markDocument = [
  headers.marks,
  `普通施加先尝试移除同组实例，再查找可叠加实例。${sourceLinks(pentiMarks)} 的配置虽为 \`refresh\`，同 ID 重施也会先移除可销毁的旧喷嚏，再创建新实例。带参数契约且参数相同的匹配实例可避开互斥；参数冲突会提前拒绝施加。${location('packages/battle/src/engine/phase/AddMarkPhase.ts', 41)} · ${location('packages/battle/src/engine/phase/AddMarkPhase.ts', 99)}`,
  '',
  `转移时，目标上有匹配实例则进入叠加。目标上没有匹配实例时，移动原实例，保留 ID、层数和剩余期限，重绑能力等级并重建经许可的持有者贡献。\`OnMarkCreated\` 和 \`OnAnyMarkAdded\` 不再分派。${location('packages/battle/src/engine/phase/MarkTransferPhase.ts', 44)} · ${location('packages/battle/src/engine/phase/MarkTransferPhase.ts', 89)}`,
  '',
]
for (const path of manifest.data.marks) {
  const group = [...marks.values()].filter(row => row.path === `${pack}/data/${path}`)
  markDocument.push(
    `## ${path}（${group.length}）`,
    '',
    '| ID / 定义 | 本地化原文 | 配置 | 基线时钟及叠加 | 挂载效果 | TS 反查 / 物种入口 | 迁移 / 理由 |',
    '| --- | --- | --- | --- | --- | --- | --- |',
  )
  for (const row of group) {
    const { persistent, duration } = baselineDuration(row)
    const phase = persistent ? '不自然扣减' : `在场回合末 ${duration}`
    const expressions = reverse.get(row.id) ?? []
    const literalLinks = unique(literalMarks.get(row.id) ?? [])
    const { status, reason } = clockDecision(row)
    const strategy = row.config?.stackStrategy ?? 'extend'
    const stacking = pentiMarks.includes(row) ? `同组含同 ID 先移除；配置 ${strategy}` : strategy
    markDocument.push(
      `| ${code(row.id)} ${sourceLink(row)} | ${localeText(row.id)} | ${display(configText(row))} | ${phase} / ${stacking} | ${effectLinks(row.effect ?? [])} | ${effectLinks(expressions)}${equipment.has(row.id) ? `<br>配装 ${sourceLinks(equipment.get(row.id))}` : ''}${dynamic.has(row.id) ? `<br>${dynamic.get(row.id).join('<br>')}` : ''}${literalLinks.length ? `<br>${literalLinks.join('、')}` : ''} | ${status} · ${reason} |`,
    )
  }
  markDocument.push('')
}

const effectDocument = [
  headers.effects,
  '## 动态效果依赖',
  '',
  `${sourceLinks([temporarySource])} · ${localeText(temporarySource.id)}`,
  '',
  `${effectLink(temporaryEffect.id)} 在 BeforeSort 以优先级 100 给本次技能尝试抽取一个候选。候选随当前阶段注册，入队与执行分开。${nodeLink(dependency)} · ${nodeLink(admission)} · ${location('packages/battle/src/engine/phase/effectExecution.ts', 43)} · ${location('packages/battle/src/engine/content/authoring/runtime.ts', 986)} · ${location('packages/battle/src/engine/phase/base.ts', 285)}`,
  '',
  '| 父效果 → 候选 | 候选阶段 | 印记 / 目标 | 条件与覆盖 |',
  '| --- | --- | --- | --- |',
  ...temporaryEdges.map(
    edge =>
      `| ${effectLink(temporaryEffect.id)} → ${effectLink(edge.id)} | ${code(edge.phase)} | ${ids(edge.mark ? [edge.mark] : [])} / ${ids(edge.targets)} | ${edge.condition} |`,
  ),
  '',
  '## 已实例化原生行为',
  '',
  `共用条件为持有人使用技能且 E = 自身最大体力 − baseline > 0。参数取基线使用点或定义缺省，另见战斗环境的参数配置。${nodeLink(nativeShared)}`,
  '',
  '| 挂载来源 / 原文 | 用例与原生定义 | 生效参数 | 触发 | 影响印记及实际计算 |',
  '| --- | --- | --- | --- | --- |',
  ...nativeUses.map(
    row =>
      `| ${sourceLinks([row.source])} <br>${localeText(row.source.id)} | ${code(row.id)} <br>${code(row.definition.id)} ${sourceLink(row.definition)} · ${nodeLink(row.build)} | ${code(JSON.stringify(row.params))} | ${code(row.phase)} | ${ids(row.affectedMarks)} · ${row.formula} |`,
  ),
  '',
  '## 期限覆盖与先后手条件',
  '',
  '### 施加期限选项',
  '',
  ...durationOverrides.map(
    ({ call, duration }) =>
      `- ${code(short(call.arguments[0].getText()))} · ${code(short(duration.getText()))} ${nodeLink(call)}`,
  ),
  '',
  '### 施加期限写入',
  '',
  ...durationSetters.map(call => `- ${code(short(call.getText()))} ${nodeLink(call)}`),
  '',
  '### 引用先后手条件的效果',
  '',
  ...initiativeEffects.map(id => `- ${effectLink(id)} ${nodeLink(effects.get(id).node)}`),
  '',
  '## TS 效果',
  '',
]
for (const [id, row] of [...effects].sort(([left], [right]) => left.localeCompare(right))) {
  const sourceRows = sources.get(id) ?? []
  const relevant =
    row.references.length ||
    row.operations.length ||
    row.predicates.length ||
    sourceRows.some(entry => marks.has(entry.id))
  effectDocument.push(
    `### ${id}`,
    '',
    `${nodeLink(row.node)} · 阶段 ${ids(row.phases)} · 挂载 ${sourceLinks(sourceRows)}`,
    '',
  )
  if (relevant) {
    const evidence = unique(
      [...row.operations, ...row.predicates, ...row.helpers].map(
        node => `${code(short(node.getText()))} ${nodeLink(node)}`,
      ),
    )
    effectDocument.push(`印记字面量 ${ids(row.references)}。`, '', `定义 ${code(short(row.node.getText()))}`, '')
    if (row.template) effectDocument.push(`工厂 ${nodeLink(row.template)}`, '')
    if (evidence.length) effectDocument.push('参数、条件或共享表达式', '', ...evidence.map(item => `- ${item}`), '')
  }
}
effectDocument.push(
  '## 本地化技能与来源',
  '',
  '| 技能 / 定义 | 效果 / 行为 | 涉及时序或印记的技能原文 | 学习物种 ID |',
  '| --- | --- | --- | --- |',
)
for (const row of skills.values()) {
  const effectIds = row.effect ?? []
  const related =
    timingLocalized(row.id) ||
    row.behaviors?.length ||
    effectIds.some(id => {
      const effect = effects.get(id)
      return effect.references.length || effect.operations.length || effect.predicates.length
    })
  effectDocument.push(
    `| ${code(row.id)} ${sourceLink(row)} | ${effectLinks(effectIds)}${row.behaviors?.length ? `<br>${code(JSON.stringify(row.behaviors))}` : ''} | ${related ? localeText(row.id) : '—'} | ${ids((learners.get(row.id) ?? []).map(entry => entry.id))} |`,
  )
}

const unresolvedDocument = [
  `# 基础包印记待审项\n\n基线 \`${baseline}\`。下列 ${unresolvedClocks.size} 个待审印记沿用缺省全局回合时钟。显式配置的 ${roundClocks.size + nextRoundMigrations.size + actionMigrations.size} 个计时印记见[迁移账本](audit-marks.md)。`,
  '',
  '| 印记 / 定义 | 当前回合数 | 继续保留的理由 | 事件证据 |',
  '| --- | --- | --- | --- |',
]
for (const row of timed.filter(row => unresolvedClocks.has(row.id))) {
  const related = row.effect?.length ? row.effect : (reverse.get(row.id) ?? [])
  const evidence = related.map(id => `${effectLink(id)} ${ids(effects.get(id).phases)}`).join('、') || '仅印记源定义'
  unresolvedDocument.push(
    `| ${code(row.id)} ${sourceLink(row)} | ${baselineDuration(row).duration} | ${clockDecision(row).reason} | ${evidence} |`,
  )
}

effectDocument.push(
  '',
  '## 来源物种入口',
  '',
  '| 物种 / 定义 | 特性 | 纹章 | 学习技能 ID |',
  '| --- | --- | --- | --- |',
)
for (const row of species.values()) {
  effectDocument.push(
    `| ${code(row.id)} ${sourceLink(row)} | ${ids(row.ability ?? [])} | ${ids(row.emblem ?? [])} | ${ids((row.learnable_skills ?? []).map(entry => entry.skill_id))} |`,
  )
}

const outputs = new Map([
  ['audit-marks.md', markDocument],
  ['audit-effects.md', effectDocument],
  ['audit-unresolved.md', unresolvedDocument],
])
for (const [name, lines] of outputs) {
  const path = new URL(name, import.meta.url)
  const document = await formatAuditSource(`${lines.join('\n').trimEnd()}\n`, path)
  if (process.argv.includes('--check'))
    assert.equal(readFileSync(path, 'utf8') === document, true, `${name} 与基线解析结果不一致`)
  else writeFileSync(path, document)
}

console.log(`基线 ${baseline}`)
console.log(
  `印记 ${marks.size}；技能 ${skills.size}；物种 ${species.size}；原生行为声明 ${behaviors.size}；TS ${sourceFiles.size} 文件、静态效果 ${effects.size} 个`,
)
console.log(
  `计时 ${timed.length}；显式配置 ${roundClocks.size + nextRoundMigrations.size + actionMigrations.size}（petAction ${actionMigrations.size}，nextRound ${nextRoundMigrations.size}）；缺省全局 ${unresolvedClocks.size}；永久或缺省永久 ${marks.size - timed.length}`,
)
console.log(
  `技能检查禁招 ${skillDenialMounts.size} 个效果，挂载 ${unconditionalDenialMigrations.size + conditionalDenials.size} 个印记`,
)
console.log(
  `印记挂载 ${[...marks.values()].flatMap(row => row.effect ?? []).length}；技能挂载 ${[...skills.values()].flatMap(row => row.effect ?? []).length}；至少一处显式挂载的效果 ${sources.size}；TS 字面引用覆盖印记 ${literalMarks.size}；可回溯到效果表达式的印记 ${reverse.size}`,
)
console.log(
  `施加期限选项 ${durationOverrides.length}；施加期限写入 ${durationSetters.length}；引用先后手条件的效果 ${initiativeEffects.length}`,
)
console.log(
  `动态临时效果依赖 ${temporaryEdges.length}；原生行为实例 ${nativeUses.length}；原生印记施加边 ${nativeUses.flatMap(row => row.affectedMarks).length}`,
)
for (const [path, count] of localeCounts) console.log(`${path} ${count}`)

if (process.argv.includes('--dist')) {
  const { data } = JSON.parse(readFileSync(new URL(`../../${pack}/dist/content.json`, import.meta.url), 'utf8'))
  const { createOfficialContent } = await import(`../../${pack}/dist/effects.js`)
  assert.deepEqual(byId(data.marks), currentMarks, '已构建印记与工作区 YAML 不一致')
  const catalog = createOfficialContent(data, 'mark-clock-audit')
  assert.equal(catalog.marks.length, marks.size)
  assert.equal(catalog.skills.length, skills.size)
  assert.equal(catalog.species.length, species.size)
  const compiled = byId(catalog.effects)
  const runtimeBehaviorUses = [...compiled.keys()].filter(id => id.startsWith('ae:behavior:'))
  assert.deepEqual(new Set(runtimeBehaviorUses), new Set(nativeUses.map(row => row.id)))
  assert.deepEqual(
    new Set([...compiled.keys()].filter(id => !runtimeBehaviorUses.includes(id))),
    new Set(effects.keys()),
  )
  for (const mark of catalog.marks) {
    const current = currentMarks.get(mark.id)
    const { persistent, duration } = baselineDuration(current)
    assert.equal(mark.config.persistent, persistent, mark.id)
    assert.equal(mark.createInstance().duration, duration, mark.id)
    assert.deepEqual(mark.config.durationClock, current.config?.durationClock, mark.id)
    assert.deepEqual(
      mark.effects.map(effect => effect.id),
      current.effect ?? [],
      mark.id,
    )
  }
  for (const skill of catalog.skills) {
    assert.deepEqual(
      skill.effects.map(effect => effect.id),
      [
        ...(skills.get(skill.id).effect ?? []),
        ...nativeUses.filter(row => row.source.id === skill.id).map(row => row.id),
      ],
      skill.id,
    )
  }
  await verifyRuntimeEdges(catalog, temporarySource.id, temporaryEffect.id, temporaryEdges, nativeUses)
  await verifyNextRoundMigration(catalog)
  const standalone = await import(`../../${pack}/dist/environment-runtime.mjs`)
  await verifySharedSourceWindow(standalone.createOfficialContent(data, 'mark-clock-standalone-audit'))
  console.log(
    `构建目录交叉验证通过：${catalog.marks.length} 印记、${catalog.skills.length} 技能、${catalog.species.length} 物种、${compiled.size} 效果（含 ${runtimeBehaviorUses.length} 原生行为用例）`,
  )
}
