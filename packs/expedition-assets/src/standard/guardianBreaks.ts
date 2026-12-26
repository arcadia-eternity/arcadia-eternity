import {
  DamageContext,
  dealDamage,
  AddMarkContext,
  CreateStatStageMark,
  EffectTrigger,
  HealContext,
  MarkInstanceImpl,
  Pet,
  RageContext,
  SkillPhase,
  UseSkillContext,
  addMark,
  changeRage,
  consumeMarkStacks,
  defineNativeEffect,
  heal,
  type TrustedEffectFactory,
} from '@arcadia-eternity/battle/engine'
import {
  Category,
  DamageType,
  BattleMessageType,
  StatTypeWithoutHp,
  individualValueSpread,
  trainingStat,
  type effectId,
} from '@arcadia-eternity/const'

export const guardianBreak = 'expedition/guardian-break'
export const breakEffectId = 'expedition/guardian-reaction' as effectId
const north = 'northern-spirit-beasts-community:pet_'
const south = 'southern-soul-beasts-community:pet_'
type Stat = keyof typeof StatTypeWithoutHp
type Kind = 'grass' | 'water' | 'fire' | 'sand' | 'ground' | 'ice' | 'fly' | 'wind' | 'bug' | 'psychic' | 'shadow'
// First two stats receive 252 each, the third receives the remaining six.
function trial(
  kind: Kind,
  divisions: 1 | 2 | 3 | 4,
  nature: string,
  main: Stat | 'hp',
  second: Stat,
  remainder: Stat | 'hp',
  hp: number,
  laterHp = hp,
) {
  const evs = individualValueSpread(0)
  evs[main] = evs[second] = 252
  evs[remainder] = 6
  return {
    kind,
    divisions,
    training(baseHp: number, level: number, chapter: number) {
      const raw = trainingStat('hp', baseHp, level, 31, evs.hp, 1)
      return {
        nature,
        evs: { ...evs },
        ivs: individualValueSpread(31),
        maxHp: Math.floor(raw * (chapter >= 4 ? laterHp : hp)),
      }
    },
  }
}
export const reactions: Record<string, ReturnType<typeof trial>> = {
  [north + 'mulingshou']: trial('grass', 2, 'Impish', 'def', 'spd', 'hp', 1.5),
  [north + 'mailingshou']: trial('water', 1, 'Modest', 'hp', 'spa', 'spe', 1),
  [north + 'huanlingshou']: trial('fire', 3, 'Jolly', 'atk', 'spe', 'hp', 1.25, 1.5),
  [north + 'zhaolingshou']: trial('sand', 4, 'Adamant', 'atk', 'spe', 'hp', 1.25),
  [north + 'yuelingshou']: trial('ground', 3, 'Impish', 'atk', 'def', 'spd', 2, 2.5),
  [north + 'qinlingshou']: trial('ice', 4, 'Adamant', 'atk', 'spe', 'hp', 1.5, 1.75),
  [north + 'yilingshou']: trial('fly', 4, 'Timid', 'spa', 'spe', 'hp', 2.5),
  [south + 'tonghunshou']: trial('wind', 4, 'Modest', 'spa', 'spe', 'hp', 1.75),
  [south + 'shihunshou']: trial('bug', 4, 'Calm', 'def', 'spd', 'hp', 1.5),
  'expedition-phantom:pet_yinglingdehuanshi': trial('shadow', 4, 'Modest', 'spa', 'spe', 'hp', 1.5),
  [south + 'yuanhunshou']: trial('psychic', 4, 'Timid', 'spa', 'spe', 'hp', 2),
}

// Keep the original spent, shield and casting bits. No deferred skills.
// Six high bits remember which challengers have had an action, by team slot.
const spentMask = 3 << 4,
  shield = 1 << 10,
  burst = 1 << 11,
  casting = 1 << 12
const actionOffset = 13
export const guardianBreakCapacity = 1 << (actionOffset + 6)
const slotBit = (pet: Pet) => 1 << (actionOffset + pet.owner!.team.indexOf(pet))
export function needsFirstMove(self: Pet, target: Pet) {
  if (reactions[self.species.id]?.kind !== 'psychic') return false
  const mark = self.marks.find(m => m.baseId === guardianBreak)
  if (!mark) return false
  const bits = mark.stack - 1
  // The opening lead is eligible for control from the first decision.
  if (!(bits >> actionOffset)) {
    mark.stack += slotBit(target)
    return false
  }
  return !(bits & slotBit(target))
}

