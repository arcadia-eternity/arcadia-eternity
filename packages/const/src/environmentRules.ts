import { dualElementsSchema } from './typeChart'
import { z } from 'zod'
import { DEFAULT_TIMER_CONFIG } from './timer'
import { resolveTeamSelectionConfig } from './teamSelection'
import { maxEquippedSkills, skillSlotsSchema } from './skillSlots'
import {
  declaredConstraintsSchema,
  ruleCollectionsSchema,
  constraintEditsSchema,
  teamConstraintsSchema,
} from './teamConstraints'
import { skillParameterPolicySchema } from './skillParameters'

const id = z
  .string()
  .min(1)
  .max(256)
  .regex(/^[^\p{Cc}]+$/u)
const ids = z
  .array(id)
  .max(10000)
  .refine(values => new Set(values).size === values.length, '重复的内容 ID')
export const eligibilitySchema = z.union([z.enum(['species', 'all', 'off']), ids])
export const enhancementSchema = z
  .object({
    mode: z.enum(['forbidden', 'suppressed', 'active']),
    minLevel: z.number().int().min(1).max(100).optional(),
    defaultBranches: ids.optional(),
    stages: ids.optional(),
    species: ids.optional(),
  })
  .strict()
export const inheritanceSchema = z
  .object({
    eligible: eligibilitySchema,
    pool: z
      .object({ mode: z.enum(['fallback', 'append', 'replace']), skills: ids })
      .strict()
      .optional(),
  })
  .strict()
export const defaultLearnsetLevel = 1
export const learnsetAdjustmentsSchema = z
  .array(
    z
      .object({
        species: id,
        source: z.enum(['normal', 'inherited']),
        skill: id,
        action: z.enum(['add', 'remove']),
        level: z.number().int().min(1).max(100).optional(),
      })
      .strict()
      .refine(
        row => row.level === undefined || (row.action === 'add' && row.source === 'normal'),
        '只有普通学习条目的新增操作能指定等级',
      ),
  )
  .max(10000)
  .refine(
    rows => new Set(rows.map(row => JSON.stringify([row.species, row.source, row.skill]))).size === rows.length,
    '同一物种、来源与技能只能调整一次',
  )

const reference = z
  .string()
  .min(1)
  .max(256)
  .regex(/^[a-zA-Z0-9_./:-]+$/)
export const environmentRuleReferenceLimit = 10000
const uniqueList = <T extends z.ZodType>(schema: T) =>
  z
    .array(schema)
    .max(environmentRuleReferenceLimit)
    .refine(value => new Set(value).size === value.length, '引用不能重复')
const allocation = z.int().min(0).max(255)
const spread = z.strictObject({
  hp: allocation,
  atk: allocation,
  def: allocation,
  spa: allocation,
  spd: allocation,
  spe: allocation,
})
const weight = z.int().min(1).max(10000).optional()
const draftSelectors = z
  .array(
    z.union([
      reference,
      z.strictObject({ allOf: uniqueList(reference).min(1).max(16) }),
      z.strictObject({ attacks: uniqueList(reference).min(1).max(64), element: reference.optional() }),
    ]),
  )
  .min(1)
  .max(128)
