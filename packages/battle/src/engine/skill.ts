import { initializeOwnerRelations } from './values/relations'
// skill.ts
import {
  AttackTargetOpinion,
  Category,
  EffectTrigger,
  Element,
  IgnoreStageStrategy,
  type baseSkillId,
  type skillId,
  type SkillMessage,
} from '@arcadia-eternity/const'
import { nanoid } from 'nanoid'
import { Effect, effectiveEffects, type EffectContainer, type TemporaryEffect } from './effect'
import { type Instance, type OwnedEntity, type Prototype } from './entity'
import { Pet } from './pet'
import { AttributeSystem, type SkillAttributes } from './attributeSystem'
import { copyMultihit, type AuthoredMultihit, type Multihit } from './multihit'

export class BaseSkillBuilder {
  #id = '' as baseSkillId
  #type: Element = Element.Normal
  #power = 0
  #accuracy = 100
  #rageCost = 0
  #target = AttackTargetOpinion.opponent
  #skillType = Category.Physical
  #effects: Effect<EffectTrigger>[] = []
  #priority: number = 0
  #sureHit: boolean = false
  #sureCrit: boolean = false
  #ignoreShield: boolean = false
  #ignoreOpponentStageStrategy: IgnoreStageStrategy = IgnoreStageStrategy.none
  #multihit: Multihit = 1
  #tags: string[] = []

  withID(id: string) {
    this.#id = id as baseSkillId
    return this
  }

  withType(type: Element) {
    this.#type = type
    return this
  }

  withPower(power: number) {
    this.#power = power
    return this
  }

  withAccuracy(accuracy: number) {
    this.#accuracy = accuracy
    return this
  }

  withRageCost(cost: number) {
    this.#rageCost = cost
    return this
  }

  withTarget(target: AttackTargetOpinion) {
    this.#target = target
    return this
  }

  withSkillType(type: Category) {
    this.#skillType = type
    return this
  }

  addEffect(effect: Effect<EffectTrigger>) {
    this.#effects.push(effect)
    return this
  }

  setSureHit() {
    this.#sureHit = true
    return this
  }

  setSureCrit() {
    this.#sureCrit = true
    return this
  }

  /** Author a signed integer count or a pair of integer endpoints. */
  withMultihit<const H extends Multihit>(hit: AuthoredMultihit<H>) {
    this.#multihit = copyMultihit(hit)
    return this
  }

  withTag(...arg: string[]) {
    this.#tags.push(...arg)
    return this
  }

  build() {
    return new BaseSkill(
      this.#id,
      this.#skillType,
      this.#type,
      this.#power,
      this.#accuracy,
      this.#rageCost,
      this.#priority,
      this.#target,
      this.#multihit,
      this.#sureHit,
      this.#sureCrit,
      this.#ignoreShield,
      this.#ignoreOpponentStageStrategy,
      this.#tags,
      this.#effects,
    )
  }
}

class BaseSkill implements Prototype {
  public readonly effects: Effect<EffectTrigger>[] = []

  constructor(
    public readonly id: baseSkillId,
    public readonly category: Category,
    public readonly element: Element,
    public readonly power: number,
    public readonly accuracy: number,
    public readonly rage: number,
    public readonly priority: number = 0,
    public readonly target: AttackTargetOpinion = AttackTargetOpinion.opponent,
    public readonly multihit: Multihit = 1,
    public readonly sureHit: boolean = false,
    public readonly sureCrit: boolean = false,
    public readonly ignoreShield: boolean = false,
    public readonly ignoreOpponentStageStrategy: IgnoreStageStrategy = IgnoreStageStrategy.none,
    public readonly tags: string[] = [],
    effects: Effect<EffectTrigger>[] = [],
  ) {
    this.multihit = copyMultihit(multihit)
    this.effects = effects
  }

  static Builder = BaseSkillBuilder
}

interface SkillOverrides {
  id?: skillId
  power?: number
  accuracy?: number
  rage?: number
  priority?: number
  target?: AttackTargetOpinion
  multihit?: Multihit
  sureHit?: boolean
  sureCrit?: boolean
  ignoreShield?: boolean
  tag?: string[]
  effects?: Effect<EffectTrigger>[]
}

class SkillInstance implements EffectContainer, OwnedEntity<Pet | null>, Instance {
  temporaryEffects: TemporaryEffect[] = []

  get isSuppressed() {
    return !!this.owner?.frozenBy
  }
  public owner: Pet | null = null
  public readonly id: skillId
  public readonly category: Category
  public readonly element: Element
  public readonly target: AttackTargetOpinion = AttackTargetOpinion.opponent
  public readonly multihit: Multihit = 1
  public sureHit: boolean = false
  public readonly sureCrit: boolean = false
  public readonly ignoreShield: boolean = false
  public readonly tags: string[] = []
  effects: Effect<EffectTrigger>[] = []

  // Attribute system for managing skill parameters
  public readonly attributeSystem: AttributeSystem<SkillAttributes>

