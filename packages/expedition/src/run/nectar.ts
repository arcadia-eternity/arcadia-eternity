import { z } from 'zod'
import type { Run } from './state'

export const nectarDurations = { sweet: 3, honey: 5, gardenia: 10 } as const
export type Nectar = keyof typeof nectarDurations
export const nectarNames: Record<Nectar, string> = { sweet: '香甜花蜜', honey: '蜜糖花蜜', gardenia: '栀子花蜜' }

function nectarSchema(mode: 'play' | 'audit') {
  const remaining = (key: Nectar) =>
    (mode === 'audit' ? z.int().positive().max(nectarDurations[key]) : z.int().nonnegative()).optional()
  const object = mode === 'audit' ? z.strictObject : z.object
  return object({
    sweet: remaining('sweet'),
    honey: remaining('honey'),
    gardenia: remaining('gardenia'),
  })
}
export const savedNectars = nectarSchema('play')
export const nectars = nectarSchema('audit')

export function wildDoubleChance(run: Pick<Run, 'nectars'>) {
  const active = Object.values(run.nectars ?? {}).filter(Boolean).length
  return Math.min(1, 4 ** active / 8)
}

export function applyNectar(run: Run, key: Nectar): Run {
  return { ...run, nectars: { ...run.nectars, [key]: nectarDurations[key] } }
}

// Only a completed route battle consumes a turn of scent, even if it ended in a catch.
export function tickNectars(run: Run): Run {
  if (!run.nectars) return run
  const next: NonNullable<Run['nectars']> = {}
  for (const key of Object.keys(nectarDurations) as Nectar[]) {
    const turns = run.nectars[key]
    if (turns && turns > 1) next[key] = turns - 1
  }
  return { ...run, nectars: Object.keys(next).length ? next : undefined }
}
