import { calculateDamageMagnitude, freezeDamageRecord, reserveDamageStacks } from './phase/damage'
import { finiteMagnitude, type NumericModifierTerm } from './modifierMath'
import type { DeferredDamage } from './phase/skill'
import { normalizeMarkInstanceParams, type MarkInstanceParams } from './content/mark-parameters'
import {
  AttackTargetOpinion,
  Category,
  DamageType,
  ELEMENT_CHART,
  matchupMultiplier,
  EffectTrigger,
  IgnoreStageStrategy,
  StackStrategy,
  type Element,
  type DamageOrigin,
  type MarkApplier,
  type DamagePolicy,
  type DamageIntent,
  type DamageResult,
  type DamageTraceEntry,
  type DamagePayment,
  type BattleMessageData,
  type BattleMessageType,
  type PlayerSelection,
  type RegisteredActionSelection,
} from '@arcadia-eternity/const'
import type { Battle } from './battle'
import type { MarkOwner } from './markOwner'
import { BaseMark, BaseStatLevelMark, type MarkInstance } from './mark'
import { Pet } from './pet'
import { appliesToCastCost } from './skillModifiers'
import { Player } from './player'
import { SkillInstance } from './skill'
import type { Effect } from './effect'
import { createChildLogger } from './logger'
import { copyMultihit, validateMultihit, type AuthoredMultihit, type IntegerHitCounts, type Multihit } from './multihit'
import { requireBattleInteger, validateMarkConfigCounts } from './numericDomain'

export abstract class Context {
  readonly type: string = 'base'
  public readonly battle?: Battle
  constructor(
    public readonly parent: null | AllContext, //指明该上下文是由哪个上下文或者对象产生的
  ) {}
}

export type AllContext =
  | Battle
  | TurnContext
  | RegisteredActionContext
  | DetermineSelectionsContext
  | UseSkillContext
  | DamageContext
  | DefeatContext
  | HealContext
  | AddMarkContext
  | MarkTargetContext
  | RemoveMarkContext
  | SwitchPetContext
  | RageContext
  | StackContext
  | ConsumeStackContext
  | TransformContext
  | EffectContext<EffectTrigger>

export class DetermineSelectionsContext extends Context {
  readonly type = 'determine-selections'
  readonly options: readonly Readonly<PlayerSelection>[]
  private readonly disabled = new Set<Readonly<PlayerSelection>>()

  constructor(
    public readonly battle: Battle,
    public readonly player: Player,
    options: PlayerSelection[],
    public readonly pet = player.activePet,
  ) {
    super(battle)
    this.options = Object.freeze(options.map(option => Object.freeze({ ...option })))
  }

  disable(predicate: (option: Readonly<PlayerSelection>) => boolean): void {
    for (const option of this.options.filter(predicate)) this.disabled.add(option)
  }

  get disabledOptions(): PlayerSelection[] {
    return [...this.disabled]
  }
}

export class TurnContext extends Context {
  readonly type = 'turn'
  public readonly battle: Battle
  public readonly contexts: Context[] = []
  public contextQueue: Context[] = []
  public readonly appledContexts: Context[] = []

  constructor(public readonly parent: Battle) {
    super(parent)
    this.battle = parent.battle
  }
}

/** The committed choice stays bound to its actor while faster actions resolve. */
export class RegisteredActionContext extends Context {
  readonly type = 'action'
  readonly battle: Battle
  readonly pet: Pet
  constructor(
    readonly parent: TurnContext,
    readonly player: Player,
    readonly choice: Readonly<RegisteredActionSelection>,
    readonly priority = 0,
  ) {
    super(parent)
    this.battle = parent.battle
    this.pet = player.activePet
    requireBattleInteger(priority, 'Action priority')
  }
}

export interface TriggeredSkillCast {
  readonly skill: SkillInstance
  readonly target?: Pet
  readonly freeRage: boolean
}

// A preview can become stale between locking an action and resolving its target.
function castCost(skill: SkillInstance) {
  return skill.owner?.owner?.doubles
    ? (skill.attributeSystem.getCurrentValue('rage', appliesToCastCost) as number)
    : skill.rage
}

export class UseSkillContext extends Context {
  readonly type = 'use-skill'
  /** A reaction has already spent this scheduled action before its dispatch. */
  replacedByReaction = false
  triggeredBy?: UseSkillContext
  public readonly battle: Battle
  private readonly logger = createChildLogger('UseSkillContext')

  private skillPriority = 0

  get priority(): number {
    return this.skillPriority
  }

  set priority(value: number) {
    this.skillPriority = requireBattleInteger(value, 'Skill priority')
  }

  category: Category
  element: Element
  /** Working value for cast modifiers. Each strike settles its power when evaluating its formula. */
  power: number = 0
  accuracy: number = 100
  petAccuracy: number = 100
  rage: number = 0
  evasion: number = 0
  critRate: number = 7
  private actorAccuracy: number
  private actorCritRate: number
  private targetEvasion = 0
  ignoreShield = false
  ignoreStageStrategy: IgnoreStageStrategy = IgnoreStageStrategy.none

  private skillSureHit = false
  private skillSureCrit = false

  hitOverrides: {
    willHit: boolean
    priority: number
  }[] = []

  critOverrides: {
    willCrit: boolean
    priority: number
  }[] = []

  private hitCountSpec: Multihit = 1

  get multihit(): Multihit {
    return this.hitCountSpec
  }

  set multihit(hit: Multihit) {
    this.hitCountSpec = copyMultihit(hit)
  }

