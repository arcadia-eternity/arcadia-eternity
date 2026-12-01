import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { posix } from 'node:path'
import ts from 'typescript'
import { LineCounter, parseDocument } from 'yaml'
import { formatAuditSource } from './audit-format.mjs'

const root = new URL('../../', import.meta.url)
const pack = 'packs/base/'
const read = path => readFileSync(new URL(path, root), 'utf8')
const list = path =>
  readdirSync(new URL(path, root), { recursive: true })
    .sort()
    .map(name => `${path}${name}`)
const unique = items => [...new Set(items)]
const short = text => text.replace(/\s+/g, ' ').trim()
const basename = path => posix.basename(path)
const manifest = JSON.parse(read(`${pack}pack.json`))
const link = (path, line, label = `${path.replace(pack, '')}:${line}`) => `[${label}](../../${path}#L${line})`

function yaml(path) {
  const counter = new LineCounter()
  const doc = parseDocument(read(path), { lineCounter: counter, merge: true })
  assert.deepEqual(doc.errors, [], path)
  return {
    rows: doc.toJS({ maxAliasCount: -1 }),
    line: index => {
      const item = doc.contents.items[index]
      return counter.linePos((item.range ?? item.key.range)[0]).line
    },
  }
}

function records(group) {
  const entries = manifest.data[group].flatMap(name => {
    const path = `${pack}data/${name}`
    const { rows, line } = yaml(path)
    return rows.map((row, index) => [row.id, { ...row, path, line: line(index) }])
  })
  const result = new Map(entries)
  assert.equal(result.size, entries.length, group)
  return result
}

const marks = records('marks')
const skills = records('skills')
const species = records('species')
const behaviors = records('behaviors')
const names = new Map()
for (const path of list(`${pack}locales/zh-CN/`).filter(path => /\/(mark[^/]*|skill|species)\.yaml$/.test(path))) {
  for (const [id, row] of Object.entries(yaml(path).rows)) names.set(id, row)
}

const paths = list(`${pack}src/effects/`).filter(path => path.endsWith('.ts'))
const files = new Map(paths.map(path => [path, ts.createSourceFile(path, read(path), ts.ScriptTarget.Latest, true)]))
const options = { noResolve: true }
const host = ts.createCompilerHost(options)
host.getSourceFile = path => files.get(path)
const checker = ts.createProgram(paths, options, host).getTypeChecker()
const empty = new Map()
const ref = (node, bindings = empty) => ({ node, bindings })
const sub = (parent, node) => ref(node, parent.bindings)
const line = node => node.getSourceFile().getLineAndCharacterOfPosition(node.getStart()).line + 1
const at = node => link(node.getSourceFile().fileName, line(node))
const callName = node =>
  ts.isCallExpression(node) &&
  (ts.isPropertyAccessExpression(node.expression) ? node.expression.name.text : node.expression.getText())
const property = (node, name) => node?.properties?.find(item => item.name?.getText() === name)?.initializer
const unwrapped = node => {
  while (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isNonNullExpression(node)
  )
    node = node.expression
  return node
}

function find(node, predicate) {
  const result = []
  function visit(item) {
    if (predicate(item)) result.push(item)
    ts.forEachChild(item, visit)
  }
  visit(node)
  return result
}

function binding(expression) {
  const symbol = checker.getSymbolAtLocation(expression)
  const decl = symbol?.valueDeclaration ?? symbol?.declarations?.[0]
  if (!decl || !ts.isImportSpecifier(decl)) return decl
  const module = decl.parent.parent.parent.moduleSpecifier.text
  if (!module.startsWith('.')) return undefined
  const path = posix.join(posix.dirname(expression.getSourceFile().fileName), `${module.replace(/\.js$/, '')}.ts`)
  const file = files.get(path)
  assert(file, `缺少相对导入 ${path}`)
  const name = (decl.propertyName ?? decl.name).text
  return find(
    file,
    item => (ts.isVariableDeclaration(item) || ts.isFunctionDeclaration(item)) && item.name?.getText() === name,
  )[0]
}

function expand(value, seen = new Set()) {
  const node = unwrapped(value.node)
  const same = sub(value, node)
  if (!ts.isIdentifier(node)) return same
  const decl = binding(node)
  if (!decl || seen.has(decl)) return same
  seen.add(decl)
  if (value.bindings.has(decl)) return expand(value.bindings.get(decl), seen)
  if (ts.isVariableDeclaration(decl) && decl.initializer) return expand(sub(value, decl.initializer), seen)
  if (ts.isFunctionDeclaration(decl) && decl.body) return sub(value, decl)
  return same
}

function invoke(value) {
  const node = value.node
  if (!ts.isCallExpression(node) || !ts.isIdentifier(node.expression)) return undefined
  const { node: fn, bindings } = expand(sub(value, node.expression))
  if (!(ts.isArrowFunction(fn) || ts.isFunctionDeclaration(fn)) || !fn.body) return undefined
  const args = new Map(bindings)
  for (const [index, param] of fn.parameters.entries()) {
    if (param.dotDotDotToken) {
      args.set(
        param,
        node.arguments.slice(index).map(arg => sub(value, arg)),
      )
      break
    }
    if (node.arguments[index]) args.set(param, sub(value, node.arguments[index]))
  }
  return ref(fn.body, args)
}

function walk(value, collect, ancestors = []) {
  const node = unwrapped(value.node)
  if (ancestors.includes(node)) return
  const current = sub(value, node)
  const below = [...ancestors, node]
  const children = collect(current)
  if (children === false) return
  if (Array.isArray(children)) {
    for (const child of children) walk(sub(value, child), collect, below)
    return
  }
  if (ts.isIdentifier(node)) {
    const decl = binding(node)
    const args = value.bindings.get(decl)
    if (Array.isArray(args)) {
      for (const arg of args) walk(arg, collect, below)
      return
    }
    const resolved = expand(current)
    if (resolved.node !== node) walk(resolved, collect, below)
    return
  }
  const body = invoke(current)
  if (body) walk(body, collect, below)
  ts.forEachChild(node, child => {
    if (body && child === node.expression) return
    if (ts.isPropertyAccessExpression(node) && child === node.name) return
    if (ts.isPropertyAssignment(node) && child === node.name) return
    walk(sub(value, child), collect, below)
  })
}

function literals(value, predicate) {
  const result = []
  walk(value, current => {
    const { node } = current
    if (ts.isStringLiteralLike(node) && predicate(node.text)) result.push(node.text)
    if (callName(node) === 'get' || callName(node) === 'requireMark') {
      return [node.arguments[callName(node) === 'get' ? 0 : 1]]
    }
    if (ts.isTemplateExpression(node) && node.head.text === 'stat_stage_') {
      const suffix = node.templateSpans.at(-1).literal.text
      result.push(
        ...[...marks.keys()].filter(id => id.startsWith('stat_stage_') && id.endsWith(suffix) && predicate(id)),
      )
    }
    if (ts.isIdentifier(node)) {
      const param = binding(node)
      const map = param && ts.isParameter(param) && param.parent.parent
      if (
        !current.bindings.has(param) &&
        map &&
        callName(map) === 'map' &&
        ts.isPropertyAccessExpression(map.expression)
      ) {
        const collection = map.expression.expression
        if (collection.getText() === 'lostSenseMarks') return [collection]
      }
    }
  })
  return unique(result)
}

