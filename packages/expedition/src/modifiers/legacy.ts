import { z } from 'zod'
import { count } from '../profile/eggs'
import { breaks, chapterFor } from '../world/registry'
import { modifierSchemas } from './definitions'

// Deprecated top-level Run fields through 7.15.4. Keep these names reserved
// for migration only. The report and archived team still have their own relics.
const fields = modifierSchemas.read.shape
const deprecatedRunFields = {
  relics: fields.relics,
  nectars: z.object({ sweet: count.optional(), honey: count.optional(), gardenia: count.optional() }).optional(),
  regionalReroll: fields.hourglass,
  savedPick: fields.preserve,
  nextRage: z.literal(30).optional(), // The potion and the event shared one opening.
  nextRageCost: z.literal(15).optional(),
  tailwind: z.literal(true).optional(),
  scoutedUntil: fields.scout,
  treasureWin: count.positive().max(56).optional(),
  forfeitPick: fields.forfeit,
}

// The three-battle counter was never released. Reserve its name without migrating it.
export type DeprecatedRunEffectField = keyof typeof deprecatedRunFields | 'ragePotionBattles'

// wins remains route state. Both active and parked runs use this boundary.
const legacy = z.looseObject({ wins: count, ...deprecatedRunFields })

export function readModifiers(input: unknown, ctx: z.RefinementCtx) {
  if (!input || typeof input !== 'object' || 'modifiers' in input || !('relics' in input)) return input
  const parsed = legacy.safeParse(input)
  if (!parsed.success) {
    ctx.addIssue({ code: 'custom', message: 'Invalid legacy expedition effects' })
    return z.NEVER
  }
  const {
    relics,
    nectars,
    regionalReroll,
    savedPick,
    nextRage,
    nextRageCost,
    tailwind,
    scoutedUntil,
    treasureWin,
    forfeitPick,
    ...run
  } = parsed.data
  return {
    ...run,
    modifiers: {
      relics,
      ...(nectars?.sweet && { 'nectar.sweet': nectars.sweet }),
      ...(nectars?.honey && { 'nectar.honey': nectars.honey }),
      ...(nectars?.gardenia && { 'nectar.gardenia': nectars.gardenia }),
      ...(regionalReroll && run.wins <= breaks[breaks.length - 1] && { hourglass: regionalReroll }),
      ...(savedPick && chapterFor(savedPick.wins - 1) === chapterFor(run.wins - 1) && { preserve: savedPick }),
      ...(nextRage && { rally: true }),
      ...(nextRageCost && { fatigue: true }),
      ...(tailwind && { tailwind }),
      ...(scoutedUntil !== undefined && scoutedUntil > run.wins && { scout: scoutedUntil }),
      ...(treasureWin === run.wins && { treasure: true }),
      ...(forfeitPick !== undefined && forfeitPick >= run.wins && { forfeit: forfeitPick }),
    },
  }
}