  available: boolean = true

  private resolvedTargets?: { recipient: Pet; hit: Pet | undefined }

  /** Recipient of the skill's effects, after any redirection. */
  get actualTarget(): Pet | undefined {
    return this.resolvedTargets?.recipient
  }

  /** Pet checked for accuracy and hit/miss reactions. Uncontested self buffs have none. */
  get hitTarget(): Pet | undefined {
    return this.resolvedTargets?.hit
  }

  declare fieldPlan?: import('./fusion').FieldPlan
  declare pendingFusion?: import('./fusion').FusionRequest
  readonly followUpCasts: TriggeredSkillCast[] = []
  private targetOverride?: Pet
  /** Current strike during resolution, any landed hit / critical hit from AfterSkillHits onward. */
  hitResult: boolean = false
  crit: boolean = false
  landedHitCount = 0
  private resolvedHitCount = 1

  get multihitResult(): number {
    return this.resolvedHitCount
  }

  set multihitResult(count: number) {
    this.resolvedHitCount = requireBattleInteger(count, 'Resolved multihit count')
  }

  private hitCursor = 1

  /** One-based strike cursor. Each attempted strike advances it, including misses. */
  get currentHitCount(): number {
    return this.hitCursor
  }

  set currentHitCount(count: number) {
    this.hitCursor = requireBattleInteger(count, 'Multihit cursor', 1)
  }
  /** Completed direct damage proposals in strike order, available at SkillUseEnd. */
  damageSummary?: { readonly hits: readonly DamageResult[]; readonly totalHpLoss: number }

  damageType: DamageType = DamageType.Physical
  /** Current move against the opposing active slot, even for self-targeted status moves. */
  get opponentEffectiveness(): number {
    const opponent = this.battle.getOpponent(this.origin).activePet
    return matchupMultiplier(this.battle.elementMultipliers ?? ELEMENT_CHART, this.element, opponent)
  }

  typeMultiplier = 1
  minimumTypeMultiplier?: number
  stabMultiplier = 1.5
  critMultiplier = 2

  /** Flat terms bought during PreDamage for the current hit. */
  readonly paidDamageBonuses: Array<{ sourceId: string; delta: number }> = []
  baseDamage: number = 0
  randomFactor: number = 1

  defeated: boolean = false
  /** The successful hit has handed its damage to a mark. */
  damageDeferred = false

  constructor(
    public readonly parent: TurnContext,
    public origin: Player,
    public pet: Pet,
    public selectTarget: AttackTargetOpinion,
    public skill: SkillInstance,
    public readonly triggered?: TriggeredSkillCast,
  ) {
    super(parent)
    this.battle = parent.battle

    this.priority = skill.priority
    this.category = skill.category
    this.element = skill.element
    this.multihit = skill.multihit
    this.power = skill.power
    this.accuracy = skill.accuracy
    this.actorAccuracy = this.petAccuracy = pet.stat.accuracy
    this.rage = triggered?.freeRage ? 0 : castCost(skill)
    this.actorCritRate = this.critRate = pet.stat.critRate
    this.skillSureHit = skill.sureHit
    this.skillSureCrit = skill.sureCrit
    this.ignoreStageStrategy = skill.base.ignoreOpponentStageStrategy
    this.ignoreShield = skill.ignoreShield
  }

  updateActualTarget() {
    const intended =
      this.triggered?.target ??
      this.targetOverride ??
      (this.skill.target === AttackTargetOpinion.opponent ? this.battle.getOpponent(this.origin).activePet : this.pet)
    // An explicit target may have joined its teammate since the action was locked.
    const joined = intended.frozenBy && this.battle.petMap.get(intended.frozenBy)
    const recipient = joined && joined.fusionData?.field ? joined : intended
    const selfStatus =
      this.category === Category.Status && this.skill.target === AttackTargetOpinion.self && recipient === this.pet
    let hit: Pet | undefined = recipient
    if (selfStatus)
      hit = this.battle.selfStatusUsesOpponentEvasion ? this.battle.getOpponent(this.origin).activePet : undefined
    // Keep the two identities together through hit and miss, even if an effect switches the defender.
    this.resolvedTargets = { recipient, hit }
    this.targetEvasion = this.evasion = hit?.stat.evasion ?? 0
  }

  updateMultihitResult() {
    const hit = this.multihit
    validateMultihit(hit)
    if (Array.isArray(hit)) {
      const [low, high] = hit
      const rolled = this.battle.randomInt(low, high)
      if (rolled < low || rolled > high) throw new RangeError('Multihit RNG result is outside its range')
      this.multihitResult = rolled
    } else {
      this.multihitResult = hit
    }
  }

  updateHitResult() {
    const accuracy = this.pet.stat.accuracy
    const evasion = this.hitTarget?.stat.evasion ?? 0
    this.petAccuracy += accuracy - this.actorAccuracy
    this.evasion += evasion - this.targetEvasion
    this.actorAccuracy = accuracy
    this.targetEvasion = evasion
    if (this.hitOverrides.length > 0)
      this.hitResult = this.hitOverrides.reduce((a, b) => (a.priority > b.priority ? a : b)).willHit
    else if (this.skillSureHit) this.hitResult = true
    else {
      const chance = finiteMagnitude((this.accuracy / 100) * (this.petAccuracy / 100), 'hit probability')
      const adjusted = !this.hitTarget || this.hitTarget === this.pet ? chance : chance * ((100 - this.evasion) / 100)
      finiteMagnitude(adjusted, 'evasion-adjusted hit probability')
      this.hitResult = this.battle.random() <= adjusted && adjusted > 0
    }
  }

