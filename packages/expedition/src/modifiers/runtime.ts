import { emptyBenefits, type Benefits } from './benefits'
import type { Run } from '../run/state'
import { definitions, type Modifiers } from './definitions'
import type { BattleResult, MarketAction, ModifierView, RelicSource, Victory } from './definition'

type Holding = { modifiers: Modifiers; wins?: number }
type Position = Holding & { wins: number }
interface Modifier {
  id: string
  contribute(run: Holding, b: Benefits): void
  battle(run: Run, result: BattleResult): Run
  step(run: Run, victory?: Victory): Run
  market(run: Run, action: MarketAction): Run
  relic(run: Run, source?: RelicSource): Run
  view(run: Position): ModifierView | undefined
  status(run: Position): string | undefined
}
const effects: readonly Modifier[] = definitions
const byId = new Map(effects.map(effect => [effect.id, effect]))
if (byId.size !== effects.length) throw Error('Duplicate expedition modifier')

export function modifierBenefits(run: Holding) {
  const b = emptyBenefits()
  for (const effect of effects) effect.contribute(run, b)
  return b
}

export function settleBattle(run: Run, result: BattleResult) {
  return effects.reduce((next, effect) => effect.battle(next, result), run)
}

export function advanceRoute(run: Run, victory?: Victory) {
  return effects.reduce((next, effect) => effect.step(next, victory), { ...run, wins: run.wins + 1 })
}

export function settleMarket(run: Run, action: MarketAction) {
  return effects.reduce((next, effect) => effect.market(next, action), run)
}

export function changeRelic(run: Run, id: string, stacks: number, source?: RelicSource) {
  const relics = { ...run.modifiers.relics }
  if (stacks) relics[id] = stacks
  else delete relics[id]
  const next = { ...run, modifiers: { ...run.modifiers, relics } }
  if (!source && stacks) return next
  return byId.get(id)?.relic(next, source) ?? next
}

export function modifierViews(run: Position, relics: ReadonlyMap<string, { label?: string }>) {
  const views: ModifierView[] = []
  for (const [id, stacks] of Object.entries(run.modifiers.relics)) {
    const [name, ...detail] = (relics.get(id)?.label ?? id).split(' · ')
    const description = detail.join(' · ')
    views.push({
      id,
      group: 'relic',
      name,
      icon: id,
      stacks,
      detail: stacks > 1 && description && !description.includes('每层') ? '每层' + description : description,
      status: byId.get(id)?.status(run),
    })
  }
  for (const effect of effects) {
    const view = effect.view(run)
    if (view) views.push(view)
  }
  return views
}
