import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { parse } from 'yaml'
import {
  actionMigrations,
  conditionalDenials,
  expectedCurrentMark,
  nextRoundMigrations,
  roleMigrations,
  shortlistMigrations,
  unconditionalDenialMigrations,
} from './audit-decisions.mjs'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const readPack = path => read(`../../packs/base/${path}`)
const manifest = JSON.parse(readPack('pack.json'))
const records = manifest.data.marks.flatMap(file => parse(readPack(`data/${file}`), { merge: true, maxAliasCount: -1 }))
const names = Object.assign({}, ...manifest.data.marks.map(file => parse(readPack(`locales/zh-CN/${file}`))))
const byId = new Map(records.map(mark => [mark.id, mark]))
const timed = records.filter(mark => mark.config?.persistent === false)
const index = read('prerequisites-index.md')
const ledger = read('action-candidates.md').replace(/^\|.*$/gm, row => row.replace(/(?<=\|) +| +(?=\|)/g, ' '))
const expected = new Map([
  ['首批已迁移动作窗口', 4],
  ['二批已迁移动作窗口', 14],
  ['追加已迁移动作窗口', 18],
  ['回合开始或合格事件', 7],
  ['继续用回合', 91],
  ['缺少候选依据', 2],
  ['永久定义补查', 51],
])
const groups = new Map([...expected.keys()].map(title => [title, []]))
const seen = new Set()
const baseline = 'cd4429a36b75f6c3beba11e84079b028fd9c2403'
const original = manifest.data.marks.flatMap(file =>
  parse(
    execFileSync('git', ['show', `${baseline}:packs/base/data/${file}`], {
      cwd: new URL('../../', import.meta.url),
      encoding: 'utf8',
    }),
    { merge: true, maxAliasCount: -1 },
  ),
)
assert.deepEqual(records, original.map(expectedCurrentMark))
const petActionMarks = records.filter(mark => mark.config?.durationClock?.kind === 'petAction')
assert.deepEqual(
  petActionMarks
    .filter(mark => mark.config.durationClock.bind === 'source')
    .map(mark => [mark.id, mark.config.duration]),
  [
    ['mark_xueruoshuipao', 4],
    ['mark_pofang', 5],
  ],
)
let section

for (const line of ledger.split('\n')) {
  if (line.startsWith('## ')) section = line.slice(3)
  if (!line.startsWith('| ') || !line.includes('prerequisites-index.md#')) continue
  const row = line.match(/^\| (.+) \[`([^`]+)`\]\(prerequisites-index\.md#([^)]+)\) \| ([^|]+) \| (.+) \|$/)
  assert.ok(row, line)
  const [, name, id, anchor, proposal] = row
  assert.ok(groups.has(section), section)
  assert.ok(!seen.has(id), `Duplicate ${id}`)
  assert.equal(anchor, id)
  assert.ok(index.includes(`\n### ${anchor}\n`), `Missing evidence anchor for ${id}`)
  assert.equal(name, names[id]?.name || '无中文名', id)
  const mark = byId.get(id)
  assert.ok(mark, `Unknown mark ${id}`)
  if (section === '永久定义补查') {
    assert.notEqual(mark.config?.persistent, false, id)
    assert.match(proposal, /^永久/u, id)
  } else {
    assert.equal(mark.config?.persistent, false, id)
    const action = actionMigrations.get(id)
    const nextRound = nextRoundMigrations.get(id)
    if (action) {
      const { previousDuration, duration, durationClock } = action
      const actor = durationClock.bind === 'source' ? '施加者' : '持有人'
      assert.equal(proposal.trim().split('，')[0], `${previousDuration} → ${actor} ${duration}`, id)
    } else if (nextRound) {
      assert.equal(proposal.trim(), '2 → 全局 1（`nextRound`）', id)
    } else {
      assert.equal(mark.config.durationClock?.kind ?? 'globalRound', 'globalRound', id)
      assert.equal(Number(proposal.match(/^(?:全局 )?(\d+)/u)?.[1]), mark.config.duration, id)
    }
  }
  groups.get(section).push({ id, name, proposal })
  seen.add(id)
}

assert.equal(byId.size, 574)
assert.equal(records.length, byId.size)
assert.equal(timed.length, 136)
assert.deepEqual(
  new Set(timed.map(mark => mark.id)),
  new Set([...groups].filter(([title]) => title !== '永久定义补查').flatMap(([, rows]) => rows.map(row => row.id))),
)
assert.deepEqual(new Map([...groups].map(([title, rows]) => [title, rows.length])), expected)
assert.ok(ledger.includes(`| ${[...expected.values()].slice(0, 6).join(' | ')} | ${timed.length} |`))
const idsIn = title => groups.get(title).map(({ id }) => id)
const additional = new Set([
  'mark_pofang',
  'mark_shahezhili',
  ...unconditionalDenialMigrations.keys(),
  ...conditionalDenials.keys(),
  ...roleMigrations.keys(),
])
assert.deepEqual(new Set(idsIn('追加已迁移动作窗口')), additional)
assert.deepEqual(
  new Set([...idsIn('首批已迁移动作窗口'), ...idsIn('二批已迁移动作窗口')]),
  new Set([...shortlistMigrations.keys()].filter(id => !additional.has(id))),
)
assert.deepEqual(
  new Set(records.filter(mark => mark.effect?.includes('effect_mark_stun')).map(mark => mark.id)),
  new Set(unconditionalDenialMigrations.keys()),
)

