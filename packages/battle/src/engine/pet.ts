import { boundaries, type LifeState } from './life'
import { petSkin } from './pet-appearance'
import { initializePetRelations } from './values/relations'
import {
  Category,
  CleanStageStrategy,
  Element,
  type Events,
  floorNonnegativeBattleInteger,
  Gender,
  IgnoreStageStrategy,
  Nature,
  NatureMap,
  trainingStat,
  type markId,
  type skillId,
  type petId,
  type PetMessage,
  RAGE_PER_TURN,
  type speciesId,
  type StatOnBattle,
  type StatOutBattle,
  type StatTypeOnBattle,
  StatTypeOnlyBattle,
  StatTypeWithoutHp,
} from '@arcadia-eternity/const'
import type { Instance, OwnedEntity, Prototype } from './entity'
import { BaseMark, type MarkInstance, StatLevelMarkInstanceImpl } from './mark'
import { Player } from './player'
import { BaseSkill, SkillInstance } from './skill'
import { PetAttributeSystem } from './attributeSystem'
import type { Emitter } from 'mitt'

export interface Species extends Prototype {
  id: speciesId //约定:id为原中文名的拼音拼写
  num: number //用于原游戏内的序号
  battleOnly?: boolean
  element: Element
  elements?: readonly string[]
  baseStats: StatOutBattle
  genderRatio: [number, number] | 'Fusion' | null
  heightRange: [number, number]
  weightRange: [number, number]
  enhancementBranches?: string[]
  ability?: BaseMark[]
  emblem?: BaseMark[]
}

// 精灵类
export class Pet implements OwnedEntity, Instance {
  public emitter?: Emitter<Events>

  public gender: Gender

  public readonly baseCritRate: number = 7 // 暴击率默认为7%
  public readonly baseAccuracy: number = 100 // 命中率默认为100%
  public readonly baseRageObtainEfficiency: number = 1
  get elements(): readonly Element[] {
    const elements = this.formElements
    return this.owner?.battle?.dualElements && elements ? elements : [this.element]
  }
  declare fusion?: PetMessage['fusion']
  declare fusionData?: import('./fusion').FusionData
  declare frozenBy?: petId
  private get formElements() {
    return this.form?.elements ?? (this.form?.element ? undefined : this.species.elements)
  }
  private get form() {
    return this.species === this.originalSpecies ? this.fusionData : undefined
  }
  get baseStats(): StatOutBattle {
    return this.form?.baseStats ? { ...this.base.baseStats, ...this.form.baseStats } : this.base.baseStats
  }
  public element: Element
  public isAlive: boolean = true
  public owner: Player | null
  public marks: MarkInstance[] = []
  public skills: SkillInstance[] = []

  private _base: Species
  declare life?: LifeState

  restoreBoundaries(ids?: readonly number[]) {
    if (this.life) this.life.broken = ids ? this.life.broken.filter(id => !ids.includes(id)) : []
  }

  public appeared: boolean = false

  // Attribute system for managing stats and currentHp
  public readonly attributeSystem: PetAttributeSystem

  constructor(
    public readonly name: string,
    public readonly id: petId,
    public readonly originalSpecies: Species,
    public readonly level: number,
    public readonly evs: StatOutBattle,
    public readonly ivs: StatOutBattle,
    public readonly nature: string,
    public readonly baseSkills: BaseSkill[],
    public readonly ability?: BaseMark,
    public readonly emblem?: BaseMark,
    public readonly weight?: number,
    public readonly height?: number,
    gender?: Gender,
    public readonly maxHp?: number, //可以额外手动设置hp
    public readonly natureMultipliers?: StatOutBattle,
    public readonly enhancementBonus?: StatOutBattle,
  ) {
    this._base = originalSpecies

    this.element = originalSpecies.element
    this.owner = null
    initializePetRelations(this)

    // Initialize attribute system with pet ID (battleId will be set later in setOwner)
    this.attributeSystem = new PetAttributeSystem(this.id)

    const ratio = originalSpecies.genderRatio
    if (ratio === 'Fusion') this.gender = Gender.Fusion
    else if (gender !== undefined && gender !== Gender.Fusion) this.gender = gender
    else this.gender = !ratio ? Gender.NoGender : ratio[0] ? Gender.Female : Gender.Male
  }

