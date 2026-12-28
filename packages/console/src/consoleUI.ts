import {
  BattleMessageType,
  BattlePhase,
  BattleStatus,
  Category,
  ELEMENT_MAP,
  getMarkDurationRemaining,
  formatMarkCounters,
  selectionWindow,
  type BattleMessage,
  type BattleState,
  type MarkMessage,
  type PetMessage,
  type playerId,
  type PlayerSelection,
  type SkillMessage,
} from '@arcadia-eternity/const'
import readline from 'readline'
import type { IBattleSystem } from '@arcadia-eternity/interface'
import i18next from 'i18next'
import { marked } from 'marked'
import { markedTerminal } from 'marked-terminal'
import * as jsondiffpatch from 'jsondiffpatch'
import type { Delta } from 'jsondiffpatch'

function markCountText(mark: MarkMessage) {
  const counters = formatMarkCounters(mark.counters)
  return counters ? `（${counters}）` : `×${mark.stack}`
}

function markDurationText(mark: MarkMessage): string | undefined {
  const clock = mark.durationClock ?? mark.config.durationClock
  const duration = getMarkDurationRemaining(mark.duration, mark.config.persistent, clock)
  if (duration === undefined) return undefined
  if (!clock || clock.kind === 'globalRound') return `剩余 ${duration} 回合`
  const actor =
    clock.kind === 'petAction' && clock.bind === 'owner'
      ? '初始目标精灵'
      : clock.bind === 'owner'
        ? '初始目标方玩家'
        : '施加方玩家'
  return `剩余 ${actor}行动机会 ${duration} 次`
}

export class ConsoleUI {
  private closed = false
  private ended = false
  private detachBattle?: () => void
  private readonly prompts = new Set<readline.Interface>()
  private rejectInput!: (error: unknown) => void
  readonly inputFailure = new Promise<never>((_, reject) => {
    this.rejectInput = reject
  })
  private inputTask: Promise<void> = Promise.resolve()
  public battleState: BattleState = {} as BattleState
  public currentPlayer: playerId[]
  private timerEventUnsubscribers: (() => void)[] = []

  constructor(
    private readonly battleInterface: IBattleSystem,
    ...currentPlayer: playerId[]
  ) {
    void this.inputFailure.catch(() => undefined)
    this.setupEventHandlers()
    this.setupTimerEventListeners()

    marked.use(
      markedTerminal({
        reflowText: false,
      }),
    )
    this.currentPlayer = currentPlayer
  }

  private setupEventHandlers() {
    this.detachBattle = this.battleInterface.BattleEvent(m => {
      if (m.type === BattleMessageType.BattleEnd) {
        this.ended = true
        this.closePrompts()
      }
      this.inputTask = this.inputTask
        .then(() => (this.closed ? undefined : this.handleBattleMessage(m)))
        .catch(error => {
          if (!this.closed && !this.ended) this.rejectInput(error)
        })
    })
  }

