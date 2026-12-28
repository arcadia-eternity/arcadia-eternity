import { assertServerProtocol } from './serverProtocol'
import { environmentPaths } from '@arcadia-eternity/protocol'
import { validateEnvironmentRules } from '@arcadia-eternity/content-sdk/environment-rules'
import {
  resolveSkillParameters,
  markRelationTypes,
  markTargets,
  skillParameterCatalogSchema,
  validateElementReferences,
  readEnhancementStages,
  readNatureCatalog,
} from '@arcadia-eternity/const'
import { toRaw } from 'vue'
import { z } from 'zod'
import {
  contentLocaleIds,
  BattleRendererSchema,
  isContentLocaleField,
  contentLocaleCollection,
  LearnableSkillSchema,
  LocalizedPackageNameSchema,
  SpeciesSchema,
  SkillSchema,
  ShieldColorSchema,
  MarkConfigSchema,
  MarkSchema,
} from '@arcadia-eternity/schema'
import type { ServerEnvironmentContent, ServerEnvironmentDescriptor } from '@arcadia-eternity/protocol'

// The display catalog is already resolved. Require the fields that consumers read directly.
const speciesFields = SpeciesSchema.shape
const statFields = speciesFields.baseStats.unwrap().shape
const DisplaySpeciesSchema = SpeciesSchema.safeExtend({
  num: speciesFields.num.unwrap(),
  element: speciesFields.element.in.unwrap(),
  baseStats: z.object({
    hp: statFields.hp.unwrap(),
    atk: statFields.atk.unwrap(),
    spa: statFields.spa.unwrap(),
    def: statFields.def.unwrap(),
    spd: statFields.spd.unwrap(),
    spe: statFields.spe.unwrap(),
  }),
  genderRatio: speciesFields.genderRatio.unwrap(),
  heightRange: speciesFields.heightRange.unwrap(),
  weightRange: speciesFields.weightRange.unwrap(),
  learnable_skills: z.array(
    LearnableSkillSchema.extend({
      level: LearnableSkillSchema.shape.level.unwrap(),
      hidden: LearnableSkillSchema.shape.hidden.unwrap(),
    }),
  ),
  ability: speciesFields.ability.unwrap(),
  emblem: speciesFields.emblem.unwrap(),
})
const skillFields = SkillSchema.shape
const DisplaySkillSchema = SkillSchema.extend({
  element: skillFields.element.unwrap(),
  category: skillFields.category.unwrap(),
  power: skillFields.power.unwrap(),
  rage: skillFields.rage.unwrap(),
  accuracy: skillFields.accuracy.unwrap(),
  sureHit: skillFields.sureHit.unwrap(),
  sureCrit: skillFields.sureCrit.unwrap(),
  ignoreShield: skillFields.ignoreShield.unwrap(),
  ignoreOpponentStageStrategy: skillFields.ignoreOpponentStageStrategy.unwrap(),
  tags: skillFields.tags.unwrap(),
})
const markConfigFields = MarkConfigSchema.shape
const DisplayMarkSchema = MarkSchema.extend({
  config: MarkConfigSchema.extend({
    duration: markConfigFields.duration.unwrap(),
    persistent: markConfigFields.persistent.unwrap(),
    maxStacks: markConfigFields.maxStacks.unwrap(),
    stackable: markConfigFields.stackable.unwrap(),
    stackStrategy: markConfigFields.stackStrategy.unwrap(),
    destroyable: markConfigFields.destroyable.unwrap(),
    isShield: markConfigFields.isShield.unwrap(),
    keepOnSwitchOut: markConfigFields.keepOnSwitchOut.unwrap(),
    transferOnSwitch: markConfigFields.transferOnSwitch.unwrap(),
    inheritOnFaint: markConfigFields.inheritOnFaint.unwrap(),
  }).optional(),
})

const HASH = /^[a-f0-9]{64}$/
const identifier = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= 256
function invalid(): never {
  throw new Error('服务器环境内容格式不正确或超过限制')
}

/** Bound all untrusted JSON, including ignored properties, before schema traversal or formatting. */
export function validateMetadataTree(value: unknown): void {
  let nodes = 0
  const visit = (item: unknown, depth: number, resourceList = false) => {
    if (++nodes > 500_000 || depth > 16) invalid()
    if (typeof item === 'string') {
      if (item.length > 16_384) invalid()
      return
    }
    if (item === null || typeof item === 'boolean') return
    if (typeof item === 'number') {
      if (!Number.isFinite(item)) invalid()
      return
    }
    if (Array.isArray(item)) {
      // Resource catalogs grow with content. The total node and transport byte budgets still apply.
      if (item.length > 20_000 && !resourceList) invalid()
      for (const value of item) visit(value, depth + 1)
      return
    }
    if (!item || typeof item !== 'object') invalid()
    const entries = Object.entries(item)
    if (entries.length > 20_000) invalid()
    for (const [key, value] of entries) {
      if (key.length > 256 || ['__proto__', 'prototype', 'constructor'].includes(key)) invalid()
      visit(value, depth + 1, ['resources', 'remoteResources', 'files', 'remote'].includes(key))
    }
  }
  visit(value, 0)
}