const randomDraft = z.strictObject({
  minDistinctElements: z.int().min(1).max(6),
  supportAttemptChance: z.number().min(0).max(1),
  retain: uniqueList(reference),
  conditions: z
    .array(
      z.strictObject({
        mark: reference,
        reliable: draftSelectors.optional(),
        optional: draftSelectors.optional(),
        relay: draftSelectors.optional(),
        benefitsFrom: draftSelectors,
        mutexGroup: id.optional(),
      }),
    )
    .max(128)
    .refine(rows => new Set(rows.map(row => row.mark)).size === rows.length, '联动条件重复'),
})
const randomBattleSet = z.strictObject({
  preset: reference.optional(),
  role: id.optional(),
  weight,
  evs: spread.refine(values => Object.values(values).reduce((sum, value) => sum + value, 0) <= 510).optional(),
  ivs: spread.refine(values => Object.values(values).every(value => value <= 120)).optional(),
  physical: z.boolean().optional(),
  special: z.boolean().optional(),
  draft: z
    .strictObject({
      counters: uniqueList(reference),
      offers: uniqueList(reference),
      reliable: uniqueList(reference),
      self: uniqueList(reference),
      needs: uniqueList(reference),
    })
    .optional(),
  name: id.optional(),
  level: z.int().min(1).max(100).optional(),
  nature: reference,
  skills: uniqueList(reference).min(1).max(maxEquippedSkills),
  ability: reference.optional(),
  emblem: reference.optional(),
  inheritedSkill: reference.optional(),
  enhancement: reference.optional(),
})
const randomBattlePool = z
  .array(
    z
      .strictObject({
        species: reference,
        name: id.optional(),
        level: z.int().min(1).max(100).optional(),
        group: reference.optional(),
        leadOnly: z.boolean().optional(),
        element: reference.optional(),
        elements: dualElementsSchema.optional(),
        weaknesses: uniqueList(reference).optional(),
        resistances: uniqueList(reference).optional(),
        presets: z
          .array(z.strictObject({ preset: reference, weight }))
          .min(1)
          .max(32)
          .refine(items => new Set(items.map(item => item.preset)).size === items.length)
          .optional(),
        sets: z.array(randomBattleSet).min(1).max(32).optional(),
      })
      .refine(entry => !!entry.sets !== !!entry.presets, '每个物种需要一组方案引用或完整配置'),
  )
  .max(10000)
  .refine(pool => new Set(pool.map(entry => entry.species)).size === pool.length, '随机池内的物种不能重复')

const contentSelection = z
  .object({
    species: uniqueList(reference).optional(),
    skills: uniqueList(reference).optional(),
    marks: uniqueList(reference).optional(),
  })
  .strict()