  private setupTimerEventListeners() {
    // 清理之前的监听器
    this.timerEventUnsubscribers.forEach(unsubscribe => unsubscribe())
    this.timerEventUnsubscribers = []

    // 监听计时器开始事件
    const unsubscribeStart = this.battleInterface.onTimerEvent('timerStart', data => {
      if (data.turnTimeLimit) {
        console.log(`⏰ 计时器开始 - 回合时间限制: ${data.turnTimeLimit}秒`)
      }
    })
    this.timerEventUnsubscribers.push(unsubscribeStart)

    // 监听计时器更新事件 - 只在时间紧急时提醒
    const unsubscribeUpdate = this.battleInterface.onTimerEvent('timerUpdate', data => {
      // 只在剩余时间少于10秒时显示警告
      if (data.remainingTurnTime <= 10 && data.remainingTurnTime > 0) {
        const playerName = this.getPlayerNameById(data.player)
        console.log(`⚠️ ${playerName} 回合时间紧急！剩余 ${data.remainingTurnTime.toFixed(1)}秒`)
      }
    })
    this.timerEventUnsubscribers.push(unsubscribeUpdate)

    // 监听计时器暂停事件 - 只记录非动画暂停
    const unsubscribePause = this.battleInterface.onTimerEvent('timerPause', data => {
      if (data.reason !== 'animation') {
        console.log(`⏸️ 计时器暂停 (${data.reason === 'system' ? '系统暂停' : data.reason})`)
      }
    })
    this.timerEventUnsubscribers.push(unsubscribePause)

    // 监听计时器恢复事件 - 简化输出
    const unsubscribeResume = this.battleInterface.onTimerEvent('timerResume', () => {
      // 静默处理恢复事件，避免过多日志
    })
    this.timerEventUnsubscribers.push(unsubscribeResume)

    // 监听计时器超时事件
    const unsubscribeTimeout = this.battleInterface.onTimerEvent('timerTimeout', data => {
      const playerName = this.getPlayerNameById(data.player)
      const timeoutType = data.type === 'turn' ? '回合时间' : '总时间'
      console.log(`⏰ ${playerName} ${timeoutType}超时！`)
      if (data.autoAction) {
        console.log(`🤖 ${data.autoAction}`)
      }
    })
    this.timerEventUnsubscribers.push(unsubscribeTimeout)

    // 监听动画开始事件 - 简化输出
    const unsubscribeAnimStart = this.battleInterface.onTimerEvent('animationStart', data => {
      // 只在动画时长较长时输出日志
      if (data.duration > 3000) {
        console.log(`🎬 长动画开始: ${data.source} (${(data.duration / 1000).toFixed(1)}秒)`)
      }
    })
    this.timerEventUnsubscribers.push(unsubscribeAnimStart)

    // 监听动画结束事件 - 静默处理
    const unsubscribeAnimEnd = this.battleInterface.onTimerEvent('animationEnd', () => {
      // 静默处理动画结束事件，避免过多日志
    })
    this.timerEventUnsubscribers.push(unsubscribeAnimEnd)
  }

  private async handleBattleMessage(message: BattleMessage) {
    if (this.closed) return
    const delta = message.stateDelta as Record<string, unknown> | undefined
    if (delta && Object.keys(delta).length > 0) {
      try {
        jsondiffpatch.patch(this.battleState, delta as unknown as Delta)
      } catch {
        // Delta stream may drift from local base; recover via full snapshot.
        this.battleState = await this.battleInterface.getState(undefined, true)
      }
    }
    this.renderMessage(message)
    if (this.ended) return

    // 只在需要当前玩家操作时触发输入
    if (message.type === BattleMessageType.TurnAction) {
      const targetPlayers = message.data.player
      for (const p of this.currentPlayer) {
        if (targetPlayers.includes(p)) {
          await this.handlePlayerInput(p)
        }
      }
    }

    // 处理强制换宠逻辑
    if (message.type === BattleMessageType.ForcedSwitch) {
      const targetPlayers = message.data.player
      for (const p of this.currentPlayer) {
        if (targetPlayers.includes(p)) {
          console.log(`\n⚠️ ${this.getPlayerNameById(p)}必须更换倒下的精灵！`)
          await this.handlePlayerInput(p)
        }
      }
    }

    // 处理击破奖励换宠逻辑
    if (message.type === BattleMessageType.FaintSwitch) {
      for (const p of this.currentPlayer) {
        if (message.data.player === p) {
          console.log(`\n🎁 ${this.getPlayerNameById(p)}获得了击破奖励换宠机会！`)
          await this.handlePlayerInput(p)
        }
      }
    }

    // 处理团队选择逻辑
    if (message.type === BattleMessageType.TeamSelectionStart) {
      for (const p of this.currentPlayer) {
        console.log(`\n🏆 ${this.getPlayerNameById(p)}需要选择出战队伍！`)
        await this.handleTeamSelection(p, message.data.config)
      }
    }
  }

  private renderBattleState() {
    if (!this.battleState) {
      console.log('战斗状态尚未初始化')
      return
    }

    // 基础信息
    console.log(`\n======== 战斗状态 [第 ${this.battleState.currentTurn} 回合] ========`)
    console.log(`阶段：${this.translatePhase(this.battleState.currentPhase)}`)
    console.log(`状态：${this.translateStatus(this.battleState.status)}`)

    // 玩家信息
    this.battleState.players.forEach(player => {
      console.log(`\n=== ${player.name} ===`)
      const active = player.activePets ?? [{ id: player.activePet, rage: player.rage, maxRage: 100 }]
      active.forEach(({ id, rage, maxRage }, index) => {
        const position = player.activePets ? (index === 0 ? '主位 ' : '副位 ') : ''
        console.log(`${position}怒气值：${rage}/${maxRage}`)
        this.renderActivePet(this.getPetById(id)!)
      })
      console.log(`剩余可战斗精灵：${player.teamAlives}`)
    })

    // 战场效果
    this.renderBattleMarks()
  }