  updateCritResult() {
    const rate = this.pet.stat.critRate
    this.critRate += rate - this.actorCritRate
    this.actorCritRate = rate
    if (this.critOverrides.length > 0)
      this.crit = this.critOverrides.reduce((a, b) => (a.priority > b.priority ? a : b)).willCrit
    else {
      const chance = finiteMagnitude(this.critRate, 'critical hit rate')
      this.crit = this.skillSureCrit || this.battle.random() * 100 < chance
    }
    this.logger.debug('critrate', this.critRate)
  }

  setSkill(skill: SkillInstance, updateConfig?: boolean) {
    if (updateConfig) this.multihit = skill.multihit
    this.skill = skill
    if (updateConfig) {
      this.power = skill.power
      this.rage = castCost(skill)
      this.category = skill.category
      this.element = skill.element
      this.accuracy = skill.accuracy
      this.skillSureHit = skill.sureHit
      this.skillSureCrit = skill.sureCrit
      this.ignoreStageStrategy = skill.base.ignoreOpponentStageStrategy
      this.selectTarget = skill.target
      this.targetOverride = undefined
      this.updateActualTarget()
      this.ignoreShield = skill.ignoreShield
    }
  }

  amplifyPower(multiplier: number) {
    this.power = finiteMagnitude(
      finiteMagnitude(this.power, 'skill power') * finiteMagnitude(multiplier, 'power multiplier'),
      'modified skill power',
    )
  }

  addPower(value: number) {
    this.power = finiteMagnitude(this.power + finiteMagnitude(value, 'power adjustment'), 'modified skill power')
  }

  addAccuracy(value: number) {
    this.setAccuracy(this.accuracy + finiteMagnitude(value, 'accuracy adjustment'))
  }

  setAccuracy(accuracy: number) {
    this.accuracy = Math.max(0, Math.min(finiteMagnitude(accuracy, 'accuracy'), 100))
  }

  setCrit(crit: boolean) {
    this.crit = crit
  }

  setSureHit(priority = 0) {
    this.hitOverrides.push({
      willHit: true,
      priority: finiteMagnitude(priority, 'hit override priority'),
    })
  }

  setSureCrit(priority = 0) {
    this.critOverrides.push({
      willCrit: true,
      priority: finiteMagnitude(priority, 'critical hit override priority'),
    })
  }

  setSureMiss(priority = -1) {
    this.hitOverrides.push({
      willHit: false,
      priority: finiteMagnitude(priority, 'miss override priority'),
    })
  }

  setSureNoCrit(priority = -1) {
    this.critOverrides.push({
      willCrit: false,
      priority: finiteMagnitude(priority, 'no critical hit override priority'),
    })
  }

  setIgnoreShield() {
    this.ignoreShield = true
  }

  setActualTarget(target: Pet) {
    this.targetOverride = target
    this.updateActualTarget()
  }

  addCritRate(delta: number) {
    const rate = this.critRate + finiteMagnitude(delta, 'critical hit rate adjustment')
    this.critRate = Math.max(0, Math.min(finiteMagnitude(rate, 'critical hit rate'), 100))
  }

  /** Author the initial count or endpoints before resolving the total. */
  setMultihit<const H extends Multihit>(hit: AuthoredMultihit<H>) {
    this.multihit = hit
  }

  addMultihitResult<const N extends number>(delta: N & NoInfer<IntegerHitCounts<N>>): void
  addMultihitResult(delta: number) {
    this.multihitResult += requireBattleInteger(delta, 'Multihit delta')
  }

  setIgnoreStageStrategy(strategy: IgnoreStageStrategy) {
    this.ignoreStageStrategy = strategy
  }
}

export class SwitchPetContext extends Context {
  declare pendingSeparation?: import('./fusion').SeparationRequest
  readonly type = 'switch-pet'
  public readonly battle: Battle
  public switchOutPet: Pet | null = null // 被换出的宠物
  constructor(
    public readonly parent: TurnContext | Battle,
    public origin: Player,
    public switchInPet: Pet,
    outgoing = origin.activePet,
  ) {
    super(parent)
    this.battle = parent.battle!
    this.switchOutPet = outgoing
  }
}

/** A potential knockout and its credited origin, shared by both defeat triggers. */
export class DefeatContext extends Context {
  declare pendingSeparation?: import('./fusion').SeparationRequest
  readonly type = 'defeat'
  public readonly battle: Battle

  constructor(
    public readonly parent: DamageContext | EffectContext<EffectTrigger> | TurnContext,
    public readonly target: Pet,
    public readonly killer?: Pet,
    public readonly skill?: SkillInstance,
  ) {
    super(parent)
    this.battle = parent.battle
  }
}

export interface RageResult {
  readonly before: number
  readonly after: number
  readonly spent: number
  readonly operation: RageContext['modifiedType']
  readonly status: 'committed' | 'cancelled'
}