/** Portable rule data. Runtime consumers must explicitly support every declared capability. */
export const EnvironmentRulesSchema = z
  .object({
    schemaVersion: z.union([z.literal(1), z.literal(2)]),
    constraints: teamConstraintsSchema.optional(),
    mechanics: z
      .object({
        format: z.enum(['singles', 'doubles']).optional(),
        skillSlots: skillSlotsSchema.optional(),
        individualValueDefault: z.number().int().min(0).max(120).optional(),
        individualValues: z
          .object({ max: z.number().int().min(0).max(120) })
          .strict()
          .optional(),
        allowFaintSwitch: z.boolean().optional(),
        multiplicativeDamageBonuses: z.boolean().optional(),
        selfStatusUsesOpponentEvasion: z.boolean().optional(),
        baseEvasion: z.number().min(0).max(100).optional(),
        dualElements: z.boolean().optional(),
        fusion: z.boolean().optional(),
        combineMultihitPower: z.boolean().optional(),
        simultaneousSwitchSkills: z.boolean().optional(),
        timer: z
          .object({
            enabled: z.boolean(),
            turnTimeLimit: z.number().int().min(0).max(86400).optional(),
            totalTimeLimit: z.number().int().min(0).max(86400).optional(),
            animationPauseEnabled: z.boolean().optional(),
            maxAnimationDuration: z.number().int().min(1).max(20000).optional(),
          })
          .strict()
          .optional(),
        teamSelection: z
          .object({
            enabled: z.boolean(),
            mode: z.enum(['TEAM_SELECTION', 'FULL_TEAM', 'VIEW_ONLY']).optional(),
            minTeamSize: z.number().int().min(1).max(6).optional(),
            maxTeamSize: z.number().int().min(1).max(6).optional(),
            allowStarterSelection: z.boolean().optional(),
            showOpponentTeam: z.boolean().optional(),
            teamInfoVisibility: z.enum(['HIDDEN', 'BASIC', 'FULL']).optional(),
            timeLimit: z.number().int().min(0).max(86400).optional(),
          })
          .strict()
          .refine(value => (value.minTeamSize ?? 1) <= (value.maxTeamSize ?? 6), '最少出战数量不能大于最多出战数量')
          .optional(),
        inheritance: inheritanceSchema.optional(),
        enhancement: enhancementSchema.optional(),
        secondGenerationNatures: eligibilitySchema.optional(),
      })
      .strict()
      .optional(),
    skillParameters: skillParameterPolicySchema.optional(),
    matchups: z
      .object({
        table: reference.optional(),
        adjustments: z
          .array(z.object({ attack: reference, defense: reference, multiplier: z.number().nonnegative() }).strict())
          .max(50000)
          .refine(
            rows => new Set(rows.map(row => JSON.stringify([row.attack, row.defense]))).size === rows.length,
            '属性相克调整不能重复',
          )
          .optional(),
      })
      .strict()
      .optional(),
    learnsetAdjustments: learnsetAdjustmentsSchema.optional(),
    tier: z.literal('standard').optional(),
    allow: contentSelection.optional(),
    deny: contentSelection.optional(),
    team: z
      .object({
        minSize: z.number().int().min(1).max(6).optional(),
        maxSize: z.number().int().min(1).max(6).optional(),
        uniqueSpecies: z.boolean().optional(),
        randomPool: randomBattlePool.optional(),
        randomDraft: randomDraft.optional(),
      })
      .strict()
      .refine(value => !value.randomDraft || !!value.randomPool, '随机组队策略需要随机池')
      .refine(
        value => !value.randomDraft || value.randomDraft.minDistinctElements <= (value.maxSize ?? 6),
        '属性数量超过队伍上限',
      )
      .refine(
        value => value.minSize === undefined || value.maxSize === undefined || value.minSize <= value.maxSize,
        '队伍最小数量不能大于最大数量',
      )
      .optional(),
  })
  .strict()
  .refine(
    rules =>
      rules.schemaVersion === 2 ||
      (rules.team?.randomPool === undefined &&
        rules.mechanics === undefined &&
        rules.learnsetAdjustments === undefined &&
        rules.constraints === undefined &&
        rules.matchups === undefined &&
        rules.skillParameters === undefined),
    '玩法机制需要规则版本 2',
  )
  .refine(
    rules => rules.mechanics?.format !== 'doubles' || !rules.mechanics.teamSelection?.enabled,
    '双打不支持战前团队选择',
  )
export type EnvironmentRules = z.infer<typeof EnvironmentRulesSchema>

/** Only declared settings override the launcher's options. Each group inherits as a unit. */
export function resolveEnvironmentBattleOptions(rules?: Pick<EnvironmentRules, 'mechanics'>) {
  const {
    format,
    timer,
    teamSelection,
    multiplicativeDamageBonuses,
    selfStatusUsesOpponentEvasion,
    baseEvasion,
    dualElements,
    fusion,
    combineMultihitPower,
  } = rules?.mechanics ?? {}
  return {
    ...(format && { format }),
    ...(multiplicativeDamageBonuses !== undefined && { multiplicativeDamageBonuses }),
    ...(selfStatusUsesOpponentEvasion !== undefined && { selfStatusUsesOpponentEvasion }),
    ...(baseEvasion !== undefined && { baseEvasion }),
    ...(dualElements !== undefined && { dualElements }),
    ...(fusion !== undefined && { fusion }),
    ...(combineMultihitPower !== undefined && { combineMultihitPower }),
    ...(format !== 'doubles' && rules?.mechanics?.simultaneousSwitchSkills && { simultaneousSwitchSkills: true }),
    ...(timer && { timerConfig: { ...DEFAULT_TIMER_CONFIG, ...timer } }),
    ...(format === 'doubles'
      ? { teamSelection: { enabled: false, config: resolveTeamSelectionConfig() } }
      : teamSelection && {
          teamSelection: { enabled: teamSelection.enabled, config: resolveTeamSelectionConfig(teamSelection) },
        }),
  }
}

