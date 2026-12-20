import {
  Category,
  DurationType,
  Modifier,
  Pet,
  EffectTrigger as At,
  UseSkillContext,
  effectAuthoring as sdk,
  trainingStat,
  type ContentIndex,
} from '@arcadia-eternity/battle/engine'
import { defaultEditorSkillSlots } from '@arcadia-eternity/const'
import { attributeModifierPoints } from '@arcadia-eternity/battle/authoring'
import { gemEffect } from '../gemEffects'
import type { Move } from '../gems'
import type { PartnerGem } from '../partnerGems'
import type { Member } from '../../../../packages/expedition/src/run/state'
import { attack } from './skillEffects'

const { targets, contexts, conditions, ops } = sdk
const ordinarySlots = defaultEditorSkillSlots.normalMax
const empty = (moves: readonly Move[]) =>
  Math.max(0, ordinarySlots - moves.filter(m => m.category !== Category.Climax).length)
const climax = (move: Move) => move.category === Category.Climax
const ultimate = (move: Move) => climax(move) && move.rage === 100
const pairs = [
  ['atk', 'def'],
  ['spa', 'spd'],
] as const
const names = { atk: '物攻', def: '物防', spa: '特攻', spd: '特防' }

function panel(member: Member, index: ContentIndex) {
  const base = index.getSpecies(member.species).baseStats
  const nature = index.getNature(member.nature).multipliers
  function value(k: 'atk' | 'def' | 'spa' | 'spd') {
    return trainingStat(k, base[k], member.level, member.ivs[k], member.evs[k], nature[k])
  }
  return { atk: value('atk'), def: value('def'), spa: value('spa'), spd: value('spd') }
}

const lightweight: PartnerGem = {
  id: 'lightweight',
  mustKeepAttack: true,
  name: '轻装',
  rarity: 'epic',
  accepts: moves => empty(moves) > 0 && moves.some(attack),
  detail: '每空出一个招式槽，速度和攻击威力各 +20%',
  describe: (n, moves) => '空槽 ×' + empty(moves) + ' · 速度和攻击威力 +' + 20 * empty(moves) * n + '%',
  powerPercent: (move, skills) => (attack(move) ? 20 * empty(skills) : 0),
  effects: gemEffect<At.OnMarkCreated>('lightweight', ({ stacks }) => ({
    triggers: [At.OnMarkCreated],
    when: ctx => stacks(ctx) > 0,
    apply(ctx) {
      const n = stacks(ctx)
      const owner = ctx.read(targets.ownerPet.first())
      if (!n || !(owner instanceof Pet)) return
      const skills = owner.skills.map(s => s.base)
      if (!lightweight.accepts(skills)) return
      targets.ownerPet.apply(ops.addAttributeModifier('spe', 'percent', 20 * empty(skills) * n))(ctx)
    },
  })),
}