export class RageContext extends Context {
  readonly type = 'rage-cost'
  result?: RageResult
  resolve(before: number, status: 'committed' | 'cancelled' = 'committed') {
    const after = this.pet.currentRage
    this.rageSpent = this.modifiedType === 'reduce' ? Math.max(0, before - after) : 0
    this.rageChangeResult = this.modifiedType === 'add' ? after - before : this.rageSpent
    this.result = Object.freeze({ before, after, spent: this.rageSpent, operation: this.modifiedType, status })
    return this.result
  }
  public readonly battle: Battle
  public available: boolean = true
  /** Actual debit, captured before reactions can change rage again. */
  public rageSpent = 0
  public rageChangeResult = 0
  minimumBalance = 0
  gainLimit = Infinity
  readonly target: Player
  readonly pet: Pet
  constructor(
    public readonly parent:
      | UseSkillContext
      | DamageContext
      | EffectContext<EffectTrigger>
      | TurnContext
      | SwitchPetContext
      | RegisteredActionContext,
    recipient: Player | Pet,
    public reason: 'turn' | 'damage' | 'skill' | 'skillHit' | 'switch' | 'effect',
    public modifiedType: 'setting' | 'add' | 'reduce',
    public value: number,
    public modified: [number, number] = [0, 0],
  ) {
    super(parent)
    this.battle = parent.battle
    const player = recipient instanceof Pet ? recipient.owner : recipient
    if (!player) throw new Error('Rage requires an owned pet')
    this.target = player
    this.pet = player.doubles && recipient instanceof Pet ? recipient : player.activePet
  }

  /** Gain limits compose by minimum and apply after every numeric modifier. */
  limitGain(maximum: number): void {
    if (!Number.isFinite(maximum) || maximum < 0) throw new Error('Expected non-negative finite rage gain limit')
    this.gainLimit = Math.min(this.gainLimit, maximum)
  }

  addModified: (percent: number, delta: number) => void = (percent, delta) => {
    addEventAdjustment(this, percent, delta)
  }

  get modifierTerms(): readonly NumericModifierTerm[] {
    return eventModifierTerms(this)
  }
}

type EventAdjustmentContext = HealContext | RageContext
const eventAdjustments = new WeakMap<
  EventAdjustmentContext,
  {
    tuple: [number, number]
    percent: number
    delta: number
    terms: NumericModifierTerm[]
  }
>()

function eventModifierTerms(context: EventAdjustmentContext): NumericModifierTerm[] {
  const [percent, delta] = context.modified
  const saved = eventAdjustments.get(context)
  if (saved?.tuple !== context.modified) {
    const terms: NumericModifierTerm[] = []
    if (percent !== 0) terms.push({ type: 'percent', value: percent })
    if (delta !== 0) terms.push({ type: 'delta', value: delta })
    return terms
  }

  // The public tuple still permits replacement and direct slot edits. Rebase only the edited slot.
  const percentEdited = !Object.is(percent, saved.percent)
  const deltaEdited = !Object.is(delta, saved.delta)
  if (!percentEdited && !deltaEdited) return saved.terms

  const terms = saved.terms.filter(term => (term.type === 'percent' ? !percentEdited : !deltaEdited))
  if (percentEdited) terms.push({ type: 'percent', value: percent })
  if (deltaEdited) terms.push({ type: 'delta', value: delta })
  return terms
}

function addEventAdjustment(context: EventAdjustmentContext, percent: number, delta: number): void {
  const current = context.modified
  const next: [number, number] = [
    finiteMagnitude(current[0] + finiteMagnitude(percent, 'event percentage'), 'event percentage total'),
    finiteMagnitude(current[1] + finiteMagnitude(delta, 'event flat adjustment'), 'event flat adjustment total'),
  ]
  const terms = eventModifierTerms(context)
  if (percent !== 0) terms.push({ type: 'percent', value: percent })
  if (delta !== 0) terms.push({ type: 'delta', value: delta })
  context.modified = next
  eventAdjustments.set(context, { tuple: next, percent: next[0], delta: next[1], terms })
}

/** A fixed magnitude proposed by an effect, with independently selectable damage and defense rules. */
export interface EffectDamageOptions {
  readonly credit?: 'markApplier'
  readonly damageType?: DamageType
  readonly element?: Element
  readonly policy?: Partial<DamagePolicy>
}

export interface DamageRule {
  readonly id: string
  readonly priority?: number
  readonly target?: Pet
  readonly cost?: { readonly mark: MarkInstance; readonly stacks: number | 'all' }
  readonly change:
    | { readonly kind: 'redirect'; readonly target: Pet }
    | { readonly kind: 'prevent'; readonly amount?: number; readonly fraction?: number }
    | { readonly kind: 'survive'; readonly hp: number }
    | { readonly kind: 'heal'; readonly source: EffectContext<EffectTrigger>; readonly fraction?: number }
}

interface DamageProposal {
  modifiers: NumericModifierTerm[]
  candidates: Map<string, DamageRule>
  applied: Set<string>
  trace: DamageTraceEntry[]
  payments: Readonly<{ mark: MarkInstance; requested: number; actualAmount: number; reason: DamagePayment['reason'] }>[]
  remaining?: number
  intent?: DamageIntent
  result?: DamageResult
}

export class DamageContext extends Context {
  readonly type = 'damage'
  readonly battle: Battle
  readonly proposal: DamageProposal = {
    modifiers: [],
    candidates: new Map(),
    applied: new Set(),
    trace: [],
    payments: [],
  }
  readonly origin: DamageOrigin
  readonly policy: DamagePolicy
  available = true