const markIds = value => literals(value, id => /^(mark_|stat_stage_)/.test(id) && !tagNames.has(id))
const tagNames = new Set([...marks.values()].flatMap(mark => mark.tags ?? []).filter(tag => !marks.has(tag)))
const effects = new Map()
function register(id, node, template) {
  assert(!effects.has(id), `effect 重复 ${id}`)
  effects.set(id, {
    id,
    node,
    template,
    sources: [],
    edges: [],
    phases: new Set(),
    details: new Set(),
    parameterTags: new Set(),
    modifiers: [],
  })
}

const native = new Map()
for (const file of files.values()) {
  assert.deepEqual(file.parseDiagnostics, [], file.fileName)
  for (const node of find(file, ts.isCallExpression)) {
    switch (callName(node)) {
      case 'defineEffects': {
        const definitions = expand(ref(node.arguments[0])).node
        if (basename(file.fileName) === 'named-parameters.effect.ts') {
          const table = find(file, item => ts.isVariableDeclaration(item) && item.name.getText() === 'definitions')[0]
          for (const entry of unwrapped(table.initializer).elements) {
            const id = property(entry, 'id').text
            register(id, entry, definitions)
            effects.get(id).modifierReference = property(entry, 'reference').text
          }
          break
        }
        assert(ts.isObjectLiteralExpression(definitions), node.getText())
        for (const item of definitions.properties) {
          assert(ts.isPropertyAssignment(item), item.getText())
          if (ts.isComputedPropertyName(item.name)) {
            const target = expand(ref(item.initializer)).node
            assert.equal(callName(target), 'defineEffect', item.getText())
            assert(ts.isStringLiteral(property(target.arguments[0], 'id')), item.getText())
            continue // Registered at its actual definition below.
          }
          register(item.name.text, item.initializer)
        }
        break
      }
      case 'defineEffect':
      case 'compileEffect': {
        const definition = node.arguments[0]
        assert(ts.isObjectLiteralExpression(definition), node.getText())
        const id = property(definition, 'id')
        const shorthand = definition.properties.find(
          item => ts.isShorthandPropertyAssignment(item) && item.name.text === 'id',
        )
        const resolved = id
          ? expand(ref(id)).node
          : shorthand && checker.getShorthandAssignmentValueSymbol(shorthand)?.valueDeclaration?.initializer
        if (resolved && ts.isStringLiteral(resolved)) register(resolved.text, definition)
        else assert.equal(basename(file.fileName), 'max-hp-excess.effect.ts', node.getText())
        break
      }
      case 'defineNativeBehavior': {
        const entry = node.arguments[0]
        const id = property(entry, 'id').arguments[0].text
        assert(!native.has(id), id)
        const [plan] = find(entry, item => callName(item) === 'defineEffect')
        assert(plan, id)
        native.set(id, plan.arguments[0])
        break
      }
    }
  }
}

const literalEffects = effects.size
for (const source of [...marks.values(), ...skills.values()]) {
  for (const id of source.effect ?? []) {
    assert(effects.has(id), `${source.id}: ${id}`)
    effects.get(id).sources.push(source)
  }
  for (const use of source.behaviors ?? []) {
    const definition = behaviors.get(use.definitionId)
    const plan = native.get(definition?.implementation?.exportId)
    assert(plan, `${source.id}: ${use.definitionId}`)
    const id = `${definition.id}/${source.id}/${use.useId}`
    register(id, plan)
    const effect = effects.get(id)
    effect.sources.push(source)
    effect.params = Object.entries(definition.parameters ?? {}).map(([key, spec]) => [
      key,
      use.params?.[key] ?? spec.default,
      spec.reference,
    ])
    effect.details.add(effect.params.map(([key, value]) => `${key}=${JSON.stringify(value)}`).join('，'))
  }
}

const equipment = new Map()
const learners = new Map()
function append(table, id, item) {
  if (!table.has(id)) table.set(id, [])
  table.get(id).push(item)
}
for (const row of species.values()) {
  for (const id of [...(row.ability ?? []), ...(row.emblem ?? [])]) {
    assert(marks.has(id), `${row.id}: ${id}`)
    append(equipment, id, row)
  }
  for (const { skill_id: id } of row.learnable_skills ?? []) {
    assert(skills.has(id), `${row.id}: ${id}`)
    append(learners, id, row)
  }
}

const area = new Map([
  ['ownerMarks', '自身'],
  ['opponentMarks', '技能实际目标／对方活动位'],
  ['sourceMark', '挂载印记'],
  ['battle', '场地'],
  ['ownerPet', '自身'],
  ['opponentActive', '对方活动位'],
  ['selfActive', '己方活动位'],
  ['damageOriginPet', '伤害来源'],
  ['switchInPet', '换入者'],
  ['switchOutPet', '换出者'],
  ['selfPlayer', '己方队伍'],
  ['opponentPlayer', '对方队伍'],
  ['addMark', '施加事件目标'],
  ['consumeStack', '消耗事件目标'],
  ['mark', '事件印记'],
  ['stack', '叠层事件目标'],
])
const stageMarks = [...marks.keys()].filter(id => id.startsWith('stat_stage_'))
const tagIds = [...new Set([...marks.values()].flatMap(mark => mark.tags ?? []))]
const selectors = new Set(['ownerMarks', 'opponentMarks', 'sourceMark'])
const consumers = new Map([
  ['consumeStacks', '扣层'],
  ['payDamageStacks', '以层抵伤'],
  ['removeMark', '移除'],
  ['addStacks', '加层'],
  ['refreshMarkDuration', '刷新期限'],
  ['setMarkDuration', '改期限'],
  ['setMarkMaxStack', '改层上限'],
  ['setMarkTransferOnSwitch', '改换场转移'],
  ['setStatLevelMarkLevel', '改能力等级'],
  ['transferMarks', '转移'],
  ['clearStatStages', '清能力等级'],
  ['transferStatStages', '转移能力等级'],
  ['reverseStatStages', '反转能力等级'],
  ['setIgnoreStageStrategy', '忽略能力等级'],
  ['changeStatStage', '施加能力等级'],
  ['transformByMark', '变身'],
])
const reads = new Set(['condition', 'select', 'flatMap', 'first', 'all', 'attribute', 'where'])
const eventSides = new Set(['施加事件目标', '消耗事件目标', '事件印记', '叠层事件目标'])
const stackEventFields = new Set(['stacksBefore', 'stacksAfter'])
const mountedStackEvent = '叠层事件目标（关联挂载，事件 ID 动态）'
const classifiedOps = new Set()

