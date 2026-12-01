import { PetSchema } from './pet'
import { nanoid } from 'nanoid'
import { z } from 'zod'

const NANOID_PATTERN = /^[A-Za-z0-9_-]{21}$/

export const PlayerSchema = z.object({
  name: z.string().min(1),
  id: z.string().regex(NANOID_PATTERN).default(nanoid()),
  team: z.array(PetSchema).min(1).max(6), //约定：位于第一位的为首发
})

export type PlayerSchemaType = z.output<typeof PlayerSchema>
