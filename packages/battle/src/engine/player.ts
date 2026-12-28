import type { RegisteredBattleAction } from './phase/battleActions'
import {
  type BattleMessage,
  publicBattleMessage,
  BattlePhase,
  type BattleState,
  BattleStatus,
  type Events,
  MAX_RAGE,
  type PlayerMessage,
  type PlayerSelection,
  type SwitchPetSelection,
  type UseSkillSelection,
  type playerId,
} from '@arcadia-eternity/const'
import type { Battle } from './battle'
import type { BattlePolicy } from './controller'
import type { MarkInstance } from './mark'
import { reservedPartner } from './fusion'
import { Pet } from './pet'
import { PlayerAttributeSystem } from './attributeSystem'
import { isOfflineSimulation } from './simulation'
import * as jsondiffpatch from 'jsondiffpatch'
import type { Emitter } from 'mitt'
import { initializePlayerRelations } from './values/relations'

export function sameSelection(option: PlayerSelection, selection: PlayerSelection): boolean {
  if (option.player !== selection.player || option.type !== selection.type) return false
  switch (option.type) {
    case 'action':
      return selection.type === 'action' && option.action === selection.action && option.option === selection.option
    case 'do-nothing':
      return selection.type === 'do-nothing' && option.actor === selection.actor
    case 'use-skill':
      return (
        selection.type === 'use-skill' &&
        option.actor === selection.actor &&
        option.skill === selection.skill &&
        option.target === selection.target
      )
    case 'switch-skill':
      return selection.type === 'switch-skill' && option.pet === selection.pet && option.skill === selection.skill
    case 'switch-pet':
      return selection.type === 'switch-pet' && option.pet === selection.pet && option.actor === selection.actor
    case 'team-selection':
      return false
    default:
      return true
  }
}

export class Player {
  declare controller?: BattlePolicy
  declare turnActions?: ReadonlyMap<string, RegisteredBattleAction>
  public marks: MarkInstance[] = []
  public emitter?: Emitter<Events>

  private lastStateMessage: BattleState = {} as BattleState
  public battle?: Battle
  public owner?: Battle
  public selection: PlayerSelection | null = null
  private disabledSelections?: PlayerSelection[]
  /** Front position. In doubles the other living teammate is also on the field. */
  public activePet: Pet
  declare doubles?: {
    slots: [Pet | null, Pet | null]
    ally?: Pet
    secondAttributes: PlayerAttributeSystem
    firstSelection?: PlayerSelection
    rearDisabled?: PlayerSelection[]
    fusionPartners?: Map<string, string>
  }

  /** Called after registration, once instance IDs and both rosters have been validated. */
  enableDoubles(battleId: string) {
    const secondAttributes = new PlayerAttributeSystem(this.id + '/sub', battleId)
    secondAttributes.initializePlayerAttributes(this.currentRage, this.maxRage)
    this.doubles = { slots: [this.team[0], this.team[1]], secondAttributes }
    this.team[1].appeared = true
  }

  /** Front order can change on every attack. The two rage pools stay with their slots. */
  get fieldPets(): Pet[] {
    if (!this.doubles) return [this.activePet]
    const [first, second] = this.doubles.slots
    const other = this.activePet === first ? second : first
    return other ? [this.activePet, other] : [this.activePet]
  }

  get activePets(): Pet[] {
    return this.doubles ? this.fieldPets.filter(pet => pet.isAlive) : [this.activePet]
  }

  private get reserves(): Pet[] {
    const field = this.fieldPets
    return this.team.filter(pet => pet.isAlive && !field.includes(pet))
  }

  get isFillingVacancy(): boolean {
    return !!this.doubles?.slots.includes(null) && this.activePet.isAlive
  }

  get replacementPets(): Pet[] {
    if (!this.doubles) return this.activePet.isAlive ? [] : [this.activePet]
    // Use the remaining fighter as the decision actor only. Nobody switches out of an empty slot.
    if (this.isFillingVacancy) return this.reserves.length ? [this.activePet] : []
    return this.fieldPets.filter(pet => !pet.isAlive).slice(0, this.reserves.length)
  }

  get decisionPets(): Pet[] {
    return this.doubles && this.battle?.currentPhase === BattlePhase.SwitchPhase
      ? this.replacementPets
      : this.activePets
  }

