import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { parse } from 'yaml'
import { actionMigrations, expectedCurrentMark, nextRoundMigrations } from './audit-decisions.mjs'
import { formatAuditSource } from './audit-format.mjs'

const root = new URL('../../', import.meta.url)
const baseline = 'cd4429a36b75f6c3beba11e84079b028fd9c2403'
const pack = 'packs/base'
const git = (...args) => execFileSync('git', args, { cwd: fileURLToPath(root), encoding: 'utf8' })
const original = path => git('show', `${baseline}:${path}`)
const current = path => readFileSync(new URL(path, root), 'utf8')
const manifest = JSON.parse(current(`${pack}/pack.json`))
const paths = manifest.data.marks.map(file => `${pack}/data/${file}`)
assert.deepEqual(manifest.data.marks, JSON.parse(original(`${pack}/pack.json`)).data.marks)
const parseMarks = text => parse(text, { merge: true, maxAliasCount: -1 })
const comparisons = paths.map(path => {
  const before = parseMarks(original(path))
  const after = parseMarks(current(path))
  assert.deepEqual(after, before.map(expectedCurrentMark), path)
  return { before, after }
})
const marks = comparisons.flatMap(({ before }) => before)
const currentTimed = comparisons.flatMap(({ after }) => after).filter(mark => mark.config?.persistent === false)

assert.equal(marks.length, 574)
assert.equal(new Set(marks.map(mark => mark.id)).size, marks.length)
const timed = marks.filter(mark => mark.config?.persistent === false)
function histogram(entries) {
  const counts = new Map()
  for (const { config } of entries) counts.set(config.duration, (counts.get(config.duration) ?? 0) + 1)
  return new Map([...counts].sort(([a], [b]) => a - b))
}
const counts = histogram(timed)
const currentCounts = histogram(currentTimed)
assert.deepEqual(
  [...counts],
  [
    [1, 18],
    [2, 24],
    [3, 42],
    [4, 6],
    [5, 43],
    [6, 2],
    [10, 1],
  ],
)
assert.deepEqual(
  [...currentCounts],
  [
    [1, 30],
    [2, 21],
    [3, 35],
    [4, 4],
    [5, 45],
    [10, 1],
  ],
)
assert.deepEqual(
  timed.filter(mark => mark.config.duration === 4).map(mark => mark.id),
  [
    'mark_zhenshihuanxiang',
    'mark_penti',
    'mark_qianglipenti',
    'mark_chaojipenti',
    'mark_jingshenshikong',
    'mark_badu_fankangyishi',
  ],
)
assert.deepEqual(
  timed.filter(mark => mark.config.duration === 6).map(mark => mark.id),
  ['mark_pofang', 'mark_shahezhili'],
)

const effectPaths = git('ls-files', '--cached', '--others', '--exclude-standard', '--', `${pack}/src`)
  .trim()
  .split('\n')
  .filter(path => path.endsWith('.ts'))
const durationOperations =
  /^(setMarkDuration|addMarkDuration|refreshMarkDuration|setStackDuration|setDuration|deferSkillDamage)$/
