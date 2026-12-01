import { expect, test } from 'vitest'
import { z } from 'zod'
import mark from '../schema/mark.schema.json'
import presentation from '../schema/presentation.schema.json'
import resource from '../schema/resource.schema.json'
import skill from '../schema/skill.schema.json'
import species from '../schema/species.schema.json'
import { SpeciesSchema } from '../src/species'
import { getArrayUIHint, getUIHint, withUIHint } from '../src/uiMetadata'

test('publishes authoring defaults and constraints', () => {
  const { config } = mark.items.properties
  expect(config).not.toHaveProperty('required')
  expect(config.additionalProperties).toEqual({})
  expect(config.properties.duration.default).toBe(-1)

  expect(skill.items.required).toEqual(['id', 'element', 'category', 'power', 'rage', 'accuracy'])
  expect(skill.items.properties.element.enum).toContain('Normal')
  expect(skill.items.properties.multihit.anyOf[1]).toMatchObject({ items: false, minItems: 2, maxItems: 2 })

  const { enhancementBranches, heightRange, inheritance, learnable_skills } = species.items.properties
  expect(heightRange).toMatchObject({ default: [10, 20], items: false, minItems: 2, maxItems: 2 })
  expect(enhancementBranches.uniqueItems && inheritance.properties.skills.uniqueItems).toBe(true)
  expect(SpeciesSchema.safeParse({ id: 'species', enhancementBranches: ['branch', 'branch'] }).success).toBe(false)
  expect(learnable_skills.uiHint).toEqual(getArrayUIHint(SpeciesSchema.shape.learnable_skills))

  expect(presentation.items.additionalProperties).toBe(false)
  expect(resource.items.additionalProperties).toBe(false)
  expect(resource.items.properties.sha256.pattern).toBe('^[a-f0-9]{64}$')
})

test('attaches UI hints without replacing the supplied schema', () => {
  const schema = z.string()
  const hint = { label: 'Species' }
  expect(withUIHint(schema, hint)).toBe(schema)
  expect(getUIHint(schema)).toEqual(hint)
  expect(z.toJSONSchema(schema)).toMatchObject({ uiHint: hint })
})