function query(value) {
  const ids = markIds(value)
  const tags = new Set()
  const sides = new Set()
  const fields = new Set()
  let marked = false
  let readsTags = false
  walk(value, ({ node }) => {
    if (callName(node) === 'requireMark' || callName(node) === 'get') return false
    if (!ts.isPropertyAccessExpression(node)) return
    const name = node.name.text
    const expression = node.expression.getText()
    const context = /^(?:sdk\.)?contexts$/.test(expression)
    if (
      selectors.has(name) ||
      ['marks', 'baseMark', 'existingMark'].includes(name) ||
      (name === 'mark' && expression !== 'params') ||
      (context && ['addMark', 'consumeStack', 'stack'].includes(name))
    )
      marked ||= expression !== 'context' && expression !== 'source'
    if (
      (!context && name === 'stack') ||
      ['duration', 'isActive', 'baseMark', 'baseId'].includes(name) ||
      stackEventFields.has(name)
    )
      fields.add(name)
    if (
      (area.has(name) && /^(?:sdk\.)?(?:targets|contexts)$/.test(expression)) ||
      ['switchInPet', 'switchOutPet'].includes(name)
    )
      sides.add(area.get(name))
    if (name === 'actualTarget') sides.add('技能实际目标')
    if (name === 'existingMark') sides.add('叠层事件目标')
    if (name === 'tags' && !/\bskill\b/.test(expression)) {
      readsTags = true
      let scope = node.parent
      while (ts.isElementAccessExpression(scope) || ts.isPropertyAccessExpression(scope)) scope = scope.parent
      if (ts.isCallExpression(scope) || ts.isBinaryExpression(scope)) {
        for (const token of find(scope, ts.isStringLiteral)) if (tagIds.includes(token.text)) tags.add(token.text)
      }
    }
    if (name === 'attribute' && ts.isCallExpression(node.parent)) {
      const [argument] = node.parent.arguments
      if (argument && ts.isStringLiteral(argument)) fields.add(argument.text)
    }
  })
  if (readsTags && !tags.size) for (const tag of literals(value, token => tagIds.includes(token))) tags.add(tag)
  if (marked && !sides.size && fields.has('baseMark')) sides.add('施加事件目标')
  return { ids, tags: [...tags], sides: [...sides], fields, marked }
}

function edge(effect, meta, kind, node, detail = node.getText()) {
  const sides = meta.sides.length ? meta.sides : ['见事件/选择器']
  const ids =
    meta.ids.length || meta.tags.length
      ? [...meta.ids, ...meta.tags.map(tag => `标签 ${tag}`)]
      : sides.includes('挂载印记')
        ? effect.sources.filter(source => marks.has(source.id)).map(source => source.id)
        : []
  for (const id of ids.length ? ids : ['运行时筛选']) {
    const entry = { id, kind, sides: sides.join('、'), node, detail: short(detail) }
    const previous = effect.edges.find(
      row =>
        row.id === id &&
        row.kind === kind &&
        row.sides === entry.sides &&
        row.node === node &&
        row.detail === entry.detail,
    )
    if (!previous) effect.edges.push(entry)
  }
}

function receiver(value) {
  const node = value.node
  return ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)
    ? sub(value, node.expression.expression)
    : undefined
}

function numericMarkMap(node) {
  if (callName(node) !== 'map') return false
  const [mapper] = node.arguments
  if (!mapper || !ts.isArrowFunction(mapper)) return false
  const result = unwrapped(mapper.body)
  return (
    ts.isPropertyAccessExpression(result) &&
    ['stack', 'duration'].includes(result.name.text) &&
    result.expression.getText() === mapper.parameters[0]?.name.getText()
  )
}

function classify(effect, value) {
  const node = value.node
  if (ts.isPropertyAccessExpression(node) && /^(?:sdk\.)?EffectTrigger$/.test(node.expression.getText()))
    effect.phases.add(node.name.text)
  if (
    ts.isPropertyAccessExpression(node) &&
    node.name.text === 'markInCountingRound' &&
    node.expression.getText() === 'conditions'
  ) {
    edge(effect, { ids: [], tags: [], sides: ['挂载印记'] }, '检查回合资格', node)
  }
  if (ts.isPropertyAssignment(node) && node.name.getText() === 'consumesStacks') {
    edge(effect, { ids: [], tags: [], sides: ['挂载印记'] }, '自动扣层', node)
    classifiedOps.add(node)
  }
  if (!ts.isCallExpression(node)) return
  const name = callName(node)
  const from = receiver(value)
  if (['numberParam', 'booleanParam', 'stringParam', 'defineParameter'].includes(name)) {
    const tags = property(node.arguments[0], 'tags')
    if (tags) for (const tag of literals(sub(value, tags), () => true)) effect.parameterTags.add(tag)
  }
  if (['addTaggedParameterModifier', 'bindTaggedParameter'].includes(name)) {
    const tag = name === 'bindTaggedParameter' ? property(unwrapped(node.arguments[0]), 'tag') : node.arguments[0]
    assert(tag, node.getText())
    const tags = literals(sub(value, tag), () => true)
    if (!effect.modifiers.some(modifier => modifier.node === node)) effect.modifiers.push({ tags, node })
  }
  if (name === 'statStageChange') {
    const [stat, direction] = node.arguments
    const ids = stageMarks.filter(
      id =>
        (!stat || !ts.isStringLiteral(stat) || id.startsWith(`stat_stage_${stat.text}_`)) &&
        (!direction || !ts.isStringLiteral(direction) || id.endsWith(`_${direction.text}`)),
    )
    edge(effect, { ids, tags: [], sides: ['施加事件目标'] }, '匹配事件', node)
    classifiedOps.add(node)
  }
  if (name === 'apply' && from) {
    for (const arg of node.arguments) {
      const op = expand(sub(value, arg))
      const operation = callName(op.node)
      if (operation === 'addMark') {
        const mark = op.node.arguments[0]
        const ids = unique([
          ...markIds(sub(op, mark)),
          ...(effect.params ?? []).filter(([, , type]) => type === 'mark').map(([, id]) => id),
        ])
        const tags = ids.length ? [] : query(sub(op, mark)).tags
        edge(
          effect,
          { ...query(from), ids, tags },
          '施加',
          node,
          `${short(from.node.getText())} → ${short(op.node.getText())}`,
        )
        classifiedOps.add(op.node)
      }
      if (
        !consumers.has(operation) &&
        !(operation === 'disableContext' && query(from).sides.some(side => eventSides.has(side)))
      )
        continue
      let meta = query(from)
      if (operation === 'transferMarks') {
        const input = query(sub(op, op.node.arguments[0]))
        meta = { ...input, sides: [`${input.sides.join('、')} → ${meta.sides.join('、')}`] }
        if (input.sides.includes('挂载印记'))
          meta.ids = effect.sources.filter(source => marks.has(source.id)).map(source => source.id)
      }
      if (
        operation.endsWith('StatStages') ||
        operation === 'changeStatStage' ||
        operation === 'setIgnoreStageStrategy'
      ) {
        const [stat, amount] = op.node.arguments
        const stats = stat
          ? literals(
              sub(op, operation === 'changeStatStage' ? stat : (property(unwrapped(stat), 'stats') ?? stat)),
              id => stageMarks.some(mark => mark.startsWith(`stat_stage_${id}_`)),
            )
          : []
        const strategy = short(op.node.getText())
        const suffix =
          (amount && /^-\d/.test(amount.getText())) || strategy.includes("'negative'")
            ? '_down'
            : (operation === 'changeStatStage' && amount && /^\d/.test(amount.getText())) ||
                strategy.includes("'positive'")
              ? '_up'
              : ''
        meta.ids =
          stats.length || operation !== 'changeStatStage'
            ? stageMarks.filter(
                id =>
                  (!stats.length || stats.some(name => id.startsWith(`stat_stage_${name}_`))) && id.endsWith(suffix),
              )
            : []
        if (operation === 'transferStatStages') meta.sides = [`原持有人 → ${meta.sides.join('、')}`]
        if (operation === 'setIgnoreStageStrategy') meta.sides = ['伤害计算双方等级，见策略']
      }
      edge(
        effect,
        meta,
        consumers.get(operation) ?? '拦截事件',
        node,
        `${short(from.node.getText())} → ${short(op.node.getText())}`,
      )
      classifiedOps.add(op.node)
    }
    return
  }
  if (!from || !(reads.has(name) || numericMarkMap(node))) return
  const meta = query(value)
  if (!meta.marked) return
  if (name === 'flatMap' || name === 'where' || name === 'all') return
  if (
    !meta.ids.length &&
    !meta.tags.length &&
    meta.sides.includes('挂载印记') &&
    !meta.fields.has('duration') &&
    !meta.fields.has('stack')
  ) {
    if (name === 'first' || name === 'select') return
  }
  if (name === 'first' && ['select', 'attribute'].includes(callName(from.node))) return
  if (name === 'first' && ts.isPropertyAccessExpression(node.parent) && numericMarkMap(node.parent.parent)) return
  const stackEventRead =
    meta.sides.includes('叠层事件目标') && [...stackEventFields].some(field => meta.fields.has(field))
  if (stackEventRead && !meta.ids.length) {
    meta.ids = effect.sources.filter(source => marks.has(source.id)).map(source => source.id)
    if (meta.ids.length) meta.sides = [mountedStackEvent]
  }
  const event = stackEventRead || meta.sides.some(side => eventSides.has(side))
  const kind = meta.fields.has('duration')
    ? event
      ? '读取事件期限'
      : '读取剩余期限'
    : stackEventRead || meta.fields.has('stack') || node.getText().includes('.actualAmount')
      ? event
        ? '读取事件层数'
        : '读取层数'
      : event || meta.fields.has('baseMark') || node.getText().includes('ctx.parent.mark')
        ? '匹配事件'
        : '有无/实例'
  edge(effect, meta, kind, node)
}