const durationFields = /^(duration|baseDuration|afterTurns|afterActions|durationClock)$/
const nextRoundReaderFiles = ['atongtie', 'feide', 'pangpang', 'xiaojie'].map(name => `${name}.effect.ts`)
function expectedSource(path) {
  const filename = path.split('/').at(-1)
  const text = original(path)
  if (nextRoundReaderFiles.includes(filename)) {
    return text
      .replaceAll('sourceMarkOnLastTurn', 'sourceMarkOnNextRound')
      .replaceAll('ownerUsesSkillOnLastTurn', 'ownerUsesSkillOnNextRound')
  }
  if (filename === 'mark-queries.ts') {
    return (
      text.replace('import { checks, EffectTrigger', 'import { checks, conditions, EffectTrigger') +
      '\nexport const sourceMarkOnNextRound = conditions.all(conditions.markInCountingRound, sourceMarkOnLastTurn)\n'
    )
  }
  if (filename === 'tiaotiaoshu.effect.ts') {
    return text
      .replace('  type Condition,\n', '')
      .replace(
        "import { requireMark } from './mark-queries'",
        "import { requireMark, sourceMarkOnNextRound } from './mark-queries'",
      )
      .replace(
        'const markDuration = (predicate: (duration: number) => boolean): Condition =>\n  targets.sourceMark.condition((_, marks) => marks.some(mark => predicate(mark.duration)))\n\n',
        '',
      )
      .replace('markDuration(duration => duration > 1)', 'conditions.not(sourceMarkOnNextRound)')
      .replace('markDuration(duration => duration <= 1)', 'sourceMarkOnNextRound')
  }
  return text
}
const durationSites = []
const durationReads = []
function scan(path, text, sites, reads) {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true)
  assert.deepEqual(source.parseDiagnostics, [], path)
  function visit(node) {
    const name = node.name?.getText(source).replace(/^['"]|['"]$/g, '')
    const operation = ts.isCallExpression(node) && node.expression.getText(source).split('.').at(-1)
    const kind =
      operation && durationOperations.test(operation)
        ? operation
        : ts.isPropertyAssignment(node) && name && durationFields.test(name)
          ? name
          : undefined
    if (ts.isPropertyAccessExpression(node) && name && durationFields.test(name)) {
      reads.push({ path, code: node.getText(source) })
    }
    if (kind)
      sites.push({
        kind,
        code: node.getText(source).replace(/\s+/g, ' ').trim(),
        path,
        line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
      })
    ts.forEachChild(node, visit)
  }
  visit(source)
}
const currentSites = []
const currentReads = []
for (const path of effectPaths) {
  const text = current(path)
  const before = original(path)
  const expected = expectedSource(path)
  assert.equal(text, expected === before ? before : await formatAuditSource(expected, new URL(path, root)), path)
  scan(path, before, durationSites, durationReads)
  scan(path, text, currentSites, currentReads)
}
assert.deepEqual(
  currentSites.map(({ line: _line, ...site }) => site),
  durationSites.map(({ line: _line, ...site }) => site),
)
assert.deepEqual(
  currentReads,
  durationReads.filter(site => !(site.path.endsWith('/tiaotiaoshu.effect.ts') && site.code === 'mark.duration')),
)

assert.deepEqual(
  Object.fromEntries(
    Object.keys(Object.groupBy(durationSites, site => site.kind))
      .sort()
      .map(kind => [kind, durationSites.filter(site => site.kind === kind).length]),
  ),
  { duration: 20, refreshMarkDuration: 1, setMarkDuration: 17 },
)
assert.equal(durationSites.filter(site => site.code === 'ops.setMarkDuration(4)').length, 2)
assert.equal(durationSites.filter(site => site.code === 'ops.setMarkDuration(6)').length, 2)
assert.equal(durationSites.filter(site => /^duration: [46]$/.test(site.code)).length, 0)
assert.equal(durationReads.filter(site => site.code === 'mark.duration').length, 6)

const documented = current('docs/mark-clocks/compensation.md')
for (const { id, config } of timed) {
  if ([4, 6].includes(config.duration)) assert(documented.includes(`\`${id}\``), `Missing decision for ${id}`)
}
assert.deepEqual(
  currentTimed.filter(mark => [4, 6].includes(mark.config.duration)).map(mark => [mark.id, mark.config.duration]),
  [
    ['mark_penti', 4],
    ['mark_qianglipenti', 4],
    ['mark_chaojipenti', 4],
    ['mark_badu_fankangyishi', 4],
  ],
)
for (const name of ['afterTurns', 'refreshMarkDuration', 'setMarkDuration']) {
  assert(documented.includes(`\`${name}\``), `Missing decision for ${name}`)
}

const strategies = ['extend', 'refresh', 'max', 'stack', 'replace', 'none', 'remove']
const rows = [
  '# 基础包期限核对清单',
  '',
  `基线 \`${baseline}\`。由 \`compensation-generate.mjs\` 生成。四份清单共有 ${marks.length} 条，其中 ${timed.length} 条限时、${marks.length - timed.length} 条永久或缺省永久。已按迁移白名单比较完整配置。\`petAction / owner\` 按持有人常规窗口计数，\`petAction / source\` 按施加方常规窗口计数。历史按技能尝试的差分见[期限补偿复核](compensation.md)，当前规则见[批次迁移](batch-migration.md)。`,
  '',
  ...[...actionMigrations, ...nextRoundMigrations].map(
    ([id, { previousDuration, duration, durationClock }]) =>
      `- \`${id}\`：基线期限 ${previousDuration} → 当前 ${duration}，\`${durationClock.kind} / ${durationClock.bind ?? durationClock.start}\`。`,
  ),
  '',
  '| 初始期限 | 基线数量 | 当前数量 | 当前 extend | 当前 refresh | 当前 max | 当前 stack | 当前 replace | 当前 none | 当前 remove |',
  '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ...[...counts].map(
    ([duration, count]) =>
      `| ${duration} | ${count} | ${currentCounts.get(duration) ?? 0} | ${strategies.map(strategy => currentTimed.filter(mark => mark.config.duration === duration && (mark.config.stackStrategy ?? 'extend') === strategy).length).join(' | ')} |`,
  ),
  '',
  '有限且未配置策略的印记走 `extend`。下列是相同实例能够合并时的期限累加入口，值以基线 → 当前表示。数值可达性还依赖合格施加、互斥、在场、先后手和重施频率。',
  '',
  ...timed
    .filter(mark => (mark.config.stackStrategy ?? 'extend') === 'extend')
    .map(mark => `- \`${mark.id}\` · ${mark.config.duration} → ${expectedCurrentMark(mark).config.duration}`),
  '',
  '永久配置中的正数在实例化时被 `persistent` 覆盖。',
  '',
  ...marks
    .filter(mark => mark.config?.persistent !== false && mark.config?.duration > 0)
    .map(mark => `- \`${mark.id}\` · ${mark.config.duration}`),
  '',
  '## 运行时写入',
  '',
  '下列 20 个显式施加参数、17 个施加前写入和 1 个直接刷新以基线位置展示，当前保留每项写入表达式。效果和挂载见[基线效果索引](audit-effects.md#期限覆盖与先后手条件)。当前下回合效果查询时钟资格，未新增期限写入。',
  '',
  ...durationSites.map(
    site =>
      `- \`${site.code}\` [${site.path.slice(pack.length + 1)}:${site.line}](https://github.com/arcadia-eternity/arcadia-eternity/blob/${baseline}/${site.path}#L${site.line})`,
  ),
  '',
]
const ledger = new URL('compensation-ledger.md', import.meta.url)
const result = await formatAuditSource(rows.join('\n'), ledger)
if (process.argv.includes('--check')) assert.equal(readFileSync(ledger, 'utf8'), result)
else writeFileSync(ledger, result)
console.log(
  `期限核对通过：${marks.length} 印记、${timed.length} 限时；基线 ${counts.get(4)} 个 4、${counts.get(6)} 个 6；当前 ${currentCounts.get(4)} 个 4、${currentCounts.get(6) ?? 0} 个 6；${durationSites.length} 个运行时写入位置一致`,
)
console.log(`基线 ${JSON.stringify([...counts])}；当前 ${JSON.stringify([...currentCounts])}`)
