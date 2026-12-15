// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import YAML from 'yaml'
import type { MarkSchemaType, SkillSchemaType } from '@arcadia-eternity/schema'
import { buildDisplayCatalog } from '@arcadia-eternity/pack-loader/native'
import { validateEnvironmentContent } from '../serverContentValidation'
import { SkillMarkRelationService, type EffectMarkRelations } from '../skillMarkRelationService'

const base = new URL('../../../../../packs/base/', import.meta.url)
const { effectMarkRelations: officialEffectMarkRelations } = JSON.parse(
  readFileSync(new URL('dist/catalog.json', base), 'utf8'),
) as { effectMarkRelations: EffectMarkRelations }
const manifest = JSON.parse(readFileSync(new URL('pack.json', base), 'utf8')) as {
  data: Record<'marks' | 'skills', string[]>
}
const read = <T>(file: string): T[] => YAML.parse(readFileSync(new URL(file, base), 'utf8'), { merge: true })
const index = <T extends { id: string }>(rows: T[]): Record<string, T> =>
  Object.fromEntries(rows.map(row => [row.id, row]))
const marks = index(manifest.data.marks.flatMap(file => read<MarkSchemaType>(`data/${file}`)))
const skills = index(manifest.data.skills.flatMap(file => read<SkillSchemaType>(`data/${file}`)))

describe('native effect presentation relations', () => {
  it('resolves current skill and reverse mark relations without executable effect definitions', () => {
    const service = new SkillMarkRelationService(skills, marks, officialEffectMarkRelations)
    for (const skillId of Object.keys(skills)) {
      const analysis = service.analyzeSkillMarkRelations(skillId)
      expect(analysis.totalRelations).toBe(analysis.relatedMarks.length)
      for (const relation of analysis.relatedMarks) expect(marks[relation.markId], relation.markId).toBeDefined()
    }
    expect(service.analyzeSkillMarkRelations('skill_shuiwenpingzhang').relatedMarks).toContainEqual(
      expect.objectContaining({ markId: 'mark_shuiwenpingzhang', relationType: 'adds' }),
    )
    expect(service.analyzeMarkSkillRelations('mark_shuiwenpingzhang')).toContain('skill_shuiwenpingzhang')
    expect(service.analyzeSkillMarkRelations('skill_zhengqihuishou').relatedMarks).toEqual([
      expect.objectContaining({ markId: 'mark_zhengliushui', relationType: 'adds' }),
      expect.objectContaining({ markId: 'mark_shuizhengqi', relationType: 'consumes' }),
    ])
    expect(service.analyzeMarkSkillRelations('mark_shuizhengqi')).toContain('skill_zhengqixihui')
  })

  it('keeps the same relations when public catalogs omit all skill effect references', () => {
    const { data } = JSON.parse(readFileSync(new URL('dist/content.json', base), 'utf8'))
    const display = buildDisplayCatalog(data, [], [], { effectMarkRelations: officialEffectMarkRelations })
    const wire = JSON.parse(JSON.stringify(display))
    validateEnvironmentContent(wire)
    const local = new SkillMarkRelationService(skills, marks, officialEffectMarkRelations)
    const remote = new SkillMarkRelationService(index(wire.skills), marks, wire.effectMarkRelations)
    const related = (service: SkillMarkRelationService, id: string) =>
      service.analyzeSkillMarkRelations(id).relatedMarks.map(({ markId, relationType }) => [markId, relationType])
    for (const skill of wire.skills) {
      expect(skill).not.toHaveProperty('effect')
      expect(related(remote, skill.id), skill.id).toEqual(related(local, skill.id))
    }
    expect(remote.analyzeMarkSkillRelations('mark_shuizhengqi')).toContain('skill_zhengqihuishou')
    remote.updateData(index(wire.skills), marks, officialEffectMarkRelations)
    expect(related(remote, 'skill_zhengqihuishou')).toEqual([])
  })

  it('refreshes cached relations when the available marks or native relation metadata change', () => {
    const service = new SkillMarkRelationService(skills, marks, officialEffectMarkRelations)
    expect(service.analyzeSkillMarkRelations('skill_shuiwenpingzhang').relatedMarks.length).toBeGreaterThan(0)
    const omitted = { ...marks }
    delete omitted.mark_shuiwenpingzhang
    service.updateData(skills, omitted)
    expect(service.analyzeSkillMarkRelations('skill_shuiwenpingzhang').relatedMarks).not.toContainEqual(
      expect.objectContaining({ markId: 'mark_shuiwenpingzhang' }),
    )
    service.updateData(skills, marks, {})
    expect(service.analyzeSkillMarkRelations('skill_shuiwenpingzhang').relatedMarks).toEqual([])
  })
})