  /**
   * 渲染出战精灵详细信息
   */
  private renderActivePet(pet: PetMessage) {
    const hpBar = this.generateHpBar(pet.currentHp, pet.maxHp)
    const elementEmoji = this.getElementEmoji(pet.element)
    const marks = pet.marks.map(mark => {
      const duration = markDurationText(mark)
      return `\n    ${this.getMarkNameById(mark.id)}${markCountText(mark)}${duration ? ` (${duration})` : ''} ${this.getMarkDescriptionById(mark.id)}`
    })

    console.log(
      `
  ${elementEmoji} ${pet.name} [Lv.${pet.level}]
  HP: ${hpBar} ${pet.currentHp}/${pet.maxHp}
  属性：${this.getElementName(pet.element)}
  状态：${marks.join(' ') || '无'}
    `.trim(),
    )
  }

  /**
   * 渲染战场标记效果
   */
  private renderBattleMarks() {
    if (this.battleState!.marks.length === 0) return

    console.log('\n=== 印记效果 ===')
    this.battleState!.marks.forEach(mark => {
      const durationInfo = markDurationText(mark) ?? '持续生效'
      console.log(`◈ ${this.getMarkNameById(mark.id)} ${markCountText(mark)} (${durationInfo})`)
    })
  }

  // 辅助方法
  private translatePhase(phase: string): string {
    const phases: Record<string, string> = {
      [BattlePhase.SwitchPhase]: '换宠阶段',
      [BattlePhase.SelectionPhase]: '指令选择',
      [BattlePhase.ExecutionPhase]: '回合执行',
      [BattlePhase.Ended]: '已结束',
    }
    return phases[phase] || phase
  }

  private translateStatus(status: string): string {
    const statusMap: Record<string, string> = {
      [BattleStatus.Unstarted]: '未开始',
      [BattleStatus.OnBattle]: '进行中',
      [BattleStatus.Ended]: '已结束',
    }
    return statusMap[status] || status
  }

  private generateHpBar(current: number, max: number): string {
    const ratio = current / max
    const bars = 20
    const filled = Math.round(bars * ratio)
    return '█'.repeat(filled) + '░'.repeat(bars - filled)
  }

  private getElementName(element: string): string {
    const fallback = ELEMENT_MAP[element]?.name ?? element
    return i18next.t(element + '.name', { ns: 'element', nsSeparator: false, defaultValue: fallback }) || fallback
  }

  private getElementEmoji(element: string): string {
    const fallback = ELEMENT_MAP[element]?.emoji ?? '❓'
    return i18next.t(element + '.emoji', { ns: 'element', nsSeparator: false, defaultValue: fallback }) || fallback
  }

