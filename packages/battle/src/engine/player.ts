import {
  type BattleMessage,
  BattleMessageType,
  BattlePhase,
  type BattleState,
  BattleStatus,
  Category,
  ELEMENT_CHART,
  elementMultiplier,
  type Events,
  MAX_RAGE,
  type PlayerMessage,
  type PlayerSelection,
  type SwitchPetSelection,
  type UseSkillSelection,
  type playerId,
} from '@arcadia-eternity/const'
import type { Battle } from './battle'
import type { BossTactics } from './boss'
import { publicBattleMessage } from './messageVisibility'
import { Pet } from './pet'
import { PlayerAttributeSystem } from './attributeSystem'
import * as jsondiffpatch from 'jsondiffpatch'
import type { Emitter } from 'mitt'
import { initializePlayerRelations } from './values/relations'

export function sameSelection(option: PlayerSelection, selection: PlayerSelection): boolean {
  if (option.player !== selection.player || option.type !== selection.type) return false
  switch (option.type) {
    case 'use-skill':
      return selection.type === 'use-skill' && option.skill === selection.skill && option.target === selection.target
    case 'switch-skill':
      return selection.type === 'switch-skill' && option.pet === selection.pet && option.skill === selection.skill
    case 'switch-pet':
      return selection.type === 'switch-pet' && option.pet === selection.pet
    case 'team-selection':
      return false
    default:
      return true
  }
}

export class Player {
  public emitter?: Emitter<Events>

