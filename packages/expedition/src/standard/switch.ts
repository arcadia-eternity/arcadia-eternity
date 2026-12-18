import {
  AttackTargetOpinion,
  BaseStatLevelMark,
  Category,
  ConfigDurationType,
  ConfigModifier,
  ConfigModifierType,
  EffectContext,
  ContextPhase,
  DetermineSelectionsContext,
  EffectTrigger as At,
  MarkInstanceImpl,
  Pet,
  RegisteredActionContext,
  SkillPhase,
  StatLevelMarkInstanceImpl,
  SwitchPetContext,
  SwitchPetPhase,
  TurnContext,
  UseSkillContext,
  defineBattleAction,
  defineEffectState,
  effectAuthoring as sdk,
  sha256Hex,
  AddMarkContext,
  type Player,
} from '@arcadia-eternity/battle/engine'
import { gemEffect, type GemBinding } from '../gemEffects'
import { boundSkillIds, gemMark, type GemOfferContext, type SkillGem } from '../gems'
import { attack, bound } from './skillEffects'
import { grantShield } from './shields'
import { resources } from './resourceMarks'
import { operationsFor } from './semantics'

const { conditions, contexts, ops, targets } = sdk
const turnState = (id: string) => defineEffectState({ id: 'expedition:' + id, type: 'number', default: -1 })
const skillState = (id: string) => defineEffectState({ id: 'expedition:' + id, type: 'string', default: '' })
const chanceSpent = (key: string, skill: string) =>
  defineEffectState({
    id: 'expedition:' + key + '/' + sha256Hex(skill),
    type: 'boolean',
    default: false,
  })
const reserveTurn = turnState('reserve-turn'),
  reserveMove = skillState('reserve-move')
const enterTurn = turnState('engage-turn'),
  retainTurn = turnState('retain-turn')
const relayTurn = turnState('relay-turn'),
  relayMove = skillState('relay-move'),
  relayStat = skillState('relay-stat')
const coverTurn = turnState('cover-turn')
const chargeMove = skillState('charge-move')
const stages = ['atk', 'spa', 'def', 'spd'] as const
type Stage = (typeof stages)[number]
const ally = (_: string, c: GemOfferContext) => c.team.length > 1
function addsRage(move: string, c: GemOfferContext) {
  return (
    operationsFor(c.skill(move)).some(
      o => o.operation === 'addRage' && !['opponent', 'opponentPlayer'].includes(o.target ?? ''),
    ) ||
    Object.entries(c.member.gems).some(
      ([key, moves]) => moves.includes(move) && (key === 'reflux' || key === 'warmth' || key.startsWith('recycle-')),
    )
  )
}
function boosts(move: string, c: GemOfferContext, defenseOrOffense = false) {
  return operationsFor(c.skill(move)).some(
    o =>
      o.operation === 'changeStatStage' &&
      o.direction === 'up' &&
      (o.target === 'self' || (!o.target && c.skill(move).target === AttackTargetOpinion.self)) &&
      (!defenseOrOffense || stages.some(s => s === o.stat)),
  )
}
function weakens(move: string, c: GemOfferContext) {
  return (
    !!c.member.gems.breakthrough?.includes(move) ||
    operationsFor(c.skill(move)).some(
      o =>
        o.operation === 'changeStatStage' &&
        o.direction === 'down' &&
        (o.target === 'opponent' ||
          o.target === 'skillTarget' ||
          o.target === 'hitTarget' ||
          (!o.target && c.skill(move).target === AttackTargetOpinion.opponent)),
    )
  )
}
function gained(ctx: sdk.EffectFrame<At.OnRageGain>, binding: GemBinding) {
  const use = contexts.nearestSkillUse(ctx)
  const from = ctx.parent.parent
  if (
    !(from instanceof EffectContext) ||
    (from.source !== use?.skill && from.source !== ctx.read(targets.sourceMark.first()))
  )
    return
  return use &&
    use.pet === ctx.read(targets.ownerPet.first()) &&
    binding.matches(ctx, use.skill.baseId) &&
    ctx.parent.target === use.origin &&
    ctx.parent.reason === 'effect' &&
    ctx.parent.rageChangeResult > 0
    ? use
    : undefined
}
function paidSwitch(event: unknown) {
  return (
    event instanceof SwitchPetContext &&
    event.parent instanceof TurnContext &&
    !!event.switchOutPet?.isAlive &&
    event.switchInPet.isAlive
  )
}
function follows(ctx: sdk.EffectFrame<At.OnSwitchIn>, turn: ReturnType<typeof turnState>) {
  return (
    conditions.ownerSwitchesOut(ctx) &&
    paidSwitch(ctx.parent) &&
    ctx.getEffectState(turn) === ctx.parent.battle.currentTurn
  )
}