  // base 和 species 都指向同一个对象，确保变身时两者保持同步
  get base(): Species {
    return this._base
  }

  set base(newBase: Species) {
    this._base = newBase
    this.refreshElement()
  }

  private refreshElement() {
    const elements = this.formElements
    this.element =
      this.owner?.battle?.dualElements && elements
        ? elements[0]
        : (this.form?.element ?? this.form?.elements?.[0] ?? this.species.element)
  }

  get species(): Species {
    return this._base
  }

  // Convenience getters for accessing attributes through the system
  get currentHp(): number {
    return this.attributeSystem.getCurrentHp()
  }

  set currentHp(value: number) {
    this.attributeSystem.setCurrentHp(value)
  }

  get stat(): StatOnBattle {
    return this.attributeSystem.getEffectiveStats()
  }

  get maxRage() {
    if (this.owner?.doubles && !this.owner.doubles.slots.includes(this)) return 0
    return this.owner?.rageAttributes(this).getMaxRage() ?? 0
  }

  get currentRage() {
    if (this.owner?.doubles && !this.owner.doubles.slots.includes(this)) return 0
    return this.owner?.rageAttributes(this).getCurrentRage() ?? 0
  }

  set currentRage(value) {
    if (this.owner?.doubles && !this.owner.doubles.slots.includes(this)) return
    this.owner?.rageAttributes(this).setCurrentRage(value)
  }

  public isActive() {
    return this.owner?.doubles
      ? this.isAlive && this.owner.doubles.slots.includes(this)
      : this.owner?.activePet === this
  }

  private calculateStat(type: StatTypeOnBattle): number {
    if (type in StatTypeOnlyBattle) {
      return this.calculateStatOnlyBattle(type)
    } else if (type in StatTypeWithoutHp) {
      return this.calculateStatWithoutHp(type as StatTypeWithoutHp)
    }
    throw new Error('Invalid StatType')
  }

  calculateStatWithoutHp(type: StatTypeWithoutHp, effort = this.evs[type]): number {
    return trainingStat(
      type,
      this.baseStats[type],
      this.level,
      this.ivs[type],
      effort,
      (this.natureMultipliers ?? NatureMap[this.nature as Nature])[type],
      this.owner?.battle?.enhancementActive ? this.enhancementBonus?.[type] : 0,
    )
  }

  private calculateStatOnlyBattle(type: StatTypeOnBattle): number {
    let base: number
    switch (type) {
      case 'accuracy':
        base = this.baseAccuracy
        break
      case 'critRate':
        base = this.baseCritRate
        break
      case 'evasion':
        base = this.owner?.battle?.baseEvasion ?? 0
        break
      case 'ragePerTurn':
        base = RAGE_PER_TURN
        break
      case StatTypeWithoutHp.atk:
      case StatTypeWithoutHp.def:
      case StatTypeWithoutHp.spa:
      case StatTypeWithoutHp.spd:
      case StatTypeWithoutHp.spe:
        base = this.calculateStatWithoutHp(type)
        break
      case StatTypeOnlyBattle.weight:
        base = this.weight ?? this.base.weightRange[1]
        break
      case StatTypeOnlyBattle.height:
        base = this.height ?? this.base.heightRange[1]
        break
      case StatTypeOnlyBattle.maxHp:
        base = this.calculateMaxHp()
        break
      default:
        throw new Error(`Invalid StatType: ${type}`)
    }
    return base
  }

  private calculateMaxHp(): number {
    if (this.maxHp !== undefined) return floorNonnegativeBattleInteger(this.maxHp)
    return trainingStat(
      'hp',
      this.baseStats.hp,
      this.level,
      this.ivs.hp,
      this.evs.hp,
      (this.natureMultipliers ?? NatureMap[this.nature as Nature]).hp,
      this.owner?.battle?.enhancementActive ? this.enhancementBonus?.hp : 0,
    )
  }