export function resolveEnvironmentTeam(rules?: Pick<EnvironmentRules, 'team' | 'mechanics'>) {
  const { minSize = 1, maxSize = 6, uniqueSpecies = false } = rules?.team ?? {}
  const selection = rules?.mechanics?.teamSelection
  const selectionMin =
    selection?.enabled && (selection.mode ?? 'TEAM_SELECTION') === 'TEAM_SELECTION' ? (selection.minTeamSize ?? 1) : 1
  const activeCount = rules?.mechanics?.format === 'doubles' ? 2 : 1
  return { minSize: Math.max(minSize, selectionMin, activeCount), maxSize, uniqueSpecies }
}

export function randomBattlePoolIssue(team?: EnvironmentRules['team']) {
  if (!team?.randomPool) return
  if (!team.randomPool.length) return '随机精灵池为空'
  const size = team.maxSize ?? 6
  const groups = new Set<string>()
  const reserves = new Set<string>()
  for (const entry of team.randomPool) {
    const group = entry.group ?? entry.species
    groups.add(group)
    if (!entry.leadOnly) reserves.add(group)
  }
  if (groups.size < size) return '随机精灵池的物种数不足以组成一队'
  if (reserves.size < size - 1) return '随机精灵池的非限定首发物种不足以组成一队'
}

type EnhancementPolicy = z.infer<typeof enhancementSchema>

export function resolveEnhancement(policy?: EnhancementPolicy) {
  const mode = policy?.mode === 'active' ? 'active' : 'suppressed'
  return { ...policy, mode } as const
}

export function allowsEnhancementRecord(
  policy: EnhancementPolicy | undefined,
  species: string,
  stage: string,
  level?: number,
) {
  return (
    policy?.mode !== 'active' ||
    ((policy.minLevel === undefined || (level !== undefined && level >= policy.minLevel)) &&
      (!policy.species || policy.species.includes(species)) &&
      (!policy.stages || policy.stages.includes(stage)))
  )
}

export function supportsEnhancementBranch(
  policy: EnhancementPolicy | undefined,
  species: { enhancementBranches?: readonly string[] },
  branch: string,
) {
  return (species.enhancementBranches ?? policy?.defaultBranches)?.includes(branch) ?? false
}

export function canUseEnhancementStage(
  policy: EnhancementPolicy | undefined,
  species: { id: string; enhancementBranches?: readonly string[] },
  level: number,
  stage: { id: string; branch: string },
) {
  return (
    policy?.mode === 'active' &&
    supportsEnhancementBranch(policy, species, stage.branch) &&
    allowsEnhancementRecord(policy, species.id, stage.id, level)
  )
}

export function resolveEnvironmentMechanics(rules?: Pick<EnvironmentRules, 'mechanics'>) {
  const mechanics = rules?.mechanics
  const max = mechanics?.individualValues?.max ?? 31
  return {
    individualValues: { max, defaultValue: mechanics?.individualValueDefault ?? Math.min(31, max) },
    allowFaintSwitch: mechanics?.format !== 'doubles' && (mechanics?.allowFaintSwitch ?? true),
    inheritance: mechanics?.inheritance ?? { eligible: 'off' as const },
    secondGenerationNatures: mechanics?.secondGenerationNatures ?? 'off',
    enhancement: resolveEnhancement(mechanics?.enhancement),
    skillSlots: mechanics?.skillSlots,
  }
}

const declarationFields = {
  constraints: declaredConstraintsSchema.optional(),
  collections: ruleCollectionsSchema.optional(),
}

/** Official species carry bare IDs, community species use their package namespace. */
export function speciesNamespace(id: string) {
  const separator = id.indexOf(':')
  return separator < 0 ? 'base' : id.slice(0, separator)
}

const speciesLimitsSchema = z
  .array(
    z
      .object({
        namespace: z.string().regex(/^[a-z0-9][a-z0-9_.-]{0,79}$/),
        allow: uniqueList(reference),
      })
      .strict()
      .refine(row => row.allow.every(id => speciesNamespace(id) === row.namespace), '例外精灵必须属于所选包'),
  )
  .max(256)
  .refine(rows => new Set(rows.map(row => row.namespace)).size === rows.length, '内容包重复')