for (const effect of effects.values()) {
  const visited = new Set()
  const collect = value => {
    visited.add(value.node)
    classify(effect, value)
    const node = value.node
    if (
      callName(node) === 'find' &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.expression.getText() === 'pet.marks'
    ) {
      const meta = query(value)
      meta.sides = query(sub(value, node.expression.expression)).sides
      const parent = node.parent
      edge(
        effect,
        meta,
        ts.isPropertyAccessExpression(parent) && parent.name.text === 'stack' ? '读取层数' : '有无/实例',
        node,
      )
    }
  }
  walk(ref(effect.node), collect)
  if (effect.template) walk(ref(effect.template), collect)
  effect.visited = visited
  assert(effect.phases.size, `未解析阶段 ${effect.id}`)
}

function reviewed(id, evidenceText, details, edges = []) {
  const effect = effects.get(id)
  assert(effect, id)
  const node = [...effect.visited].find(node => short(node.getText()) === evidenceText)
  assert(node, `${id}: 审阅证据缺失 ${evidenceText}`)
  effect.details.add(`${details} ${at(node)}`)
  for (const [mark, kind, side] of edges) edge(effect, { ids: [mark], tags: [], sides: [side] }, kind, node)
  return node
}

const restoration = effects.get('effect_skill_raise_spe_1_stage_and_store_or_restore_positive_stages_with_bingfengjiyi')
restoration.edges = restoration.edges.filter(row => !(row.id === '运行时筛选' && row.kind === '施加能力等级'))
reviewed(
  'effect_skill_raise_spe_1_stage_and_store_or_restore_positive_stages_with_bingfengjiyi',
  'Math.floor((memory.stack - 1) / 7 ** index) % 7',
  '冰封记忆的层数编码五项正等级；存档与还原分支互斥，移除按实例 ID',
  [
    ['mark_bingfengjiyi', '读取层数', '自身'],
    ['mark_bingfengjiyi', '移除', '自身'],
    ...['atk', 'def', 'spa', 'spd', 'spe'].map(stat => [`stat_stage_${stat}_up`, '施加能力等级', '自身']),
  ],
)
reviewed(
  'effect_mark_heal_other_nuojibo_half_max_hp_on_switch_in_and_consume',
  "donor?.owner === origin && donor !== switchInPet && switchInPet.originalSpecies.id === 'pet_nuojibo'",
  '挂载者可以在后备，限己方另一只原种族诺基波换入；给换入者恢复一半最大生命，移除挂载者待治疗印记',
  [['mark_nuoji_dongfeng_heal', '换入兑现', '己方后备持有人 → 同队换入者']],
)
const curse = effects.get('effect_mark_curse_add_random_status')
const liveCatalog = reviewed(
  curse.id,
  "selectFrom([marks]) .flatMap(catalog => [...catalog.values()]) .where(mark => mark.tags.includes('status')) .shuffled() .first()",
  '销毁时读取即时印记目录并按 status 标签抽取；安装内容、运行时目录变动及实际抽样仍开放',
)
assert.deepEqual([...curse.phases], ['OnMarkDestroy'])
assert(curse.edges.some(row => row.id === '标签 status' && row.kind === '施加' && row.sides === '自身'))
assert(!curse.edges.some(row => row.kind === '施加' && row.id !== '标签 status'))
const openCatalogs = [{ effect: curse, node: liveCatalog, tag: 'status' }]

const drink = effects.get('effect_skill_add_mark_self_weizui_or_upgrade_to_lanzui')
const upgradeGuard = reviewed(
  drink.id,
  'hasWeizuiNow && !hasLanzuiNow',
  '升级分支要求活跃微醉且无活跃烂醉；共享移除动作在这条路径只匹配微醉',
)
assert(ts.isIfStatement(upgradeGuard.parent) && upgradeGuard.parent.expression === upgradeGuard)
assert.equal(short(upgradeGuard.parent.thenStatement.statements[0].getText()), 'consumeDrunk(ctx)')
assert.deepEqual(markIds(ref(upgradeGuard)).sort(), ['mark_lanzui', 'mark_weizui'])
const blockedRemoval = drink.edges.filter(
  row => row.id === 'mark_lanzui' && row.kind === '移除' && row.sides === '自身',
)
assert.equal(blockedRemoval.length, 1)
assert.equal(blockedRemoval[0].detail, 'lanzui → ops.removeMark()')
drink.edges = drink.edges.filter(row => !blockedRemoval.includes(row))

for (const [id, threshold, payoff] of [
  ['effect_mark_fear_consume_stacks_at_3', 3, '给挂载者施加恐惧并扣完恐惧之念'],
  ['effect_mark_hunluan_consume_stacks_at_2', 2, '给挂载者施加混乱并扣完戏法迷惑'],
]) {
  for (const [field, comparison] of [
    ['stacksAfter', '>='],
    ['stacksBefore', '<'],
  ]) {
    reviewed(
      id,
      `{ const left = ctx.read(contexts.stack.select(event => event.${field}).first()) const right = ${threshold} return left !== undefined && right !== undefined && left ${comparison} right }`,
      `OnStack 检查事件 ${field} ${comparison} ${threshold}`,
    )
  }
  effects.get(id).details.add(`阈值跨越时${payoff}；事件叠层对象可与挂载印记不同`)
}
reviewed(
  'effect_ability_add_mark_self_baozou_when_lanbo_reaches_3_stacks',
  'ctx.parent.stacksAfter >= 3',
  '叠层跨过 3 层才给持有人施加暴走；已在 3 层以上不会重复触发',
  [['mark_lanbo', '读取事件层数', '自身叠层事件']],
)
classifiedOps.add(
  reviewed(
    'effect_skill_raise_atk_1_stage_and_other_1_stage',
    'ops.changeStatStage(stat, 1)',
    '攻击强化以外，从防御、特防、特攻、速度四候选中抽取一项强化',
    ['def', 'spd', 'spa', 'spe'].map(stat => [`stat_stage_${stat}_up`, '施加能力等级', '自身']),
  ),
)
for (const [id, mark, reason] of [
  ['effect_mark_heal_self_half_shield_stacks_consumed', 'mark_xuezhiwaiyi', '本挂载印记且 reason=shield'],
  ['effect_mark_reflect_special_damage_max_with_stack', 'mark_fansheguike', '本挂载印记且 reason=shield，特殊伤害'],
]) {
  const effect = effects.get(id)
  const selected = effect.edges.filter(row => row.id === '运行时筛选' && row.kind === '读取事件层数')
  assert(selected.length, id)
  assert(
    effect.sources.some(source => source.id === mark),
    id,
  )
  effect.edges = effect.edges.map(row =>
    selected.includes(row) ? { ...row, id: mark, sides: `自身挂载／${reason}` } : row,
  )
}

