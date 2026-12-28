import type { DamageResult } from './damage'
import { BattlePhase } from './battlePhase'
import { BattleStatus } from './battleStatus'
import { Category } from './category'
import {
  AttackTargetOpinion,
  DamageType,
  type baseMarkId,
  type baseSkillId,
  type effectId,
  type markId,
  type petId,
  type playerId,
  type skillId,
  type speciesId,
  type StatOnBattle,
  type StatTypeOnBattle,
} from './const'
import { Element } from './element'
import type { Delta } from 'jsondiffpatch'
import type { MarkConfig, MarkCounters, MarkDurationClock } from './mark'

export interface SkillMessage {
  isUnknown: boolean
  id: skillId
  baseId: baseSkillId
  category: Category
  element: Element
  power: number
  rage: number
  accuracy: number
  priority: number
  target: AttackTargetOpinion
  multihit: [number, number] | number
  sureHit: boolean
  tag: string[]
  modifierState?: EntityModifierState // 技能修改器状态信息
}

export const skinIdPattern = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*#[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}$/

export interface PetMessage {
  isUnknown: boolean
  name: string
  id: petId
  speciesID: speciesId
  /** Equipment owner when a visible pet is wearing a skin in a different form. */
  originalSpeciesID?: speciesId
  elements?: readonly string[]
  fusion?: { members: [petId, petId] }
  skinId?: string
  element: Element
  level: number
  boundaries?: { id: number; hp: number; broken: boolean; stop: boolean }[]
  currentHp: number
  maxHp: number
  skills?: SkillMessage[] //skillmessage
  stats?: StatOnBattle
  marks: MarkMessage[] //markmessage
  modifierState?: EntityModifierState // 修改器状态信息
}

export interface MarkApplier {
  readonly playerId: playerId
  readonly petId?: petId
  readonly skillId?: baseSkillId
  readonly skillInstanceId?: skillId
  readonly skillSequenceId?: number
}

export interface MarkMessage {
  counters?: MarkCounters
  id: markId
  appliedBy?: MarkApplier
  baseId: baseMarkId
  stack: number
  duration: number
  /** The unit and binding for the recorded remaining duration. This field does not identify the timing semantics of historical action clocks. */
  durationClock?: MarkDurationClock
  isActive: boolean
  config: Partial<MarkConfig>
}

export interface PlayerMessage {
  marks?: MarkMessage[]
  name: string
  id: playerId
  rage: number
  maxRage: number
  activePet: petId
  /** Living doubles fighters, front first. */
  activePets?: { id: petId; rage: number; maxRage: number }[]
  /** Occupied positions for display when a defeated fighter is still on the field. */
  fieldPets?: PlayerMessage['activePets']
  team?: PetMessage[]
  teamAlives: number
  modifierState?: EntityModifierState // 修改器状态信息
}

export interface TeamInfo {
  playerId: string
  playerName: string
  teamSize: number
  pets: PetMessage[]
}

// Modifier 信息接口
export interface ModifierInfo {
  id: string
  type: 'percent' | 'delta' | 'override' | 'clampMax' | 'clampMin' | 'clamp'
  value: number | boolean | string
  priority: number
  sourceType: 'mark' | 'skill' | 'other'
  sourceId?: string
  sourceName?: string
}

// 属性修改信息接口
export interface AttributeModifierInfo<TValue extends number | boolean | string = number | boolean | string> {
  attributeName: string
  baseValue: TValue
  currentValue: TValue
  modifiers: ModifierInfo[]
  isModified: boolean
}

// 实体修改器状态接口
export interface EntityModifierState {
  attributes: AttributeModifierInfo[]
  hasModifiers: boolean
}

export interface BattleState {
  status: BattleStatus
  currentPhase: BattlePhase
  currentTurn: number
  marks: MarkMessage[]
  sequenceId?: number // 当前战斗的序列ID，用于客户端状态同步

  players: PlayerMessage[]
}

// battleSystem.ts
export enum BattleMessageType {
  // 战斗流程
  BattleStart = 'BATTLE_START',
  TurnStart = 'TURN_START',
  TurnEnd = 'TURN_END',
  BattleEnd = 'BATTLE_END',

