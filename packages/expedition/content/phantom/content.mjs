// Source rows are keyed by the *playable* PetConfig ID. 1567 and 1046
// have other moves and stats. Keep IDs stable for checkpoints and replays.
export const namespace = 'expedition-phantom'
export const speciesId = 'pet_yinglingdehuanshi'
export const manifest = {
  name: '@arcadia-eternity/expedition-phantom',
  version: '1.0.1',
  private: true,
  type: 'module',
  engines: { arcadia: '^6.29.0 || ^7.0.0' },
  arcadia: {
    formatVersion: 1,
    projectId: namespace,
    namespace,
    content: 'dist/content.json',
    sdkApi: 6,
    presentation: 'dist/presentation.json',
    effectArtifact: 'dist/arcadia-effects.json',
  },
  arcadiaDisplayName: { defaultLocale: 'zh-CN', names: { 'zh-CN': '影灵的幻视' } },
  dependencies: { '@arcadia-eternity/data-pack-base': '^6.13.0 || ^7.0.0' },
}
const ref = (kind, id) => ({ $ref: { projectId: namespace, kind, id } })
const behavior = id => ({ useId: id, definitionId: ref('behavior', id) })
const binding = (kind, id, resources) => ({ id, target: { kind, id }, ...resources })
const base = id => ({ namespace: 'base', id })
const species = {
  id: speciesId,
  num: 2561,
  element: 'Shadow',
  baseStats: { hp: 200, atk: 160, def: 180, spa: 165, spd: 180, spe: 160 },
  heightRange: [123, 128],
  weightRange: [53, 58],
  genderRatio: null,
  ability: [ref('mark', 'mark_ability_yingchu')],
  emblem: [ref('mark', 'mark_emblem_miying')],
  learnable_skills: [],
}
export const data = { species: [species], skills: [], marks: [], behaviors: [] }
const locale = {
  species: {
    [speciesId]: {
      name: '影灵的幻视',
      description: '不具有影灵兽的全部能力，但与影灵兽共享灵魂的诡异存在。自称“引路者”的它，究竟将我们引向何处呢……？',
    },
  },
  skill: {},
  mark: {},
}
export const presentation = {
  version: 2,
  defaultLocale: 'zh-CN',
  locales: { 'zh-CN': locale },
  bindings: [
    binding('species', speciesId, {
      icon: 'portrait',
      portrait: 'portrait',
      battle: { renderer: 'seer2-swf', source: 'fight', fallback: 'portrait' },
    }),
  ],
}
const native = { persistent: true, keepOnSwitchOut: true, destroyable: false }
function mark(id, name, description, config, behaviorId, icon, tags = [], effect = []) {
  data.marks.push({ id, config, tags, effect, behaviors: [behavior(behaviorId)] })
  locale.mark[id] = { name, description }
  presentation.bindings.push(binding('marks', id, { icon }))
}
mark(
  'mark_ability_yingchu',
  '影触',
  '免疫异常状态。被对方技能命中时生成一枚影钩，最多16枚。',
  native,
  'gain-hook-when-hit',
  base('mark:default-ability'),
  ['ability'],
  ['effect_mark_immune_status', 'effect_mark_immune_exceptional'],
)
mark(
  'mark_emblem_miying',
  '密影',
  '出场时使本方获得极暗领域。',
  native,
  'grant-darkness-on-entry',
  base('mark:default-emblem'),
  ['emblem'],
)
mark(
  'mark_yinggou',
  '影钩',
  '每枚影钩使攻击附加10点伤害，受到的攻击伤害减少10点，最多16枚。',
  { persistent: true, stackable: true, maxStacks: 16, stackStrategy: 'stack' },
  'attack-and-guard-per-hook',
  'icon-11906',
)
mark(
  'mark_anyingzhuizong',
  '暗影追踪',
  '下次出战时，每层受到50点固定伤害。对暗影系微弱的属性无效。',
  { persistent: true, maxStacks: 16, stackable: true, stackStrategy: 'replace', transferOnSwitch: true },
  'deal-50-per-hook-on-entry',
  'icon-11907',
)
mark(
  'mark_juewang',
  '绝望',
  '获得的能力强化变为能力弱化，无法恢复体力。',
  { persistent: false, duration: 4, stackable: true, stackStrategy: 'refresh' },
  'invert-boosts-and-prevent-healing',
  'icon-11908',
)
mark(
  'mark_jianlingyu',
  '极暗领域',
  '体力低于一半时，闪避率与双防值上升15%。',
  { persistent: true, transferOnSwitch: true, stackable: true, stackStrategy: 'refresh' },
  'boost-evasion-defenses-below-half',
  'icon-11909',
)
const moves = [
  // 18454
  [
    'anyingbianta',
    '暗影鞭挞',
    '20%使对方物防弱化1级',
    1,
    'Physical',
    60,
    5,
    95,
    '13_1_002',
    '13_1_003',
    'effect_skill_reduce_opponent_def_1_stage_20_percent',
  ],
  // 18455
  [
    'anyingqixi',
    '暗影气息',
    '30%使对方恐惧，若恐惧成功额外生成1枚影钩',
    5,
    'Special',
    60,
    10,
    95,
    '13_2_001',
    '13_2_002',
    'hook-on-fear',
  ],
  // 18456
  [
    'liuzhu',
    '流注',
    '注入暗影的魂流，提升1级物攻',
    10,
    'Status',
    0,
    10,
    100,
    '13_3_001',
    '13_3_002',
    'effect_skill_raise_atk_1_stage',
  ],
  // 18457
  [
    'gouhunlueduo',
    '勾魂掠夺',
    '随机生成3-5枚影钩',
    15,
    'Special',
    70,
    15,
    95,
    '13_2_001',
    '13_2_002',
    'gain-3-to-5-hooks',
  ],
  // 18458
  [
    'yunluo',
    '陨落',
    '自身影钩低于7枚时，附加对方体重的伤害，每造成100点伤害在回合末生成1枚影钩',
    20,
    'Physical',
    70,
    20,
    95,
    '13_1_003',
    '13_1_004',
    'weight-bonus-hooks-per-100',
  ],
  // 18459
  [
    'jingxianghongmo',
    '镜像虹膜',
    '消耗4枚影钩，每消耗1枚影钩，夺取对方随机1项能力强化状态的对称强化状态',
    25,
    'Status',
    0,
    20,
    100,
    '13_3_003',
    '13_3_004',
    'steal-mirrored-boosts-per-hook',
  ],
  // 18460
  [
    'anyingzhuizong',
    '暗影追踪',
    '使对方下一只出战精灵受到自身当前影钩数量×50点的固定伤害，对暗影系微弱属性无效',
    30,
    'Physical',
    75,
    20,
    95,
    '13_1_002',
    '13_1_003',
    'trap-next-entry-per-hook',
  ],
  // 18461
  [
    'xiezonghuyou',
    '邪宗护佑',
    '消耗自身当前的影钩，最多5枚，使对方相同数量回合内陷入绝望状态',
    35,
    'Status',
    0,
    35,
    100,
    '13_3_001',
    '13_3_002',
    'despair-per-hook',
  ],
  // 18462
  [
    'enian',
    '恶念',
    '消耗自身当前1/2体力，最多500点，使对方全能力各弱化1级，每扣除100点体力则生成1枚影钩',
    40,
    'Status',
    0,
    25,
    100,
    '13_3_003',
    '13_3_004',
    'pay-half-lower-all',
  ],
  // 18463
  [
    'heianhunpo',
    '黑暗魂魄',
    '生成2枚影钩，双方每阵亡1只精灵，则额外生成1枚影钩，每次最多生成8枚',
    45,
    'Physical',
    80,
    25,
    95,
    '13_1_002',
    '13_1_003',
    'gain-hooks-per-knockout',
  ],
  // 18464
  [
    'anyingcichang',
    '暗影磁场',
    '先制+1，每消耗1枚影钩有10%几率使对方力竭1回合，最多消耗10根',
    50,
    'Physical',
    100,
    35,
    95,
    '13_1_002',
    '13_1_003',
    'exhaust-per-hook',
  ],
  // 18465
  [
    'anyingcaijue',
    '暗影裁决',
    '若该回合造成的伤害超过240点则使自身物攻双防+1',
    55,
    'Physical',
    120,
    35,
    95,
    '13_1_003',
    '13_1_004',
    'boost-if-over-240',
  ],
  // 18466
  [
    'anyingzhimao',
    '暗影之矛',
    '附加自身损失体力1/2的固伤，恢复自身当前影钩数量×造成伤害×5%的血量',
    60,
    'Climax',
    175,
    100,
    100,
    '18466',
    '01_1_005',
    'lost-hp-bonus-hook-drain',
  ],
  // 18467
  [
    'shenanqixing',
    '深谙七星',
    '每消耗1枚影钩连击1次，最多连击7次',
    2001,
    'Special',
    30,
    25,
    95,
    '13_2_001',
    '13_2_002',
    'strike-per-hook',
  ],
  // 18468
  [
    'juewanglongzhao',
    '绝望笼罩',
    '清除对方能力强化状态，成功清除时使对方陷入绝望状态，持续4回合',
    2016,
    'Physical',
    120,
    35,
    95,
    '13_1_003',
    '13_1_004',
    'despair-if-boost-cleared',
  ],
  // 18469
  [
    'shenjingshuaijie',
    '神经衰竭',
    '自身每有2枚影钩随机弱化对方1级能力状态，每弱化1级能力后消耗1枚影钩',
    2021,
    'Status',
    0,
    30,
    100,
    '13_3_002',
    '13_3_003',
    'weaken-per-hook-pair',
  ],
  // 18470
  [
    'shenying',
    '神影',
    '不知名的王之影，造成的伤害不低于200点',
    2003,
    'Climax',
    200,
    100,
    100,
    '18466',
    '13_1_002',
    'minimum-200-direct-damage',
  ],
]
for (const [key, name, description, lv, category, power, rage, accuracy, sound, vfx, effect] of moves) {
  const id = 'skill_' + key
  const skill = { id, category, element: 'Shadow', power, rage, accuracy }
  if (category === 'Climax') skill.sureHit = true
  if (category === 'Status') skill.target = key === 'liuzhu' ? 'self' : 'opponent'
  if (key === 'anyingcichang') skill.priority = 1
  if (effect.startsWith('effect_skill_')) skill.effect = [effect]
  else skill.behaviors = [behavior(effect)]
  data.skills.push(skill)
  species.learnable_skills.push({ skill_id: ref('skill', id), level: Math.min(lv, 60), hidden: lv > 60 })
  locale.skill[id] = { name, description }
  // The 13_* MP3s match the base pack 03_* SHA-256 digests. Sound 18466 is absent from the source.
  const media = { vfx: base('skillVfx:' + vfx) }
  if (sound !== '18466') media.sfx = base('skillSound:' + sound.replace(/^13_/, '03_'))
  presentation.bindings.push(binding('skills', id, media))
}
mark(
  'mark_dark_guard',
  '极暗守护',
  '极暗领域生效期间，双防值上升15%。',
  { persistent: true },
  'raise-defenses-15-percent',
  'icon-11909',
)