// Scope each source assertion to a single effect body so a neighboring definition cannot satisfy it.
const samples = [
  [
    'shared/marks/mark-applications/skills-x-to-z.ts',
    'effect_skill_add_mark_xingzhihui_20',
    ['markOnHit(', 'targets.ownerPet', 'stack: 20'],
  ],
  [
    'shared/marks/mark-applications/skills-x-to-z.ts',
    'effect_skill_add_mark_xingzhihui_50',
    ['markOnHit(', 'targets.ownerPet', 'stack: 50'],
  ],
  [
    'shared/parameters/stack-trigger-probability.effect.ts',
    'effect_mark_increase_skill_trigger_rate_with_stack',
    ['EffectTrigger.OnMarkCreated', "tag: 'skill_effect_probability'", "operation: 'delta'", 'value: stack'],
  ],
  [
    'shared/marks/mark-applications/skills-x-to-z.ts',
    'effect_skill_add_mark_xunjie_1',
    ['markOnHit(', 'targets.ownerPet', 'mark_xunjie'],
  ],
  [
    'shared/marks/mark-applications/skills-a-to-g.ts',
    'effect_skill_add_mark_chuansuoweilai',
    ['markOnHit(', 'targets.ownerPet', 'mark_chuansuoweilai'],
  ],
  [
    'shared/marks/mark-applications/skills-a-to-g.ts',
    'effect_skill_add_mark_chihuan_1',
    ['markOnHit(', 'targets.ownerPet', 'mark_chihuan'],
  ],
  [
    'shared/marks/mark-applications/defense-break.ts',
    'effect_skill_add_mark_opponent_pofang_50',
    ['markOnHit(targets.opponentActive', "resolved.get('mark_pofang')", 'stack: 50'],
  ],
  [
    'shared/marks/mark-applications/opponent-a-to-g.ts',
    'effect_skill_add_mark_opponent_guanghuizhiying',
    ['markOnHit(', 'targets.opponentActive', 'mark_guanghuizhiying'],
  ],
  [
    'shared/attributes/skill-contributions.effect.ts',
    'effect_mark_priority_add_1',
    ['EffectTrigger.OnMarkCreated', "'priority', 'delta', 1", "'sourceMarkOrTargetSkill'"],
  ],
  [
    'shared/attributes/skill-contributions.effect.ts',
    'effect_mark_priority_reduce_1',
    ['EffectTrigger.OnMarkCreated', "'priority', 'delta', -1", "'sourceMarkOrTargetSkill'"],
  ],
  [
    'shared/attributes/attribute-contributions.effect.ts',
    'effect_mark_reduce_accuracy_50',
    ['EffectTrigger.OnMarkCreated', "targets.ownerPet.apply(ops.addAttributeModifier('accuracy', 'delta', -50))"],
  ],
  [
    'groups/pangpang/pangpang.effect.ts',
    'effect_skill_consume_drunk_to_set_accuracy_95_and_add_exin_to_both_for_3_turns',
    [
      'afterSkillCheck(',
      'hasAnyDrunk',
      'ops.setAccuracy(95)',
      'opponentActive.apply(ops.addMark(exinMark, { stack: 1, duration: 3 }))',
      'ownerPet.apply(ops.addMark(exinMark, { stack: 1, duration: 3 }))',
    ],
  ],
  [
    'shared/marks/mark-applications/skills-p-to-s.ts',
    'effect_skill_add_mark_shiming_10_percent',
    ["chanceToMarkOnHit(targets.ownerPet, resolved.get('mark_shiming')!, 10)"],
  ],
  [
    'shared/marks/mark-application-settings.effect.ts',
    'effect_emblem_decrease_shiming_duration_1',
    [
      'EffectTrigger.OnBeforeAddMark',
      'conditions.ownerReceivesMark',
      "applyingMark('mark_shiming')",
      'ops.setMarkDuration(2)',
    ],
  ],
  [
    'shared/skills/skill-power/passive-power.ts',
    'effect_mark_reduce_power_special',
    [
      'EffectTrigger.AfterUseSkillCheck',
      'conditions.ownerUsesSkill',
      "skillCategory('Special')",
      'ops.amplifyPower(0.5)',
    ],
  ],
  [
    'groups/badu/badu.effect.ts',
    'effect_skill_add_mark_self_fankangyishi_after_check',
    ['afterSkillCheck(', 'ops.addMark(fankang'],
  ],
  [
    'groups/badu/badu.effect.ts',
    'effect_mark_add_rage_10_on_hit_while_active',
    ['EffectTrigger.OnHit', 'conditions.ownerUsesSkill', 'ops.addRage(10)'],
  ],
  [
    'shared/damage/damage-modifiers/mark-modifiers.ts',
    'effect_mark_increase_damage_dealt_35_percent',
    ['EffectTrigger.OnBeforeCalculateDamage', 'changeDamagePercent(35)'],
  ],
  [
    'groups/palading/palading.effect.ts',
    'effect_mark_heal_self_35_percent_damage_dealt',
    ['EffectTrigger.OnDamage', '0.35'],
  ],
  [
    'groups/pangpang/pangpang.effect.ts',
    'effect_ability_add_5_rage_at_turn_end_if_weizui_or_lanzui',
    ['EffectTrigger.TurnEnd', 'WEIZUI', 'LANZUI', 'ops.addRage(5)'],
  ],
  [
    'groups/pangpang/pangpang.effect.ts',
    'effect_mark_add_mark_self_hunmi_for_2_turns_on_duration_end',
    ['EffectTrigger.OnMarkDurationEnd', 'duration: 2'],
  ],
  [
    'shared/skills/skill-power/added-power.ts',
    'effect_skill_add_power_20_per_pofang_turn',
    ['EffectTrigger.AfterUseSkillCheck', 'default: 20', "targetMarksById('mark_pofang')", 'mark.duration'],
  ],
  [
    'shared/damage/damage-modifiers/mark-modifiers.ts',
    'effect_mark_increase_damage_taken',
    [
      'EffectTrigger.OnBeforeCalculateDamage',
      'when: conditions.selfBeDamaged',
      'changeDamagePercent(sourceMarkStacks)',
    ],
  ],
  [
    'shared/skills/multihit.effect.ts',
    'effect_skill_multihit_by_shahezhili_turns',
    ['afterSkillCheck(', "ownerMarksById('mark_shahezhili')", 'mark.duration', 'legacyMultihit.setMultihit'],
  ],
  [
    'shared/skills/skill-disabling.effect.ts',
    'effect_mark_stun',
    ['EffectTrigger.BeforeUseSkillCheck', 'ops.disableContext()'],
  ],
  [
    'shared/rage/rage-assignment.effect.ts',
    'effect_mark_clear_rage_on_turn_start',
    ['EffectTrigger.TurnStart', 'conditions.ownerIsActive', 'ops.setRage(0)'],
  ],
  [
    'shared/skills/skill-outcome-sequences.effect.ts',
    'effect_mark_next_attack_damage_increase_50_percent_sure_hit',
    ['EffectTrigger.AfterUseSkillCheck', 'consumesStacks: 1', 'ops.amplifyPower(1.5)', 'ops.setSureHit(1)'],
  ],
  [
    'shared/damage/damage-sequences.effect.ts',
    'effect_mark_reduce_damage_taken_once',
    ['EffectTrigger.OnBeforeCalculateDamage', "consumesStacks: 'all'"],
  ],
]