  constructor(
    public readonly parent: UseSkillContext | EffectContext<EffectTrigger>,
    public readonly source: Pet | MarkInstance | SkillInstance,
    public target: Pet,
    public baseDamage: number,
    public readonly damageType: DamageType = DamageType.Effect,
    public readonly crit = false,
    public readonly effectiveness = 1,
    public readonly ignoreShield = false,
    public readonly randomFactor = 1,
    modified: [number, number] = [0, 0],
    minThreshold = 0,
    maxThreshold = Number.MAX_SAFE_INTEGER,
    public readonly element?: Element,
    origin?: DamageOrigin,
    policy?: Partial<DamagePolicy>,
  ) {
    super(parent)
    this.battle = parent.battle
    const skill =
      parent instanceof UseSkillContext ? parent.skill : source instanceof SkillInstance ? source : undefined
    const actor =
      parent instanceof UseSkillContext
        ? parent.pet
        : source instanceof Pet
          ? source
          : (parent.sourceActor ?? source.owner)
    const cast = parent instanceof UseSkillContext ? parent : undefined
    const identity: DamageOrigin = origin ?? {
      trigger: cast ? 'skill' : 'effect',
      executorId: source.id,
      petId: actor instanceof Pet ? actor.id : undefined,
      skillId: skill?.baseId,
      skillInstanceId: skill?.id,
      skillCategory: cast?.category ?? skill?.category,
      skillElement: element ?? cast?.element ?? skill?.element,
      skillTags: skill?.tags,
      hitCount: skill ? (cast?.multihitResult ?? 1) : undefined,
      effectId: parent instanceof EffectContext ? parent.effect?.id : undefined,
    }
    this.origin = freezeDamageRecord({
      ...identity,
      ...(identity.skillTags ? { skillTags: Object.freeze([...identity.skillTags]) } : {}),
    })
    const strike = damageType === DamageType.Physical || damageType === DamageType.Special
    this.policy = Object.freeze({
      skillModifiers: strike,
      shields: strike && !ignoreShield,
      skillReactions: strike,
      ...policy,
    })
    if (modified[0] !== 0 || modified[1] !== 0) this.addModified(...modified)
    if (minThreshold !== 0 || maxThreshold !== Number.MAX_SAFE_INTEGER) this.addThreshold(minThreshold, maxThreshold)
  }

  get isMarkDamage() {
    return this.origin.trigger === 'effect' && !(this.source instanceof Pet || this.source instanceof SkillInstance)
  }

  static fromEffect(parent: EffectContext<EffectTrigger>, target: Pet, amount: number, options: EffectDamageOptions) {
    const { damageType, element, policy } = options
    const source = parent.source
    const applier =
      options.credit === 'markApplier' && !(source instanceof SkillInstance) ? source.appliedBy : undefined
    const origin: DamageOrigin | undefined = applier?.petId
      ? {
          trigger: 'effect',
          executorId: source.id,
          holderId: source.id,
          effectId: parent.effect?.id,
          petId: applier.petId,
          skillId: applier.skillId,
          skillInstanceId: applier.skillInstanceId,
          skillSequenceId: applier.skillSequenceId,
          skillElement: element,
        }
      : undefined
    return new DamageContext(
      parent,
      parent.source,
      target,
      amount,
      damageType,
      false,
      1,
      false,
      1,
      [0, 0],
      0,
      Number.MAX_SAFE_INTEGER,
      element,
      origin,
      policy,
    )
  }

  get result() {
    return this.proposal.result
  }

  get damageResult(): number {
    return this.result?.dealtDamage ?? this.proposal.remaining ?? calculateDamageMagnitude(this)
  }

  addModifiers(id: string, terms: NumericModifierTerm[]): void {
    if (this.result) throw new Error('Damage already resolved')
    if (this.proposal.remaining !== undefined) throw new Error('Damage modifiers have already been evaluated')
    const before = this.damageResult
    const after = calculateDamageMagnitude(this, [...this.proposal.modifiers, ...terms])
    this.proposal.modifiers.push(...terms)
    this.proposal.trace.push(Object.freeze({ kind: 'modifier', id, targetId: this.target.id, before, after }))
  }

  /** Numeric terms are sampled once by authoring Values in the active effect frame. */
  addModified(percent: number, delta: number, sourceId = this.source.id as string): void {
    this.addModifiers(sourceId, [
      { type: 'percent', value: percent },
      { type: 'delta', value: delta },
    ])
  }

  /** Read-only aggregate for inspection by existing content. */
  get modified(): [number, number] {
    let percent = 0,
      delta = 0
    for (const term of this.proposal.modifiers) {
      if (term.type === 'percent') percent += term.value
      if (term.type === 'delta') delta += term.value
    }
    return [percent, delta]
  }

  get minThreshold(): number {
    return this.proposal.modifiers.reduce(
      (min, term) => (term.type === 'clampMin' ? Math.max(min, term.value) : min),
      0,
    )
  }

  get maxThreshold(): number {
    return this.proposal.modifiers.reduce(
      (max, term) => (term.type === 'clampMax' ? Math.min(max, term.value) : max),
      Number.MAX_SAFE_INTEGER,
    )
  }

  addThreshold(min?: number, max?: number, sourceId = this.source.id as string): void {
    this.addModifiers(sourceId, [
      ...(min === undefined ? [] : [{ type: 'clampMin' as const, value: min }]),
      ...(max === undefined ? [] : [{ type: 'clampMax' as const, value: max }]),
    ])
  }

  addRule(rule: DamageRule): void {
    if (this.result) throw new Error('Damage already resolved')
    if (!rule.id || !Number.isFinite(rule.priority ?? 0)) throw new Error('Invalid damage rule')
    const { applied, candidates } = this.proposal
    if (!applied.has(rule.id) && !candidates.has(rule.id))
      candidates.set(rule.id, { ...rule, target: rule.target ?? this.target })
  }