// Native stage merges don't fire OnStack. Sample the recipient before the skill's
// own application and check the settled level, including caps and cancellation.
// No choice can suspend a SkillPhase. Only inter-turn facts use persisted state.
function level(pet: Pet, stat: string) {
  const mark = pet.marks.find(m => m.isActive && m instanceof StatLevelMarkInstanceImpl && m.statType === stat)
  return mark instanceof StatLevelMarkInstanceImpl ? mark.level : 0
}
type Observation = { event: AddMarkContext; pet: Pet; before: number }
type End = sdk.EffectFrame<At.SkillUseEnd>
function afterChange(key: string, kind: 'up' | 'down' | 'tactical', run: (ctx: End, stat: string) => void) {
  return gemEffect<At.OnBeforeAddMark | At.SkillUseEnd>(key, binding => {
    const samples = new WeakMap<object, Observation[]>()
    return {
      triggers: [At.OnBeforeAddMark, At.SkillUseEnd],
      priority: -500,
      when(ctx) {
        const use = contexts.nearestSkillUse(ctx)
        if (!use || use.pet !== ctx.read(targets.ownerPet.first()) || !binding.matches(ctx, use.skill.baseId))
          return false
        if (ctx.trigger === At.SkillUseEnd) return samples.has(use)
        const e = ctx.parent
        if (!(e instanceof AddMarkContext) || !(e.target instanceof Pet)) return false
        if (e.parent.source !== use.skill) {
          const effect = e.parent.effect?.id
          if (
            e.parent.source !== ctx.read(targets.sourceMark.first()) ||
            !(
              effect === 'expedition/gem/breakthrough' ||
              resources.some(r => !r.self && effect === 'expedition/gem/' + r.id)
            )
          )
            return false
        }
        if (kind === 'up')
          return e.target === use.pet && e.baseMark instanceof BaseStatLevelMark && e.baseMark.initialLevel > 0
        return (
          e.target.owner !== use.origin &&
          (e.baseMark instanceof BaseStatLevelMark ? e.baseMark.initialLevel < 0 : kind === 'tactical')
        )
      },
      apply(ctx) {
        if (ctx.trigger === At.OnBeforeAddMark) {
          const use = contexts.nearestSkillUse(ctx)!
          const e = ctx.parent,
            pet = e.target
          if (!(pet instanceof Pet) || !(e instanceof AddMarkContext)) return
          const before =
            e.baseMark instanceof BaseStatLevelMark
              ? level(pet, e.baseMark.statType)
              : (pet.marks.find(m => m.base === e.baseMark && m.isActive)?.stack ?? 0)
          const rows = samples.get(use) ?? []
          rows.push({ event: e, pet, before })
          samples.set(use, rows)
          return
        }
        for (const { event, pet, before } of samples.get(ctx.parent) ?? []) {
          if (!event.available || event.result || !pet.isActive()) continue
          const base = event.baseMark
          if (base instanceof BaseStatLevelMark) {
            const delta = level(pet, base.statType) - before
            if (kind === 'up' ? delta <= 0 : delta >= 0) continue
            if (key === 'relay' && !stages.some(s => s === base.statType)) continue
            run(ctx, base.statType)
          } else {
            if (!pet.marks.some(m => m.base === base && m.isActive && m.stack > before)) continue
            run(ctx, base.id)
          }
          break
        }
      },
    }
  })
}