  // 精灵相关
  PetSwitch = 'PET_SWITCH',
  PetDefeated = 'PET_DEFEATED',
  PetRevive = 'PET_REVIVE', //UnUsed
  StatChange = 'STAT_CHANGE', //UnUsed

  // 资源变化
  RageChange = 'RAGE_CHANGE',
  HpChange = 'HP_CHANGE', //UnUsed

  // 技能相关
  SkillUse = 'SKILL_USE',
  SkillUseFail = 'SKILL_USE_FAIL',
  SkillMiss = 'SKILL_MISS',
  SkillUseEnd = 'SKILL_USE_END',

  // 战斗事件
  Damage = 'DAMAGE',
  DamageFail = 'DAMAGE_FAIL',
  Heal = 'HEAL',
  HealFail = 'HEAL_FAIL',

  // 印记相关
  MarkApply = 'MARK_APPLY',
  MarkDestroy = 'MARK_DESTROY',
  MarkExpire = 'MARK_EXPIRE',
  MarkUpdate = 'MARK_UPDATE', //UnUsed

  EffectApply = 'EFFECT_APPLY',
  EffectApplyFail = 'EFFECT_APPLY_FAIL', //UnUsed

  // 变身相关
  Transform = 'TRANSFORM',
  TransformEnd = 'TRANSFORM_END',

  // 队伍选择相关
  TeamSelectionStart = 'TEAM_SELECTION_START',
  TeamSelectionComplete = 'TEAM_SELECTION_COMPLETE',

  // 需要等待回应的信息
  TurnAction = 'TURN_ACTION',
  ForcedSwitch = 'FORCED_SWITCH',
  FaintSwitch = 'FAINT_SWITCH',

  InvalidAction = 'INVALID_ACTION', //UnUsed
  Info = 'INFO',
  Error = 'ERROR',
}

export type BattleMessage<Type extends BattleMessageType = BattleMessageType> = {
  [Key in BattleMessageType]: BaseBattleMessage<Key>
}[Type]

export type PlayerBattleMessage<Type extends BattleMessageType = BattleMessageType> = {
  [Key in BattleMessageType]: Omit<BaseBattleMessage<Key>, 'data'> & { data: Omit<BattleMessageData[Key], 'result'> }
}[Type]

export function publicBattleMessage(message: BattleMessage): PlayerBattleMessage {
  if (message.type === BattleMessageType.Damage || message.type === BattleMessageType.DamageFail) {
    const data = { ...message.data }
    delete data.result
    return { ...message, data } as PlayerBattleMessage
  }
  return message
}

export function freezeBattleMessage<Value>(value: Value): Value {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freezeBattleMessage(child)
    Object.freeze(value)
  }
  return value
}

export function notifyBattleMessage<Entry extends BattleMessage>(listener: (message: Entry) => void, message: Entry) {
  try {
    const result = listener(freezeBattleMessage(message))
    if (result !== undefined)
      void Promise.resolve(result).catch(error => console.error('Battle message observer failed', error))
  } catch (error) {
    console.error('Battle message observer failed', error)
  }
}

// 基础消息结构
export interface BaseBattleMessage<T extends BattleMessageType> {
  type: T
  sequenceId?: number
  turn?: number
  parentSequenceId?: number
  battleId: string
  data: BattleMessageData[T]
  stateDelta: Delta //battleStateDelta
}

// 各消息类型数据结构
export interface BattleMessageData {
  [BattleMessageType.BattleStart]: Record<string, never>
  [BattleMessageType.TurnStart]: {
    turn: number
  }
  [BattleMessageType.TurnEnd]: {
    turn: number
  }
  [BattleMessageType.BattleEnd]: {
    winner: playerId | null
    reason: 'all_pet_fainted' | 'surrender' | 'total_time_timeout' | 'direct_win'
  }
  [BattleMessageType.PetSwitch]: {
    separated?: boolean
    /** Empty slot. fromPet identifies the side and remains deployed. */
    filling?: boolean
    player: playerId
    fromPet: petId
    toPet: petId
    currentHp: number
  }
  [BattleMessageType.PetDefeated]: {
    pet: petId
    killer?: petId
  }
  [BattleMessageType.PetRevive]: {
    pet: petId
    revivedBy: petId
  }
  [BattleMessageType.StatChange]: {
    pet: petId
    stat: StatTypeOnBattle
    stage: number // -6到+6
    reason: string
  }