  private renderMessage(message: BattleMessage) {
    switch (message.type) {
      case BattleMessageType.BattleStart:
        console.log(`⚔️ 对战开始！`)
        break

      case BattleMessageType.TurnStart:
        console.log(`\n=== 第 ${message.data.turn} 回合 ===`)
        break

      case BattleMessageType.TurnEnd:
        console.log(`=== 第 ${message.data.turn} 回合结束 ===`)
        break

      case BattleMessageType.RageChange: {
        const d = message.data
        const name = this.getPetNameById(d.pet)
        console.log(`⚡ ${name} 怒气 ${d.before} → ${d.after} (${this.getRageReason(d.reason)})`)
        break
      }

      case BattleMessageType.SkillUse: {
        const d = message.data
        const userName = this.getPetNameById(d.user)
        const targetName = this.getPetNameById(d.target)
        console.log(`🎯 ${userName} 使用 ${this.getSkillNameById(d.skill)}（消耗${d.rage}怒气） → ${targetName}`)
        break
      }

      case BattleMessageType.SkillMiss: {
        const d = message.data
        const userName = this.getPetNameById(d.user)
        console.log(
          `❌ ${userName} 的 ${this.getSkillNameById(d.skill)} ${d.strike ? `第${d.strike}段` : ''}未命中！ (${this.translateMissReason(d.reason)})`,
        )
        break
      }

      case BattleMessageType.SkillUseEnd: {
        const d = message.data
        const userName = this.getPetNameById(d.user)
        console.log(`✅ ${userName} 使用技能结束`)
        break
      }

      case BattleMessageType.Damage: {
        const d = message.data
        const targetName = this.getPetNameById(d.target)
        const sourceName = this.getNameById(d.source)
        let log = `💥 ${targetName} 受到 ${d.damage}点 来自<${sourceName}>的${this.getDamageType(d.damageType)}伤害`
        if (d.isCrit) log += ' (暴击)'
        if (d.effectiveness > 1) log += ' 效果拔群！'
        if (d.effectiveness < 1) log += ' 效果不佳...'
        log += ` (剩余HP: ${d.currentHp}/${d.maxHp})`
        console.log(log)
        break
      }

      case BattleMessageType.Heal: {
        const d = message.data
        const targetName = this.getPetNameById(d.target)
        console.log(`💚 ${targetName} 恢复 ${message.data.amount}点HP`)
        break
      }

      case BattleMessageType.PetSwitch: {
        const d = message.data
        const fromPetName = this.getPetNameById(d.fromPet)
        const toPetName = this.getPetNameById(d.toPet)
        const playerName = this.getPlayerNameById(d.player)
        if (d.filling) console.log(`🔄 ${playerName} 的${toPetName}补位`)
        else console.log(`🔄 ${playerName} 更换精灵：${fromPetName} → ${toPetName}`)
        console.log(`   ${toPetName} 剩余HP: ${d.currentHp}`)
        break
      }

      case BattleMessageType.PetDefeated: {
        const d = message.data
        const petId = this.getPetNameById(d.pet)
        const killerId = d.killer ? this.getPlayerNameById(d.killer) : ''
        console.log(`☠️ ${this.getPetNameById(petId)} 倒下！${message.data.killer ? `(击败者: ${killerId})` : ''}`)
        break
      }

      case BattleMessageType.StatChange: {
        const d = message.data
        const petName = this.getPetNameById(d.pet)
        const arrow = d.stage > 0 ? '↑' : '↓'
        console.log(`📈 ${petName} ${this.translateStat(d.stat)} ${arrow.repeat(Math.abs(d.stage))} (${d.reason})`)
        break
      }

      case BattleMessageType.MarkApply: {
        const d = message.data
        const targetName = this.getMarkTargetName(d)
        const counters = formatMarkCounters(d.mark.counters)
        console.log(`🔖 ${targetName} 被施加【${message.data.baseMarkId}】印记` + (counters ? `，${counters}` : ''))
        break
      }

      case BattleMessageType.MarkDestroy: {
        const d = message.data
        const targetName = this.getMarkTargetName(d)
        console.log(`🔖 ${targetName} 的【${message.data.mark}】印记消失`)
        break
      }

      case BattleMessageType.EffectApply:
        console.log(`✨ ${this.getNameById(message.data.source)} 效果触发：${message.data.effect}`)
        break

      case BattleMessageType.EffectApplyFail:
        console.log(`${this.getNameById(message.data.source)} 的效果 ${message.data.effect} 未触发`)
        break

      case BattleMessageType.BattleEnd:
        console.log(
          `\n🎉 对战结束！胜利者：${message.data.winner ? this.getPlayerNameById(message.data.winner) : '无'}`,
        )
        console.log(`➤ 结束原因：${this.translateEndReason(message.data.reason)}`)
        this.closePrompts()
        break

      case BattleMessageType.ForcedSwitch:
        console.log(
          `${message.data.player.map(p => this.getPlayerNameById.call(this, p)).join(',')} 必须更换倒下的精灵！`,
        )
        break

      case BattleMessageType.FaintSwitch: {
        console.log(`🎁 ${this.getPlayerNameById(message.data.player)} 击倒对手，获得换宠机会！`)
        break
      }

      case BattleMessageType.Info: {
        console.log(`INFO: ${message.data.message}`)
        break
      }

      case BattleMessageType.TurnAction: {
        console.log(`===========选择============`)
        break
      }

      case BattleMessageType.InvalidAction: {
        console.log(
          `⚠️ ${this.getPlayerNameById(message.data.player)} 操作无效：${message.data.action} (${message.data.reason})`,
        )
        break
      }

      case BattleMessageType.PetRevive: {
        const d = message.data
        const petName = this.getPetById(d.pet)?.name || d.pet
        console.log(`💖 ${petName} 复活！`)
        break
      }

      case BattleMessageType.HpChange: {
        // const d = message.data
        // const petName = this.getPetById(d.pet)
        // const arrow = d.change > 0 ? '↑' : '↓'
        // console.log(`🩸 ${petName} HP ${arrow} ${Math.abs(d.change)} (${d.reason})`)
        break
      }

      case BattleMessageType.SkillUseFail: {
        const d = message.data
        const userName = this.getPetNameById(d.user)
        console.log(
          `❌ ${userName} 的 ${this.getSkillNameById(d.skill)} 使用失败！原因：${this.translateFailReason(d.reason)}`,
        )
        break
      }

      case BattleMessageType.DamageFail: {
        const d = message.data
        const targetName = this.getPetNameById(d.target)
        console.log(`🛡 ${targetName} 免疫了 ${d.source} 的伤害`)
        break
      }

      case BattleMessageType.HealFail: {
        const d = message.data
        const targetName = this.getPetNameById(d.target)
        console.log(`🚫 ${targetName} 治疗失败：${this.translateHealFailReason(d.reason)}`)
        break
      }

      case BattleMessageType.MarkExpire: {
        const d = message.data
        const targetName = this.getMarkTargetName(d)
        console.log(`⌛ ${targetName} 的【${d.mark}】印记已过期`)
        break
      }

      case BattleMessageType.MarkUpdate: {
        const d = message.data
        const targetName = this.getMarkTargetName(d)
        console.log(
          `🔄 ${targetName} 的【${d.mark.id}】印记更新 ${markCountText(d.mark)}，${markDurationText(d.mark) ?? '持续生效'}`,
        )
        break
      }

      case BattleMessageType.Error: {
        console.log(`❗️ 错误：${message.data.message}`)
        break
      }

      case BattleMessageType.Transform: {
        // TODO
        break
      }

      case BattleMessageType.TransformEnd: {
        // TODO
        break
      }

      case BattleMessageType.TeamSelectionStart:
        console.log(`🎮 队伍选择开始！`)
        break

      case BattleMessageType.TeamSelectionComplete:
        console.log(`🎮 队伍选择完成！`)
        break

      default:
        // @ts-expect-error fallback for unknown message types
        console.log(`未知消息类型: ${message.type}`)
        // @ts-expect-error fallback for unknown message types
        console.log(message.data)
    }
  }