for (const effect of effects.values()) {
  const eventTargets = effect.edges.filter(
    row => row.id !== '运行时筛选' && row.kind === '匹配事件' && eventSides.has(row.sides),
  )
  effect.edges = effect.edges.flatMap(row => {
    if (row.id !== '运行时筛选') return [row]
    const matches = eventTargets.filter(target => target.sides === row.sides)
    return matches.length ? unique(matches.map(target => target.id)).map(id => ({ ...row, id })) : [row]
  })
  const explicitSkills = literals(ref(effect.node), id => skills.has(id)).map(id => skills.get(id))
  if (explicitSkills.length) effect.skillTargets = explicitSkills
}

// Temporary attachments supply additional skill sources without changing the child effect's phase.
const random = effects.get('effect_skill_random_xifa_effect')
const admission = [...random.visited].find(node => callName(node) === 'addTemporaryEffect')
assert(admission && random.phases.has('BeforeSort'))
classifiedOps.add(admission)
const temporaryCandidates = literals(ref(admission), id => effects.has(id))
assert.deepEqual(temporaryCandidates, [
  'effect_skill_add_mark_shanbi_if_first_below_eighth_hp',
  'effect_skill_add_mark_both_shanghaizengjia_50',
  'effect_skill_add_mark_opponent_mingzhongxiajiang_15',
  'effect_skill_priority_plus_1',
])
for (const id of temporaryCandidates) {
  const effect = effects.get(id)
  effect.details.add(`洗发灵石在 BeforeSort 动态挂入候选 ${at(admission)}`)
  if (effect.phases.has('BeforeSort')) {
    effect.details.add('本次 BeforeSort 已收集分派队列；同阶段候选通常没有本次收益')
  } else {
    effect.temporarySources = random.sources
  }
}

const sourceEdges = new Map()
const consumerEdges = new Map()
const mountEdges = new Map()
const dynamic = new Map()
const missing = new Map()
const grantKinds = new Set(['施加', '施加能力等级'])
for (const effect of effects.values()) {
  for (const source of effect.sources.filter(source => marks.has(source.id))) append(mountEdges, source.id, effect)
  for (const entry of effect.edges) {
    const { id, kind } = entry
    assert(effect.visited.has(entry.node), `${effect.id}: 无效证据`)
    if (id === '运行时筛选' || id.startsWith('标签 ')) append(dynamic, id, { effect, ...entry })
    else if (!marks.has(id)) append(missing, id, { effect, ...entry })
    const ids = id.startsWith('标签 ')
      ? [...marks.values()].filter(mark => mark.tags?.includes(id.slice(3))).map(mark => mark.id)
      : [id]
    for (const mark of ids) {
      if (!marks.has(mark)) continue
      append(grantKinds.has(kind) ? sourceEdges : consumerEdges, mark, { effect, ...entry })
    }
  }
}

const skillIds = rows =>
  unique(
    rows
      .flatMap(({ effect }) => [...effect.sources, ...(effect.temporarySources ?? []), ...(effect.skillTargets ?? [])])
      .filter(row => skills.has(row.id))
      .map(row => row.id),
  ).sort()
function assertSkills(mark, ids) {
  assert.deepEqual(skillIds((consumerEdges.get(mark) ?? []).filter(row => row.id === mark)), [...ids].sort(), mark)
}
function assertEdge(mark, id, kind, side) {
  const edges = (grantKinds.has(kind) ? sourceEdges : consumerEdges).get(mark) ?? []
  assert(
    edges.some(row => row.effect.id === id && row.kind === kind && (!side || row.sides === side)),
    `${mark} ${kind} ${id} ${side ?? ''}`,
  )
}

function assertNoEdge(mark, id, kind) {
  assert(!effects.get(id).edges.some(row => row.id === mark && row.kind === kind), `${mark} 不应关联 ${id} ${kind}`)
}

const roundGatedMarks = new Set(
  [...consumerEdges].filter(([, rows]) => rows.some(row => row.kind === '检查回合资格')).map(([id]) => id),
)
assert.deepEqual(
  roundGatedMarks,
  new Set(
    [...marks.values()]
      .filter(
        mark =>
          mark.config?.durationClock?.start === 'nextRound' &&
          !['mark_guanghuizhiying', 'mark_anhunqu'].includes(mark.id),
      )
      .map(mark => mark.id),
  ),
)
reviewed(
  'effect_mark_reduce_incoming_attack_damage_50_percent_before_last_turn',
  'conditions.not(sourceMarkOnNextRound)',
  '施加回合的防御取回合门槛的反条件',
)

for (const id of [
  'effect_ability_increase_attack_damage_10_percent_with_chubeixiang',
  'effect_ability_reduce_special_skill_rage_cost_5_per_chubeixiang_stack',
  'effect_skill_add_multihit_per_chubeixiang_stack',
]) {
  assertEdge('mark_chubeixiang', id, '读取层数', '自身')
  assertNoEdge('mark_chubeixiang', id, '有无/实例')
}
for (const [mark, id, before, grant] of [
  ['mark_kongjuzhinian', 'effect_mark_fear_consume_stacks_at_3', true, 'mark_kongju'],
  ['mark_xifamihuo', 'effect_mark_hunluan_consume_stacks_at_2', true, 'mark_hunluan'],
  ['mark_yinbo', 'effect_mark_explode_on_stack_over_100', false, undefined],
]) {
  const effect = effects.get(id)
  assert.deepEqual([...effect.phases], ['OnStack'])
  assertEdge(mark, id, '读取事件层数', mountedStackEvent)
  assertEdge(mark, id, '扣层', '挂载印记')
  assertNoEdge(mark, id, '有无/实例')
  if (grant) {
    assertEdge(grant, id, '施加', '自身')
    assertNoEdge(grant, id, '读取事件层数')
  }
  const reads = effect.edges.filter(row => row.kind === '读取事件层数')
  assert.deepEqual(
    reads.map(row => [row.id, row.detail]),
    [
      [mark, 'contexts.stack.select(event => event.stacksAfter)'],
      ...(before ? [[mark, 'contexts.stack.select(event => event.stacksBefore)']] : []),
    ],
  )
}
assertEdge('mark_lanzui', drink.id, '有无/实例', '自身')
assertNoEdge('mark_lanzui', drink.id, '移除')
assertEdge('mark_lanzui', 'effect_skill_consume_drunk_to_add_self_huifu_1_16_for_5_turns', '移除', '自身')