// The engine samples attack.atk / attack.spa immediately after BeforeHit.
// Bind only for that formula read. The stage, category and opposing defense
// are untouched, and neither crit reactions nor secondary damage see the override.
function dualEffects() {
  const restore = new WeakMap<UseSkillContext, () => void>()
  return {
    ...gemEffect<At.BeforeHit>('dual', ({ stacks }) => ({
      triggers: [At.BeforeHit],
      priority: -10000,
      when: ctx => conditions.ownerUsesSkill(ctx) && stacks(ctx) > 0,
      apply(ctx) {
        const cast = ctx.parent
        if (!stacks(ctx) || !(cast instanceof UseSkillContext) || cast.damageDeferred || !attack(cast.skill.base))
          return
        const physical = cast.category === Category.Physical
        if (!physical && cast.category !== Category.Special) return
        const key = physical ? 'atk' : 'spa'
        const stats = cast.pet.actualStat
        const high = Math.max(stats.atk, stats.spa)
        if (high === stats[key]) return
        const modifier = new Modifier(DurationType.binding, 'expedition/dual/' + cast.pet.id, high, 'override', -10000)
        restore.set(cast, cast.pet.attributeSystem.addModifier(key, modifier))
      },
    })),
    ...gemEffect<At.OnCritPreDamage | At.PreDamage | At.OnHit>('dual-release', () => ({
      triggers: [At.OnCritPreDamage, At.PreDamage, At.OnHit],
      priority: 10000,
      when: ctx => conditions.ownerUsesSkill(ctx) && ctx.parent instanceof UseSkillContext && restore.has(ctx.parent),
      apply(ctx) {
        const cast = ctx.parent
        if (!(cast instanceof UseSkillContext)) return
        restore.get(cast)?.()
        restore.delete(cast)
      },
    })),
  }
}
const dual: PartnerGem = {
  id: 'dual',
  name: '双修',
  rarity: 'epic',
  unique: true,
  accepts: moves => moves.some(attack),
  available(m, index) {
    const stats = panel(m, index)
    const { atk, spa } = m.partnerGems?.reverse ? { atk: stats.def, spa: stats.spd } : stats
    return m.skills
      .map(s => index.getSkill(s))
      .some(move => attack(move) && (move.category === Category.Physical ? atk < spa : spa < atk))
  },
  describe: () => '伤害取双攻较高值，防御按原招类别结算',
  effects: dualEffects(),
}
const reverse: PartnerGem = {
  id: 'reverse',
  name: '逆转',
  rarity: 'epic',
  unique: true,
  accepts: () => true,
  available(m, i) {
    const stats = panel(m, i)
    return pairs.some(([a, b]) => stats[a] !== stats[b])
  },
  describe: () => '开战时交换双攻与对应防御',
  preview(m, i) {
    const stats = panel(m, i)
    return pairs
      .flatMap(([a, b]) => [names[a] + stats[a] + '→' + stats[b], names[b] + stats[b] + '→' + stats[a]])
      .join(' · ')
  },
  effects: gemEffect<At.OnMarkCreated>('reverse', ({ stacks }) => ({
    triggers: [At.OnMarkCreated],
    when: ctx => stacks(ctx) > 0,
    apply(ctx) {
      const owner = ctx.read(targets.ownerPet.first())
      if (!stacks(ctx) || !(owner instanceof Pet)) return
      const base = owner.calculateStats()
      for (const [a, b] of pairs) {
        if (base[a] === base[b]) continue
        // Apply the raw panel difference before any stage multipliers.
        targets.ownerPet.apply(ops.addAttributeModifier(a, 'delta', attributeModifierPoints(base[b] - base[a]), 10000))(
          ctx,
        )
        targets.ownerPet.apply(ops.addAttributeModifier(b, 'delta', attributeModifierPoints(base[a] - base[b]), 10000))(
          ctx,
        )
      }
    },
  })),
}

const selfless: PartnerGem = {
  id: 'selfless',
  mustKeepAttack: true,
  name: '无我',
  rarity: 'legendary',
  unique: true,
  exclusive: 'climax',
  excludesSkills: ['charge', 'all-in'],
  accepts: moves => moves.some(attack) && moves.some(climax),
  describe: () => '禁用必杀 · 普通攻击威力 +35%',
  powerPercent: move => (attack(move) ? 35 : 0),
  effects: {
    ...gemEffect<At.OnDetermineSelections>('selfless-select', ({ stacks }) => ({
      triggers: [At.OnDetermineSelections],
      when: ctx => stacks(ctx) > 0 && ctx.parent.player.activePet === ctx.read(targets.ownerPet.first()),
      apply: targets.selfPlayer.apply(
        ops.disableSelections(
          (option, player) =>
            option.type === 'use-skill' &&
            player.activePet.skills.some(s => s.id === option.skill && s.category === Category.Climax),
        ),
      ),
    })),
    ...gemEffect<At.BeforeUseSkillCheck>('selfless-cast', ({ stacks }) => ({
      triggers: [At.BeforeUseSkillCheck],
      when: ctx => conditions.ownerUsesSkill(ctx) && stacks(ctx) > 0 && ctx.parent.category === Category.Climax,
      apply: contexts.skillUse.apply(ops.disableContext()),
    })),
  },
}

const mastery: PartnerGem = {
  id: 'mastery',
  name: '极意',
  rarity: 'legendary',
  unique: true,
  exclusive: 'climax',
  accepts: moves => moves.some(attack) && moves.some(ultimate),
  describe: () => '100 怒必杀改为 70 怒 · 普通攻击威力 −15%',
  powerPercent: move => (attack(move) ? -15 : 0),
  rageDelta: move => (ultimate(move) ? -30 : 0),
  effects: gemEffect<At.OnMarkCreated>('mastery', ({ stacks }) => ({
    triggers: [At.OnMarkCreated],
    when: ctx => stacks(ctx) > 0,
    apply(ctx) {
      const owner = ctx.read(targets.ownerPet.first())
      if (!stacks(ctx) || !(owner instanceof Pet)) return
      const moves = owner.skills.map(s => s.base)
      if (!mastery.accepts(moves)) return
      for (const s of owner.skills.filter(skill => ultimate(skill.base))) {
        targets.ownerPet.apply(ops.addSkillModifier({ baseId: s.baseId }, 'rage', 'delta', -30))(ctx)
      }
    },
  })),
}

export const partnerRules: readonly PartnerGem[] = [lightweight, dual, reverse, selfless, mastery]