  private getPlayerNameById(playerId: string): string {
    if (!this.battleState) return playerId
    const player = this.battleState.players.find(p => p.id === playerId)
    return player?.name || playerId
  }

  private getPetById(petId: string): PetMessage | undefined {
    if (!this.battleState) return undefined
    return this.battleState.players
      .map(p => p.team)
      .flat()
      .filter(p => p != undefined)
      .find(p => p.id === petId)
  }

  private getMarkTargetName({ target, targetPlayerId }: { target: string; targetPlayerId?: string }): string {
    if (targetPlayerId) return `${this.getPlayerNameById(targetPlayerId)}的队伍`
    return target === 'battle' ? '战场' : this.getPetNameById(target)
  }

  private getPetNameById(petId: string): string {
    if (!this.battleState) return petId
    const pet = this.getPetById(petId)
    return pet ? `${this.getElementEmoji(pet.element)}${pet.name}` : petId
  }

  private getSkillById(skillId: string): SkillMessage | undefined {
    if (!this.battleState) return undefined
    return this.battleState.players
      .map(p => p.team)
      .flat()
      .filter(p => p != undefined)
      .map(p => p.skills)
      .flat()
      .find(v => v && v.id && v.id == skillId)
  }

  private getSkillNameByBaseId(baseSkillId: string): string {
    try {
      return i18next.t(`${baseSkillId}.name`, {
        ns: 'skill',
      })
    } catch {
      return baseSkillId
    }
  }

  private getSkillNameById(skillId: string): string {
    const skill = this.getSkillById(skillId)
    return skill ? this.getSkillNameByBaseId(skill.baseId) : skillId
  }

  private getSkillDescriptionByBaseId(baseSkillId: string, skillMessage?: SkillMessage): string {
    try {
      return marked(
        i18next.t(`${baseSkillId}.description`, {
          ns: 'skill',
          skill: skillMessage,
        }),
        {
          async: false,
        },
      ).replace(/\n{2,}/g, '')
    } catch {
      return baseSkillId
    }
  }

  private getMarkNameByBaseId(baseMarkId: string): string {
    try {
      return i18next.t(`${baseMarkId}.name`, {
        ns: ['mark', 'mark_ability', 'mark_emblem', 'mark_global'],
      })
    } catch {
      return baseMarkId
    }
  }

