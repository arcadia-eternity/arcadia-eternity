import {
  ConfigDurationType,
  ConfigModifier,
  ConfigModifierType,
  EffectContext,
  BattleMessageType,
  DamageContext,
  EffectTrigger as At,
  MarkInstanceImpl,
  Pet,
  UseSkillContext,
  effectAuthoring as sdk,
  sha256Hex,
  type ContentIndex,
} from '@arcadia-eternity/battle/engine'
import { effectiveElements } from '@arcadia-eternity/const'
import { gemEffect } from '../gemEffects'
import type { SkillGem } from '../gems'
import type { PartnerGem } from '../partnerGems'
import type { Benefits } from '../../../../packages/expedition/src/rewards/catalog'
import type { Member } from '../../../../packages/expedition/src/run/state'
import { officialEffectSemantics } from '@arcadia-eternity/data-pack-base/metadata'
import { operationsFor } from './semantics'
import { attack } from './skillEffects'
import { gemMarkKey } from './resourceMarks'

const { conditions, gates } = officialEffectSemantics

type Entry = Parameters<typeof operationsFor>[0]
const targeted = (skill: Entry) => operationsFor(skill).filter(op => Object.hasOwn(gates, op.effectId))
const chanceName: Record<string, string> = {
  atk: '物攻',
  spa: '特攻',
  def: '物防',
  spd: '特防',
  spe: '速度',
}
function threshold(
  member: Member,
  skillId: string,
  index: ContentIndex,
  benefits?: Benefits,
  all = false,
  nameOf: (id: string) => string = id => id,
) {
  const skill = index.getSkill(skillId)
  const same = effectiveElements(index.getSpecies(member.species), index.dualElements).includes(skill.element)
  const selected = targeted(skill)
  const glow = member.gems.starlight?.includes(skillId)
  const bonus = (benefits?.starChance ?? 0) + (same ? 15 * (member.partnerGems?.resonance ?? 0) : 0)
  return selected.slice(0, all ? undefined : 1).map(({ effectId, direction }, i) => {
    const [, base, label] = gates[effectId]
    return {
      label: (direction === 'up' ? '提升' : direction === 'down' ? '降低' : '') + (chanceName[label] ?? nameOf(label)),
      chance: Math.min(100, base + bonus + (i === 0 && glow ? 20 : 0)),
    }
  })
}

function chanceDetail(retry: boolean, nameOf: (id: string) => string) {
  return (member: Member, skillId: string, index: ContentIndex, benefits?: Benefits) => {
    const gate = threshold(member, skillId, index, benefits, false, nameOf)[0]
    if (!gate) return
    const rate = (p: number) => (retry || member.gems.retry?.includes(skillId) ? (10000 - (100 - p) ** 2) / 100 : p)
    return (
      gate.label +
      ' · ' +
      (retry ? gate.chance : rate(gate.chance)) +
      '% → ' +
      rate(Math.min(100, gate.chance + (retry ? 0 : 20))) +
      '%'
    )
  }
}

// Bind by skill instance AND SDK parameter address. Even two moves sharing
// the same native action cannot borrow one another's modifiers.
function boost(
  pet: Pet,
  source: MarkInstanceImpl,
  key: string,
  amount: number,
  accept: (id: string, element: Pet['element']) => boolean,
  first = false,
) {
  if (!amount || !pet.owner?.battle) return
  const system = pet.owner.battle.configSystem
  for (const skill of pet.skills) {
    if (!accept(skill.baseId, skill.element)) continue
    for (const { effectId } of targeted(skill.base)) {
      const [address] = gates[effectId]
      if (!system.isRegistered(address)) continue
      const id = sha256Hex(JSON.stringify([pet.id, skill.id, address, key])).slice(0, 21)
      system.addScopedConfigModifier(
        address,
        new ConfigModifier(ConfigDurationType.binding, id, amount, ConfigModifierType.delta, 0, source),
        skill,
      )
      if (first) break
    }
  }
}