for (const [file, effect, snippets] of samples) {
  const text = readPack(`src/effects/${file}`)
  const declaration = text.match(new RegExp(`^( +)${effect}:`, 'mu'))
  assert.ok(declaration, `${file}: ${effect}`)
  const body = text.slice(declaration.index).split(new RegExp(`\\n${declaration[1]}effect_`, 'u'), 1)[0]
  for (const snippet of snippets) assert.ok(body.includes(snippet), `${effect} missing ${snippet}`)
}
const skillEvents = readPack('src/effects/shared/skills/skill-events.ts')
assert.match(skillEvents, /when: conditions\.all\(conditions\.selfUsesSkill, \.\.\.requirements\)/u)
assert.match(skillEvents, /onSkillHit = onOwnSkill\(EffectTrigger\.OnHit\)/u)
assert.match(skillEvents, /afterSkillCheck = onOwnSkill\(EffectTrigger\.AfterUseSkillCheck\)/u)
const markApplications = readPack('src/effects/shared/marks/apply-mark.ts')
assert.match(markApplications, /return onSkillHit\(target\.apply\(ops\.addMark\(mark, options\)\)\)/u)
assert.match(
  markApplications,
  /onSkillHit\(target\.apply\(ops\.addMark\(mark, options\)\), conditions\.chance\(chance\)\)/u,
)
assert.match(
  readPack('src/effects/groups/kadunjiujiu_171/kadunjiujiu_171.effect.ts'),
  /ops\.addMark\(damageReduction, \{ stack: 50, duration: 3 \}\)/u,
)
assert.match(read('../../packages/battle/src/engine/mark.ts'), /mergedConfig\.persistent \? -1 : duration/u)
assert.deepEqual(
  new Set(records.filter(mark => mark.config?.persistent !== false && mark.config?.duration > 0).map(mark => mark.id)),
  new Set([
    'mark_mingzhongxiajiang',
    'mark_yanggong',
    'mark_busi',
    'mark_mingzhongtisheng',
    'mark_shanbi',
    'mark_shanbiwugong',
    'mark_zhuiluo',
    'mark_zhikong',
  ]),
)
for (const id of ['mark_exin', 'mark_shiming']) {
  assert.ok(byId.get(id).effect.includes('effect_mark_reduce_accuracy_50'), id)
}
const skillNames = parse(readPack('locales/zh-CN/skill.yaml'))
assert.equal(skillNames.skill_mouwangzhenpao.name, '哞王震炮')
assert.ok(ledger.includes(`海浪震炮、${skillNames.skill_mouwangzhenpao.name}`))
const contextSource = read('../../packages/battle/src/engine/context.ts')
assert.deepEqual(contextSource.match(/this\.petAccuracy = .*$/gmu), [
  'this.petAccuracy = skill.owner?.stat.accuracy || 100',
])
assert.match(contextSource, /updateHitResult\(\) \{[\s\S]*?\(this\.accuracy \/ 100\) \* \(this\.petAccuracy \/ 100\)/u)
const turnSource = read('../../packages/battle/src/engine/phase/turn.ts')
assert.match(
  turnSource,
  /new UseSkillContext\(context,[^\n]*\)[\s\S]*?EffectTrigger\.BeforeSort[\s\S]*?scheduled\.sort\(compareActions\)/u,
)
assert.match(turnSource, /case 'do-nothing':\s*scheduled\.push\(\{ player \}\)/u)
assert.match(
  turnSource,
  /for \(const \{ player, action \} of scheduled\) \{[\s\S]*?withMarkAction\([\s\S]*?updateActionMarks\(context, boundary\)/u,
)
assert.doesNotMatch(read('../../packages/battle/src/engine/phase/skill.ts'), /\bupdateActionMarks\b/u)
assert.match(turnSource, /EffectTrigger\.TurnEnd\)[\s\S]*?updateTurnMark\(context, battle\)/u)
assert.match(
  turnSource,
  /const allMarks = \[\s*\.\.\.battle\.marks,[^\n]*\n\s*\.\.\.battle\.playerA\.activePet\.marks,\s*\.\.\.battle\.playerB\.activePet\.marks,\s*\]/u,
)
const updateSource = read('../../packages/battle/src/engine/phase/MarkUpdatePhase.ts')
assert.match(
  updateSource,
  /startsNextRound\(mark\.config\.durationClock\) && !markInCountingRound\(mark, battle\.currentTurn\)\) return/u,
)
assert.match(
  updateSource,
  /const duration = requireBattleInteger\(durationForClock\(mark\),[^\n]+\)[\s\S]*?mark\.duration = Math\.max\(0, duration - 1\)[\s\S]*?const expired = requireBattleInteger\(remaining,[^\n]+\) <= 0[\s\S]*?removeExpiredMark\(context, mark,/u,
)

console.log(
  `${timed.length} 个限时 ID，${groups.get('永久定义补查').length} 个永久补查条目，${samples.length} 个效果样本 + 2 个永久覆盖源码检查均通过。`,
)
for (const [title, rows] of groups) {
  console.log(`${title} ${rows.length}`)
  if (title.endsWith('已迁移动作窗口')) {
    for (const { name, id } of rows) console.log(`  ${name} ${id}`)
  }
}

const clockSource = read('../../packages/battle/src/engine/markClock.ts')
assert.match(clockSource, /clock\?\.kind === 'globalRound' && clock\.start === 'nextRound'/u)
assert.match(clockSource, /firstEligibleRound = requireBattleInteger\(battle\.currentTurn \+ 1,/u)
assert.match(clockSource, /round >= \(mark\.firstEligibleRound \?\? 0\)/u)
assert.match(
  clockSource,
  /function markInCountingRound[\s\S]*?!mark\.actionClock[\s\S]*?round >= \(mark\.firstEligibleRound \?\? 0\)[\s\S]*?mark\.owner instanceof Pet \? mark\.owner\.isActive\(\)/u,
)
console.log(
  `${actionMigrations.size} 个常规行动窗口配置，34 个持有人绑定、2 个施加方绑定；${nextRoundMigrations.size} 个下回合起算配置。`,
)
console.log(
  '排序前读取命中、哞王震炮原名、等待进入排程、排程统一推进与下回合时钟门槛通过。施加方接续由引擎实战测试核对。',
)