  private getMarkDescriptionByBaseId(baseMarkId: string, markMessage?: MarkMessage): string {
    try {
      return i18next
        .t(`${baseMarkId}.description`, {
          ns: ['mark', 'mark_ability', 'mark_emblem', 'mark_global'],
          mark: markMessage,
        })
        .replace(/\n{2,}/g, '')
    } catch {
      return baseMarkId
    }
  }

  private getMarkById(markId: string): MarkMessage | undefined {
    if (!this.battleState) return undefined
    return [
      ...this.battleState.marks,
      ...this.battleState.players
        .map(p => p.team)
        .flat()
        .filter(p => p != undefined)
        .map(p => p.marks)
        .flat(),
    ].find(m => m.id === markId)
  }

  private getMarkNameById(markId: string): string {
    if (!this.battleState) return markId
    const mark = this.getMarkById(markId)
    return mark ? this.getMarkNameByBaseId(mark.baseId) : markId
  }

  private getMarkDescriptionById(markId: string): string {
    if (!this.battleState) return markId
    const mark = this.getMarkById(markId)
    return mark ? this.getMarkDescriptionByBaseId(mark.baseId, mark) : markId
  }

  private getRageReason(reason: string): string {
    const reasons: Record<string, string> = {
      turn: '回合增长',
      damage: '受伤获得',
      skill: '技能消耗',
      switch: '切换精灵',
    }
    return reasons[reason] || reason
  }

  private translateFailReason(reason: string): string {
    return (
      {
        'pet-fainted': '精灵已倒下',
        'invalid-target': '无效目标',
        'rage-not-enough': '怒气不足',
        no_rage: '怒气不足',
        invalid_target: '目标无效',
        faint: '精灵已倒下',
        disabled: '技能受限',
      }[reason] || reason
    )
  }

  private translateHealFailReason(reason: string): string {
    return (
      {
        'full-hp': 'HP已满',
        'heal-block': '治疗被封锁',
        'invalid-target': '无效目标',
      }[reason] || reason
    )
  }

  private getNameById(anyId: string) {
    if (anyId.length === 0) return ''
    const playerName = this.getPlayerNameById(anyId)
    if (playerName !== anyId) return playerName
    const petName = this.getPetNameById(anyId)
    if (petName !== anyId) return petName
    const markName = this.getMarkNameById(anyId)
    if (markName !== anyId) return markName
    const skillName = this.getSkillNameById(anyId)
    if (skillName !== anyId) return skillName
    return anyId
  }

  private translateMissReason(reason: string): string {
    return (
      {
        accuracy: '命中未达标',
        dodge: '被对方闪避',
        immune: '属性免疫',
      }[reason] || reason
    )
  }

  private getDamageType(type: string): string {
    return (
      {
        Physical: '物理',
        Special: '特殊',
        Effect: '效果',
      }[type] || type
    )
  }

  private translateStat(stat: string): string {
    const stats: Record<string, string> = {
      atk: '攻击',
      def: '防御',
      spd: '速度',
      critRate: '暴击率',
    }
    return stats[stat] || stat
  }

  private translateEndReason(reason: string): string {
    if (reason === 'direct_win') return '直接胜利'
    return reason === 'all_pet_fainted' ? '全部精灵失去战斗能力' : '玩家投降'
  }

  private async handlePlayerInput(playerId: playerId) {
    this.renderBattleState()

    // 显示计时器信息
    await this.renderTimerInfo(playerId)

    const selections = await this.battleInterface.getAvailableSelection(playerId)
    const action = selections.find(option => 'actor' in option)
    if (action && 'actor' in action && action.actor)
      console.log(`行动精灵：${this.findPet(action.actor)?.name ?? action.actor}`)
    this.showSelectionMenu(selections)

    const choice = await this.prompt('请选择操作: ')
    const selection = this.parseSelection(selections, parseInt(choice))

    if (this.closed) return
    if (selection) {
      await this.battleInterface.submitAction(selection)
      const window = selectionWindow(selection)
      if ('actor' in selection && selection.actor && window !== undefined) {
        const next = await this.battleInterface.getAvailableSelection(playerId)
        if (next.length && selectionWindow(next[0]) === window) await this.handlePlayerInput(playerId)
      }
    } else {
      console.log('无效选择！')
      await this.handlePlayerInput(playerId)
    }
  }

