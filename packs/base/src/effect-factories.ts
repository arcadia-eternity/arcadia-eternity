import { effectSources as discovered } from 'virtual:arcadia-effects'
import { loadCodeEffects, loadEffectGroups } from '@arcadia-eternity/battle/effect-loading'
import type { BaseMark, CodeEffectModuleContext } from '@arcadia-eternity/battle/authoring'

// The official catalog has historically enumerated modules by filename.
// Moving a module between a series and shared mechanics preserves that order.
export const effectSources = [...discovered].sort((left, right) => {
  const a = left.file.slice(left.file.lastIndexOf('/') + 1)
  const b = right.file.slice(right.file.lastIndexOf('/') + 1)
  return a < b ? -1 : a > b ? 1 : 0
})

export const createCatalog = (marks: ReadonlyMap<string, BaseMark>) => loadEffectGroups(effectSources, marks)
export const createEffects = (context: CodeEffectModuleContext) => loadCodeEffects(effectSources, context, true)