  reserveModifierCost(mark: MarkInstance, stacks: number | 'all'): boolean {
    return reserveDamageStacks(this, mark, stacks, 'modifier') > 0
  }
}

export interface HealResult {
  readonly requested: number
  readonly hpBefore: number
  readonly hpAfter: number
  readonly amount: number
  readonly status: 'committed' | BattleMessageData[BattleMessageType.HealFail]['reason']
}

export class HealContext extends Context {
  readonly type = 'heal'
  result?: HealResult
  resolve(hpBefore: number, hpAfter: number, status: HealResult['status']) {
    this.result = Object.freeze({
      requested: this.healResult,
      hpBefore,
      hpAfter,
      amount: Math.max(0, hpAfter - hpBefore),
      status,
    })
    return this.result
  }
  public readonly battle: Battle
  public available: boolean = true
  public healResult: number = 0
  constructor(
    public readonly parent: EffectContext<EffectTrigger>,
    public readonly source: MarkInstance | SkillInstance,
    public readonly target: Pet,
    public baseHeal: number,
    public modified: [number, number] = [0, 0], // 百分比修正, 固定值修正
  ) {
    super(parent)
    this.battle = parent.battle
    this.healResult = baseHeal
  }

  addModified: (percent: number, delta: number) => void = (percent, delta) => {
    addEventAdjustment(this, percent, delta)
  }

  get modifierTerms(): readonly NumericModifierTerm[] {
    return eventModifierTerms(this)
  }

  // For backward compatibility
  get value(): number {
    return this.healResult
  }

  set value(val: number) {
    this.healResult = val
  }
}

abstract class PendingMarkContext extends Context {
  // Effect dispatch can catch a handler error and continue. Keep the last valid value, but prevent commit.
  private invalidCountWrite?: RangeError

  protected get hasInvalidCountWrite(): boolean {
    return this.invalidCountWrite !== undefined
  }

  protected checkCountWrite<T>(validate: () => T): T {
    try {
      return validate()
    } catch (error) {
      if (error instanceof RangeError) this.invalidCountWrite ??= error
      throw error
    }
  }

  assertValidCountWrites(): void {
    if (this.invalidCountWrite) throw this.invalidCountWrite
  }
}

/** The recipient being checked is never the owner of a mark that's still pending transfer. */
export class MarkTargetContext extends Context {
  readonly type = 'mark-target'
  readonly battle: Battle
  available = true

  constructor(
    parent: AddMarkContext | SwitchPetContext | EffectContext<EffectTrigger>,
    readonly target: MarkOwner,
  ) {
    super(parent)
    this.battle = parent.battle
  }
}

export class AddMarkContext extends PendingMarkContext {
  get appliedBy(): MarkApplier | undefined {
    const actor = this.sourceActor
    const source = this.parent.source
    if (!actor) return source.owner instanceof Player ? Object.freeze({ playerId: source.owner.id }) : undefined
    if (!actor.owner || this.battle.petMap.get(actor.id) !== actor) throw new Error('Foreign mark applier')
    const identity = { playerId: actor.owner.id, petId: actor.id }
    if (!(source instanceof SkillInstance) || source.owner !== actor) return Object.freeze(identity)
    let event: AllContext | null = this.parent.parent
    while (event && !(event instanceof UseSkillContext)) event = event.parent
    const sequence =
      event?.skill === source && event.pet === actor ? this.battle.phaseManager.messageAnchors.get(event) : undefined
    return Object.freeze({
      ...identity,
      skillId: source.baseId,
      skillInstanceId: source.id,
      ...(sequence !== undefined && { skillSequenceId: sequence }),
    })
  }

  deferredDamage?: DeferredDamage
  public readonly instanceParams: MarkInstanceParams | undefined
  public result?: 'parameter-conflict'
  readonly type = 'add-mark'
  public readonly battle: Battle
  public available: boolean = true
  readonly requestedStack: number
  readonly requestedDuration: number
  private pendingStack = 0
  private pendingDuration = 0

  get stack(): number {
    return this.pendingStack
  }

  set stack(value: number) {
    const minimum = this.baseMark instanceof BaseStatLevelMark ? undefined : 0
    this.pendingStack = this.checkCountWrite(() => requireBattleInteger(value, 'Mark application stack', minimum))
  }

  get duration(): number {
    return this.pendingDuration
  }

  set duration(value: number) {
    this.pendingDuration = this.checkCountWrite(() => requireBattleInteger(value, 'Mark duration', -1))
  }
  constructor(
    public readonly parent: EffectContext<EffectTrigger>,
    public target: MarkOwner,
    public baseMark: BaseMark,
    stack?: number,
    duration?: number,
    public config?: Partial<MarkInstance['config']>,
    instanceParams?: MarkInstanceParams,
    public sourceActor = parent.sourceActor,
  ) {
    super(parent)
    this.instanceParams = normalizeMarkInstanceParams(baseMark, instanceParams)
    this.battle = parent.battle
    this.config = { ...(config ?? baseMark.config) }
    this.duration = duration ?? config?.duration ?? baseMark.config.duration
    this.stack =
      stack ?? config?.defaultStacks ?? baseMark.config.defaultStacks ?? config?.maxStacks ?? baseMark.config.maxStacks
    this.requestedStack = this.stack
    this.requestedDuration = this.duration
    this.validateCounts()
  }