function active(pet: Pet, key: string) {
  return pet.marks.find(m => m.isActive && !m.isSuppressed && m.baseId.endsWith(':mark_' + key))
}

// Separate counters from spent/reaction flags in older saved encounters.
const counterBase = (1 << 16) + 1
const heatOf = (stack: number) => (stack < counterBase ? 50 : stack - counterBase)
export const tideTurn = (t: number) => t === 5 || t === 10 || (t >= 15 && t % 3 === 0)
export const freezeTurn = (t: number) => t >= 6 && (t - 6) % 5 === 0
export const frostTurn = (t: number) => t === 6 || t === 11 || t === 14
export const recentlyFrozen = (stack: number, t: number) => stack > counterBase && stack - counterBase >= t - 1
const rank = (t: number, period: number, max: number) => Math.min(max, Math.ceil(t / period))
const sandDamage = (t: number) => [0, 30, 60, 100][rank(t, 10, 3)]
const quake = (t: number) => 5 * rank(t, 3, 4)
const wind = (t: number) => 20 * rank(t, 3, 10)
const next = (t: number, step: number) => Math.ceil(t / step) * step
export function fieldNotice(kind: Kind, t: number, state: number, maxHp: number) {
  switch (kind) {
    case 'grass':
      return '复苏 · 低于半血回合末回复 ' + Math.floor(maxHp / 12)
    case 'water':
      return (
        '第 ' +
        (t <= 5 ? 5 : t <= 10 ? 10 : Math.max(15, next(t, 3))) +
        ' 回合涨水' +
        ((state - 1) & burst ? '' : ' · 破盾反击血脉喷张')
      )
    case 'fire':
      return heatOf(state) >= 100 ? '炎爆就绪 · 下次攻击四倍暴击' : '炎爆 ' + heatOf(state) + '/100'
    case 'sand':
      return '黄沙暴 · 回合末 ' + sandDamage(t) + ' 点' + (t <= 20 ? ' · 第 ' + (next(t, 10) + 1) + ' 回合增强' : '')
    case 'ground':
      return '强震 ' + quake(t) / 5 + ' 级 · 技能减伤 ' + quake(t) + '%'
    case 'wind':
      return '台风 ' + wind(t) / 20 + ' 级 · 技能增伤 ' + wind(t) + '%'
    case 'ice':
      return '第 ' + (Math.max(5, next(t - 1, 5)) + 1) + ' 回合冰封' + (recentlyFrozen(state, t) ? ' · 防连冻' : '')
    case 'fly':
      return t < 6
        ? '第 6 回合腾飞'
        : t < 12
          ? '腾飞 · 第 12 回合减伤'
          : t < 18
            ? '减伤 30% · 第 18 回合冻伤'
            : t < 24
              ? '冻伤 · 第 24 回合烧伤'
              : t < 30
                ? '烧伤 · 第 30 回合冻伤与烧伤'
                : '冻伤与烧伤'
    case 'bug':
      return '虫巢 · 第 ' + next(t, 3) + ' 回合全队寄生 +2'
    case 'shadow':
      return '如影随形 · 每消耗 1 枚影钩，解除 1 层追踪'
    case 'psychic':
      return ((state - 1) & spentMask) >= 32 ? '复合力场' : '复合力场 · 半血扭曲'
  }
}