  constructor(
    public readonly base: BaseSkill,
    overrides?: SkillOverrides,
  ) {
    this.id = overrides?.id ?? (nanoid() as skillId)
    initializeOwnerRelations(this)
    this.category = base.category
    this.element = base.element
    this.target = overrides?.target ?? base.target
    this.multihit = copyMultihit(overrides?.multihit ?? base.multihit)
    this.sureHit = overrides?.sureHit ?? base.sureHit
    this.sureCrit = overrides?.sureCrit ?? base.sureCrit
    this.ignoreShield = overrides?.ignoreShield ?? base.ignoreShield
    this.tags = overrides?.tag ? [...base.tags, ...overrides.tag] : [...base.tags]
    this.effects = [...base.effects, ...(overrides?.effects ? overrides.effects : [])]

    this.attributeSystem = new AttributeSystem<SkillAttributes>()
    this.attributeSystem.bindSkill(this)
    this.attributeSystem.registerBaseAttribute('power', overrides?.power ?? base.power)
    this.attributeSystem.registerBaseAttribute('accuracy', overrides?.accuracy ?? base.accuracy)
    this.attributeSystem.registerBaseAttribute('rage', overrides?.rage ?? base.rage)
    this.attributeSystem.registerBaseAttribute('priority', overrides?.priority ?? base.priority)
    this.attributeSystem.registerBaseAttribute('appeared', false)
  }

  get power(): number {
    return this.attributeSystem.getCurrentValue('power') as number
  }

  set power(value: number) {
    this.attributeSystem.updateBaseValue('power', value)
  }

  get accuracy(): number {
    return this.attributeSystem.getCurrentValue('accuracy') as number
  }

  set accuracy(value: number) {
    this.attributeSystem.updateBaseValue('accuracy', value)
  }

  get rage(): number {
    return this.attributeSystem.getCurrentValue('rage') as number
  }

  set rage(value: number) {
    this.attributeSystem.updateBaseValue('rage', value)
  }

  get priority(): number {
    return this.attributeSystem.getCurrentValue('priority') as number
  }

  set priority(value: number) {
    this.attributeSystem.updateBaseValue('priority', value)
  }

  get appeared(): boolean {
    return this.attributeSystem.getCurrentValue('appeared') as boolean
  }

  set appeared(value: boolean) {
    this.attributeSystem.updateBaseValue('appeared', value)
  }

  get baseId() {
    return this.base.id
  }

  setOwner(owner: Pet): void {
    this.owner = owner
    if (owner.owner?.battle) this.attributeSystem.setBattleId(owner.owner.battle.id)
  }

  getEffects(trigger: EffectTrigger): Effect<EffectTrigger>[] {
    return effectiveEffects(this).filter(effect => effect.triggers.includes(trigger))
  }

  toMessage(viewerId?: string, showHidden = false): SkillMessage {
    const isSelf = viewerId === this.owner?.owner?.id
    const shouldShowDetails = this.appeared || isSelf || showHidden

    if (shouldShowDetails) {
      // 只有在是自己的技能或显示隐藏信息时才包含 modifier 状态
      const shouldShowModifiers = isSelf || showHidden
      const modifierState = shouldShowModifiers ? this.attributeSystem.getDetailedModifierState() : undefined

      return {
        isUnknown: false,
        id: this.id,
        baseId: this.baseId,
        category: this.category,
        element: this.element,
        power: this.power,
        rage: this.rage,
        accuracy: this.accuracy,
        priority: this.priority,
        target: this.target,
        multihit: this.multihit,
        sureHit: this.sureHit,
        tag: this.tags,
        modifierState,
      }
    }

    // 返回空占位符
    return {
      isUnknown: true,
      id: this.id,
      baseId: '' as baseSkillId,
      category: Category.Physical,
      element: Element.Normal,
      power: 0,
      rage: 0,
      accuracy: 0,
      priority: 0,
      target: AttackTargetOpinion.opponent,
      multihit: 1,
      sureHit: false,
      tag: [],
    }
  }
}

// Keep the runtime classes and their own fields shared with the content parser and snapshot ledger.
type AuthoredBaseSkill = BaseSkill
/** Subclasses that supply a hit count to super should specialize the base, for example `extends BaseSkill<2>`. */
const AuthoredBaseSkill: {
  new <const H extends Multihit = Multihit>(
    id: baseSkillId,
    category: Category,
    element: Element,
    power: number,
    accuracy: number,
    rage: number,
    priority?: number,
    target?: AttackTargetOpinion,
    multihit?: AuthoredMultihit<H>,
    sureHit?: boolean,
    sureCrit?: boolean,
    ignoreShield?: boolean,
    ignoreOpponentStageStrategy?: IgnoreStageStrategy,
    tags?: string[],
    effects?: Effect<EffectTrigger>[],
  ): BaseSkill
  readonly prototype: BaseSkill
  Builder: typeof BaseSkillBuilder
} = BaseSkill

type AuthoredSkillInstance = SkillInstance
/** Subclasses that override multihit in super should specialize the base, for example `extends SkillInstance<2>`. */
const AuthoredSkillInstance: {
  new <const H extends Multihit = Multihit>(
    base: BaseSkill,
    overrides?: Omit<SkillOverrides, 'multihit'> & { multihit?: AuthoredMultihit<H> },
  ): SkillInstance
  readonly prototype: SkillInstance
} = SkillInstance

export { AuthoredBaseSkill as BaseSkill, AuthoredSkillInstance as SkillInstance }
/** Internal constructor for parsed wire data. */
export { BaseSkill as BaseSkillFromContent }
