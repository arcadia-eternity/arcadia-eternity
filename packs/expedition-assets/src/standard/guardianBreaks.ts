import {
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
  defineNativeEffect,
  heal,
  type TrustedEffectFactory,
} from '@arcadia-eternity/battle/engine'
import {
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
type Kind = 'grass' | 'water' | 'fire' | 'sand' | 'ground' | 'ice' | 'fly' | 'wind' | 'bug' | 'psychic'
// First two stats receive 252 each, the third receives the remaining six.
function trial(
  kind: Kind,
  divisions: 2 | 3 | 4,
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
  [north + 'mailingshou']: trial('water', 3, 'Modest', 'hp', 'spa', 'spe', 1),
  [north + 'huanlingshou']: trial('fire', 3, 'Jolly', 'atk', 'spe', 'hp', 1.25, 1.5),
  [north + 'zhaolingshou']: trial('sand', 4, 'Adamant', 'atk', 'spe', 'hp', 1.25),
  [north + 'yuelingshou']: trial('ground', 3, 'Impish', 'atk', 'def', 'spd', 2, 2.5),
  [north + 'qinlingshou']: trial('ice', 4, 'Modest', 'spa', 'spe', 'hp', 1.5, 1.75),
  [north + 'yilingshou']: trial('fly', 4, 'Timid', 'spa', 'spe', 'hp', 2.5),
  [south + 'tonghunshou']: trial('wind', 4, 'Modest', 'spa', 'spe', 'hp', 1.75),
  [south + 'shihunshou']: trial('bug', 4, 'Calm', 'def', 'spd', 'hp', 1.5),
  [south + 'yuanhunshou']: trial('psychic', 4, 'Timid', 'spa', 'spe', 'hp', 2),
}

// Keep the original spent, shield and casting bits. No deferred skills.
// Six high bits remember which challengers have had an action, by team slot.
const spentMask = 3 << 4,
  used = 1 << 6,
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

export function breakEffect(marks: Parameters<TrustedEffectFactory>[0]) {
  return defineNativeEffect({
    id: breakEffectId,
    triggers: [
      EffectTrigger.TurnStart,
      EffectTrigger.AfterUseSkillCheck,
      EffectTrigger.OnHit,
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
      let bits = mark.stack - 1
      if (bits & casting) return
      if (ctx.trigger === EffectTrigger.TurnStart) {
        mark.stack = 1 + (bits & ~used)
        return
      }
      const target = ctx.battle.getOpponent(owner).activePet
      if (ctx.trigger === EffectTrigger.AfterUseSkillCheck) {
        if (kind === 'psychic' && ctx.parent.pet === target) mark.stack = 1 + (bits | slotBit(target))
        return
      }
      if (ctx.trigger === EffectTrigger.OnHit) {
        // The native skill has already paid any refresh cost and set the shield.
        if (kind === 'water' && ctx.parent.pet === pet && ctx.parent.skill.baseId.endsWith(':skill_xueyi')) {
          const blood = active(pet, 'xueyi')
          if (blood) {
            blood.stack = Math.floor(pet.currentHp * 2.5)
            ctx.battle.emitMessage(BattleMessageType.MarkUpdate, { target: pet.id, mark: blood.toMessage() })
          }
        }
        return
      }
      const action = ctx.parent
      const now = kind === 'water' && !!active(pet, 'xueyi')?.stack
      const pop = !!(bits & shield) && !now && !(bits & burst)
      bits = now ? bits | shield : bits & ~shield
      if (pop) bits |= burst
      const n = pet.life.broken.length
      const spent = (bits & spentMask) >> 4
      mark.stack = 1 + bits
      if (n <= spent && !pop) return
      // A multi-segment hit resolves the deepest reaction once. Self costs
      // still grant preparation, but only a player's skill permits a counter.
      bits = (bits & ~spentMask) | (n << 4)
      mark.stack = 1 + bits
      const prefix = pet.species.id.split(':')[0] + ':'
      const alive = target.isAlive && target.currentHp > 0
      const stage = (stat: Stat) =>
        addMark(new AddMarkContext(ctx, pet, CreateStatStageMark(StatTypeWithoutHp[stat], 1), 1))
      const rage = (amount: number) => changeRage(new RageContext(ctx, owner, 'effect', 'add', amount))
      function attach(recipient: Pet, id: string, count = 1) {
        const base = marks.get(id)
        if (!base) throw Error('Missing guardian reaction mark ' + id)
        addMark(new AddMarkContext(ctx, recipient, base, count))
      }
      let name: string
      switch (kind) {
        case 'grass':
          stage('def')
          if (alive) {
            attach(target, prefix + 'mark_wuli')
            attach(target, prefix + 'mark_hongliu')
          }
          name = 'shenmu'
          break
        case 'water':
          if (n === 1 && !pop) stage('spa')
          name = 'xuemaipenzhang'
          break
        case 'fire':
          rage(50)
          name = n === 1 ? 'fenhuotianqu' : 'shenhuan'
          break
        case 'sand':
          stage('atk')
          stage('spa')
          name = n === 1 ? 'shapubaimuzang' : 'shenzhao'
          break
        case 'ground':
          if (n === 1) stage('atk')
          rage(25)
          name = n === 1 ? 'nuyi' : active(target, 'nuyi') ? 'dizhen' : 'shenyue'
          break
        case 'ice':
          if (alive) attach(target, 'mark_dongshang')
          stage('spa')
          name = n === 3 ? 'shenqin' : 'hanbingzhui'
          break
        case 'fly':
          if (n === 1) stage('spa')
          rage(15)
          attach(pet, prefix + 'mark_shengkong')
          name = n === 3 ? 'shenyi' : 'qicaishenghongbo'
          break
        case 'wind':
          if (n === 1) stage('spa')
          if (alive) attach(target, prefix + 'mark_niliufeng')
          name = n === 3 ? 'tongshen' : 'shunshiqiangxi'
          break
        case 'bug':
          heal(new HealContext(ctx, mark, pet, 85))
          stage('def')
          stage('spd')
          attach(pet, prefix + 'mark_chongqunbilei')
          if (alive) attach(target, prefix + 'mark_shifuchong', 14)
          rage(30)
          name = (active(target, 'shifuchong')?.stack ?? 0) >= 7 ? 'chonghuanshajie' : 'shichongfenlie'
          break
        case 'psychic':
          if (n < 3) {
            stage('spa')
            attach(pet, prefix + 'mark_fuhelichang')
          }
          if (n === 2) {
            rage(30)
            return
          }
          name = n === 1 ? 'qusuhundun' : 'yuanshen'
          break
        default:
          throw Error('Unknown guardian reaction ' + kind)
      }
      if (!alive || action.pet !== target || bits & used) return
      const skill = ctx.battle.skillForCast(pet, prefix + 'skill_' + name)
      const cast = new UseSkillContext(action.parent, owner, pet, skill.target, skill, { skill, freeRage: true })
      cast.triggeredBy = action
      cast.updateActualTarget()
      bits |= used
      mark.stack = 1 + (bits | casting)
      try {
        ctx.battle.phaseManager.run(new SkillPhase(cast))
      } finally {
        mark.stack = 1 + bits
      }
    },
  })
}