  [BattleMessageType.RageChange]: {
    spent?: number
    player: playerId
    pet: petId
    before: number
    after: number
    reason: 'turn' | 'damage' | 'skill' | 'skillHit' | 'switch' | 'effect'
  }
  [BattleMessageType.HpChange]: {
    pet: petId
    before: number
    after: number
    maxHp: number
    reason: 'damage' | 'heal' | 'drain' | 'revive'
  }
  [BattleMessageType.SkillUse]: {
    user: petId
    target: AttackTargetOpinion
    skill: skillId
    baseSkill: baseSkillId
    rage: number
  }
  [BattleMessageType.SkillUseFail]: {
    user: petId
    skill: skillId
    reason: 'no_rage' | 'invalid_target' | 'faint' | 'disabled'
  }
  [BattleMessageType.SkillMiss]: {
    user: petId
    target: petId
    skill: skillId
    reason: 'accuracy' | 'dodge' | 'immune'
    strike?: number
  }
  [BattleMessageType.SkillUseEnd]: { user: petId; landedHitCount?: number }
  [BattleMessageType.Damage]: {
    hpLoss?: number
    actorId?: petId
    skillSequenceId?: number
    maxHp: number
    currentHp: number
    source: petId | markId | skillId
    target: petId
    damage: number
    isCrit: boolean
    effectiveness: number
    damageType: DamageType
    result?: DamageResult
  }
  [BattleMessageType.DamageFail]: {
    source: petId | markId | skillId
    target: petId
    reason: NonNullable<DamageResult['reason']> | 'replaced'
    result?: DamageResult
  }
  [BattleMessageType.Heal]: {
    actualAmount?: number
    target: petId
    amount: number
    source: 'item' | 'effect'
    healer?: string
  }
  [BattleMessageType.HealFail]: {
    target: petId
    reason: 'disabled' | 'disactivated'
  }
  [BattleMessageType.MarkApply]: {
    targetPlayerId?: playerId
    baseMarkId: baseMarkId
    target: petId | 'battle'
    mark: MarkMessage
  }
  [BattleMessageType.MarkDestroy]: {
    targetPlayerId?: playerId
    reason?: 'expiry' | 'remove' | 'depleted'
    mark: markId
    baseMarkId: baseMarkId
    target: petId | 'battle'
  }
  [BattleMessageType.MarkExpire]: {
    targetPlayerId?: playerId
    mark: markId
    target: petId | 'battle'
  }
  [BattleMessageType.MarkUpdate]: {
    targetPlayerId?: playerId
    mark: MarkMessage
    target: petId | 'battle'
  }
  [BattleMessageType.EffectApply]: {
    source: markId | skillId
    effect: effectId
  }
  [BattleMessageType.EffectApplyFail]: {
    source: markId | skillId
    effect: effectId
    reason: 'disabled'
  }
  [BattleMessageType.TurnAction]: {
    player: playerId[]
  }
  [BattleMessageType.ForcedSwitch]: {
    player: playerId[]
  }
  [BattleMessageType.FaintSwitch]: {
    player: playerId
  }