export function validateEnvironmentDescriptor(value: unknown): asserts value is ServerEnvironmentDescriptor {
  validateMetadataTree(value)
  const descriptor = value as ServerEnvironmentDescriptor
  assertServerProtocol(descriptor?.protocolVersion, '服务器环境协议不兼容')
  if (descriptor.runtime?.kind !== 'native-v4') throw new Error('服务器环境协议不兼容')
  const colors = descriptor.shieldColors
  if (
    colors !== undefined &&
    (!colors ||
      typeof colors !== 'object' ||
      Array.isArray(colors) ||
      Object.entries(colors).some(([id, color]) => !identifier(id) || !ShieldColorSchema.safeParse(color).success))
  )
    invalid()
  if (descriptor.environmentId !== undefined && !identifier(descriptor.environmentId)) invalid()
  if (
    descriptor.previousEnvironmentIds !== undefined &&
    (!Array.isArray(descriptor.previousEnvironmentIds) || !descriptor.previousEnvironmentIds.every(identifier))
  )
    invalid()
  if (descriptor.environmentName !== undefined && !identifier(descriptor.environmentName)) invalid()
  if (
    descriptor.environmentVersion !== undefined &&
    (typeof descriptor.environmentVersion !== 'string' || !HASH.test(descriptor.environmentVersion))
  )
    invalid()
  if (descriptor.gameplayRevision !== undefined && !HASH.test(descriptor.gameplayRevision)) invalid()
  if (descriptor.rules !== undefined) validateEnvironmentRules(toRaw(descriptor.rules))
  if (descriptor.matchmakingEnabled !== undefined && typeof descriptor.matchmakingEnabled !== 'boolean') invalid()
  if (
    descriptor.matchmakingPriority !== undefined &&
    (!Number.isSafeInteger(descriptor.matchmakingPriority) || descriptor.matchmakingPriority < 0)
  )
    invalid()
  if (descriptor.isDefault !== undefined && typeof descriptor.isDefault !== 'boolean') invalid()
  if (descriptor.executionPolicy !== undefined && !['server', 'peer'].includes(descriptor.executionPolicy)) invalid()
  if (descriptor.peerRevision !== undefined && !identifier(descriptor.peerRevision)) invalid()
  if (!HASH.test(descriptor.id) || !HASH.test(descriptor.resourceRevision)) invalid()
  if (
    descriptor.runtime?.kind !== 'native-v4' ||
    !identifier(descriptor.runtime.contentRevision) ||
    !identifier(descriptor.runtime.coreBuildId) ||
    !identifier(descriptor.runtime.registryBuildId)
  )
    invalid()
  if (
    !Array.isArray(descriptor.packages) ||
    descriptor.packages.length > 256 ||
    !Array.isArray(descriptor.resources) ||
    (descriptor.remoteResources !== undefined && !Array.isArray(descriptor.remoteResources))
  )
    invalid()
  const projects = new Set<string>()
  const namespaces = new Set<string>()
  for (const pkg of descriptor.packages) {
    if (
      !pkg ||
      !identifier(pkg.projectId) ||
      !identifier(pkg.namespace) ||
      !identifier(pkg.name) ||
      !identifier(pkg.version) ||
      (pkg.displayName !== undefined && !LocalizedPackageNameSchema.safeParse(pkg.displayName).success) ||
      projects.has(pkg.projectId) ||
      namespaces.has(pkg.namespace)
    )
      invalid()
    projects.add(pkg.projectId)
    namespaces.add(pkg.namespace)
  }
  for (const item of [...descriptor.resources, ...(descriptor.remoteResources ?? [])]) {
    if (item?.tags !== undefined && (!Array.isArray(item.tags) || !item.tags.every(identifier))) invalid()
  }
  const resources = new Set<string>()
  for (const item of descriptor.resources) {
    if (
      !item ||
      !identifier(item.projectId) ||
      !identifier(item.id) ||
      !identifier(item.variant) ||
      !identifier(item.mime) ||
      !HASH.test(item.sha256) ||
      !Number.isSafeInteger(item.bytes) ||
      item.bytes < 1 ||
      item.bytes > 64 * 1024 * 1024
    )
      invalid()
    const key = `${item.projectId}/${item.id}/${item.variant}`
    if (resources.has(key)) invalid()
    resources.add(key)
    if (item.url !== environmentPaths.asset(descriptor.id, item.sha256)) throw new Error('服务器展示资源地址无效')
  }
  const remote = new Set<string>()
  for (const item of descriptor.remoteResources ?? []) {
    if (!item || !identifier(item.projectId) || !identifier(item.id) || typeof item.url !== 'string') invalid()
    if (item.sha256 !== undefined && (typeof item.sha256 !== 'string' || !HASH.test(item.sha256))) invalid()
    const key = `${item.projectId}/${item.id}`
    if (remote.has(key)) invalid()
    remote.add(key)
    const url = new URL(item.url)
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.hash)
      throw new Error('服务器远程资源地址无效')
  }
}

