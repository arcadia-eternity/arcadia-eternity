import type { SkillSchemaType, MarkSchemaType } from '@arcadia-eternity/schema'
import { compileRichDescription } from '@/i18n/richDescription'
import { contentLanguage, serverText } from '@/i18n/serverContent'
import {
  skillMarkRelationKey,
  markRelationTypes,
  matchesMarkRelation,
  type MarkOperation,
  type MarkRelationFilter,
  type EffectMarkRelation,
  type EffectMarkRelations,
} from '@arcadia-eternity/const'

export type { EffectMarkRelations }
const operations = new Map(
  Object.entries(markRelationTypes).map(([operation, type]) => [type, operation as MarkOperation]),
)

export interface SkillMarkRelation {
  markId: string
  relationType: EffectMarkRelation['relationType'] | 'tags' | 'references'
  from?: EffectMarkRelation['from']
  target?: EffectMarkRelation['target']
  confidence: number // 0-1, 关联度
  source: 'effect' | 'tags' | 'manual'
  effectId?: string
  description?: string
}

export interface SkillMarkAnalysis {
  skillId: string
  relatedMarks: SkillMarkRelation[]
  totalRelations: number
}

export class SkillMarkRelationService {
  private skillsData: Record<string, SkillSchemaType> = {}
  private marksData: Record<string, MarkSchemaType> = {}

  // 缓存分析结果
  private analysisCache = new Map<string, { description?: string; analysis: SkillMarkAnalysis }>()

  private nativeEffectRelations: EffectMarkRelations

  constructor(
    skillsData: Record<string, SkillSchemaType>,
    marksData: Record<string, MarkSchemaType>,
    nativeEffectRelations: EffectMarkRelations = {},
  ) {
    this.nativeEffectRelations = nativeEffectRelations
    this.skillsData = skillsData
    this.marksData = marksData
  }

  skillMarkRelations(skillId: string, filter: MarkRelationFilter = {}) {
    const skill = this.skillsData[skillId]
    if (!skill) return []
    const key = skillMarkRelationKey(skillId)
    return [...(skill.effect ?? []), key].flatMap(id => {
      if (!Object.hasOwn(this.nativeEffectRelations, id)) return []
      return this.nativeEffectRelations[id].flatMap(row => {
        const operation = operations.get(row.relationType)
        if (!operation || !Object.hasOwn(this.marksData, row.markId)) return []
        const relation = { ...row, operation, effectId: id === key ? undefined : id }
        const mark = this.marksData[row.markId]
        const traits = mark.config ? mark : { tags: mark.tags, config: { isShield: row.isShield } }
        return matchesMarkRelation(relation, filter, traits) ? [relation] : []
      })
    })
  }

  hasMarkRelation(filter: MarkRelationFilter) {
    return (skillId: string) => this.skillMarkRelations(skillId, filter).length > 0
  }

  analyzeSkillMarkRelations(skillId: string): SkillMarkAnalysis {
    const skill = this.skillsData[skillId]
    if (!skill) {
      return { skillId, relatedMarks: [], totalRelations: 0 }
    }
    const description = skillId.includes(':') ? serverText('skill', skillId, 'description') : undefined
    const cached = this.analysisCache.get(skillId)
    if (cached && cached.description === description) return cached.analysis

    const relations: SkillMarkRelation[] = []

    for (const relation of this.skillMarkRelations(skillId)) {
      const { effectId } = relation
      const prefix = effectId ? `通过效果 ${effectId} ` : ''
      const presentation = {
        adds: { confidence: 0.9, description: `${prefix}添加印记` },
        removes: { confidence: 0.8, description: `${prefix}移除印记` },
        consumes: { confidence: 0.7, description: `${prefix}消耗印记层数` },
        modifies: { confidence: 0.65, description: `${prefix}修改印记` },
        transfers: { confidence: 0.8, description: `${prefix}转移印记` },
        checks: { confidence: 0.6, description: `${prefix}检查印记` },
      }[relation.relationType]
      relations.push({ ...relation, ...presentation, source: 'effect', effectId })
    }

    // Community behaviors aren't evaluated when preparing a public catalog.
    // Keep author links display-only, without inferring operations or targets.
    if (description?.includes('<mark>')) {
      const references = new Set<string>()
      try {
        compileRichDescription(description, contentLanguage.value, references)
      } catch {
        references.clear()
      }
      for (const markId of references) {
        if (!Object.hasOwn(this.marksData, markId) || relations.some(row => row.markId === markId)) continue
        relations.push({ markId, relationType: 'references', confidence: 0.8, source: 'manual' })
      }
    }

    if (skill.tags && skill.tags.length > 0) {
      const tagRelations = this.analyzeTagsForMarks(skill.tags)
      relations.push(
        ...tagRelations.filter(
          tag => !relations.some(row => row.relationType === 'references' && row.markId === tag.markId),
        ),
      )
    }

    // 去重和排序
    const uniqueRelations = this.deduplicateRelations(relations)
    uniqueRelations.sort((a, b) => b.confidence - a.confidence)

    const analysis: SkillMarkAnalysis = {
      skillId,
      relatedMarks: uniqueRelations,
      totalRelations: uniqueRelations.length,
    }

    // 缓存结果
    this.analysisCache.set(skillId, { description, analysis })
    return analysis
  }

  /**
   * 基于标签分析印记关联
   */
  private analyzeTagsForMarks(skillTags: string[]): SkillMarkRelation[] {
    const relations: SkillMarkRelation[] = []

    for (const [markId, mark] of Object.entries(this.marksData)) {
      if (!mark.tags) continue

      // 计算标签重叠度
      const commonTags = skillTags.filter(tag => mark.tags!.includes(tag))
      if (commonTags.length > 0) {
        const confidence = Math.min(0.6, commonTags.length * 0.2) // 基于标签的关联度较低
        relations.push({
          markId,
          relationType: 'tags',
          confidence,
          source: 'tags',
          description: `共享标签: ${commonTags.join(', ')}`,
        })
      }
    }

    return relations
  }

  /**
   * 去重关联关系
   */
  private deduplicateRelations(relations: SkillMarkRelation[]): SkillMarkRelation[] {
    const seen = new Map<string, SkillMarkRelation>()

    for (const relation of relations) {
      const key = `${relation.markId}-${relation.relationType}`
      const existing = seen.get(key)

      if (!existing || relation.confidence > existing.confidence) {
        seen.set(key, relation)
      }
    }

    return Array.from(seen.values())
  }

  /**
   * 获取印记的相关技能
   */
  analyzeMarkSkillRelations(markId: string): string[] {
    const relatedSkills: string[] = []

    for (const skillId of Object.keys(this.skillsData)) {
      const analysis = this.analyzeSkillMarkRelations(skillId)
      if (analysis.relatedMarks.some(r => r.markId === markId)) {
        relatedSkills.push(skillId)
      }
    }

    return relatedSkills
  }

  /**
   * 清除缓存
   */
  clearCache(): void {
    this.analysisCache.clear()
  }

  /**
   * 更新数据并清除缓存
   */
  updateData(
    skillsData: Record<string, SkillSchemaType>,
    marksData: Record<string, MarkSchemaType>,
    nativeEffectRelations = this.nativeEffectRelations,
  ): void {
    this.skillsData = skillsData
    this.marksData = marksData
    this.nativeEffectRelations = nativeEffectRelations
    this.clearCache()
  }
}
