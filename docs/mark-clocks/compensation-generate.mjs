import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { parse } from 'yaml'
import { actionMigrations, expectedCurrentMark, nextRoundMigrations } from './audit-decisions.mjs'
import { formatAuditSource } from './audit-format.mjs'

const root = new URL('../../', import.meta.url)
const baseline = 'cd4429a36b75f6c3beba11e84079b028fd9c2403'
const integrated = '552fae547a1f39d73808db5378ae688b713398d9'
const pack = 'packs/base'
const git = (...args) => execFileSync('git', args, { cwd: fileURLToPath(root) })
const original = path => git('show', `${baseline}:${path}`).toString('utf8')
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
    [2, 22],
    [3, 34],
    [4, 5],
    [5, 44],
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

const sourceDir = `${pack}/src/`
const sourcePathsAt = revision =>
  git('ls-tree', '-rz', '--name-only', revision, '--', sourceDir)
    .toString('utf8')
    .split('\0')
    .filter(path => path.endsWith('.ts'))
    .sort()
const integratedSourcePaths = sourcePathsAt(integrated)
const currentSourcePaths = readdirSync(new URL(sourceDir, root), { recursive: true })
  .filter(path => path.endsWith('.ts'))
  .map(path => `${sourceDir}${path.replaceAll(sep, '/')}`)
  .sort()
assert.deepEqual(currentSourcePaths, integratedSourcePaths, `基础包 TS 路径与集成基线 ${integrated} 不一致`)
for (const path of currentSourcePaths) {
  assert(
    readFileSync(new URL(path, root)).equals(git('show', `${integrated}:${path}`)),
    `${path} 完整源码与集成基线 ${integrated} 不一致`,
  )
}

const durationOperations =
  /^(setMarkDuration|addMarkDuration|refreshMarkDuration|setStackDuration|setDuration|deferSkillDamage)$/
const durationFields = /^(duration|baseDuration|afterTurns|afterActions|durationClock)$/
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
for (const path of sourcePathsAt(baseline)) scan(path, original(path), durationSites, durationReads)
for (const path of currentSourcePaths) scan(path, current(path), currentSites, currentReads)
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
    ['mark_xueruoshuipao', 4],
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
  `当前 \`${sourceDir}\` 下的 ${currentSourcePaths.length} 个 TS 文件逐一与集成提交 \`${integrated}\` 比较路径和完整源码，覆盖期限操作的触发条件及上下文。下面的期限读写另与历史基线核对。`,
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
console.log(`集成基线 ${integrated} 的 ${currentSourcePaths.length} 个基础包 TS 文件路径及完整源码一致`)
console.log(`基线 ${JSON.stringify([...counts])}；当前 ${JSON.stringify([...currentCounts])}`)
