import { z } from 'zod'
import { dualElementsSchema, Element } from '@arcadia-eternity/const'
import { withUIHint } from './uiMetadata'
import { ContentPresentationSchema } from './presentation'
import { uniqueStrings } from './constraints'
import { PublishedPetPresetSchema } from './teamPreset'

export const LearnableSkillSchema = z.object({
  skill_id: z.string(),
  level: z.number().default(1),
  hidden: z.boolean().default(false),
})

const speciesFields = z.object({
  id: z.string().min(1),
  num: z.number().default(0),
  battleOnly: z.boolean().optional(),
  presentation: ContentPresentationSchema.optional(),
  presets: z.array(PublishedPetPresetSchema).optional(),
  element: z.string().min(1).max(256).optional().pipe(z.string().default('')),
  elements: dualElementsSchema.optional(),
  baseStats: withUIHint(
    z
      .object({
        hp: z.number().default(100),
        atk: z.number().default(100),
        spa: z.number().default(100),
        def: z.number().default(100),
        spd: z.number().default(100),
        spe: z.number().default(100),
      })
      .default({ hp: 100, atk: 100, spa: 100, def: 100, spd: 100, spe: 100 }),
    { display: 'inline' },
  ),
  genderRatio: z.union([z.tuple([z.number(), z.number()]), z.null(), z.literal('Fusion')]).default([50, 50]),
  heightRange: z.tuple([z.number(), z.number()]).default([10, 20]),
  weightRange: z.tuple([z.number(), z.number()]).default([10, 20]),
  enhancementBranches: uniqueStrings(z.array(z.string().min(1))).optional(),
  inheritance: z.object({ skills: uniqueStrings(z.array(z.string().min(1))) }).optional(),
  learnable_skills: withUIHint(z.array(LearnableSkillSchema).default([]), {
    display: 'inline',
    itemLabel: 'skill_id',
    collapsible: true,
    collapsed: true,
  }),
  ability: withUIHint(z.array(z.string()).default([]), { display: 'inline' }),
  emblem: withUIHint(z.array(z.string()).default([]), { display: 'inline' }),
})

function fillElement<T extends { element: string; elements?: string[] }>(species: T): T {
  species.element ||= species.elements?.[0] ?? Element.Normal
  return species
}
export const SpeciesSchema = speciesFields.overwrite(fillElement)

export type LearnableSkill = z.output<typeof LearnableSkillSchema>

export type SpeciesSchemaType = z.output<typeof SpeciesSchema>

/** Editable rules exclude display metadata; runtime UI schemas above accept the resolved view. */
export const SpeciesDefinitionSchema = speciesFields.omit({ presentation: true, presets: true }).overwrite(fillElement)
export const SpeciesDataSetSchema = z.array(SpeciesDefinitionSchema)

export type SpeciesDataSet = z.output<typeof SpeciesDataSetSchema>

export type SpeciesAuthorDefinition = Omit<SpeciesDataSet[number], 'element' | 'elements'> &
  ({ element: string; elements?: [string, string] } | { element?: string; elements: [string, string] })

// Large integer literals use positive-exponent notation in their canonical strings.
type IntegerLiteral<Value extends number> = Value extends number
  ? `${Value}` extends `${bigint}` | `${number}e+${number}`
    ? Value
    : never
  : never

/**
 * Check a literal species definition with `definition satisfies SpeciesAuthorInput<typeof definition>`.
 * Preserve its literals with `as const satisfies SpeciesAuthorDefinition` when declaring it.
 * This contract requires integer literals for `num` and learnable skill levels.
 */
export type SpeciesAuthorInput<Definition extends SpeciesAuthorDefinition> = SpeciesAuthorDefinition & {
  num: IntegerLiteral<Definition['num']>
  learnable_skills: (Omit<LearnableSkill, 'level'> & {
    level: IntegerLiteral<Definition['learnable_skills'][number]['level']>
  })[]
}
