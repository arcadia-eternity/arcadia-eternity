import { BattleMessageType } from '@arcadia-eternity/const'
import { InteractivePhase } from './base'
import { SwitchPetContext, Context } from '../context'
import { SwitchPetPhase } from './switch'
import { DetermineSelectionsPhase } from './selection'
import { prepareSwitchSkills } from './switchSkill'
import type { Battle } from '../battle'
import { collectDecisions } from '../controller'

/**
 * BattleSwitchContext for battle-level switch phase
 */
export class BattleSwitchContext extends Context {
  readonly type = 'battle-switch'
  public readonly battle: Battle

  constructor(battle: Battle) {
    super(null)
    this.battle = battle
  }
}

/**
 * BattleSwitchPhase handles the switch phase of battle
 * This includes forced switches and faint switches
 */
export class BattleSwitchPhase extends InteractivePhase<BattleSwitchContext> {
  constructor(
    battle: Battle,
    id?: string,
    private resumeWait = false,
  ) {
    super(battle, id)
  }

  protected createContext(): BattleSwitchContext {
    return new BattleSwitchContext(this.battle)
  }

  protected async executeOperation(): Promise<void> {
    if (this.resumeWait) {
      this.resumeWait = false
      this.battle.assertSwitchSnapshotState(true)
      await this.handleInitialSwitchPhase(true)
      this.clearPendingSwitches()
    }
    // 持续处理更换，直到没有更多需要更换的精灵
    while (true) {
      // 收集需要强制更换的玩家
      this.battle.pendingForcedSwitches = [this.battle.playerA, this.battle.playerB].filter(
        player => !player.activePet.isAlive,
      )

      this.battle.pendingFaintSwitch = this.battle.faintSwitchPlayer

      // 如果没有任何需要更换的情况，退出循环
      if (this.battle.pendingForcedSwitches.length === 0 && !this.battle.pendingFaintSwitch) {
        this.clearPendingSwitches()
        break
      }

      // 检查战斗是否结束
      if (this.battle.isBattleEnded()) {
        return
      }

      // 判断是否为初始更换阶段（需要同时执行）
      this.battle.isInitialSwitchPhase =
        this.battle.pendingForcedSwitches.length > 0 || this.battle.pendingFaintSwitch !== undefined

      // 处理初始更换阶段（强制更换和击破奖励更换同时进行）
      if (this.battle.isInitialSwitchPhase) {
        await this.handleInitialSwitchPhase()
      }

      // 重置状态，准备下一轮检查
      this.clearPendingSwitches()
    }
  }

  private clearPendingSwitches(): void {
    this.battle.isInitialSwitchPhase = false
    this.battle.pendingForcedSwitches = []
    this.battle.pendingFaintSwitch = undefined
    this.battle.lastKiller = undefined
  }

  private async handleInitialSwitchPhase(restored = false): Promise<void> {
    // 收集所有需要更换的玩家
    const battle = this.battle
    const combined = battle.simultaneousSwitchSkills && !battle.lockedSwitchSkills
    if (combined && !restored) {
      battle.switchSkillOptions = prepareSwitchSkills(battle)
      battle.assertRunning()
      if (battle.isBattleEnded()) return
    }
    const playersNeedingSwitch = battle.switchDecisionPlayers()
    if (restored) this.battle.timerManager.activateRestoredState()
    else {
      if (!combined)
        for (const player of playersNeedingSwitch) {
          this.battle.phaseManager.run(new DetermineSelectionsPhase(this.battle, player))
          if (battle.victor) return
        }
      this.battle.timerManager.startSwitchPhase(playersNeedingSwitch.map(player => player.id))
      collectDecisions(playersNeedingSwitch)
    }

    // 发送更换请求消息
    if (!restored && combined) {
      battle.emitMessage(BattleMessageType.TurnAction, { player: playersNeedingSwitch.map(player => player.id) })
    }
    if (!restored && !combined && this.battle.pendingForcedSwitches.length > 0) {
      this.battle.emitMessage(BattleMessageType.ForcedSwitch, {
        player: this.battle.pendingForcedSwitches.map(p => p.id),
      })
    }

    if (!restored && !combined && this.battle.pendingFaintSwitch) {
      this.battle.emitMessage(BattleMessageType.FaintSwitch, {
        player: this.battle.pendingFaintSwitch.id,
      })
    }

    // 等待所有玩家完成更换选择
    await this.battle.waitForSwitchSelections(playersNeedingSwitch)

    this.battle.assertRunning()
    if (this.battle.isBattleEnded()) return
    this.battle.timerManager.finishDecisionPhase()
    // 执行所有更换操作
    if (combined) {
      battle.lockedSwitchSkills = playersNeedingSwitch.map(player => {
        if (player.selection?.type !== 'switch-skill' && player.selection?.type !== 'switch-pet')
          throw new Error('Missing committed switch action')
        return player.selection
      })
      battle.switchSkillOptions = undefined
    }
    // Preserve the normal forced-before-reward replacement order.
    const order = combined
      ? [
          ...battle.pendingForcedSwitches,
          ...playersNeedingSwitch.filter(p => !battle.pendingForcedSwitches.includes(p)),
        ]
      : playersNeedingSwitch
    for (const player of order) {
      // A paid switch is scheduled as this player's action in TurnPhase.
      if ((!combined && player.selection?.type === 'switch-pet') || player.selection?.type === 'switch-skill') {
        const selectionPet = this.battle.getPetByID(player.selection.pet)
        this.battle.phaseManager.run(new SwitchPetPhase(new SwitchPetContext(this.battle, player, selectionPet)))
        if (battle.victor) return
      }
      player.selection = null
      // 通知TimerManager选择状态已清理
      this.battle.timerManager.handlePlayerSelectionChange(player.id, false)
    }
  }
}
