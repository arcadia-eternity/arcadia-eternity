import type { Benefits } from '../modifiers/benefits'
import type { RelicSource } from '../modifiers/definition'
import { changeRelic, modifierBenefits, modifierViews } from '../modifiers/runtime'
import type { BattleEvidence } from '../run/evidence'
import type { GemPreview } from '../gems'
import type { Journey, Member, Run } from '../run/state'

type StockContext = Pick<Run, 'seed' | 'wins'>

export type { Benefits } from '../modifiers/benefits'
export type Rarity = 'common' | 'rare' | 'epic' | 'legendary' | 'mythic'
export type ValidationMode = 'play' | 'audit'
export interface Reward {
  readonly chip?: {
    readonly from: readonly string[]
    readonly to: string
    readonly level: number
    readonly stone: string
  }
  readonly ivGain?: readonly [number, number]
  /** Relative ticket count within an already selected category and tier. Defaults to one. */
  readonly variantWeight?: (run: Run) => number
  readonly id: string
  readonly category: string
  readonly drawPool?: string
  readonly rarity: Rarity
  readonly freeOnly?: boolean
  readonly counterOnly?: boolean
  readonly nature?: string
  readonly supplyPrice?: number
  readonly supplyFrom?: number
  readonly shelfOffer?: { from: number; price: number }
  readonly partnerGem?: {
    readonly id: string
    readonly validate?: (member: Member) => void
    readonly describe: (member: Member, stacks: number) => string
  }
  readonly gem?: {
    readonly family: string
    readonly detailFor?: (m: Member, k: string, r: Run) => string | undefined
    readonly id: string
    readonly validate: (member: Member, skill: string, mode?: ValidationMode) => void
    readonly preview: (member: Member, skill: string, add?: boolean) => GemPreview
  }
  readonly title?: string
  readonly detail?: string
  // One draw per group. Alternatives of the same group share an exclusion key.
  readonly bind?: {
    mode: 'single' | 'choice'
    group: (target: string) => string
    accepts: (run: Run, target: string, mode?: ValidationMode) => boolean
  }
  readonly offerWhen?: (target: string) => boolean
  readonly validTargets?: (c: Journey, content: import('../content').ExpeditionContent) => readonly string[]
  readonly targets: (run: Run) => readonly string[]
  readonly apply: (
    c: Journey,
    target: string,
    benefits: Benefits,
    content?: import('../content').ExpeditionContent,
  ) => Journey
}
export interface Relic {
  readonly id: string
  readonly rarity: Rarity
  readonly limit: number
  readonly priority?: number
  readonly milestones?: readonly number[]
  readonly fixedOnly?: boolean
  readonly overflowIncome?: number
  readonly label?: string
  readonly variantWeight?: Reward['variantWeight']
  readonly available?: (run: Run) => boolean
  readonly earnings?: (pay: number, bounty: number) => boolean
  readonly contribute: (value: Benefits, stacks: number, team: readonly Member[]) => void
}
export interface Economy {
  revision: string
  preview?: (member: Member, skill: string) => GemPreview
  drawWeight?: (item: Reward, wins: number, team: readonly Member[]) => number
  shelfSize?: number | ((run: StockContext) => number)
  partnerShare?: number
  legendaryPartnerShare?: number
  tierCategories?: Partial<Record<Rarity, Record<string, number>>>
  preservePick?: (facts: BattleEvidence) => boolean
  initial: number
  rerollBase?: (wins: number) => number
  base: (wins: number) => number
  weights: Record<string, number>
  tiers: Record<Rarity, { weight: number; price: number }>
  savedItems?: readonly Reward[]
  items: readonly Reward[]
  relics: readonly Relic[]
}