export function breakEffect(marks: Parameters<TrustedEffectFactory>[0]) {
  return defineNativeEffect({
    id: breakEffectId,
    triggers: [
      EffectTrigger.OnBattleStart,
      EffectTrigger.TurnStart,
      EffectTrigger.TurnEnd,
      EffectTrigger.OnSwitchOut,
      EffectTrigger.BeforeUseSkillCheck,
      EffectTrigger.AfterUseSkillCheck,
      EffectTrigger.OnHit,
      EffectTrigger.OnConsumeStack,
      EffectTrigger.OnBeforeCalculateDamage,
      EffectTrigger.SkillUseEnd,
    ],
    priority: -1100,
    apply(ctx) {
      const mark = ctx.source
      if (!(mark instanceof MarkInstanceImpl) || !(mark.owner instanceof Pet)) return
      const pet = mark.owner,
        owner = pet.owner
      if (!owner || !pet.life || !pet.isActive() || pet.currentHp <= 0) return
      const { kind } = reactions[pet.species.id]
      const t = ctx.battle.currentTurn,
        opponent = ctx.battle.getOpponent(owner),
        target = opponent.activePet
      const prefix = pet.species.id.split(':')[0] + ':'
      if (ctx.trigger === EffectTrigger.OnConsumeStack) {
        const { mark: paid, actualAmount } = ctx.parent
        if (kind !== 'shadow' || paid.owner !== pet || paid.baseId !== prefix + 'mark_yinggou') return
        const pursuit = target.marks.find(m => m.isActive && m.baseId === prefix + 'mark_anyingzhuizong')
        if (pursuit) consumeMarkStacks(ctx, pursuit, actualAmount)
        return
      }
      const attach = (recipient: Pet, id: string, amount = 1) => {
        const base = marks.get(id)
        if (!base) throw Error('Missing guardian mark ' + id)
        addMark(new AddMarkContext(ctx, recipient, base, amount))
      }
      if (
        ctx.trigger === EffectTrigger.OnBattleStart ||
        (kind === 'psychic' && ctx.trigger === EffectTrigger.TurnStart)
      ) {
        if (kind === 'fire') mark.stack = counterBase + 50
        if (kind === 'psychic') {
          const existing = pet.marks.find(m => m.isActive && m.baseId === prefix + 'mark_fuhelichang')
          if (existing) {
            existing.config.persistent = true
            existing.duration = -1
            return
          }
          attach(pet, prefix + 'mark_fuhelichang')
          const field = active(pet, 'fuhelichang')!
          field.config.persistent = true
          field.duration = -1
          field.stack = Math.floor(ctx.battle.random() * 5)
        }
        return
      }
      if (kind === 'fire') {
        const heat = heatOf(mark.stack)
        if (ctx.trigger === EffectTrigger.SkillUseEnd && ctx.parent.pet === pet && heat === 101)
          mark.stack = counterBase
        if (heat >= 100) {
          if (
            heat === 100 &&
            ctx.trigger === EffectTrigger.AfterUseSkillCheck &&
            ctx.parent.pet === pet &&
            ctx.parent.category !== Category.Status
          ) {
            ctx.parent.setSureCrit()
            ctx.parent.critMultiplier *= 2
            mark.stack = counterBase + 101
          }
          return
        }
        if (
          ctx.trigger === EffectTrigger.OnSwitchOut &&
          ctx.parent.origin === opponent &&
          ctx.parent.switchOutPet?.isAlive
        )
          mark.stack = counterBase + Math.min(100, heat + 20)
        if (
          ctx.trigger === EffectTrigger.AfterUseSkillCheck &&
          ctx.parent.pet === target &&
          ctx.parent.category === Category.Status
        )
          mark.stack = counterBase + Math.min(100, heat + 10)
        if (
          ctx.trigger === EffectTrigger.OnHit &&
          ctx.parent.pet === target &&
          ctx.parent.actualTarget === pet &&
          ctx.parent.category !== Category.Status &&
          ctx.parent.landedHitCount === 1
        )
          mark.stack = counterBase + Math.max(0, heat - 10)
        return
      }
      if (ctx.trigger === EffectTrigger.TurnEnd) {
        if (kind === 'grass' && pet.currentHp * 2 < pet.stat.maxHp)
          heal(new HealContext(ctx, mark, pet, Math.floor(pet.stat.maxHp / 12)))
        if (kind === 'bug' && t % 3 === 0)
          for (const q of opponent.team) if (q.isAlive && q.currentHp > 0) attach(q, prefix + 'mark_shifuchong', 2)
        if (kind === 'psychic') {
          // Native compound field has already rolled 1..4. Reserve one fifth for zero.
          const field = active(pet, 'fuhelichang')
          if (field && ctx.battle.random() < 0.2) field.stack = 0
        }
        if (!target.isAlive) return
        if (kind === 'sand')
          dealDamage(
            DamageContext.fromEffect(ctx, target, sandDamage(t), { damageType: DamageType.Effect, policy: {} }),
          )
        if (
          kind === 'water' &&
          tideTurn(t) &&
          target.element !== 'Water' &&
          !target.marks.some(m => m.isActive && !m.isSuppressed && m.baseId === 'mark_nishui')
        )
          attach(target, 'mark_nishui')
        if (kind === 'ice') {
          if (frostTurn(t)) attach(target, 'mark_dongshang')
          if (
            freezeTurn(t) &&
            !recentlyFrozen(mark.stack, t) &&
            !target.marks.some(m => m.isActive && !m.isSuppressed && m.baseId === 'mark_bingdong')
          )
            attach(target, 'mark_bingdong')
        }
        if (kind === 'fly') {
          if (t >= 18 && (t < 24 || t >= 30)) attach(target, 'mark_dongshang')
          if (t >= 24) attach(target, 'mark_shaoshang')
        }
        return
      }
      if (ctx.trigger === EffectTrigger.TurnStart) {
        if (kind === 'fly' && t === 6 && !active(pet, 'tengfei')) attach(pet, prefix + 'mark_tengfei')
        return
      }
      if (ctx.trigger === EffectTrigger.OnBeforeCalculateDamage) {
        const d = ctx.parent
        if (d.origin.trigger !== 'skill') return
        if (kind === 'wind' && d.origin.petId === pet.id) d.addModified(wind(t), 0, 'typhoon')
        if (d.target === pet && d.origin.petId !== pet.id) {
          if (kind === 'ground') d.addModified(-quake(t), 0, 'quake')
          if (kind === 'fly' && t >= 12) d.addModified(-30, 0, 'altitude')
        }
        return
      }
      if (
        ctx.trigger === EffectTrigger.BeforeUseSkillCheck &&
        kind === 'ice' &&
        ctx.parent.pet === target &&
        !ctx.parent.available &&
        target.marks.some(m => m.isActive && !m.isSuppressed && m.baseId === 'mark_bingdong')
      )
        mark.stack = counterBase + t
      let bits = mark.stack - 1
      if (bits & casting) return
      if (ctx.trigger === EffectTrigger.AfterUseSkillCheck && kind === 'psychic' && ctx.parent.pet === target)
        mark.stack = 1 + (bits | slotBit(target))
      if (
        ctx.trigger === EffectTrigger.OnHit &&
        kind === 'water' &&
        ctx.parent.pet === pet &&
        ctx.parent.skill.baseId.endsWith(':skill_xueyi')
      ) {
        const blood = active(pet, 'xueyi')
        if (blood) {
          blood.stack = Math.floor(pet.currentHp * 2.5)
          ctx.battle.emitMessage(BattleMessageType.MarkUpdate, { target: pet.id, mark: blood.toMessage() })
        }
      }
      if (ctx.trigger !== EffectTrigger.SkillUseEnd) return
      const action = ctx.parent
      if (kind === 'water') {
        const now = !!active(pet, 'xueyi')?.stack
        const pop = !!(bits & shield) && !now && !(bits & burst)
        bits = now ? bits | shield : bits & ~shield
        if (pop) bits |= burst
        mark.stack = 1 + bits
        if (!pop || !target.isAlive || action.pet !== target) return
        const skill = ctx.battle.skillForCast(pet, prefix + 'skill_xuemaipenzhang')
        const cast = new UseSkillContext(action.parent, owner, pet, skill.target, skill, { skill, freeRage: true })
        cast.triggeredBy = action
        cast.updateActualTarget()
        const pending = action.parent.contextQueue.find(q => q instanceof UseSkillContext && q.pet === pet)
        if (pending instanceof UseSkillContext) pending.replacedByReaction = true
        mark.stack = 1 + (bits | casting)
        try {
          ctx.battle.phaseManager.run(new SkillPhase(cast))
        } finally {
          mark.stack = 1 + bits
        }
        return
      }
      if (kind !== 'bug' && kind !== 'psychic') return
      const n = pet.life.broken.length,
        spent = (bits & spentMask) >> 4
      if (n <= spent) return
      mark.stack = 1 + ((bits & ~spentMask) | (n << 4))
      const stage = (stat: Stat) =>
        addMark(new AddMarkContext(ctx, pet, CreateStatStageMark(StatTypeWithoutHp[stat], 1), 1))
      if (kind === 'bug') {
        heal(new HealContext(ctx, mark, pet, 85))
        stage('def')
        stage('spd')
        attach(pet, prefix + 'mark_chongqunbilei')
      } else {
        if (n < 3) stage('spa')
        if (n >= 2 && spent < 2) attach(pet, prefix + 'mark_niuqulichang')
      }
      if (kind === 'bug' || n === 2) changeRage(new RageContext(ctx, owner, 'effect', 'add', 30))
    },
  })
}