  [BattleMessageType.InvalidAction]: {
    player: playerId
    action: string
    reason: 'no_rage' | 'invalid_target' | 'dead_pet' | 'invalid_action'
  }
  [BattleMessageType.Info]: {
    message: string
  }
  [BattleMessageType.Error]: {
    message: string
  }
  [BattleMessageType.Transform]: {
    target: petId | skillId | markId
    targetType: 'pet' | 'skill' | 'mark'
    fromBase: speciesId | baseSkillId | baseMarkId
    toBase: speciesId | baseSkillId | baseMarkId
    transformType: 'temporary' | 'permanent'
    priority: number
    causedBy?: markId | skillId | effectId
  }
  [BattleMessageType.TransformEnd]: {
    target: petId | skillId | markId
    targetType: 'pet' | 'skill' | 'mark'
    fromBase: speciesId | baseSkillId | baseMarkId
    toBase: speciesId | baseSkillId | baseMarkId
    reason: 'mark_destroyed' | 'manual' | 'replaced'
  }
  [BattleMessageType.TeamSelectionStart]: {
    config: {
      mode: 'FULL_TEAM' | 'TEAM_SELECTION' | 'VIEW_ONLY'
      maxTeamSize?: number
      minTeamSize?: number
      allowStarterSelection: boolean
      showOpponentTeam: boolean
      teamInfoVisibility: 'FULL' | 'BASIC' | 'HIDDEN'
      timeLimit?: number
    }
    playerATeam: TeamInfo | null
    playerBTeam: TeamInfo | null
  }
  [BattleMessageType.TeamSelectionComplete]: {
    playerASelection: {
      selectedPets: petId[]
      starterPetId: petId
    }
    playerBSelection: {
      selectedPets: petId[]
      starterPetId: petId
    }
  }
}

// 具体消息类型定义
export type BattleStartMessage = BaseBattleMessage<BattleMessageType.BattleStart>
export type TurnStartMessage = BaseBattleMessage<BattleMessageType.TurnStart>
export type TurnEndMessage = BaseBattleMessage<BattleMessageType.TurnEnd>
export type BattleEndMessage = BaseBattleMessage<BattleMessageType.BattleEnd>
export type PetSwitchMessage = BaseBattleMessage<BattleMessageType.PetSwitch>
export type PetDefeatedMessage = BaseBattleMessage<BattleMessageType.PetDefeated>
export type PetReviveMessage = BaseBattleMessage<BattleMessageType.PetRevive>
export type StatChangeMessage = BaseBattleMessage<BattleMessageType.StatChange>
export type RageChangeMessage = BaseBattleMessage<BattleMessageType.RageChange>
export type HpChangeMessage = BaseBattleMessage<BattleMessageType.HpChange>
export type SkillUseMessage = BaseBattleMessage<BattleMessageType.SkillUse>
export type SkillUseFailMessage = BaseBattleMessage<BattleMessageType.SkillUseFail>
export type SkillMissMessage = BaseBattleMessage<BattleMessageType.SkillMiss>
export type SkillUseEndMessage = BaseBattleMessage<BattleMessageType.SkillUseEnd>
export type DamageMessage = BaseBattleMessage<BattleMessageType.Damage>
export type DamageFailMessage = BaseBattleMessage<BattleMessageType.DamageFail>
export type HealMessage = BaseBattleMessage<BattleMessageType.Heal>
export type HealFailMessage = BaseBattleMessage<BattleMessageType.HealFail>
export type MarkApplyMessage = BaseBattleMessage<BattleMessageType.MarkApply>
export type MarkDestroyMessage = BaseBattleMessage<BattleMessageType.MarkDestroy>
export type MarkExpireMessage = BaseBattleMessage<BattleMessageType.MarkExpire>
export type MarkUpdateMessage = BaseBattleMessage<BattleMessageType.MarkUpdate>
export type EffectApplyMessage = BaseBattleMessage<BattleMessageType.EffectApply>
export type TurnActionMessage = BaseBattleMessage<BattleMessageType.TurnAction>
export type ForcedSwitchMessage = BaseBattleMessage<BattleMessageType.ForcedSwitch>
export type FaintSwitchMessage = BaseBattleMessage<BattleMessageType.FaintSwitch>
export type InvalidActionMessage = BaseBattleMessage<BattleMessageType.InvalidAction>
export type InfoMessage = BaseBattleMessage<BattleMessageType.Info>
export type ErrorMessage = BaseBattleMessage<BattleMessageType.Error>
export type TransformMessage = BaseBattleMessage<BattleMessageType.Transform>
export type TransformEndMessage = BaseBattleMessage<BattleMessageType.TransformEnd>
export type TeamSelectionStartMessage = BaseBattleMessage<BattleMessageType.TeamSelectionStart>
export type TeamSelectionCompleteMessage = BaseBattleMessage<BattleMessageType.TeamSelectionComplete>