  public setOwner(player: Player, emitter: Emitter<Events>) {
    // 防止重复初始化
    if (this.owner === player && this.emitter === emitter) {
      return
    }

    this.owner = player
    this.refreshElement()
    this.emitter = emitter

    // Set battleId for attribute system if player has a battle
    if (player.battle) {
      this.attributeSystem.setBattleId(player.battle.id)
      this.attributeSystem.statPenaltyLevel = player.battle.scaleStatPenaltiesByLevel ? this.level : undefined
    }

    // 只在第一次设置owner时初始化技能
    if (this.skills.length === 0) {
      this.skills = this.baseSkills.map(
        s =>
          new SkillInstance(
            s,
            this.fusion && player.battle ? { id: player.battle.allocateRosterId('move') as skillId } : undefined,
          ),
      )
      this.skills.forEach(skill => {
        skill.setOwner(this)
        // Set battleId for skill attribute systems
        if (player.battle) {
          skill.attributeSystem.setBattleId(player.battle.id)
        }
      })
    }

    // Calculate base stats and initialize attribute system
    const baseStats = this.calculateStats()

    // Set weight and height in base stats
    if (!this.weight) baseStats.weight = this.originalSpecies.weightRange[1]
    else baseStats.weight = this.weight
    if (!this.height) baseStats.height = this.originalSpecies.heightRange[1]
    else baseStats.height = this.height

    // Initialize attribute system with calculated stats
    this.attributeSystem.initializePetAttributes(baseStats, baseStats.maxHp)

    const markIdentity = () =>
      this.fusion && player.battle ? { id: player.battle.allocateRosterId('innate') as markId } : undefined
    // 防止重复添加特性和纹章印记
    if (this.ability) {
      // 检查是否已经存在相同的特性印记
      const existingAbilityMark = this.marks.find(mark => mark.base.id === this.ability!.id)
      if (!existingAbilityMark) {
        const abilityMark = this.ability.createInstance(markIdentity())
        abilityMark.setOwner(this, emitter)
        this.marks.push(abilityMark)
      }
    }
    if (this.emblem) {
      // 检查是否已经存在相同的纹章印记
      const existingEmblemMark = this.marks.find(mark => mark.base.id === this.emblem!.id)
      if (!existingEmblemMark) {
        const emblemMark = this.emblem.createInstance(markIdentity())
        emblemMark.setOwner(this, emitter)
        this.marks.push(emblemMark)
      }
    }
  }

  calculateStats() {
    const stat = {
      maxHp: this.calculateStat(StatTypeOnlyBattle.maxHp),
      atk: this.calculateStat(StatTypeWithoutHp.atk),
      def: this.calculateStat(StatTypeWithoutHp.def),
      spa: this.calculateStat(StatTypeWithoutHp.spa),
      spd: this.calculateStat(StatTypeWithoutHp.spd),
      spe: this.calculateStat(StatTypeWithoutHp.spe),
      accuracy: this.calculateStat(StatTypeOnlyBattle.accuracy),
      critRate: this.calculateStat(StatTypeOnlyBattle.critRate),
      evasion: this.calculateStat(StatTypeOnlyBattle.evasion),
      ragePerTurn: this.calculateStat(StatTypeOnlyBattle.ragePerTurn),
      weight: this.calculateStat(StatTypeOnlyBattle.weight),
      height: this.calculateStat(StatTypeOnlyBattle.height),
    }
    return stat
  }

  get actualStat(): StatOnBattle {
    return this.getEffectiveStat()
  }

  public getEffectiveStat(ignoreMark = false, ignoreStageStrategy = IgnoreStageStrategy.none): StatOnBattle {
    return ignoreMark ? this.calculateStats() : this.attributeSystem.getEffectiveStats(ignoreStageStrategy)
  }

