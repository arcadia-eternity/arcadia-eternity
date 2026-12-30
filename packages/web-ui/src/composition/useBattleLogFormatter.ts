import { computed, hasInjectionContext, inject, toRaw, type InjectionKey, type Ref } from 'vue'
import {
  BattleMessageType,
  DamageType,
  formatMarkCounters,
  type baseMarkId,
  type baseSkillId,
  type BattleMessageData,
  type petId,
  type playerId,
} from '@arcadia-eternity/const'
import i18next from 'i18next'
import { type TimestampedBattleMessage } from '@/symbol/battlelog'
import { useBattleStore } from '@/stores/battle'

const MESSAGE_ICONS: Record<BattleMessageType, string> = {
  [BattleMessageType.Damage]: '💥',
  [BattleMessageType.Heal]: '💚',
  [BattleMessageType.SkillUse]: '🎯',
  [BattleMessageType.PetDefeated]: '💀',
  [BattleMessageType.MarkApply]: '🔖',
  [BattleMessageType.MarkDestroy]: '❌',
  [BattleMessageType.MarkExpire]: '⌛',
  [BattleMessageType.MarkUpdate]: '🔄',
  [BattleMessageType.PetSwitch]: '🔄',
  [BattleMessageType.RageChange]: '🔥',
  [BattleMessageType.StatChange]: '📈',
  [BattleMessageType.BattleEnd]: '🏆',
  [BattleMessageType.BattleStart]: '⚔️',
  [BattleMessageType.Info]: 'ℹ️',
  [BattleMessageType.TurnAction]: '📢',
  [BattleMessageType.TurnStart]: '🔄',
  [BattleMessageType.PetRevive]: '💚',
  [BattleMessageType.SkillMiss]: '❌',
  [BattleMessageType.ForcedSwitch]: '🔄',
  [BattleMessageType.FaintSwitch]: '🎁',
  [BattleMessageType.HpChange]: '❤️',
  [BattleMessageType.SkillUseFail]: '❌',
  [BattleMessageType.DamageFail]: '❌',
  [BattleMessageType.HealFail]: '❌',
  [BattleMessageType.EffectApply]: '✨',
  [BattleMessageType.EffectApplyFail]: '❌',
  [BattleMessageType.InvalidAction]: '🚫',
  [BattleMessageType.Error]: '❌',
  [BattleMessageType.TurnEnd]: '🏁',
  [BattleMessageType.SkillUseEnd]: '🔚',
  [BattleMessageType.Transform]: '🦋',
  [BattleMessageType.TransformEnd]: '🔚',
  [BattleMessageType.TeamSelectionStart]: '👥',
  [BattleMessageType.TeamSelectionComplete]: '✅',
}

// 伤害类型映射
const DAMAGE_TYPE_MAP: Record<string, string> = {
  [DamageType.Physical]: '物理',
  [DamageType.Special]: '特殊',
  [DamageType.Effect]: '效果',
}

// 怒气变化原因
const RAGE_REASON_MAP: Record<string, string> = {
  'skill-cost': '技能消耗',
  'round-recover': '回合恢复',
  'damage-recover': '伤害恢复',
  'passive-effect': '被动效果',
}

const skillFailReasons: Record<BattleMessageData[BattleMessageType.SkillUseFail]['reason'], string> = {
  no_rage: '怒气不足',
  invalid_target: '目标无效',
  faint: '精灵已倒下',
  disabled: '技能受限',
}

// 未命中原因
const MISS_REASON_MAP: Record<string, string> = {
  'accuracy-check': '命中判定失败',
  dodge: '对方闪避',
  immune: '技能免疫',
}

export type FormattedBattleMessage = TimestampedBattleMessage & {
  icon: string
  summary?: string
  content: string
  timestamp: string
}

// Entries are formatted once, when first displayed, so later state changes do not rewrite history.
const formattedCache = new WeakMap<TimestampedBattleMessage, FormattedBattleMessage>()

export const battleLogPlayerName: InjectionKey<Readonly<Ref<string | undefined>>> = Symbol('battleLogPlayerName')