// The next Climax must be selectable at its discounted cost. A deterministic
// modifier key replaces the same binding even when a snapshot crossed turns.
function discount(ctx: End | sdk.EffectFrame<At.AfterUseSkillCheck>, delta: number) {
  const source = ctx.read(targets.sourceMark.first())
  if (!(source instanceof MarkInstanceImpl) || !(ctx.parent instanceof UseSkillContext)) return
  const modifier = new ConfigModifier(
    ConfigDurationType.binding,
    sha256Hex('charge:' + source.id).slice(0, 21),
    delta,
    ConfigModifierType.delta,
    0,
    source,
  )
  modifier.skillFilter = { category: Category.Climax }
  ctx.parent.battle.configSystem.addScopedConfigModifier('skillAttribute:rage', modifier, ctx.parent.pet)
}

export const pivotActionId = 'expedition/pivot'
function options(player: Player) {
  const actor = player.activePet
  const source = actor.marks.find(m => m.baseId === gemMark && m.isActive && !m.isSuppressed)
  if (!(source instanceof MarkInstanceImpl) || !actor.isAlive) return []
  const moves = boundSkillIds(source, 'pivot')
  const available = player.getAvailableSkills()
  return actor.skills.flatMap(skill =>
    moves.includes(skill.baseId) && available.some(a => a.skill === skill.id)
      ? player.getAvailableSwitch().map(s => skill.id + '/' + s.pet)
      : [],
  )
}
class PivotPhase extends ContextPhase<RegisteredActionContext> {
  constructor(
    event: RegisteredActionContext,
    private readonly cast: UseSkillContext,
  ) {
    super(event)
  }
  protected executeOperation() {
    if (this.event.player.activePet !== this.event.pet || !this.event.pet.isAlive) return
    const turn = this.event.parent
    // The skill itself, not a second action, occupies this scheduled window.
    const position = turn.contexts.indexOf(this.event)
    if (position !== -1) turn.contexts[position] = this.cast
    this.event.battle.phaseManager.run(new SkillPhase(this.cast))
  }
}
export const pivotAction = defineBattleAction({
  id: pivotActionId,
  options,
  prepare(turn, player, choice) {
    const skill = player.activePet.skills.find(s => choice.option.startsWith(s.id + '/'))
    if (!skill) throw Error('Missing pivot move')
    const use = new UseSkillContext(turn, player, player.activePet, skill.target, skill)
    turn.battle.applyEffects(use, At.BeforeSort)
    return new PivotPhase(new RegisteredActionContext(turn, player, choice, use.priority), use)
  },
})
function pivot(ctx: End) {
  if (!(ctx.parent instanceof UseSkillContext)) return
  const { origin, pet, battle, skill, triggered } = ctx.parent
  const choice = origin.selection
  if (
    triggered ||
    !pet.isActive() ||
    !pet.isAlive ||
    battle.victor ||
    choice?.type !== 'action' ||
    choice.action !== pivotActionId ||
    !choice.option.startsWith(skill.id + '/')
  )
    return
  const spent = chanceSpent('pivot', skill.baseId)
  if (ctx.getEffectState(spent)) return
  const recipient = origin.team.find(m => m.id === choice.option.split('/')[1])
  const option = origin.getAvailableSwitch().find(s => s.pet === recipient?.id)
  if (!option || !recipient || origin.isSelectionDisabled(option)) return
  const check = new DetermineSelectionsContext(battle, origin, [option])
  battle.applyEffects(check, At.OnDetermineSelections)
  if (check.disabledOptions.length || !pet.isActive() || !pet.isAlive || !recipient.isAlive) return
  battle.phaseManager.run(new SwitchPetPhase(new SwitchPetContext(ctx.parent.parent, origin, recipient)))
  if (origin.activePet === recipient) ctx.ops.setEffectState(spent, true)
}