  validateCounts(): void {
    this.assertValidCountWrites()
    validateMarkConfigCounts(this.baseMark.config, 'Base mark')
    validateMarkConfigCounts(this.config, 'Mark override')
    requireBattleInteger(this.duration, 'Mark duration', -1)
    const base = this.baseMark
    const isStage = base instanceof BaseStatLevelMark
    if (isStage) requireBattleInteger(base.initialLevel, 'Initial stat stage level')
    requireBattleInteger(this.stack, 'Mark application stack', isStage ? undefined : 0)
  }

  overrideConfig(overrideConfig: Partial<MarkInstance['config']>) {
    this.checkCountWrite(() => validateMarkConfigCounts(overrideConfig, 'Mark override'))
    this.config = {
      ...this.config,
      ...overrideConfig,
    }
  }

  setDuration(duration: number) {
    this.duration = duration
  }

  setStack(stack: number) {
    this.stack = stack
  }

  setMaxStack(stack: number) {
    this.checkCountWrite(() => requireBattleInteger(stack, 'Mark override maxStacks', 0))
    if (!this.config) this.config = {}
    this.config.maxStacks = stack
  }

  setPersistent(persistent: boolean) {
    if (!this.config) this.config = {}
    this.config.persistent = persistent
  }

  setStackable(stackable: boolean) {
    if (!this.config) this.config = {}
    this.config.stackable = stackable
  }

  setStackStrategy(stackStrategy: StackStrategy) {
    if (!this.config) this.config = {}
    this.config.stackStrategy = stackStrategy
  }

  setDestroyable(destroyable: boolean) {
    if (!this.config) this.config = {}
    this.config.destroyable = destroyable
  }

  setIsShield(isShield: boolean) {
    if (!this.config) this.config = {}
    this.config.isShield = isShield
  }

  setKeepOnSwitchOut(keepOnSwitchOut: boolean) {
    if (!this.config) this.config = {}
    this.config.keepOnSwitchOut = keepOnSwitchOut
  }

  setTransferOnSwitch(transferOnSwitch: boolean) {
    if (!this.config) this.config = {}
    this.config.transferOnSwitch = transferOnSwitch
  }

  setInheritOnFaint(inheritOnFaint: boolean) {
    if (!this.config) this.config = {}
    this.config.inheritOnFaint = inheritOnFaint
  }
}

export class RemoveMarkContext extends Context {
  readonly type = 'remove-mark'
  public readonly battle: Battle
  public available: boolean = true
  constructor(
    public readonly parent:
      EffectContext<EffectTrigger> | DamageContext | AddMarkContext | TurnContext | StackContext | SwitchPetContext,
    public mark: MarkInstance,
    public readonly reason: 'remove' | 'expiry' = 'remove',
  ) {
    super(parent)
    this.battle = parent.battle
  }
}

export class StackContext extends PendingMarkContext {
  readonly type = 'stack'
  public readonly battle: Battle
  public available: boolean = true
  private pendingStacks = 0
  private pendingDuration = 0

  get stacksAfter(): number {
    return this.pendingStacks
  }

  set stacksAfter(value: number) {
    this.pendingStacks = this.checkCountWrite(() => requireBattleInteger(value, 'Stack hook mark stack'))
  }

  get durationAfter(): number {
    return this.pendingDuration
  }

  set durationAfter(value: number) {
    this.pendingDuration = this.checkCountWrite(() => requireBattleInteger(value, 'Stack hook mark duration', -1))
  }

  constructor(
    public readonly parent: AddMarkContext,
    public readonly existingMark: MarkInstance,
    public readonly incomingMark: MarkInstance,
    public readonly stacksBefore: number,
    public readonly durationBefore: number,
    stacksAfter: number,
    durationAfter: number,
    public readonly stackStrategy: StackStrategy,
  ) {
    super(parent)
    this.battle = parent.battle
    this.stacksAfter = stacksAfter
    this.durationAfter = durationAfter
  }

  // 获取叠层变化量
  get stackChange(): number {
    return requireBattleInteger(this.stacksAfter - this.stacksBefore, 'Mark stack change')
  }

  get durationChange(): number {
    return requireBattleInteger(this.durationAfter - this.durationBefore, 'Mark duration change')
  }

  // 更新叠层后的值（允许effect修改）
  updateStacksAfter(newStacks: number): void {
    this.stacksAfter = newStacks
  }

  updateDurationAfter(newDuration: number): void {
    this.durationAfter = newDuration
  }
}

export class ConsumeStackContext extends PendingMarkContext {
  readonly type = 'consumeStack'
  public readonly battle: Battle
  private enabled = true
  private pendingAmount = 0

  get available(): boolean {
    return this.enabled && !this.hasInvalidCountWrite
  }

  set available(value: boolean) {
    this.enabled = value
  }

  get actualAmount(): number {
    return this.pendingAmount
  }

  set actualAmount(value: number) {
    this.pendingAmount = this.checkCountWrite(() => requireBattleInteger(value, 'Actual stack debit'))
  }

  constructor(
    public readonly parent: EffectContext<EffectTrigger> | DamageContext,
    public readonly mark: MarkInstance,
    public readonly requestedAmount: number,
    actualAmount: number = 0,
    public readonly reason: 'effect' | 'modifier' | 'rule' | 'shield' = 'effect',
  ) {
    super(parent)
    this.battle = parent.battle
    requireBattleInteger(requestedAmount, 'Requested stack debit')
    this.actualAmount = actualAmount
  }