export function installStarModifiers(_ctx: unknown, pet: Pet, source: MarkInstanceImpl, amount: number) {
  boost(pet, source, 'stardust', amount, () => true)
}

const chanceEligible: SkillGem['available'] = (skill, { member, index, benefits }) =>
  threshold(member, skill, index, benefits).some(g => g.chance < 100)
const starlight: SkillGem = {
  id: 'starlight',
  name: '星辉',
  rarity: 'common',
  detail: '本招自带的强化、弱化和部分异常效果中，首个适用效果的触发率 +20 个百分点',
  accepts: () => true,
  available: chanceEligible,
  effects: gemEffect<At.OnMarkCreated>('starlight', binding => ({
    triggers: [At.OnMarkCreated],
    apply(ctx) {
      const pet = ctx.read(sdk.targets.ownerPet.first())
      const source = ctx.read(sdk.targets.sourceMark.first())
      if (pet instanceof Pet && source instanceof MarkInstanceImpl)
        boost(pet, source, 'starlight', 20, key => binding.matches(ctx, key), true)
    },
  })),
}
export const resonanceGem: PartnerGem = {
  id: 'resonance',
  name: '共鸣',
  rarity: 'epic',
  describe: n => '本系招式自带的强化、弱化和部分异常效果触发率 +' + 15 * n + ' 个百分点',
  accepts: () => true,
  available: (member, index, benefits) => {
    const elements = effectiveElements(index.getSpecies(member.species), index.dualElements)
    return member.skills.some(
      k =>
        elements.includes(index.getSkill(k).element) &&
        threshold(member, k, index, benefits, true).some(g => g.chance < 100),
    )
  },
  effects: gemEffect<At.OnMarkCreated>('resonance', binding => ({
    triggers: [At.OnMarkCreated],
    apply(ctx) {
      const pet = ctx.read(sdk.targets.ownerPet.first())
      const source = ctx.read(sdk.targets.sourceMark.first())
      if (pet instanceof Pet && source instanceof MarkInstanceImpl)
        boost(pet, source, 'resonance', 15 * binding.stacks(ctx), (_, element) => pet.elements.includes(element))
    },
  })),
}