export const switchGems: readonly SkillGem[] = [
  {
    id: 'reserve-power',
    name: '余力',
    rarity: 'rare',
    detail: '实际回怒后，下回合换招攻击时威力 +25%',
    accepts: () => true,
    available: (move, c) => addsRage(move, c) && c.moves.some(k => k !== move && attack(c.skill(k))),
    effects: {
      ...gemEffect<At.OnRageGain>('reserve', binding => ({
        triggers: [At.OnRageGain],
        when: ctx => !!gained(ctx, binding),
        apply(ctx) {
          const use = gained(ctx, binding)!
          ctx.ops.setEffectState(reserveMove, use.skill.baseId)
          ctx.ops.setEffectState(reserveTurn, use.battle.currentTurn + 1)
        },
      })),
      ...gemEffect<At.AfterUseSkillCheck>('reserve-power', () => ({
        triggers: [At.AfterUseSkillCheck],
        when: ctx =>
          conditions.ownerUsesSkill(ctx) &&
          ctx.parent instanceof UseSkillContext &&
          !ctx.parent.triggered &&
          ctx.getEffectState(reserveTurn) === ctx.parent.battle.currentTurn &&
          ctx.getEffectState(reserveMove) !== ctx.parent.skill.baseId &&
          attack(ctx.parent.skill.base),
        apply: ctx => contexts.skillUse.apply(ops.addPower(ctx.parent.skill.base.power / 4))(ctx),
      })),
    },
  },
  {
    id: 'charge',
    name: '蓄势',
    rarity: 'rare',
    detail: '成功强化后，下一次必杀少耗 15 怒，每战一次',
    accepts: () => true,
    available: (move, c) => boosts(move, c) && c.moves.some(k => c.skill(k).category === Category.Climax),
    effects: {
      ...afterChange('charge', 'up', ctx => {
        if (ctx.getEffectState(chargeMove)) return
        discount(ctx, -15)
        ctx.ops.setEffectState(chargeMove, ctx.parent.skill.baseId)
      }),
      ...gemEffect<At.AfterUseSkillCheck>('charge-spend', () => ({
        triggers: [At.AfterUseSkillCheck],
        when: ctx =>
          conditions.ownerUsesSkill(ctx) &&
          ctx.parent.category === Category.Climax &&
          ctx.parent instanceof UseSkillContext &&
          !ctx.parent.triggered?.freeRage &&
          !!ctx.getEffectState(chargeMove) &&
          ctx.getEffectState(chargeMove) !== 'spent',
        apply(ctx) {
          discount(ctx, 0)
          ctx.ops.setEffectState(chargeMove, 'spent')
        },
      })),
    },
  },
  {
    id: 'engage',
    name: '接战',
    rarity: 'rare',
    exclusive: 'initiative',
    detail: '主动换入后的首次选招使用此招时先制 +1',
    accepts: s => attack(s) && !s.priority,
    available: ally,
    effects: {
      ...gemEffect<At.OnOwnerSwitchIn>('engage-ready', binding => ({
        triggers: [At.OnOwnerSwitchIn],
        when: ctx => paidSwitch(ctx.parent) && binding.skills(ctx).length > 0,
        apply: ctx => ctx.ops.setEffectState(enterTurn, ctx.parent.battle.currentTurn + 1),
      })),
      ...gemEffect<At.BeforeSort>('engage', binding => ({
        triggers: [At.BeforeSort],
        when: ctx => bound(binding)(ctx) && ctx.getEffectState(enterTurn) === ctx.parent.battle.currentTurn,
        apply: contexts.skillUse.property('priority').apply(ops.add(1)),
      })),
    },
  },
  {
    id: 'cover',
    name: '掩护',
    rarity: 'common',
    detail: '成功弱化后，下回合主动换下，接手者获得 15% 最大体力的护盾',
    accepts: () => true,
    available: (m, c) => ally(m, c) && weakens(m, c),
    effects: {
      ...afterChange('cover', 'down', ctx => ctx.ops.setEffectState(coverTurn, ctx.parent.battle.currentTurn + 1)),
      ...gemEffect<At.OnSwitchIn>('cover-shield', binding => ({
        triggers: [At.OnSwitchIn],
        when: ctx => follows(ctx, coverTurn),
        apply(ctx) {
          const pet = ctx.parent.switchInPet
          if (pet instanceof Pet) grantShield(ctx, binding, pet, 'cover', pet.stat.maxHp * 0.15)
        },
      })),
    },
  },
  {
    id: 'relay',
    name: '接力',
    rarity: 'rare',
    detail: '强化双攻或双防后，下回合主动换下，接手者同项 +1，每战一次',
    accepts: () => true,
    available: (m, c) => ally(m, c) && boosts(m, c, true),
    effects: {
      ...afterChange('relay', 'up', (ctx, stat) => {
        const key = ctx.parent.skill.baseId
        if (ctx.getEffectState(chanceSpent('relay', key))) return
        ctx.ops.setEffectState(relayMove, key)
        ctx.ops.setEffectState(relayStat, stat)
        ctx.ops.setEffectState(relayTurn, ctx.parent.battle.currentTurn + 1)
      }),
      ...gemEffect<At.OnSwitchIn>('relay-pass', () => ({
        triggers: [At.OnSwitchIn],
        when: ctx => follows(ctx, relayTurn),
        apply(ctx) {
          const stat = ctx.getEffectState(relayStat) as Stage
          if (!stages.includes(stat)) return
          sdk.selectFrom([ctx.parent.switchInPet]).apply(ops.changeStatStage(stat, 1))(ctx)
          ctx.ops.setEffectState(chanceSpent('relay', ctx.getEffectState(relayMove)), true)
          ctx.ops.setEffectState(relayTurn, -1)
        },
      })),
    },
  },
  {
    id: 'retain',
    name: '留怒',
    rarity: 'rare',
    detail: '实际回怒后，下回合主动换下免去换场怒气损失',
    accepts: () => true,
    available: (m, c) => ally(m, c) && addsRage(m, c),
    effects: {
      ...gemEffect<At.OnRageGain>('retain-ready', binding => ({
        triggers: [At.OnRageGain],
        when: ctx => !!gained(ctx, binding),
        apply: ctx => ctx.ops.setEffectState(retainTurn, ctx.parent.battle.currentTurn + 1),
      })),
      ...gemEffect<At.BeforeRageLoss>('retain', () => ({
        triggers: [At.BeforeRageLoss],
        when: ctx =>
          conditions.ownerLosesSwitchRage(ctx) &&
          ctx.parent.parent instanceof SwitchPetContext &&
          paidSwitch(ctx.parent.parent) &&
          ctx.getEffectState(retainTurn) === ctx.parent.battle.currentTurn,
        apply: contexts.rage.apply(ops.disableContext()),
      })),
    },
  },
  {
    id: 'pivot',
    name: '游击',
    rarity: 'epic',
    detail: '选择接手者，弱化或挂印成功后立即换人，每战一次',
    accepts: s => s.category !== Category.Climax && s.target === AttackTargetOpinion.opponent,
    available: (m, c) =>
      ally(m, c) &&
      (weakens(m, c) ||
        resources.some(r => !r.self && c.member.gems[r.id]?.includes(m)) ||
        c
          .relations(m)
          .some(r => r.relationType === 'adds' && ['opponent', 'skillTarget', 'hitTarget'].includes(r.target ?? ''))),
    conflicts: ['cover', 'retain', 'relay', 'echo'],
    effects: {
      ...afterChange('pivot', 'tactical', pivot),
      ...gemEffect<At.OnDetermineSelections>('pivot-options', binding => ({
        triggers: [At.OnDetermineSelections],
        priority: -10000,
        when: ctx => ctx.parent.player.activePet === ctx.read(targets.ownerPet.first()) && !!binding.skills(ctx).length,
        apply(ctx) {
          if (!(ctx.parent instanceof DetermineSelectionsContext)) return
          const { player, disabledOptions } = ctx.parent
          ctx.ops.disableSelections(a => {
            if (a.type !== 'action' || a.action !== pivotActionId) return false
            const [skill, pet] = a.option.split('/')
            const move = player.activePet.skills.find(m => m.id === skill)
            return (
              !move ||
              ctx.getEffectState(chanceSpent('pivot', move.baseId)) ||
              disabledOptions.some(
                o => (o.type === 'use-skill' && o.skill === skill) || (o.type === 'switch-pet' && o.pet === pet),
              )
            )
          })
        },
      })),
    },
  },
]