export function validateEnvironmentContent(
  value: unknown,
  { includeRuleDetails = false } = {},
): asserts value is ServerEnvironmentContent {
  validateMetadataTree(value)
  const content = value as ServerEnvironmentContent
  if (
    !content ||
    Object.keys(content).some(
      key =>
        ![
          'species',
          'skills',
          'marks',
          'locales',
          'skillParameters',
          'natures',
          'enhancements',
          'elements',
          'matchupTables',
          'effectIds',
          'effectMarkRelations',
        ].includes(key),
    )
  )
    invalid()
  if (content.effectIds !== undefined && (!Array.isArray(content.effectIds) || !content.effectIds.every(identifier)))
    invalid()
  if (content.effectMarkRelations !== undefined) {
    const relations = content.effectMarkRelations
    if (!relations || typeof relations !== 'object' || Array.isArray(relations)) invalid()
    for (const [id, rows] of Object.entries(relations))
      if (
        !identifier(id) ||
        !Array.isArray(rows) ||
        rows.some(
          row =>
            !row ||
            !identifier(row.markId) ||
            (row.isShield !== undefined && typeof row.isShield !== 'boolean') ||
            (row.stackAmounts !== undefined &&
              (!Array.isArray(row.stackAmounts) ||
                !row.stackAmounts.length ||
                row.stackAmounts.some((amount: unknown) => amount !== 'default' && !Number.isSafeInteger(amount)))) ||
            !Object.values(markRelationTypes).includes(row.relationType) ||
            (row.from !== undefined && (row.relationType !== 'transfers' || !markTargets.includes(row.from))) ||
            (row.target !== undefined && !markTargets.includes(row.target)),
        )
      )
        invalid()
  }
  if (content.skillParameters !== undefined)
    resolveSkillParameters(skillParameterCatalogSchema.parse(content.skillParameters))
  readEnhancementStages(content.enhancements)
  if (content.elements !== undefined || content.matchupTables !== undefined) validateElementReferences(content)
  if (content.natures !== undefined) readNatureCatalog(content.natures)
  const rows = [content.species, content.skills, content.marks]
  const schemas = [DisplaySpeciesSchema, DisplaySkillSchema, DisplayMarkSchema]
  const ids = rows.map((items, index) => {
    if (!Array.isArray(items) || items.length > 20_000) invalid()
    const seen = new Set<string>()
    const schema = schemas[index]
    // Public skill/mark records carry display data only. Unknown fields cannot become an extension API.
    const allowed = new Set([
      ...Object.keys(schema.shape).filter(
        key => includeRuleDetails || (key !== 'effect' && (index !== 2 || key !== 'config')),
      ),
      'name',
      'description',
    ])
    for (const item of items) {
      if (item?.presentation?.battle && !BattleRendererSchema.safeParse(item.presentation.battle.renderer).success)
        throw new Error('服务器展示能力不兼容')
      if (!item || !identifier(item.id) || seen.has(item.id) || !schema.safeParse(item).success) invalid()
      if (Object.keys(item).some(key => !allowed.has(key))) invalid()
      if (
        ('name' in item && typeof item.name !== 'string') ||
        ('description' in item && typeof item.description !== 'string')
      )
        invalid()
      seen.add(item.id)
    }
    return seen
  })
  for (const species of content.species) {
    for (const skill of species.inheritance?.skills ?? []) if (!ids[1].has(skill)) invalid()
    for (const skill of species.learnable_skills) if (!ids[1].has(skill.skill_id)) invalid()
    for (const mark of [...species.ability, ...species.emblem]) if (!ids[2].has(mark)) invalid()
  }
  if (content.locales) {
    const { defaultLocale, bundles } = content.locales
    if (
      !identifier(defaultLocale) ||
      !bundles ||
      typeof bundles !== 'object' ||
      Array.isArray(bundles) ||
      Object.keys(bundles).length > 32
    )
      invalid()
    const idsByCollection = contentLocaleIds(content)
    for (const [language, namespaces] of Object.entries(bundles)) {
      if (!identifier(language) || !namespaces || typeof namespaces !== 'object' || Array.isArray(namespaces)) invalid()
      for (const [namespace, entries] of Object.entries(namespaces)) {
        const collection = contentLocaleCollection(namespace)
        if (!collection || !entries || typeof entries !== 'object' || Array.isArray(entries)) invalid()
        const known = idsByCollection[collection]
        for (const [id, fields] of Object.entries(entries)) {
          if (!known.has(id) || !fields || typeof fields !== 'object' || Array.isArray(fields)) invalid()
          for (const [key, field] of Object.entries(fields))
            if (!isContentLocaleField(namespace, key) || typeof field !== 'string') invalid()
        }
      }
    }
  }
}