  private async renderTimerInfo(playerId: playerId) {
    try {
      // 检查是否启用计时器
      const isTimerEnabled = await this.battleInterface.isTimerEnabled()
      if (!isTimerEnabled) return

      // 获取计时器状态
      const timerState = await this.battleInterface.getPlayerTimerState(playerId)
      if (!timerState) return

      const playerName = this.getPlayerNameById(playerId)
      console.log(`\n⏰ ${playerName} 计时器状态:`)
      console.log(`   回合剩余时间: ${timerState.remainingTurnTime.toFixed(1)}秒`)
      console.log(`   总剩余时间: ${timerState.remainingTotalTime.toFixed(1)}秒`)
      console.log(`   状态: ${this.translateTimerState(timerState.state)}`)
    } catch {
      // 如果获取计时器信息失败，静默忽略
    }
  }

  private translateTimerState(state: string): string {
    const states: Record<string, string> = {
      stopped: '已停止',
      running: '运行中',
      paused: '已暂停',
      timeout: '已超时',
    }
    return states[state] || state
  }

  private showSelectionMenu(selections: PlayerSelection[]) {
    console.log('\n=== 可用操作 ===')
    selections.forEach((s: PlayerSelection, i: number) => {
      const index = i + 1
      switch (s.type) {
        case 'use-skill': {
          const skill = this.getSkillById(s.skill)
          const description = this.getSkillDescriptionByBaseId(skill!.baseId, skill)
          const skillTypeIcon = {
            [Category.Physical]: '⚔️',
            [Category.Special]: '🔮',
            [Category.Status]: '⭐',
            [Category.Climax]: '⚡',
          }[skill!.category]

          const powerText = skill!.category === Category.Status ? '' : `, 威力:${skill!.power}`
          console.log(
            `${index}. [技能] ${this.getElementEmoji(skill!.element)}${this.getSkillNameById(skill!.id)} (${skillTypeIcon}${powerText}, 消耗:${skill!.rage},${description})`,
          )
          break
        }

        case 'switch-skill':
          console.log(`${index}. ${this.findPet(s.pet)?.name} · ${s.skill ? this.getSkillNameById(s.skill) : '待机'}`)
          break
        case 'switch-pet': {
          const pet = this.findPet(s.pet)
          console.log(`${index}. [换宠] 更换为 ${pet?.name}`)
          break
        }

        case 'do-nothing':
          console.log(`${index}. [待机] 本回合不行动`)
          break

        case 'surrender':
          console.log(`${index}. [投降] 结束对战`)
          break

        case 'team-selection':
          console.log(`${index}. [团队选择] 选择出战队伍`)
          break

        default:
          console.log(`${index}. 未知操作类型`)
      }
    })
  }

  private parseSelection(selections: PlayerSelection[], choice: number): PlayerSelection | null {
    return choice >= 1 && choice <= selections.length ? selections[choice - 1] : null
  }

  private findPet(petId: string): PetMessage | undefined {
    if (this.battleState) {
      // 检查所有玩家的当前出战精灵
      const teamPet = this.battleState.players.flatMap(p => p.team || []).find(p => p.id === petId)
      if (teamPet) return teamPet
    }
    return undefined
  }

  private prompt(question: string): Promise<string> {
    if (this.closed) return Promise.reject(new Error('Console input closed'))
    process.stdin.ref?.()
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
    this.prompts.add(rl)
    return new Promise((resolve, reject) => {
      let answered = false
      rl.once('close', () => {
        this.prompts.delete(rl)
        // Worker calls can delay the next prompt; an answered prompt must not
        // keep the process alive after the driver has already finished.
        if (!this.prompts.size) process.stdin.unref?.()
        if (!answered) reject(new Error('Console input ended before a choice was entered'))
      })
      rl.question(question, answer => {
        answered = true
        rl.close()
        resolve(answer)
      })
    })
  }

  private closePrompts(): void {
    for (const prompt of this.prompts) prompt.close()
    this.prompts.clear()
  }