  get selectionPet(): Pet {
    return this.decisionPets[this.doubles?.firstSelection ? 1 : 0] ?? this.activePet
  }

  rageAttributes(pet: Pet) {
    return this.doubles && pet === this.doubles.slots[1] ? this.doubles.secondAttributes : this.attributeSystem
  }

  private messageCallbacks: Array<(message: BattleMessage) => void> = []

  // Attribute system for managing rage
  public readonly attributeSystem: PlayerAttributeSystem
  constructor(
    public readonly name: string,
    public readonly id: playerId,
    public readonly team: Pet[],
  ) {
    this.activePet = team[0]
    initializePlayerRelations(this)
    this.activePet.appeared = true

    // Initialize attribute system with player ID (battleId will be set later in registerBattle)
    this.attributeSystem = new PlayerAttributeSystem(this.id)

    // Initialize attribute system with default rage values
    this.attributeSystem.initializePlayerAttributes(20, MAX_RAGE)
  }

  // Convenience getters and setters for accessing rage through the attribute system
  get currentRage(): number {
    return this.rageAttributes(this.activePet).getCurrentRage()
  }

  set currentRage(value: number) {
    this.rageAttributes(this.activePet).setCurrentRage(value)
  }

  get maxRage(): number {
    return this.rageAttributes(this.activePet).getMaxRage()
  }

  set maxRage(value: number) {
    this.rageAttributes(this.activePet).setMaxRage(value)
  }

  public registerBattle(battle: Battle, emitter: Emitter<Events>) {
    this.battle = battle
    this.owner = battle
    // 所有Player都需要注册监听器来接收battle消息并转发给自己的监听器
    battle.registerListener(this.handleMessage.bind(this))
    this.emitter = emitter

    // Set battleId for player attribute system
    this.attributeSystem.setBattleId(battle.id)

    this.team.forEach(pet => {
      pet.setOwner(this, emitter)
      // Note: dirty flag removed, attribute system handles recalculation automatically
    })
  }

  public registerListener(
    callback: (message: BattleMessage) => void,
    _options?: {
      // 对于player来说，回调中的信息始终默认显示自己可见的
      // 这里保留options参数是为了API一致性，但实际上player总是使用自己的视角
    },
  ) {
    // Player的回调始终使用自己的视角，忽略options参数
    this.messageCallbacks.push(callback)
  }

  public emitMessage(message: BattleMessage) {
    this.messageCallbacks.forEach(cb => cb(message))
  }

  public handleMessage(message: BattleMessage) {
    if (!this.messageCallbacks.length && isOfflineSimulation(this.battle!)) return
    // Player应该始终从自己的视角获取battle状态
    const currentState = this.battle!.toMessage(this.id, false) // 不显示隐藏信息，只显示自己视角

    const previous = this.lastStateMessage
    this.lastStateMessage = currentState
    // Keep the baseline for late subscribers and checkpoints, but only diff it when someone consumes it.
    if (!this.messageCallbacks.length) return

    const newMessage = {
      ...publicBattleMessage(message),
      stateDelta: jsondiffpatch.diff(previous, currentState),
    }

    this.emitMessage(newMessage as BattleMessage)
  }

  public setDisabledSelections(options: PlayerSelection[], pet = this.activePet): void {
    if (this.doubles && pet !== this.activePet) this.doubles.rearDisabled = options
    else this.disabledSelections = options
  }

  public getAvailableSelection(pet = this.selectionPet): PlayerSelection[] {
    if (this.battle?.switchSkillOptions)
      return this.battle.switchSkillOptions.filter(option => option.player === this.id).map(option => ({ ...option }))
    const base = this.getSelectionCandidates(pet)
    const disabled = this.doubles && pet !== this.activePet ? this.doubles.rearDisabled : this.disabledSelections
    if (!disabled?.length || !base.length) return base
    const available = base.filter(option => !disabled.some(entry => sameSelection(option, entry)))
    // A forced replacement cannot be skipped. Keep one legal replacement if all were blocked.
    if (!available.length && this.battle!.pendingForcedSwitches.includes(this)) return base.slice(0, 1)
    if (
      !available.some(option => option.type !== 'surrender') ||
      (base.some(option => option.type === 'use-skill') && !available.some(option => option.type === 'use-skill'))
    ) {
      available.unshift({ type: 'do-nothing', player: this.id, ...(this.doubles && { actor: pet.id }) })
    }
    return available
  }