export const IndependentEnvironmentRulesSchema = EnvironmentRulesSchema.safeExtend({
  ...declarationFields,
  speciesLimits: speciesLimitsSchema.optional(),
}).refine(
  value => (value.collections === undefined && value.speciesLimits === undefined) || value.schemaVersion === 2,
  '具名集合和按包参赛限制需要规则版本 2',
)

export type IndependentEnvironmentRules = z.infer<typeof IndependentEnvironmentRulesSchema>

/** A rule set supplied by a content package. */
export const EnvironmentRuleDeclarationSchema = EnvironmentRulesSchema.safeExtend({
  ...declarationFields,
  include: uniqueList(reference).max(128).optional(),
  constraintEdits: constraintEditsSchema.optional(),
}).refine(
  value =>
    (value.include === undefined && value.constraintEdits === undefined && value.collections === undefined) ||
    value.schemaVersion === 2,
  '规则集引用需要规则版本 2',
)

export const EnvironmentRequirementsSchema = z
  .object({
    engine: z.string().trim().min(1).max(128).optional(),
    sdk: z.string().trim().min(1).max(128).optional(),
    capabilities: uniqueList(z.string().regex(/^[a-zA-Z0-9_.:-]{1,128}$/)).optional(),
  })
  .strict()

export type EnvironmentRuleDeclaration = z.infer<typeof EnvironmentRuleDeclarationSchema>

export function parseRuleData<Schema extends z.ZodType>(schema: Schema, input: unknown): z.output<Schema> {
  const declaration = input === undefined ? { schemaVersion: 1 } : input
  const parsed = schema.safeParse(declaration)
  if (parsed.success) return parsed.data
  const unsupported = parsed.error.issues.some(issue => issue.path[0] === 'tier' || issue.path[0] === 'schemaVersion')
  const code = unsupported ? 'ENVIRONMENT_RULES_UNSUPPORTED' : 'ENVIRONMENT_RULES_INVALID'
  const detail = parsed.error.issues[0]?.path.join('.')
  throw Object.assign(new Error(detail ? code + ': ' + detail : code), { code })
}

export class RuleCompositionError extends Error {
  readonly code: string
  constructor(code: string, detail: string) {
    super(code + ': ' + detail.slice(0, 1600))
    this.code = code
  }
}
export function splitRuleDeclaration(input: unknown) {
  const {
    include = [],
    constraintEdits: edits = {},
    collections = [],
    ...rules
  } = parseRuleData(EnvironmentRuleDeclarationSchema, input)
  return { rules, include, edits, collections }
}

/** The package inspector and runtime compose rules from the same canonical catalog. */
export function readEnvironmentRuleSets(definitions: readonly unknown[]) {
  function invalid(detail: string): never {
    throw new RuleCompositionError('ENVIRONMENT_RULE_SET_INVALID', detail)
  }
  function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
  }
  const ids = new Set<string>()
  const ruleSets = []
  if (!Array.isArray(definitions) || definitions.length > 10000) invalid('规则集目录无效')
  for (const row of definitions) {
    if (
      !isRecord(row) ||
      typeof row.id !== 'string' ||
      !/^[A-Za-z0-9_./:-]{1,256}$/.test(row.id) ||
      !isRecord(row.rules) ||
      ids.has(row.id) ||
      (row.name !== undefined && (typeof row.name !== 'string' || row.name.length > 256))
    )
      invalid(isRecord(row) && typeof row.id === 'string' ? row.id : '规则集 ID 无效')
    const { rules, include, edits, collections } = splitRuleDeclaration(row.rules)
    const declaration = {
      ...rules,
      ...(collections.length && { collections }),
      ...(include.length && { include }),
      ...(Object.keys(edits).length && { constraintEdits: edits }),
    }
    ruleSets.push({ id: row.id, name: typeof row.name === 'string' ? row.name : row.id, rules: declaration })
    ids.add(row.id)
  }
  return ruleSets.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}