  /** Snapshot each stat's members when reached, then test each level immediately before yielding. */
  public *getClearableStatStageMarks(
    cleanStageStrategy = CleanStageStrategy.positive,
    ...statTypes: StatTypeWithoutHp[]
  ): Generator<StatLevelMarkInstanceImpl> {
    if (statTypes.length === 0) {
      statTypes = [
        StatTypeWithoutHp.atk,
        StatTypeWithoutHp.def,
        StatTypeWithoutHp.spa,
        StatTypeWithoutHp.spd,
        StatTypeWithoutHp.spe,
      ]
    }
    for (const statType of statTypes) {
      const statStageMarks = this.marks.filter(
        (mark): mark is StatLevelMarkInstanceImpl =>
          mark instanceof StatLevelMarkInstanceImpl && mark.statType === statType,
      )
      for (const mark of statStageMarks) {
        const stage = mark.level
        if (
          cleanStageStrategy === CleanStageStrategy.all ||
          (cleanStageStrategy === CleanStageStrategy.positive && stage > 0) ||
          (cleanStageStrategy === CleanStageStrategy.negative && stage < 0)
        )
          yield mark
      }
    }
  }

  /**
   * 获取技能的原始类型（考虑变形）
   */
  private getSkillOriginalCategory(skill: SkillInstance): Category {
    if (!this.owner?.battle?.transformationSystem) {
      return skill.category
    }

    // 获取变身状态
    const transformState = this.owner.battle.transformationSystem.getTransformationState(skill)
    if (!transformState.isTransformed || !transformState.activeTransformation) {
      return skill.category
    }

    // 返回原始base的category（只有BaseSkill有category属性）
    const originalBase = transformState.currentTransformations[0]?.originalBase
    if (originalBase && 'category' in originalBase) {
      return (originalBase as BaseSkill).category
    }

    return skill.category
  }

  /**
   * 按原始类型排序技能
   */
  private sortSkillsByOriginalCategory(skills: SkillInstance[]): SkillInstance[] {
    return [...skills].sort((a, b) => {
      const aOriginalCategory = this.getSkillOriginalCategory(a)
      const bOriginalCategory = this.getSkillOriginalCategory(b)

      // Climax技能排在最后
      if (aOriginalCategory === Category.Climax && bOriginalCategory !== Category.Climax) {
        return 1
      }
      if (bOriginalCategory === Category.Climax && aOriginalCategory !== Category.Climax) {
        return -1
      }

      // 其他技能保持原有顺序
      return 0
    })
  }

  toMessage(viewerId?: string, showHidden = false): PetMessage {
    const isSelf = viewerId === this.owner?.id
    const shouldShowDetails = this.appeared || isSelf || showHidden
    const skinId = shouldShowDetails && petSkin(this)

    // 只有在显示详细信息且是自己的宠物或显示隐藏信息时才包含 modifier 状态
    const shouldShowModifiers = shouldShowDetails && (isSelf || showHidden)
    const modifierState = shouldShowModifiers ? this.attributeSystem.getDetailedModifierState() : undefined

    // 按原始类型排序技能
    const sortedSkills = shouldShowDetails ? this.sortSkillsByOriginalCategory(this.skills) : undefined

    return {
      isUnknown: !shouldShowDetails,
      ...(skinId && { skinId }),
      ...(skinId && this.species !== this.originalSpecies && { originalSpeciesID: this.originalSpecies.id }),
      name: shouldShowDetails ? this.name : '',
      id: this.id,
      speciesID: shouldShowDetails ? this.species.id : ('' as speciesId),
      ...(shouldShowDetails && this.elements.length > 1 && { elements: [...this.elements] }),
      ...(shouldShowDetails && this.fusion && { fusion: structuredClone(this.fusion) }),
      element: shouldShowDetails ? this.element : Element.Normal,
      level: shouldShowDetails ? this.level : 0,
      ...(shouldShowDetails && this.life && { boundaries: boundaries(this.life, this.stat.maxHp) }),
      currentHp: shouldShowDetails ? this.currentHp : 0,
      maxHp: shouldShowDetails ? this.stat.maxHp : 0,
      marks: shouldShowDetails ? this.marks.map(m => m.toMessage.call(m)) : [],
      stats: isSelf || showHidden ? this.stat : undefined,
      skills: sortedSkills ? sortedSkills.map(s => s.toMessage.call(s, viewerId, showHidden)) : undefined,
      modifierState,
    }
  }

  get status(): string {
    return [`NAME:${this.name} HP: ${this.currentHp}/${this.stat.maxHp}`].join(' | ')
  }
}