assertSkills('mark_pofang', [
  'skill_julietuji',
  'skill_lieshichuanci',
  'skill_menglietu ji',
  'skill_suilietu ji',
  'skill_suishituji',
])
assertSkills('mark_shahezhili', ['skill_shachenfengbao', 'skill_shazhihaixiao', 'skill_zhimingshamo'])
const drinkSkills = [
  'skill_yinjiu',
  'skill_yuntouzhuanxiang',
  'skill_xingjiu',
  'skill_exin',
  'skill_xilihutu',
  'skill_fanwei',
  'skill_shouwuzudao',
  'skill_fali',
  'skill_fennu',
]
assertSkills('mark_weizui', drinkSkills)
assertSkills('mark_lanzui', [...drinkSkills, 'skill_manmianhongguang', 'skill_xingzhigaoang'])
assertSkills('mark_nuoji_nbjihua', [
  'skill_njihua',
  'skill_bjihua',
  'skill_qianglisaowei',
  'skill_feiyuliantu',
  'skill_feiyuyaji',
  'skill_feiyuxiji',
  'skill_lianxusaowei',
  'skill_jihuapochan',
  'skill_jihuamibu',
  'skill_feiyiliancixi',
  'skill_guailisaowei',
])
assertEdge('mark_shahezhili', 'effect_skill_multihit_by_shahezhili_turns', '读取剩余期限', '自身')
assertEdge('mark_weizui', 'effect_skill_add_mark_self_weizui_or_upgrade_to_lanzui', '移除', '自身')
assertEdge('mark_lanzui', 'effect_skill_reduce_rage_cost_15_if_weizui_or_30_if_lanzui', '有无/实例', '自身')
assertEdge('mark_nuoji_nbjihua', 'effect_skill_set_3_hits_with_nb_plan', '有无/实例', '自身')
assertEdge(
  'mark_nuoji_dongfeng_heal',
  'effect_mark_heal_other_nuojibo_half_max_hp_on_switch_in_and_consume',
  '换入兑现',
  '己方后备持有人 → 同队换入者',
)
assertEdge('mark_global_yutian', 'effect_ability_add_shuiwenpingzhang_value_if_yutian', '有无/实例', '场地')
assertEdge('mark_zhongdu', 'effect_skill_add_2_hits_if_opponent_has_zhongdu', '有无/实例', '技能实际目标／对方活动位')
assertEdge('mark_fansheguike', 'mark-from-max-hp-excess/skill_fansheguike/bonus', '施加', '自身')
assertEdge('mark_shanbi', 'effect_skill_add_mark_shanbi_if_first_below_eighth_hp', '施加', '自身')
assertEdge('mark_shiqutingjue', 'effect_skill_add_all_sense_losses_to_opponent', '施加', '对方活动位')
for (const mark of stageMarks) assertEdge(mark, restoration.id, '读取层数', '自身')
assert.deepEqual([...missing.keys()], ['mark_shabaoLingyu'], '目录缺失的字面依赖变化')

const known = new Set(['--check', '--diagnose'])
for (const arg of process.argv.slice(2)) assert(known.has(arg), `未知参数 ${arg}`)
const diagnosis = process.argv.includes('--diagnose')
const check = process.argv.includes('--check')

// Compare the reverse index to the preceding audit. Match effect links, not grant descriptions.
const previous = new Map()
for (const row of read('docs/mark-clocks/audit-marks.md').split('\n')) {
  const mark = /^\| `([^`]+)`/.exec(row)?.[1]
  if (marks.has(mark))
    previous.set(mark, new Set([...row.matchAll(/\]\(audit-effects\.md#([^)]+)\)/g)].map(match => match[1])))
}
assert.equal(previous.size, marks.size, '前序审计印记分母变化')
const newlyLinked = []
for (const [mark, rows] of consumerEdges) {
  for (const effect of unique(
    rows
      .filter(
        row =>
          row.id === mark &&
          !['清能力等级', '转移能力等级', '反转能力等级', '忽略能力等级'].includes(row.kind) &&
          !(mark.startsWith('stat_stage_') && row.sides === '施加事件目标'),
      )
      .map(row => row.effect),
  )) {
    if (!previous.get(mark).has(effect.id.toLowerCase()) && !effect.sources.some(source => source.id === mark))
      newlyLinked.push({ mark, effect })
  }
}

const fingerprints = paths.map(
  path => `| \`${path.replace(pack, '')}\` | \`${createHash('sha256').update(read(path)).digest('hex')}\` |`,
)
const checked = new Set([...effects.values()].flatMap(effect => [...effect.visited]))
const orphanSites = []
const operationSites = []
for (const file of files.values()) {
  for (const node of find(
    file,
    node =>
      (ts.isPropertyAccessExpression(node) &&
        /^(?:ownerMarks|opponentMarks|sourceMark|marks|baseMark|baseId|duration|stack|stacksAfter|tags|isActive|markInCountingRound)$/.test(
          node.name.text,
        )) ||
      (ts.isCallExpression(node) &&
        (consumers.has(callName(node)) || ['addMark', 'addTemporaryEffect'].includes(callName(node)))),
  )) {
    if (!checked.has(node)) orphanSites.push(node)
  }
  operationSites.push(
    ...find(
      file,
      node =>
        (ts.isCallExpression(node) &&
          (consumers.has(callName(node)) ||
            ['addMark', 'addTemporaryEffect', 'statStageChange'].includes(callName(node)))) ||
        (ts.isPropertyAssignment(node) && node.name.getText() === 'consumesStacks'),
    ),
  )
}
assert.deepEqual(
  operationSites.filter(node => !classifiedOps.has(node)).map(node => `${at(node)} ${short(node.getText())}`),
  [],
  '操作无分类',
)
assert(
  orphanSites.every(node => node.getText() === 'context.marks' && node.parent.name?.getText() === 'marks'),
  `未审候选访问 ${orphanSites.map(node => `${at(node)} ${node.getText()}`).join('，')}`,
)

const md = input =>
  String(input ?? '')
    .replaceAll('|', '\\|')
    .replace(/\r?\n/g, '<br>')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
const code = input => {
  const text = String(input).replaceAll('|', '\\|').replace(/\r?\n/g, ' ')
  return text.includes('`') ? `\`\` ${text} \`\`` : `\`${text}\``
}
const titled = row => `${md(names.get(row.id)?.name ?? row.id)} ${link(row.path, row.line, code(row.id))}`
const anchor = id => id.replaceAll(' ', '-').toLowerCase()
const targetLink = id => `[${md(names.get(id)?.name ?? id)}](#${anchor(id)})`
const skillCost = row => `怒 ${row.rage ?? '缺省'}，${row.category ?? '类别未知'}`

function refSource(row) {
  if (skills.has(row.id)) return `${titled(row)}（${skillCost(row)}）`
  const who = equipment.get(row.id) ?? []
  return `${titled(row)}${who.length ? `（配装 ${who.map(titled).join('、')}）` : ''}`
}