export function useBattleLogFormatter() {
  const battleStore = useBattleStore()

  const localName = hasInjectionContext() ? inject(battleLogPlayerName, undefined) : undefined
  const cache = computed(() =>
    localName?.value ? new WeakMap<TimestampedBattleMessage, FormattedBattleMessage>() : formattedCache,
  )
  function playerName(id: string) {
    if (id === battleStore.playerId && localName?.value) return localName.value
    return battleStore.getPlayerById(id as playerId)?.name || id
  }

  // 获取精灵名称
  function getPetName(petId: petId): string {
    const pet = battleStore.getPetById(petId)
    if (pet?.fusion) return i18next.t(pet.speciesID + '.name', { ns: 'species', defaultValue: pet.name }) || pet.name
    return pet?.name || petId
  }

  function getMarkTargetName({
    target,
    targetPlayerId,
  }: Pick<BattleMessageData[BattleMessageType.MarkApply], 'target' | 'targetPlayerId'>) {
    if (targetPlayerId) return `${playerName(targetPlayerId)}的队伍`
    return target === 'battle' ? '战场' : getPetName(target)
  }

  // 获取技能名称
  function getSkillName(skillId: baseSkillId): string {
    return i18next.t(`${skillId}.name`, { ns: 'skill', defaultValue: skillId })
  }

  // 获取印记名称
  function getMarkName(markId: baseMarkId): string {
    return i18next.t(`${markId}.name`, { ns: ['mark', 'mark_ability', 'mark_emblem', 'mark_global'] }) || markId
  }

  // 状态变化箭头
  function getStatArrows(stage: number): string {
    return stage > 0 ? '↑' : '↓'
  }

  function formatBattleMessage(msg: TimestampedBattleMessage): FormattedBattleMessage {
    const icon = MESSAGE_ICONS[msg.type] || '📝'
    let content = ''
    let summary: string | undefined

    switch (msg.type) {
      case BattleMessageType.BattleStart:
        content = '对战开始！'
        break
      case BattleMessageType.TurnStart:
        content = `第 ${msg.data.turn} 回合`
        break
      case BattleMessageType.SkillUse: {
        const { user, baseSkill, rage, target } = msg.data
        summary = getPetName(user) + ' 使用 ' + getSkillName(baseSkill)
        const targetName = target === 'self' ? '自身' : '对手'
        content = `${summary} (消耗${rage}怒气) → ${targetName}`
        break
      }
      case BattleMessageType.Damage: {
        const data = msg.data as {
          target: string
          damage: number
          damageType: string
          isCrit: boolean
          effectiveness: number
          currentHp: number
          maxHp: number
        }
        const targetName = getPetName(msg.data.target)
        summary =
          targetName +
          ' −' +
          (msg.data.hpLoss ?? msg.data.damage) +
          ' HP' +
          (data.isCrit ? ' · 暴击' : '') +
          (data.effectiveness > 1 ? ' · 克制' : '')
        const damageTypeLabel =
          DAMAGE_TYPE_MAP[data.damageType] ??
          DAMAGE_TYPE_MAP[data.damageType.charAt(0).toUpperCase() + data.damageType.slice(1)] ??
          data.damageType ??
          '未知'
        content = `${targetName} 受到 ${msg.data.result?.life ? msg.data.result.hpLoss : data.damage} 点 ${damageTypeLabel}伤害`
        if (data.isCrit) content += ' (暴击)'
        if (data.effectiveness > 1) content += ' 效果拔群！'
        if (data.effectiveness < 1) content += ' 效果不佳...'
        content += ` (剩余HP: ${data.currentHp}/${data.maxHp})`
        break
      }
      case BattleMessageType.StatChange: {
        const data = msg.data as { pet: string; stat: string; stage: number; reason: string }
        content = `${getPetName(data.pet as petId)} ${data.stat} ${getStatArrows(data.stage).repeat(
          Math.abs(data.stage),
        )} (${data.reason})`
        break
      }
      case BattleMessageType.PetSwitch: {
        const data = msg.data as { player: string; fromPet: string; toPet: string; currentHp: number }
        const joined = battleStore.getPetById(msg.data.toPet)
        if (msg.data.filling) {
          summary = getPetName(msg.data.toPet) + '补位'
          content = playerName(data.player) + ' 的' + summary
          break
        }
        if (msg.data.separated) {
          summary = '解体后由' + getPetName(msg.data.toPet) + '出战'
          content = playerName(data.player) + ' 的精灵' + summary + '（剩余 HP ' + data.currentHp + '）'
          break
        }
        if (joined?.fusion?.members[0] === msg.data.fromPet) {
          summary = '合体为' + getPetName(msg.data.toPet)
          content = playerName(data.player) + ' 的精灵' + summary + '（剩余 HP ' + data.currentHp + '）'
          break
        }
        summary = getPetName(msg.data.fromPet) + ' → ' + getPetName(msg.data.toPet)
        content = `${playerName(data.player)} 更换精灵：${getPetName(
          data.fromPet as petId,
        )} → ${getPetName(data.toPet as petId)} (剩余HP: ${data.currentHp})`
        break
      }
      case BattleMessageType.RageChange: {
        const data = msg.data as { pet: string; before: number; after: number; reason: string }
        summary = getPetName(data.pet as petId) + ' 怒气 ' + data.before + ' → ' + data.after
        content = `${getPetName(data.pet as petId)} 怒气 ${data.before} → ${
          data.after
        } (${RAGE_REASON_MAP[data.reason] || data.reason})`
        break
      }
      case BattleMessageType.SkillMiss: {
        const data = msg.data as BattleMessageData[BattleMessageType.SkillMiss]
        const skillInfo = battleStore.getSkillInfo(data.skill)
        summary = getPetName(data.user) + ' · ' + (skillInfo ? getSkillName(skillInfo.baseId) : '技能') + ' 未命中'
        content = `${getPetName(data.user as petId)} 的 ${
          skillInfo ? getSkillName(skillInfo.baseId) : data.skill
        } ${data.strike ? `第${data.strike}段` : ''}未命中！ (${MISS_REASON_MAP[data.reason] || data.reason})`
        break
      }
      case BattleMessageType.PetDefeated: {
        const data = msg.data as { pet: string; killer?: string }
        content = `${getPetName(data.pet as petId)} 倒下！`
        if (data.killer) content += ` (击败者: ${getPetName(data.killer as petId)})`
        break
      }
      case BattleMessageType.MarkApply: {
        const data = msg.data as BattleMessageData[typeof BattleMessageType.MarkApply]
        const target = getMarkTargetName(data)
        const name = getMarkName(data.mark.baseId)
        summary = target + ' 获得 ' + name
        const counters = formatMarkCounters(data.mark.counters)
        content = `${target} 被施加 【${name}】 印记` + (counters ? `，${counters}` : '')
        break
      }
      case BattleMessageType.BattleEnd:
        content = `🎉 对战结束！胜利者：${msg.data.winner ? playerName(msg.data.winner) : '无'}`
        break
      case BattleMessageType.ForcedSwitch:
        content = `${msg.data.player.map(playerName).join(',')} 必须更换倒下的精灵！`
        break
      case BattleMessageType.FaintSwitch:
        content = `🎁 ${playerName(msg.data.player)} 击倒对手，获得换宠机会！`
        break
      case BattleMessageType.PetRevive: {
        const data = msg.data as BattleMessageData[typeof BattleMessageType.PetRevive]
        const revivedPet = battleStore.getPetById(data.pet)
        content = `${getPetName(data.pet)} 被 ${getPetName(data.revivedBy)} 复活 (当前HP: ${revivedPet?.currentHp})`
        break
      }
      case BattleMessageType.HpChange: {
        const data = msg.data as BattleMessageData[typeof BattleMessageType.HpChange]
        const change = data.after - data.before
        content = `${getPetName(data.pet)} HP ${change > 0 ? '+' : ''}${change} (当前: ${data.after}/${data.maxHp}) [${i18next.t(`battle:hpChangeReason.${data.reason}`, { defaultValue: data.reason })}]`
        break
      }
      case BattleMessageType.SkillUseFail: {
        const data = msg.data as BattleMessageData[typeof BattleMessageType.SkillUseFail]
        const skill = battleStore.getSkillInfo(data.skill)
        const reason = i18next.t(`battle:skillFailReason.${data.reason}`, {
          defaultValue: skillFailReasons[data.reason],
        })
        content = `${getPetName(data.user)} 无法使用${skill ? getSkillName(skill.baseId) : '技能'}（${reason}）`
        break
      }
      case BattleMessageType.SkillUseEnd: {
        const data = msg.data as BattleMessageData[typeof BattleMessageType.SkillUseEnd]
        content = `${getPetName(data.user)} 结束技能使用`
        break
      }
      case BattleMessageType.Heal: {
        const data = msg.data as BattleMessageData[typeof BattleMessageType.Heal]
        summary = getPetName(data.target) + ' +' + (data.actualAmount ?? data.amount) + ' HP'
        const targetPet = battleStore.getPetById(data.target)
        content = `${getPetName(data.target)} 恢复 ${data.amount} HP (当前: ${targetPet?.currentHp})`
        break
      }
      case BattleMessageType.HealFail: {
        const data = msg.data as BattleMessageData[typeof BattleMessageType.HealFail]
        content = `${getPetName(data.target)} 治疗失败：${i18next.t(`battle:healFailReason.${data.reason}`, { defaultValue: data.reason })}`
        break
      }
      case BattleMessageType.MarkDestroy: {
        const data = msg.data as BattleMessageData[typeof BattleMessageType.MarkDestroy]
        const markName = getMarkName(data.baseMarkId)
        content = `${getMarkTargetName(data)} 的【${markName}】印记被销毁`
        break
      }
      case BattleMessageType.MarkUpdate: {
        const data = msg.data as BattleMessageData[typeof BattleMessageType.MarkUpdate]
        const counters = formatMarkCounters(data.mark.counters)
        content = `${getMarkTargetName(data)} 的【${getMarkName(data.mark.baseId)}】${counters || `更新为 ${data.mark.stack} 层`}`
        break
      }
      case BattleMessageType.EffectApply: {
        const data = msg.data as BattleMessageData[typeof BattleMessageType.EffectApply]
        let sourceName: string = data.source

        // First check if it's a skill
        const skillInfo = battleStore.getSkillInfo(data.source)
        const markInfo = skillInfo ? undefined : battleStore.getMarkInfo(data.source)
        if (skillInfo) {
          sourceName = getSkillName(skillInfo.baseId)
        } else if (markInfo) {
          sourceName = getMarkName(markInfo.baseId)
        } else {
          sourceName = data.source
        }

        content = `${sourceName} 触发效果：${i18next.t(`effect:${data.effect}`, { defaultValue: data.effect })}`
        break
      }
      case BattleMessageType.TurnEnd:
        content = '回合结束'
        break
      case BattleMessageType.TurnAction: {
        content = '等待玩家选择行动'
        break
      }
      case BattleMessageType.InvalidAction: {
        const data = msg.data as BattleMessageData[typeof BattleMessageType.InvalidAction]
        content = `无效操作：${i18next.t(`battle:invalidActionReason.${data.reason}`, { defaultValue: data.reason })}`
        break
      }
      case BattleMessageType.Info:
        content = 'ℹ️ ' + (msg.data.message || '')
        break
      case BattleMessageType.Error:
        content = '❌ 错误：' + (msg.data.message || '')
        break
      case BattleMessageType.DamageFail: {
        const data = msg.data as BattleMessageData[typeof BattleMessageType.DamageFail]
        content = `${getPetName(data.target)} 伤害失败：${i18next.t(`battle:damageFailReason.${data.reason}`, { defaultValue: data.reason })}`
        break
      }
      case BattleMessageType.MarkExpire: {
        const data = msg.data as BattleMessageData[typeof BattleMessageType.MarkExpire]
        const markInfo = battleStore.getMarkInfo(data.mark)
        content = `${getMarkTargetName(data)} 的【${getMarkName(markInfo?.baseId ?? ('' as baseMarkId))}】印记已过期`
        break
      }
      case BattleMessageType.Transform: {
        const data = msg.data as BattleMessageData[typeof BattleMessageType.Transform]
        if (data.targetType === 'pet') {
          const species = i18next.t(`${data.toBase}.name`, { ns: 'species', defaultValue: data.toBase })
          content = `${getPetName(data.target as petId)}变身为${species}`
        } else if (data.targetType === 'skill') {
          content = `${getSkillName(data.fromBase as baseSkillId)}变为${getSkillName(data.toBase as baseSkillId)}`
        }
        break
      }
      case BattleMessageType.TransformEnd: {
        const data = msg.data as BattleMessageData[typeof BattleMessageType.TransformEnd]
        content = `${data.target} 恢复了原来的样子`
        break
      }
      case BattleMessageType.TeamSelectionStart:
        content = '队伍选择阶段开始'
        break
      case BattleMessageType.TeamSelectionComplete:
        content = '队伍选择完成'
        break
      default:
        content = ''
    }

    return {
      ...msg,
      icon,
      summary,
      content,
      timestamp: new Date(msg.receivedAt).toLocaleTimeString(),
    }
  }

  function format(msg: TimestampedBattleMessage): FormattedBattleMessage {
    const key = toRaw(msg)
    let formatted = cache.value.get(key)
    if (!formatted) {
      formatted = formatBattleMessage(msg)
      cache.value.set(key, formatted)
    }
    return formatted
  }

  return { format, localName }
}