  private async handleTeamSelection(playerId: playerId, config: string | Record<string, unknown>) {
    const cfg = typeof config === 'string' ? { mode: config } : config
    const mode = typeof cfg.mode === 'string' ? cfg.mode : ''
    const timeLimit = Number(cfg.timeLimit ?? 0)
    const maxTeamSize = Number(cfg.maxTeamSize ?? 6)
    const minTeamSize = Number(cfg.minTeamSize ?? 1)
    const allowStarterSelection = Boolean(cfg.allowStarterSelection ?? false)

    console.log('\n=== 团队选择 ===')
    console.log(`模式: ${this.translateTeamSelectionMode(mode)}`)
    if (timeLimit > 0) {
      console.log(`时间限制: ${timeLimit}秒`)
    }

    const player = this.battleState.players?.find(p => p.id === playerId)
    if (!player) {
      console.log('找不到玩家信息')
      return
    }

    // 临时类型断言，后续需要更新Player类型定义
    const fullTeam = (player as unknown as { fullTeam: PetMessage[] }).fullTeam || player.team || []
    if (fullTeam.length === 0) {
      console.log('没有可用的精灵')
      return
    }

    // 显示完整队伍
    console.log('\n可选精灵:')
    fullTeam.forEach((pet: PetMessage, index: number) => {
      const status = pet.currentHp > 0 ? '健康' : '倒下'
      console.log(`${index + 1}. ${pet.name} (Lv.${pet.level}) - ${pet.currentHp}/${pet.maxHp} HP [${status}]`)
    })

    if (mode === 'VIEW_ONLY') {
      console.log('\n这是查看模式，无需选择。按回车继续...')
      await this.prompt('')
      return
    }

    let selectedPets: string[] = []
    let starterPetId = ''

    if (mode === 'TEAM_SELECTION') {
      // 选择队伍成员

      console.log(`\n请选择 ${minTeamSize}-${maxTeamSize} 只精灵组成队伍`)
      console.log('输入精灵编号，用空格分隔 (例如: 1 3 5):')

      while (!this.closed && (selectedPets.length < minTeamSize || selectedPets.length > maxTeamSize)) {
        const input = await this.prompt('选择精灵: ')
        const indices = input
          .split(' ')
          .map(s => parseInt(s.trim()))
          .filter(n => !isNaN(n))

        selectedPets = []
        for (const index of indices) {
          if (index >= 1 && index <= fullTeam.length) {
            const pet = fullTeam[index - 1]
            if (pet.currentHp > 0) {
              selectedPets.push(pet.id)
            } else {
              console.log(`精灵 ${pet.name} 已倒下，无法选择`)
            }
          } else {
            console.log(`无效编号: ${index}`)
          }
        }

        if (selectedPets.length < minTeamSize) {
          console.log(`至少需要选择 ${minTeamSize} 只精灵`)
        } else if (selectedPets.length > maxTeamSize) {
          console.log(`最多只能选择 ${maxTeamSize} 只精灵`)
        }
      }
    } else {
      // FULL_TEAM 模式，使用全部精灵
      selectedPets = fullTeam.filter((pet: PetMessage) => pet.currentHp > 0).map((pet: PetMessage) => pet.id)
    }

    // 选择首发精灵
    if (allowStarterSelection && selectedPets.length > 0) {
      console.log('\n选择的精灵:')
      selectedPets.forEach((petId: string, index: number) => {
        const pet = fullTeam.find((p: PetMessage) => p.id === petId)
        console.log(`${index + 1}. ${pet?.name}`)
      })

      while (!this.closed && !starterPetId) {
        const input = await this.prompt('选择首发精灵编号: ')
        const index = parseInt(input.trim())

        if (index >= 1 && index <= selectedPets.length) {
          starterPetId = selectedPets[index - 1]
        } else {
          console.log('无效编号')
        }
      }
    } else {
      starterPetId = selectedPets[0] || ''
    }

    // 提交选择
    const teamSelection = {
      type: 'team-selection' as const,
      player: playerId,
      selectedPets: selectedPets, // petId类型需要后续统一
      starterPetId: starterPetId, // petId类型需要后续统一
    }

    console.log('\n团队选择完成！')
    // 临时类型断言，后续需要更新PlayerSelection类型定义
    if (this.closed) return
    await this.battleInterface.submitAction(teamSelection as unknown as PlayerSelection)
  }

  private translateTeamSelectionMode(mode: string): string {
    const modes: Record<string, string> = {
      VIEW_ONLY: '仅查看',
      TEAM_SELECTION: '选择队伍',
      FULL_TEAM: '完整队伍',
    }
    return modes[mode] || mode
  }

  /**
   * 清理资源
   */
  public cleanup(): void {
    if (this.closed) return
    this.closed = true
    this.detachBattle?.()
    this.closePrompts()
    // 清理计时器事件监听器
    this.timerEventUnsubscribers.forEach(unsubscribe => unsubscribe())
    this.timerEventUnsubscribers = []
  }
}