function opSummary(effect) {
  const significant = []
  for (const node of effect.visited) {
    if (
      !ts.isCallExpression(node) ||
      !ts.isPropertyAccessExpression(node.expression) ||
      !/^(?:sdk\.)?ops$/.test(node.expression.expression.getText())
    )
      continue
    const text = short(node.getText())
    if (!significant.includes(text)) significant.push(text)
  }
  return significant.map(code).join('、') || '见实现'
}

function label(effect) {
  return `${code(effect.id)} ${at(effect.node)}`
}

function sources(effect) {
  const permanent = effect.sources.map(refSource)
  const temporary = (effect.temporarySources ?? []).map(row => `随机挂入自 ${refSource(row)}`)
  const targeted = (effect.skillTargets ?? [])
    .filter(row => !effect.sources.includes(row))
    .map(row => `实现引用 ${refSource(row)}`)
  return [...permanent, ...temporary, ...targeted].join('、') || '官方数据未直挂'
}

function combine(rows) {
  const byEffect = new Map()
  for (const row of rows) append(byEffect, row.effect, row)
  return [...byEffect].map(([effect, entries]) => ({ effect, entries }))
}

function tableRows(rows) {
  return combine(rows).map(({ effect, entries }) => {
    const operations = unique(entries.map(row => `${row.kind} · ${row.sides}`)).join('；')
    const evidence = unique(entries.map(row => `${code(row.detail)} ${at(row.node)}`)).join('<br>')
    return `| ${sources(effect)} | ${label(effect)} · ${[...effect.phases].join(' / ')} | ${operations} | ${evidence} |`
  })
}

function coverage(mark) {
  const config = mark.config ?? {}
  const clock = config.durationClock
  const clockLabel = !clock
    ? 'globalRound（缺省）'
    : clock.kind === 'globalRound'
      ? `globalRound / ${clock.start === 'nextRound' ? 'nextRound（跳过施加回合扣减）' : '施加回合可扣减'}`
      : clock.kind === 'petAction'
        ? `petAction / ${clock.bind}（${clock.bind === 'source' ? '施加方' : '持有人'}常规行动窗口）`
        : `${clock.kind} / ${clock.bind}`
  const parts = [config.persistent === false ? `${config.duration ?? '缺省'}，${clockLabel}` : '永久／缺省持久']
  parts.push(config.keepOnSwitchOut === false ? '离场不保留' : `离场保留=${config.keepOnSwitchOut ?? '缺省'}`)
  if (config.transferOnSwitch !== undefined) parts.push(`离场转移=${config.transferOnSwitch}`)
  if (config.destroyable !== undefined) parts.push(`可销毁=${config.destroyable}`)
  if (config.maxStacks !== undefined) parts.push(`层上限=${config.maxStacks}`)
  if (config.stackStrategy) parts.push(`叠加=${config.stackStrategy}`)
  if (config.mutexGroup) parts.push(`互斥=${config.mutexGroup}`)
  return parts.join('；')
}

function risks(rows, mark) {
  const risks = new Set()
  for (const row of rows) {
    if (row.kind === '读取剩余期限') risks.add('变更期限会改变技能数值或最后一期判定')
    if (row.kind === '检查回合资格') risks.add('下回合起算的印记有独立的回合资格门槛')
    if (row.kind === '读取层数') risks.add('层数及叠加策略改变阈值或数值')
    if (['扣层', '自动扣层', '以层抵伤', '移除', '转移', '清能力等级', '转移能力等级'].includes(row.kind))
      risks.add('提前兑现会缩短后续技能或防御覆盖，检查空选择、层数不足和拦截')
    if (row.kind === '有无/实例') risks.add('资格取决于读取阶段；部分检查同时匹配列表中的失活实例')
    if (row.kind === '匹配事件') risks.add('仅在匹配事件发生时介入')
    if (row.sides.includes('对方') || row.sides.includes('场地')) risks.add('对手换位、移除或改场会改变可用性')
    if (row.sides.includes('换入')) risks.add('效果随队伍和换入事件路由')
  }
  if (risks.size && mark.config?.persistent === false) risks.add('回合流逝、先后手与换场改变建立至兑现的窗口')
  return [...risks].join('；') || '见挂载与来源事件'
}

const direct = mark => (consumerEdges.get(mark) ?? []).filter(row => row.id === mark)
const directGrants = mark => (sourceEdges.get(mark) ?? []).filter(row => row.id === mark)
const allSkillsWithReads = skillIds(
  [...consumerEdges.values()].flat().filter(row => ['有无/实例', '读取层数', '读取剩余期限'].includes(row.kind)),
)
const linked = [...effects.values()].filter(effect => effect.sources.length || effect.temporarySources?.length)
const parameterPaths = [...effects.values()].flatMap(effect => {
  const results = effect.modifiers.map(({ tags, node }) => {
    assert.equal(tags.length, 1, `${effect.id}: 参数标签无法确定`)
    const tag = tags[0]
    return {
      effect,
      node,
      selector: `标签 ${tag}`,
      candidates: [...effects.values()].filter(other => other.parameterTags.has(tag)),
    }
  })
  if (effect.modifierReference) {
    const target = effects.get(effect.modifierReference.split('.')[0])
    assert(target, `${effect.id}: 参数效果缺失`)
    results.push({ effect, node: effect.node, selector: effect.modifierReference, candidates: [target] })
  }
  return results
})
const counts = {
  文件: paths.length,
  字面效果: literalEffects,
  原生定义: native.size,
  原生用法: effects.size - literalEffects,
  有数据或间接来源的效果: linked.length,
  无数据来源效果: effects.size - linked.length,
  技能总数: skills.size,
  印记总数: marks.size,
  物种总数: species.size,
  有操作证据的效果: [...effects.values()].filter(effect => effect.edges.length).length,
  已分类操作点: operationSites.filter(node => classifiedOps.has(node)).length,
  已关联的事件拦截操作点: classifiedOps.size - operationSites.length,
  操作点分母: operationSites.length,
  有直接消费的印记: [...marks.keys()].filter(id => direct(id).length).length,
  有直接或标签消费的印记: consumerEdges.size,
  有直接施加的印记: [...marks.keys()].filter(id => directGrants(id).length).length,
  有直接或候选施加的印记: sourceEdges.size,
  有读值或有无条件的技能: allSkillsWithReads.length,
  运行时筛选证据: dynamic.get('运行时筛选')?.length ?? 0,
  即时开放目录路径: openCatalogs.length,
  目录缺少的字面目标: missing.size,
  前序未串出的字面消费配对: newlyLinked.length,
  已追踪的参数间接路径: parameterPaths.length,
  未入效果遍历的候选节点: orphanSites.length,
}

