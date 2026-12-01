import { Type, type Static } from '@sinclair/typebox'
import { ElementSchema } from './element'
import { withUIHint } from './uiMetadata'
import { ContentPresentationSchema } from './presentation'

export const LearnableSkillSchema = Type.Object({
  skill_id: Type.String(),
  level: Type.Number({ default: 1 }),
  hidden: Type.Boolean({ default: false }),
})

export const SpeciesSchema = Type.Object({
  id: Type.String({ minLength: 1 }),
  num: Type.Number({ default: 0 }),
  presentation: Type.Optional(ContentPresentationSchema),
  element: ElementSchema,
  baseStats: withUIHint(
    Type.Object(
      {
        hp: Type.Number({ default: 100 }),
        atk: Type.Number({ default: 100 }),
        spa: Type.Number({ default: 100 }),
        def: Type.Number({ default: 100 }),
        spd: Type.Number({ default: 100 }),
        spe: Type.Number({ default: 100 }),
      },
      {
        default: {
          hp: 100,
          atk: 100,
          spa: 100,
          def: 100,
          spd: 100,
          spe: 100,
        },
      },
    ),
    { display: 'inline' },
  ),
  genderRatio: Type.Union([Type.Tuple([Type.Number(), Type.Number()]), Type.Null()], {
    default: [50, 50],
  }),
  heightRange: Type.Tuple([Type.Number(), Type.Number()], {
    default: [10, 20],
  }),
  weightRange: Type.Tuple([Type.Number(), Type.Number()], {
    default: [10, 20],
  }),
  enhancementBranches: Type.Optional(Type.Array(Type.String({ minLength: 1 }), { uniqueItems: true })),
  inheritance: Type.Optional(Type.Object({ skills: Type.Array(Type.String({ minLength: 1 }), { uniqueItems: true }) })),
  learnable_skills: withUIHint(Type.Array(LearnableSkillSchema, { default: [] }), {
    display: 'inline',
    itemLabel: 'skill_id',
    collapsible: true,
    collapsed: true,
  }),
  ability: withUIHint(Type.Array(Type.String(), { default: [] }), { display: 'inline' }),
  emblem: withUIHint(Type.Array(Type.String(), { default: [] }), { display: 'inline' }),
})

export type LearnableSkill = Static<typeof LearnableSkillSchema>

export type SpeciesSchemaType = Static<typeof SpeciesSchema>

/** Editable rules exclude display metadata; runtime UI schemas above accept the resolved view. */
export const SpeciesDefinitionSchema = Type.Omit(SpeciesSchema, ['presentation'])
export const SpeciesDataSetSchema = Type.Array(SpeciesDefinitionSchema)

export type SpeciesDataSet = Static<typeof SpeciesDataSetSchema>

// Large integer literals use positive-exponent notation in their canonical strings.
type IntegerLiteral<Value extends number> = Value extends number
  ? `${Value}` extends `${bigint}` | `${number}e+${number}`
    ? Value
    : never
  : never

/**
 * Check a literal species definition with `definition satisfies SpeciesAuthorInput<typeof definition>`.
 * Preserve its literals with `as const satisfies SpeciesDataSet[number]` when declaring it.
 * This contract requires integer literals for `num` and learnable skill levels.
 */
export type SpeciesAuthorInput<Definition extends SpeciesDataSet[number]> = Omit<
  SpeciesDataSet[number],
  'num' | 'learnable_skills'
> & {
  num: IntegerLiteral<Definition['num']>
  learnable_skills: (Omit<LearnableSkill, 'level'> & {
    level: IntegerLiteral<Definition['learnable_skills'][number]['level']>
  })[]
}