  public getSelectionCandidates(pet = this.selectionPet): PlayerSelection[] {
    if (this.battle?.status !== BattleStatus.OnBattle) return []

    // 检查是否在强制更换阶段
    if (this.battle!.currentPhase === BattlePhase.SwitchPhase) {
      // 如果是强制更换的玩家，只能选择换宠
      if (this.battle!.pendingForcedSwitches.includes(this)) {
        return this.getAvailableSwitch(pet)
      }

      // 如果是击破奖励更换的玩家，可以选择换宠或什么都不做
      if (this.battle!.pendingFaintSwitch === this) {
        return [
          {
            player: this.id,
            type: 'do-nothing',
          },
          ...this.getAvailableSwitch(),
        ]
      }

      if (this.battle.canCommitTurnSwitch(this)) return this.getAvailableSwitch()

      // 如果在更换阶段但不需要更换，返回空数组（等待其他玩家完成更换）
      return []
    }

    if (this.battle.currentPhase !== BattlePhase.SelectionPhase) return []

    // 正常选择阶段：技能、换宠、投降
    // Committed moves check their real rage cost in SkillPhase, after faster actions and cost modifiers.
    const actions = this.battle.getTurnOptions(this, pet)
    actions.push({
      type: 'surrender',
      player: this.id,
    })
    return actions
  }

  public getAvailableSkills(ignoreRage = false, pet = this.selectionPet): UseSkillSelection[] {
    const reserved = reservedPartner(pet)
    return pet.skills
      .filter(skill => {
        if (!ignoreRage && skill.rage > pet.currentRage) return false
        const partner = this.doubles?.fusionPartners?.get(skill.id)
        return !reserved || partner !== reserved
      })
      .map(
        skill =>
          ({
            type: 'use-skill',
            skill: skill.id,
            ...(this.doubles && { actor: pet.id }),
            player: this.id,
            target: skill.target,
          }) as UseSkillSelection,
      )
  }

  public getAvailableSwitch(actor = this.selectionPet): SwitchPetSelection[] {
    if (actor === this.doubles?.ally && actor.isAlive) return []
    const reserved = reservedPartner(actor)
    return this.reserves
      .filter(pet => pet.id !== reserved)
      .map(pet => ({
        type: 'switch-pet',
        pet: pet.id,
        player: this.id,
        ...(this.doubles && { actor: actor.id }),
      }))
  }

  public isSelectionDisabled(selection: PlayerSelection): boolean {
    const disabled =
      this.doubles && 'actor' in selection && selection.actor !== this.activePet.id
        ? this.doubles.rearDisabled
        : this.disabledSelections
    return disabled?.some(option => sameSelection(option, selection)) ?? false
  }

  public canSelect(selection: PlayerSelection): boolean {
    return this.getAvailableSelection().some(option => sameSelection(option, selection))
  }

  public toMessage(viewerId?: string, showHidden = false): PlayerMessage {
    const teamAlives = this.team.filter(p => p.isAlive).length
    const isSelf = viewerId === this.id
    const field = this.doubles && this.fieldPets
    const fighter = (pet: Pet) => ({
      id: pet.id,
      rage: pet.currentRage,
      maxRage: this.rageAttributes(pet).getMaxRage(),
    })

    // 只有在是自己或显示隐藏信息时才包含 modifier 状态
    const shouldShowModifiers = isSelf || showHidden
    const modifierState = shouldShowModifiers
      ? this.rageAttributes(this.activePet).getDetailedModifierState()
      : undefined

    return {
      name: this.name,
      id: this.id,
      activePet: this.activePet.id,
      ...(field && {
        activePets: field.filter(pet => pet.isAlive).map(fighter),
        ...(field.some(pet => !pet.isAlive) && { fieldPets: field.map(fighter) }),
      }),
      rage: this.currentRage,
      maxRage: this.maxRage,
      teamAlives,
      ...(this.marks.length && { marks: this.marks.map(mark => mark.toMessage()) }),
      team: this.team.map(p => p.toMessage(viewerId, showHidden)),
      modifierState,
    }
  }

  public getState(): BattleState {
    return this.battle!.toMessage(this.id)
  }
}
