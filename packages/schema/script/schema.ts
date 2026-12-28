import { mkdir, writeFile } from 'node:fs/promises'
import { Element } from '@arcadia-eternity/const'
import { format, resolveConfig } from 'prettier'
import { z } from 'zod'
import {
  AssetLockSchema,
  AssetManifestSchema,
  ElementSchema,
  MarkConfigSchema,
  MarkDataSetSchema,
  PackLockSchema,
  PackManifestSchema,
  PresentationDataSetSchema,
  ResourceDataSetSchema,
  SkillDataSetSchema,
  SkillDefinitionSchema,
  SpeciesDataSetSchema,
  SpeciesDefinitionSchema,
} from '..'

const SCHEMA_MAP = {
  presentation: PresentationDataSetSchema,
  resource: ResourceDataSetSchema,
  mark: MarkDataSetSchema,
  skill: SkillDataSetSchema,
  species: SpeciesDataSetSchema,
  pack: PackManifestSchema,
  'pack-lock': PackLockSchema,
  assets: AssetManifestSchema,
  'asset-lock': AssetLockSchema,
} satisfies Record<string, z.ZodType>

async function generateJsonSchema() {
  const schemaDir = new URL('../schema/', import.meta.url)
  await mkdir(schemaDir, { recursive: true })
  const prettierConfig = await resolveConfig(import.meta.url)

  for (const [name, schema] of Object.entries(SCHEMA_MAP)) {
    const jsonSchema = z.toJSONSchema(schema, {
      target: 'draft-2020-12',
      override: ({ zodSchema, jsonSchema }) => {
        // Ordinary objects accept extra author fields and strip them while parsing.
        if (zodSchema instanceof z.ZodObject && !zodSchema.def.catchall) delete jsonSchema.additionalProperties
        // An authored mark config can omit every field with a runtime default.
        if (zodSchema === MarkConfigSchema) {
          delete jsonSchema.required
          jsonSchema.additionalProperties = {}
        }
        // Keep the existing base-pack editor requirements and element completions.
        if (zodSchema === SkillDefinitionSchema) {
          jsonSchema.required = ['id', 'element', 'category', 'power', 'rage', 'accuracy']
        }
        if (zodSchema === SpeciesDefinitionSchema) {
          jsonSchema.required = jsonSchema.required?.filter(key => key !== 'element')
          jsonSchema.anyOf = [{ required: ['element'] }, { required: ['elements'] }]
        }
        if (zodSchema === SpeciesDefinitionSchema.shape.element) {
          delete jsonSchema.default
          Object.assign(jsonSchema, { minLength: 1, maxLength: 256, enum: Object.values(Element) })
        }
        if (zodSchema === ElementSchema) jsonSchema.enum = Object.values(Element)
        if ((name === 'skill' || name === 'mark') && jsonSchema.type === 'integer') {
          jsonSchema.minimum ??= Number.MIN_SAFE_INTEGER
          jsonSchema.maximum ??= Number.MAX_SAFE_INTEGER
        }
      },
    })

    const schemaPath = new URL(`${name}.schema.json`, schemaDir)
    await writeFile(schemaPath, await format(JSON.stringify(jsonSchema), { ...prettierConfig, parser: 'json' }))
    console.log(`[📄] Generated schema: ${schemaPath.pathname}`)
  }
}

generateJsonSchema().catch(error => {
  console.error('[🔥] Fatal error:', error instanceof Error ? error.message : error)
  process.exitCode = 1
})