  // 允许效果修改实际消耗的数量
  setActualAmount(amount: number): void {
    const requested = this.checkCountWrite(() => requireBattleInteger(amount, 'Actual stack debit'))
    this.actualAmount = Math.max(0, Math.min(requested, this.mark.stack, this.requestedAmount))
  }
}

type V1TriggerContextMap = {
  [EffectTrigger.OnBattleStart]: Battle
  [EffectTrigger.OnDetermineSelections]: DetermineSelectionsContext

  [EffectTrigger.BeforeSort]: UseSkillContext
  [EffectTrigger.BeforeUseSkillCheck]: UseSkillContext
  [EffectTrigger.OnSkillAttempt]: UseSkillContext
  [EffectTrigger.AfterUseSkillCheck]: UseSkillContext
  [EffectTrigger.PreDamage]: UseSkillContext
  [EffectTrigger.OnCritPreDamage]: UseSkillContext
  [EffectTrigger.BeforeMultiHit]: UseSkillContext
  [EffectTrigger.BeforeHit]: UseSkillContext
  [EffectTrigger.OnHit]: UseSkillContext
  [EffectTrigger.OnMiss]: UseSkillContext
  [EffectTrigger.AfterSkillHits]: UseSkillContext
  [EffectTrigger.AfterAttacked]: UseSkillContext
  [EffectTrigger.BeforeDefeat]: DefeatContext
  [EffectTrigger.OnDefeat]: DefeatContext
  [EffectTrigger.SkillUseEnd]: UseSkillContext

  [EffectTrigger.OnDamageReplacement]: DamageContext
  [EffectTrigger.OnDamagePrevented]: DamageContext
  [EffectTrigger.OnBeforeCalculateDamage]: DamageContext
  [EffectTrigger.OnDamage]: DamageContext
  [EffectTrigger.Shield]: DamageContext
  [EffectTrigger.PostDamage]: DamageContext
  [EffectTrigger.OnCritPostDamage]: DamageContext

  [EffectTrigger.TurnStart]: TurnContext
  [EffectTrigger.TurnEnd]: TurnContext

  [EffectTrigger.OnBeforeAddMark]: AddMarkContext
  [EffectTrigger.OnCheckMarkTarget]: MarkTargetContext
  [EffectTrigger.OnAnyMarkAdded]: AddMarkContext
  [EffectTrigger.OnRemoveMark]: RemoveMarkContext
  [EffectTrigger.OnMarkCreated]: AddMarkContext
  [EffectTrigger.OnMarkDestroy]: RemoveMarkContext
  [EffectTrigger.OnMarkDurationEnd]: TurnContext

  [EffectTrigger.OnStackBefore]: StackContext
  [EffectTrigger.OnStack]: StackContext
  [EffectTrigger.OnBeforeConsumeStack]: ConsumeStackContext
  [EffectTrigger.OnConsumeStack]: ConsumeStackContext
  [EffectTrigger.OnBeforeHeal]: HealContext
  [EffectTrigger.OnHeal]: HealContext
  [EffectTrigger.BeforeRageSet]: RageContext
  [EffectTrigger.BeforeRageGain]: RageContext
  [EffectTrigger.BeforeRageLoss]: RageContext
  [EffectTrigger.OnRageGain]: RageContext
  [EffectTrigger.OnRageLoss]: RageContext

  [EffectTrigger.OnSwitchIn]: SwitchPetContext
  [EffectTrigger.OnSwitchOut]: SwitchPetContext
  [EffectTrigger.OnOwnerSwitchIn]: SwitchPetContext
  [EffectTrigger.OnOwnerSwitchOut]: SwitchPetContext

  [EffectTrigger.BeforeTransform]: TransformContext
  [EffectTrigger.OnTransform]: TransformContext
  [EffectTrigger.AfterTransform]: TransformContext
  [EffectTrigger.OnTransformEnd]: TransformContext

  [EffectTrigger.BeforeEffect]: AllContext
  [EffectTrigger.AfterEffect]: AllContext
}

// Current const also declares V2-only triggers. They have no V1 dispatch sites.
export type TriggerContextMap = V1TriggerContextMap &
  Record<Exclude<EffectTrigger, keyof V1TriggerContextMap>, AllContext>

export class EffectContext<T extends EffectTrigger> extends Context {
  readonly type = 'effect'
  public readonly battle: Battle
  public available: boolean = true

  readonly sourceActor?: Pet
  public success?: boolean
  constructor(
    public readonly parent: TriggerContextMap[T],
    public readonly trigger: T,
    public readonly source: SkillInstance | MarkInstance,
    public readonly effect?: Effect<EffectTrigger>,
  ) {
    super(parent)
    this.battle = parent.battle
    this.sourceActor = source.owner instanceof Pet ? source.owner : undefined
  }
}

export class TransformContext extends Context {
  readonly type = 'transform'
  public readonly battle: Battle
  public available: boolean = true

  constructor(
    public readonly parent: EffectContext<EffectTrigger> | Battle,
    public readonly target: Pet | SkillInstance | MarkInstance,
    public readonly targetType: 'pet' | 'skill' | 'mark',
    public readonly fromBase: any, // Species | BaseSkill | BaseMark
    public readonly toBase: any, // Species | BaseSkill | BaseMark
    public readonly transformType: 'temporary' | 'permanent',
    public readonly priority: number,
    public readonly causedBy?: MarkInstance | SkillInstance | Effect<EffectTrigger>,
  ) {
    super(parent)
    this.battle = parent.battle
  }
}