// Let the native effect test first. BeforeEffect means its predicate passed,
// even if an immunity cancels its action. Never retry that case. The cast
// cursor, rather than a turn flag, distinguishes hits and follow-up casts.
function secondChance(id: string, status?: string) {
  return gemEffect<
    At.BeforeEffect | At.BeforeUseSkillCheck | At.AfterUseSkillCheck | At.BeforeHit | At.OnHit | At.OnDamage
  >(id, binding => {
    const passed = new WeakMap<UseSkillContext, Set<string>>()
    return {
      triggers: status
        ? [At.BeforeEffect, At.BeforeUseSkillCheck, At.AfterUseSkillCheck, At.BeforeHit]
        : [At.BeforeEffect, At.BeforeHit, At.OnHit, At.OnDamage],
      priority: -1,
      when(ctx) {
        const origin = ctx.parent instanceof EffectContext ? ctx.parent.parent : ctx.parent
        const cast = origin instanceof DamageContext ? origin.parent : origin
        if (
          !(cast instanceof UseSkillContext) ||
          (ctx.parent instanceof EffectContext && ctx.parent.source !== cast.skill)
        )
          return false
        if (cast.pet !== ctx.read(sdk.targets.ownerPet.first()) || !binding.matches(ctx, cast.skill.baseId))
          return false
        const row = status ? alternative(cast.skill.base, status) : targeted(cast.skill.base)[0]
        if (!row) return false
        if (ctx.parent instanceof EffectContext) return ctx.parent.effect?.id === row.effectId
        return cast.skill.effects.some(e => e.id === row.effectId && e.triggers.includes(ctx.trigger))
      },
      apply(ctx) {
        const initial = ctx.parent instanceof EffectContext ? ctx.parent : undefined
        const parent = initial?.parent ?? ctx.parent
        const cast = parent instanceof DamageContext ? parent.parent : parent
        if (
          !(cast instanceof UseSkillContext) ||
          !(parent instanceof UseSkillContext || parent instanceof DamageContext)
        )
          return
        const row = status ? alternative(cast.skill.base, status) : targeted(cast.skill.base)[0]
        if (!row) return
        const trigger = initial?.trigger ?? ctx.trigger
        const selected = cast.skill.effects.find(e => e.id === row.effectId && e.triggers.includes(trigger))
        if (!selected || !selected.condition) return
        const key = trigger + '/' + cast.currentHitCount
        const done = passed.get(cast) ?? new Set<string>()
        if (initial) {
          if (initial.source === cast.skill && initial.effect === selected) {
            done.add(key)
            passed.set(cast, done)
          }
          return
        }
        if (done.has(key)) return
        if (!status && cast.skill.getEffects(trigger).length === 1) {
          // The owned action is the only effect of this skill in this phase.
          cast.battle.applyEffects(parent, trigger, cast.skill)
          return
        }
        const source = new EffectContext<At>(parent, trigger, cast.skill, selected)
        if (status) {
          if (!cast.actualTarget?.marks.some(m => m.baseId === status && m.isActive && !m.isSuppressed)) return
        } else if (!selected.condition(source)) return
        // Retain the native source, not the gem mark, for damage evidence,
        // dependent effects and stage changes. This never schedules a new cast.
        source.battle.applyEffects(source, At.BeforeEffect)
        const event = { source: source.source.id, effect: selected.id }
        if (!source.available) {
          source.battle.emitMessage(BattleMessageType.EffectApplyFail, { ...event, reason: 'disabled' }, source)
          return
        }
        source.battle.emitMessage(BattleMessageType.EffectApply, event, source)
        try {
          const actions = Array.isArray(selected.apply) ? selected.apply : [selected.apply]
          for (const action of actions) action.call(selected, source)
          source.success = true
          source.battle.applyEffects(source, At.AfterEffect)
        } catch (error) {
          source.success = false
          source.battle.emitMessage(BattleMessageType.EffectApplyFail, { ...event, reason: 'disabled' }, source)
          throw error
        }
      },
    }
  })
}
const retry: SkillGem = {
  id: 'retry',
  name: '再试',
  rarity: 'rare',
  detail: '本招首个适用的附加效果若概率判定失败，按相同概率再判一次',
  accepts: () => true,
  available: chanceEligible,
  effects: secondChance('retry'),
}
function alternative(skill: Entry, status: string) {
  return operationsFor(skill).find(o => Object.hasOwn(conditions, o.effectId) && conditions[o.effectId] !== status)
}
function substitution(status: string, name: string): SkillGem {
  const id = 'substitute-' + gemMarkKey(status)
  return {
    id,
    family: 'substitute',
    exclusive: 'substitute',
    name: '异构·' + name,
    rarity: 'legendary',
    detail: '目标有' + name + '时也满足原招的异常增威条件',
    accepts: attack,
    available(move, c) {
      return (
        !!alternative(c.skill(move), status) &&
        c.team.some(m =>
          m.skills.some(
            s =>
              (status === 'mark_shaoshang' && m.gems.spark?.includes(s)) ||
              c.relations(s).some(r => r.markId === status && r.relationType === 'adds' && r.target !== 'self'),
          ),
        )
      )
    },
    effects: secondChance(id, status),
  }
}

export function probabilityGems(
  marks: readonly unknown[],
  nameOf: (id: string) => string = id => id,
): readonly SkillGem[] {
  return [
    { ...starlight, detailFor: chanceDetail(false, nameOf) },
    { ...retry, detailFor: chanceDetail(true, nameOf) },
    ...marks.flatMap(raw => {
      if (!raw || typeof raw !== 'object' || !('id' in raw) || typeof raw.id !== 'string') return []
      const mark = raw as { id: string; tags?: readonly string[]; scope?: string }
      if ((mark.scope && mark.scope !== 'pet') || !mark.tags?.some(t => t === 'status' || t === 'exceptional'))
        return []
      return [substitution(mark.id, nameOf(mark.id))]
    }),
  ]
}
