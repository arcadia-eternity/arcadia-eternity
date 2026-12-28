// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import YAML from 'yaml'
import type { MarkSchemaType, SkillSchemaType } from '@arcadia-eternity/schema'
import { buildDisplayCatalog } from '@arcadia-eternity/pack-loader/native'
import { setServerContentText } from '@/i18n/serverContent'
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
  it('shows explicit community links without inventing operations or duplicating known relations', () => {
    const id = 'example:skill_fire'
    const skill = { ...skills.skill_huohai!, id, tags: [] }
    const service = new SkillMarkRelationService({ [id]: skill }, marks, officialEffectMarkRelations)
    const display = (description: string) => {
      setServerContentText({ species: [], skills: [{ ...skill, description }], marks: [] })
      return service.analyzeSkillMarkRelations(id).relatedMarks
    }
    try {
      const links = display(
        '<mark>mark_shaoshang</mark> <mark>mark_liuxie</mark> <mark>mark_liuxie</mark> <mark>missing</mark>',
      )
      expect(links.map(row => [row.markId, row.relationType])).toEqual([
        ['mark_shaoshang', 'adds'],
        ['mark_liuxie', 'references'],
      ])
      expect(service.skillMarkRelations(id, { markId: 'mark_liuxie' })).toEqual([])
      expect(service.analyzeMarkSkillRelations('mark_liuxie')).toEqual([id])
      expect(display('<mark>mark_liuxie</mark><bad>x</bad>')).toHaveLength(1)
      expect(display('流血')).toHaveLength(1)
    } finally {
      setServerContentText(null)
    }
  })

  it('resolves current skill and reverse mark relations without executable effect definitions', () => {
    const service = new SkillMarkRelationService(skills, marks, officialEffectMarkRelations)
    for (const skillId of Object.keys(skills)) {
      const analysis = service.analyzeSkillMarkRelations(skillId)
      expect(analysis.totalRelations).toBe(analysis.relatedMarks.length)
      for (const relation of analysis.relatedMarks) expect(marks[relation.markId], relation.markId).toBeDefined()
    }
    expect(service.analyzeSkillMarkRelations('skill_huohai').relatedMarks).toContainEqual(
      expect.objectContaining({ markId: 'mark_shaoshang', relationType: 'adds' }),
    )
    expect(service.analyzeMarkSkillRelations('mark_shaoshang')).toContain('skill_huohai')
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
    const remote = new SkillMarkRelationService(index(wire.skills), index(wire.marks), wire.effectMarkRelations)
    const related = (service: SkillMarkRelationService, id: string) =>
      service.analyzeSkillMarkRelations(id).relatedMarks.map(({ markId, relationType }) => [markId, relationType])
    for (const skill of wire.skills) {
      expect(skill).not.toHaveProperty('effect')
      expect(related(remote, skill.id), skill.id).toEqual(related(local, skill.id))
      const operations = (service: SkillMarkRelationService) =>
        service
          .skillMarkRelations(skill.id)
          .map(({ markId, operation, from, target }) => [markId, operation, from, target])
      expect(operations(remote), skill.id).toEqual(operations(local))
    }
    expect(
      remote
        .skillMarkRelations('skill_ganjuebaoli', { operation: 'add', target: 'opponent' })
        .map(row => row.markId)
        .sort(),
    ).toEqual(['mark_shiqutingjue', 'mark_shiquweijue', 'mark_shiquxiujue'])
    expect(remote.skillMarkRelations('skill_huiwuchouda', { operation: 'check', target: 'opponent' })).toHaveLength(3)
    expect(remote.hasMarkRelation({ operation: 'add', markId: 'mark_fansheguike' })('skill_fansheguike')).toBe(true)
    expect(remote.hasMarkRelation({ operation: 'add', markId: 'mark_hanbinghujia' })('skill_hanbinghujia')).toBe(true)
    expect(remote.hasMarkRelation({ operation: 'consume', target: 'hitTarget' })('skill_zhengqihuishou')).toBe(true)
    expect(remote.hasMarkRelation({ operation: 'consume', target: 'self' })('skill_zhengqihuishou')).toBe(false)
    const shields = { operation: 'remove', target: 'skillTarget', mark: { isShield: true } } as const
    const removed = (service: SkillMarkRelationService) =>
      service.skillMarkRelations('skill_qusedanji', shields).map(row => row.markId)
    expect(removed(remote)).toEqual(removed(local))
    expect(removed(remote)).toContain('mark_xuezhiwaiyi')
    expect(remote.analyzeMarkSkillRelations('mark_xuezhiwaiyi')).toContain('skill_qipiankongjian')
    const transfer = { operation: 'transfer', from: 'self', target: 'opponent', markId: 'mark_shaoshang' } as const
    for (const skill of ['skill_guangyingmoshu', 'skill_fenshenshu']) {
      expect(remote.skillMarkRelations(skill, transfer)).toMatchObject([transfer])
      expect(remote.hasMarkRelation({ ...transfer, from: 'opponent' })(skill)).toBe(false)
      expect(remote.skillMarkRelations(skill, { markId: transfer.markId })).toHaveLength(1)
    }
    expect(
      remote.hasMarkRelation({ operation: 'remove', mark: { tag: ['status', 'exceptional'] } })('skill_xiangjiaohuti'),
    ).toBe(true)
    expect(
      remote.hasMarkRelation({ operation: 'consume', target: 'opponent', markId: 'mark_shaoshang' })(
        'skill_huohuayinbao',
      ),
    ).toBe(true)
    expect(() =>
      validateEnvironmentContent({
        ...wire,
        effectMarkRelations: { invalid: [{ markId: 'mark_shaoshang', relationType: 'checks', target: 'other' }] },
      }),
    ).toThrow()
    expect(remote.analyzeMarkSkillRelations('mark_shuizhengqi')).toContain('skill_zhengqihuishou')
    remote.updateData(index(wire.skills), marks, officialEffectMarkRelations)
    expect(related(remote, 'skill_zhengqihuishou')).toEqual([])
  })

  it('refreshes cached relations when the available marks or native relation metadata change', () => {
    const service = new SkillMarkRelationService(skills, marks, officialEffectMarkRelations)
    expect(service.analyzeSkillMarkRelations('skill_huohai').relatedMarks).toContainEqual(
      expect.objectContaining({ markId: 'mark_shaoshang' }),
    )
    const omitted = { ...marks }
    delete omitted.mark_shaoshang
    service.updateData(skills, omitted)
    expect(service.analyzeSkillMarkRelations('skill_huohai').relatedMarks).toEqual([])
    service.updateData(skills, marks, {})
    expect(service.analyzeSkillMarkRelations('skill_huohai').relatedMarks).toEqual([])
  })
})