export function registerRewards(config: Economy) {
  const { revision, base, initial } = config
  if (!revision.trim() || !Number.isSafeInteger(initial) || initial < 0) throw Error('Invalid economy')
  const partnerShare = config.partnerShare ?? 0
  const legendaryPartnerShare = config.legendaryPartnerShare ?? partnerShare
  for (const share of [partnerShare, legendaryPartnerShare]) {
    if (!Number.isFinite(share) || share < 0 || share > 1) throw Error('Invalid partner gem share')
  }
  const tierCategories = structuredClone(config.tierCategories)
  function categoryWeight(d: Reward) {
    return tierCategories?.[d.rarity]?.[d.category] ?? weights[d.category]
  }
  const items = new Map<string, Reward>()
  const relics = new Map<string, Relic>()
  const milestones = new Map<number, Relic[]>()
  const weights = structuredClone(config.weights)
  const tiers = structuredClone(config.tiers)
  function register(def: Reward) {
    const tier = tiers[def.rarity]
    if (
      !def.id.trim() ||
      items.has(def.id) ||
      !Number.isSafeInteger(categoryWeight(def)) ||
      categoryWeight(def) <= 0 ||
      !tier ||
      !Number.isSafeInteger(tier.weight) ||
      tier.weight <= 0 ||
      !Number.isSafeInteger(tier.price) ||
      tier.price <= 0 ||
      (def.shelfOffer &&
        (def.supplyPrice !== undefined ||
          !Number.isSafeInteger(def.shelfOffer.from) ||
          def.shelfOffer.from < 1 ||
          !Number.isSafeInteger(def.shelfOffer.price * 100) ||
          def.shelfOffer.price <= 0)) ||
      (def.supplyFrom !== undefined &&
        (!Number.isSafeInteger(def.supplyFrom) || def.supplyFrom < 1 || def.supplyPrice === undefined)) ||
      (def.supplyPrice !== undefined && (!Number.isSafeInteger(def.supplyPrice * 100) || def.supplyPrice <= 0))
    )
      throw Error('Invalid reward: ' + def.id)
    items.set(def.id, Object.freeze({ ...def }))
  }
  function obtain(r: Run, def: Relic, source: RelicSource = 'reward') {
    const n = (r.modifiers.relics[def.id] ?? 0) + 1
    if (n > def.limit) throw Error('Relic at maximum')
    return changeRelic(r, def.id, n, source)
  }
  for (const item of config.items) register(item)
  for (const def of config.relics) {
    if (
      !def.id.trim() ||
      Object.hasOwn(Object.prototype, def.id) ||
      items.has(def.id) ||
      relics.has(def.id) ||
      !Number.isSafeInteger(def.limit) ||
      def.limit <= 0
    )
      throw Error('Invalid relic: ' + def.id)
    const relic = Object.freeze({ ...def })
    relics.set(def.id, relic)
    for (const n of def.milestones ?? []) milestones.set(n, [...(milestones.get(n) ?? []), relic])
    if (!def.fixedOnly)
      register({
        id: def.id,
        category: 'relic',
        title: def.label,
        variantWeight: def.variantWeight,
        rarity: def.rarity,
        targets: r =>
          (r.modifiers.relics[relic.id] ?? 0) < relic.limit && (relic.available?.(r) ?? true) ? ['party'] : [],
        apply: c => ({ ...c, run: obtain(c.run, relic) }),
      })
  }
  function benefits(r: Pick<Run, 'modifiers'> & Partial<Pick<Run, 'wins' | 'team'>>, mode: ValidationMode = 'play') {
    const values = modifierBenefits(r)
    const active = Object.entries(r.modifiers.relics).flatMap(([id, n]) => {
      const def = relics.get(id)
      if (mode === 'audit' && (!def || n < 1 || n > def.limit)) throw Error('Invalid relic stack: ' + id)
      // Acquisition enforces current limits. Keep the stacks the player already owns.
      return def && n > 0 ? [{ def, n }] : []
    })
    active.sort((a, b) => (b.def.priority ?? 0) - (a.def.priority ?? 0) || (a.def.id < b.def.id ? -1 : 1))
    for (const { def, n } of active) def.contribute(values, n, r.team ?? [])
    return values
  }
  function victory(
    r: Run,
    kind: Extract<Run['phase'], { kind: 'battle' }>['encounter']['kind'],
    extraIncome = 0,
    facts: BattleEvidence = [],
  ) {
    const bonuses = benefits(r)
    const multiplier = { wild: 1, leader: 3, trainer: 2, champion: 2, final: 0 }[kind]
    const bonus = facts.some(row => row.defeats > 0) ? bonuses.defeatIncome : 0
    // Companion treasure affects battle pay alone. Round each income source separately.
    const pay = Math.floor((base(r.wins) * multiplier * (100 + bonuses.incomePercent + extraIncome)) / 100)
    const bounty = Math.floor((base(r.wins) * bonus * (100 + bonuses.incomePercent)) / 100)
    const coins = r.coins + pay + bounty
    let next = { ...r, coins }
    for (const def of milestones.get(r.wins) ?? []) {
      if ((next.modifiers.relics[def.id] ?? 0) < def.limit) next = obtain(next, def, 'milestone')
      else if (def.overflowIncome) next.coins += base(r.wins) * def.overflowIncome
    }
    const sources = Object.keys(r.modifiers.relics).filter(id => relics.get(id)?.earnings?.(pay, bounty))
    return { run: next, bonuses, sources }
  }
  const activeItems = Object.freeze([...items.values()])
  const supplies = activeItems.filter(d => d.supplyPrice !== undefined)
  const stocked = (d: Reward, wins: number) => d.supplyPrice !== undefined && wins >= (d.supplyFrom ?? 1)
  const shelfSize = config.shelfSize ?? 0
  for (const saved of config.savedItems ?? []) register(saved)
  function item(key: string) {
    const value = items.get(key)
    if (!value) throw Error('Unknown reward: ' + key)
    return value
  }
  return Object.freeze({
    revision,
    partnerShare,
    legendaryPartnerShare,
    shelfSize: typeof shelfSize === 'function' ? shelfSize : () => shelfSize,
    stocked,
    supplies: (wins: number) => supplies.filter(d => stocked(d, wins)).map(d => d.id),
    preservePick: config.preservePick,
    preview: config.preview,
    initial,
    base,
    rerollBase: config.rerollBase ?? ((wins: number) => 2 * base(wins)),
    tierWeight: (rarity: Rarity) => tiers[rarity].weight,
    benefits,
    modifierViews: (run: Run) => modifierViews(run, relics),
    consumeRelic(run: Run, id: string) {
      const stacks = run.modifiers.relics[id]
      if (!relics.has(id) || !stacks) throw Error('Missing relic: ' + id)
      return changeRelic(run, id, stacks - 1)
    },
    grantRelic(run: Run, id: string, source: RelicSource = 'reward') {
      const def = relics.get(id)
      if (!def) throw Error('Unknown relic: ' + id)
      return obtain(run, def, source)
    },
    victory,
    item,
    drawWeight: config.drawWeight,
    items: activeItems,
    findItem: (key: string) => items.get(key),
    relics: Object.freeze([...relics.values()]),
    weight: (d: Reward, b?: Benefits) =>
      Math.round(categoryWeight(d) * (d.category === 'emblem' ? 1 + (b?.emblemWeight ?? 0) : 1)),
    price: (r: Run, d: Reward, supply: boolean) => {
      const percent = (supply ? d.supplyPrice! : (d.shelfOffer?.price ?? tiers[d.rarity].price)) * 100
      return Math.ceil((base(r.wins) * percent * (100 - benefits(r).discountPercent)) / 10000)
    },
  })
}
export type RewardCatalog = ReturnType<typeof registerRewards>