  private lastStateMessage: BattleState = {} as BattleState
  public battle?: Battle
  public owner?: Battle
  public selection: PlayerSelection | null = null
  private disabledSelections?: PlayerSelection[]
  public activePet: Pet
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
    return this.attributeSystem.getCurrentRage()
  }

  set currentRage(value: number) {
    this.attributeSystem.setCurrentRage(value)
  }

  get maxRage(): number {
    return this.attributeSystem.getMaxRage()
  }

  set maxRage(value: number) {
    this.attributeSystem.setMaxRage(value)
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
    // Player应该始终从自己的视角获取battle状态
    const currentState = this.battle!.toMessage(this.id, false) // 不显示隐藏信息，只显示自己视角

    const previous = this.lastStateMessage
    this.lastStateMessage = currentState
    // Keep the baseline for late subscribers and checkpoints, but only diff it when someone consumes it.
    if (!this.messageCallbacks.length) return

    const newMessage = {
      type: message.type,
      data: publicBattleMessage(message).data,
      sequenceId: message.sequenceId,
      stateDelta: jsondiffpatch.diff(previous, currentState),
    }

    this.emitMessage(newMessage as BattleMessage)
  }

  public setDisabledSelections(options: PlayerSelection[]): void {
    this.disabledSelections = options
  }

  public getAvailableSelection(): PlayerSelection[] {
    if (this.battle?.switchSkillOptions)
      return this.battle.switchSkillOptions.filter(option => option.player === this.id).map(option => ({ ...option }))
    const base = this.getSelectionCandidates()
    const disabled = this.disabledSelections
    if (!disabled?.length || !base.length) return base
    const available = base.filter(option => !disabled.some(entry => sameSelection(option, entry)))
    // A forced replacement cannot be skipped. Keep one legal replacement if all were blocked.
    if (!available.length && this.battle!.pendingForcedSwitches.includes(this)) return base.slice(0, 1)
    if (
      !available.some(option => option.type !== 'surrender') ||
      (base.some(option => option.type === 'use-skill') && !available.some(option => option.type === 'use-skill'))
    ) {
      available.unshift({ type: 'do-nothing', player: this.id })
    }
    return available
  }

  public getSelectionCandidates(): PlayerSelection[] {
    if (this.battle?.status !== BattleStatus.OnBattle) return []

    // 检查是否在强制更换阶段
    if (this.battle!.currentPhase === BattlePhase.SwitchPhase) {
      // 如果是强制更换的玩家，只能选择换宠
      if (this.battle!.pendingForcedSwitches.includes(this)) {
        return this.getAvailableSwitch()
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
    const skillSelection = this.getAvailableSkills(!!this.battle.lockedSwitchSkills)
    const switchSelection = this.getAvailableSwitch()
    const actions: PlayerSelection[] = [...skillSelection, ...switchSelection]
    if (skillSelection.length == 0)
      actions.push({
        player: this.id,
        type: 'do-nothing',
      })
    actions.push({
      type: 'surrender',
      player: this.id,
    })
    return actions
  }

  public getAvailableSkills(ignoreRage = false): UseSkillSelection[] {
    return this.activePet.skills
      .filter(skill => ignoreRage || skill.rage <= this.currentRage)
      .map(
        skill =>
          ({
            type: 'use-skill',
            skill: skill.id,
            player: this.id,
            target: skill.target,
          }) as UseSkillSelection,
      )
  }

  public getAvailableSwitch(): SwitchPetSelection[] {
    return this.team
      .filter(
        pet =>
          pet !== this.activePet && // 非当前出战精灵
          pet.isAlive, // 存活状态
      )
      .map(pet => ({
        type: 'switch-pet',
        pet: pet.id,
        player: this.id,
      }))
  }

  public isSelectionDisabled(selection: PlayerSelection): boolean {
    return this.disabledSelections?.some(option => sameSelection(option, selection)) ?? false
  }

  public canSelect(selection: PlayerSelection): boolean {
    return this.getAvailableSelection().some(option => sameSelection(option, selection))
  }

  public toMessage(viewerId?: string, showHidden = false): PlayerMessage {
    const teamAlives = this.team.filter(p => p.isAlive).length
    const isSelf = viewerId === this.id

    // 只有在是自己或显示隐藏信息时才包含 modifier 状态
    const shouldShowModifiers = isSelf || showHidden
    const modifierState = shouldShowModifiers ? this.attributeSystem.getDetailedModifierState() : undefined

    return {
      name: this.name,
      id: this.id,
      activePet: this.activePet.id,
      rage: this.currentRage,
      maxRage: this.maxRage,
      teamAlives,
      team: this.team.map(p => p.toMessage(viewerId, showHidden)),
      modifierState,
    }
  }

  public getState(): BattleState {
    return this.battle!.toMessage(this.id)
  }
}
export class AIPlayer extends Player {
  declare tactical?: { clearStageEffect?: string; boss?: BossTactics }
  private decisionPending = false
  private phaseChangeRegistered = false
  constructor(name: string, id: playerId, team: Pet[]) {
    super(name, id, team)
    this.registerPhaseListener()
  }

  /** Rebind the built-in AI listener; user/host callbacks are attached by the host. */
  public restoreSnapshotRuntime(): void {
    this.decisionPending = false
    this.phaseChangeRegistered = false
    this.registerPhaseListener()
  }
  private registerPhaseListener() {
    if (!this.phaseChangeRegistered) {
      this.registerListener(this.handleBattleMessage.bind(this))
      this.phaseChangeRegistered = true
    }
  }

  private handleBattleMessage(message: BattleMessage) {
    if (message.type === BattleMessageType.SkillUse && this.tactical?.boss && message.data.user === this.team[0].id) {
      this.tactical.boss.actions++
    }
    if (
      message.type === BattleMessageType.TurnAction &&
      (this.battle?.currentPhase === BattlePhase.SelectionPhase || this.battle?.switchSkillOptions)
    ) {
      this.decisionPending = true
      this.processAIDecision()
      return
    }

    if (message.type === BattleMessageType.ForcedSwitch && message.data.player.includes(this.id)) {
      this.handleSwitch()
      return
    }

    if (message.type === BattleMessageType.FaintSwitch && message.data.player === this.id) {
      this.handleSwitch()
      return
    }
  }

  private async processAIDecision() {
    if (!this.decisionPending || !this.battle) return

    try {
      const selection = this.makeAIDecision()
      if (selection) {
        this.battle.setSelection(selection)
      }
    } catch (error) {
      this.battle.emitMessage(BattleMessageType.Error, {
        message: `AI决策失败: ${error instanceof Error ? error.message : '未知错误'}`,
      })
    } finally {
      this.decisionPending = false
    }
  }

  private async handleSwitch() {
    const availableActions = this.getAvailableSelection()
    const selection = this.tactical ? this.makeAIDecision() : this.selectRandom(availableActions)
    this.battle!.setSelection(selection)
  }

  public makeAIDecision(): PlayerSelection {
    // Combined offers include unaffordable moves because entry effects can change rage.
    const availableActions = this.getAvailableSelection().filter(action => {
      if (action.type === 'surrender') return false
      if (action.type !== 'switch-skill' || action.skill === null) return true
      return this.battle!.getSkillByID(action.skill).rage <= (action.rage ?? this.currentRage)
    })
    const combatActions = availableActions
      .filter(action => action.type === 'use-skill' || action.type === 'switch-skill')
      .filter(action => action.skill !== null)

    if (this.tactical && availableActions.length) {
      const battle = this.battle!
      const target = battle.getOpponent(this).activePet
      const purge = this.tactical.clearStageEffect
      const boosted = purge && !target.getClearableStatStageMarks().next().done
      const chart = battle.elementMultipliers ?? ELEMENT_CHART
      const boss = this.activePet === this.team[0] ? this.tactical.boss : undefined
      if (boss) {
        const pattern = boss.phases[boss.phase]
        const planned = pattern[boss.actions % pattern.length]
        const moves = combatActions.filter(action => action.type === 'use-skill')
        if (moves.length) {
          const scripted = moves.find(action => battle.getSkillByID(action.skill).baseId === planned)
          if (scripted) return scripted
        }
      }
      const score = (action: PlayerSelection) => {
        const pet =
          action.type === 'switch-pet' || action.type === 'switch-skill'
            ? battle.getPetByID(action.pet)
            : this.activePet
        if ((action.type === 'use-skill' || action.type === 'switch-skill') && action.skill) {
          const skill = battle.getSkillByID(action.skill)
          if (boss && pet === this.team[0] && !boss.phases[boss.phase].includes(skill.baseId)) return -100
          if (boosted && skill.effects.some(effect => effect.id === purge)) return 500
          if (skill.category === Category.Status) return battle.currentTurn <= 2 ? 65 : 8
          const physical =
            skill.category === Category.Physical || (skill.category === Category.Climax && pet.stat.atk > pet.stat.spa)
          const offense = physical ? pet.stat.atk : pet.stat.spa
          const defense = physical ? target.stat.def : target.stat.spd
          const priority =
            (target.currentHp < target.stat.maxHp * 0.25 || target.stat.spe > pet.stat.spe) && skill.priority > 0
              ? 55
              : 0
          return (
            priority +
            (skill.power *
              (skill.sureHit ? 1 : skill.accuracy / 100) *
              (skill.sureCrit ? 1.5 : 1) *
              elementMultiplier(chart, skill.element, target.element) *
              (skill.element === pet.element ? 1.5 : 1) *
              offense) /
              Math.max(1, defense)
          )
        }
        if (pet !== this.activePet) {
          const advantage = elementMultiplier(chart, pet.element, target.element)
          const exposed = elementMultiplier(chart, target.element, this.activePet.element) > 1
          const forced = !this.activePet.isAlive || battle.pendingForcedSwitches.includes(this)
          return forced || (exposed && (battle.pendingFaintSwitch === this || battle.currentTurn % 3 === 1))
            ? 35 * advantage + (20 * pet.currentHp) / pet.stat.maxHp
            : -20
        }
        return 0
      }
      const ranked = availableActions.map(action => ({ action, value: score(action) + battle.randomInt(0, 12) }))
      return ranked.sort((left, right) => right.value - left.value)[0].action
    }

    // Filter powerful skill actions (power > 80)
    const powerfulSkills = combatActions.filter(action => this.battle!.getSkillByID(action.skill!).power > 80)
    if (powerfulSkills.length > 0) {
      return this.selectRandom(powerfulSkills)
    }

    // Check for emergency switch condition
    const switchActions = availableActions.filter(a => a.type === 'switch-pet')
    if (this.shouldEmergencySwitch() && switchActions.length > 0) {
      return this.selectRandom(switchActions)
    }

    return this.selectRandom(combatActions.length > 0 ? combatActions : availableActions)
  }

  private shouldEmergencySwitch(): boolean {
    return this.activePet.currentHp / this.activePet.stat.maxHp < 0.3
  }

  private selectRandom<T extends PlayerSelection>(actions: T[]): T {
    if (actions.length === 0) {
      throw new Error('No actions available for random selection')
    }
    return actions[this.battle!.randomInt(0, actions.length - 1)]
  }
}