const output = [
  '# 基础包印记前置关系索引',
  '',
  '此表由 `node docs/mark-clocks/prerequisites-generate.mjs` 生成。定义、覆盖口径和重点组合见[前置关系说明](prerequisites.md)。',
  '',
  '## 覆盖统计',
  '',
  '| 项目 | 数量 |',
  '| --- | ---: |',
  ...Object.entries(counts).map(([name, count]) => `| ${name} | ${count} |`),
  '',
  '## 印记总表',
  '',
  '「直授」计直接施加效果，「消费」涵盖查询、扣层、转移、移除和事件。标签列会汇入下节独立列出的候选关系。挂载计印记自带的效果。',
  '',
  '| 印记 | 直授效果 | 直接消费效果 | 标签消费组 | 挂载效果 |',
  '| --- | ---: | ---: | --- | ---: |',
  ...[...marks.values()].map(mark => {
    const tags = unique(
      (consumerEdges.get(mark.id) ?? []).filter(row => row.id.startsWith('标签 ')).map(row => row.id.slice(3)),
    )
    return `| ${targetLink(mark.id)} ${code(mark.id)} | ${combine(directGrants(mark.id)).length} | ${combine(direct(mark.id)).length} | ${tags.map(code).join('、') || '—'} | ${mountEdges.get(mark.id)?.length ?? 0} |`
  }),
  '',
  '## 标签筛选与开放候选',
  '',
  '标签按官方清单展开。筛选还可能要求活动状态、事件角色、标签位置、层数或运行时目录成员；以选择器证据为准。',
  '',
  ...openCatalogs.map(
    ({ effect, node, tag }) =>
      `- 即时开放目录 · ${sources(effect)} · ${label(effect)} · ${[...effect.phases].join(' / ')} 按 ${code(tag)} 标签抽样 ${at(node)}`,
  ),
  '',
]

const heading = (title, rows) => {
  output.push(
    title,
    '',
    '| 挂载／技能及怒气 | 效果与阶段 | 关系与目标 | 选择器／操作及代码 |',
    '| --- | --- | --- | --- |',
    ...tableRows(rows),
    '',
  )
}
for (const [kind, rows] of [...dynamic].sort(([a], [b]) => a.localeCompare(b))) {
  const tags = kind.startsWith('标签 ') ? [...marks.values()].filter(mark => mark.tags?.includes(kind.slice(3))) : []
  if (tags.length)
    output.push(
      `### ${kind}`,
      '',
      `官方候选 ${tags.length} 个 · ${tags.map(mark => targetLink(mark.id)).join('、')}`,
      '',
    )
  heading(tags.length ? '触发与使用点' : `### ${kind}`, rows)
}

output.push('## 目录缺失或大小写不符', '')
for (const [id, rows] of missing) heading(`### ${id}`, rows)

output.push(
  '## 参数修饰路径',
  '',
  '修饰器改变参数或绑定读值。候选按源码的参数标签或命名地址匹配，实际生效还取作用域、安装集合和环境配置。候选效果的挂载和印记操作可按效果 ID 查阅。',
  '',
  '| 修饰器及其来源 | 参数选择 | 官方候选效果 |',
  '| --- | --- | --- |',
  ...parameterPaths.map(
    ({ effect, node, selector, candidates }) =>
      `| ${sources(effect)} · ${label(effect)} ${at(node)} | ${code(selector)} | ${candidates.length} 个 · ${candidates.map(label).join('、') || '未解析到静态声明'} |`,
  ),
  '',
)

output.push(
  '## 前序审计未串出的直接消费',
  '',
  '逐印记比对前序账本的效果链接。排除印记本身挂载的效果、标签展开和通用能力等级清除／转移。',
  '',
  '| 印记 | 效果 | 数据挂载 |',
  '| --- | --- | --- |',
  ...newlyLinked.map(({ mark, effect }) => `| ${targetLink(mark)} | ${label(effect)} | ${sources(effect)} |`),
  '',
  '## 逐印记来源与收益',
  '',
)

for (const [id, mark] of marks) {
  const grants = directGrants(id)
  const consumers = direct(id)
  const mounted = mountEdges.get(id) ?? []
  const species = equipment.get(id) ?? []
  const tags = (mark.tags ?? []).filter(tag => dynamic.has(`标签 ${tag}`))
  output.push(`### ${id}`, '', `${titled(mark)} · ${coverage(mark)}`, '')
  if (species.length) output.push(`配装来源 · ${species.map(titled).join('、')}`, '')
  if (tags.length) output.push(`标签筛选 · ${tags.map(tag => `[${tag}](#标签-${tag.toLowerCase()})`).join('、')}`, '')
  if (grants.length) heading('来源 → 印记', grants)
  if (consumers.length) {
    heading('印记 → 查询、消耗与状态变更', consumers)
    output.push(`覆盖与风险 · ${risks(consumers, mark)}`, '')
  }
  if (mounted.length) {
    output.push(
      '印记挂载期间或生命周期自带效果',
      '',
      '| 效果与阶段 | 操作 |',
      '| --- | --- |',
      ...mounted.map(effect => `| ${label(effect)} · ${[...effect.phases].join(' / ')} | ${opSummary(effect)} |`),
      '',
    )
  }
  if (!(grants.length || consumers.length || mounted.length || species.length || tags.length))
    output.push('本目录未找到挂载、配装、选择器或施加路径。', '')
}

const indexEffects = [...effects.values()].filter(effect => effect.edges.length || effect.details.size)
output.push(
  '## 有印记关系的效果',
  '',
  '操作列保留主要调用，便于对照无条件基线、条件分支和多印记组合。',
  '',
  '| 效果与阶段 | 所有技能与印记挂载 | 操作／间接路径 |',
  '| --- | --- | --- |',
  ...indexEffects.map(
    effect =>
      `| ${label(effect)} · ${[...effect.phases].join(' / ')} | ${sources(effect)} | ${opSummary(effect)}${effect.details.size ? `<br>${[...effect.details].join('<br>')}` : ''} |`,
  ),
  '',
  '## 技能学习来源',
  '',
  '| 技能 | 物种 |',
  '| --- | --- |',
  ...unique(
    indexEffects
      .flatMap(effect => [...effect.sources, ...(effect.temporarySources ?? [])])
      .filter(source => skills.has(source.id)),
  ).map(row => `| ${refSource(row)} | ${(learners.get(row.id) ?? []).map(titled).join('、') || '学习表未列'} |`),
  '',
  '## 未进入效果遍历的候选访问',
  '',
  '这些访问保留逐点复核入口。',
  '',
  ...orphanSites.map(node => `- ${code(short(node.getText()))} ${at(node)}`),
  '',
  '## 扫描文件校验值',
  '',
  '覆盖整个 effects 目录，即使新增语法没有匹配当前分析规则，`--check` 仍会发现文件变化。',
  '',
  '| TypeScript 文件 | SHA-256 |',
  '| --- | --- |',
  ...fingerprints,
  '',
)

if (diagnosis) {
  console.log('开放或未解析条目')
  for (const { effect, node, tag } of openCatalogs) {
    console.log(
      `即时开放目录\t诅咒\t${effect.id}\t${[...effect.phases].join('/')}\t标签 ${tag}\t${short(node.getText())}\t${at(node)}`,
    )
  }
  for (const [id, rows] of [...missing, ...[...dynamic].filter(([id]) => id === '运行时筛选')]) {
    for (const row of rows) console.log(`${id}\t${row.effect.id}\t${row.kind}\t${row.sides}\t${row.detail}`)
  }
  console.log('前序未串出的字面消费配对')
  for (const { mark, effect } of newlyLinked) console.log(`${mark}\t${effect.id}`)
  for (const node of orphanSites) console.log(`未入遍历\t${at(node)}\t${short(node.getText())}`)
}

const path = 'docs/mark-clocks/prerequisites-index.md'
const generated = await formatAuditSource(output.join('\n'), new URL(path, root))
if (check) assert(read(path) === generated, `${path} 有差异，请重跑生成并复核变动`)
else if (!diagnosis) writeFileSync(new URL(path, root), generated)
console.log(JSON.stringify(counts))
console.log(`${check ? '核对通过' : diagnosis ? '诊断完成' : '已生成'} ${path}`)
