import { changeRage, heal, HealContext, RageContext } from '@arcadia-eternity/battle/engine'
import type { Move } from '../gems'
import type { PartnerGem } from '../partnerGems'
import { attack } from './gems'

const focused = (moves: readonly Move[]) => {
  const attacks = moves.filter(attack)
  return attacks.length >= 2 && new Set(attacks.map(s => s.category)).size === 1
}
const elements = (moves: readonly Move[]) => new Set(moves.filter(attack).map(s => s.element)).size
const diverse = (moves: readonly Move[]) => elements(moves) >= 2
const multi = (s: Move) => attack(s) && (Array.isArray(s.multihit) ? s.multihit[1] : (s.multihit ?? 1)) >= 2

export const standardPartnerGems: readonly PartnerGem[] = [
  {
    id: 'flow',
    name: '气流',
    rarity: 'rare',
    accepts: () => true,
    describe: n => '在场时回合末回复 ' + n * 10 + ' 怒',
    turnEnd(ctx, pet, n) {
      if (pet.owner) changeRage(new RageContext(ctx, pet.owner, 'effect', 'add', n * 10))
    },
  },
  {
    id: 'renewal',
    name: '再生',
    rarity: 'rare',
    accepts: () => true,
    describe: n => '在场时回合末回复 ' + n * 5 + '% 最大体力',
    turnEnd(ctx, pet, n) {
      if (pet.currentHp < pet.stat.maxHp) heal(new HealContext(ctx, ctx.source, pet, (pet.stat.maxHp * n) / 20))
    },
  },
  {
    id: 'drain',
    name: '吸取',
    rarity: 'epic',
    accepts: moves => moves.some(attack),
    describe: n => '攻击后回复实际伤害的 ' + n * 10 + '%',
    afterCast(ctx, n) {
      const cast = ctx.parent
      const pet = cast.pet
      if (
        !cast.actualTarget ||
        cast.actualTarget.owner === pet.owner ||
        !attack(cast.skill.base) ||
        pet.currentHp >= pet.stat.maxHp ||
        !cast.damageSummary
      )
        return
      const amount = (cast.damageSummary.totalHpLoss * n) / 10
      if (amount > 0) heal(new HealContext(ctx, ctx.source, pet, amount))
    },
  },
  {
    id: 'barrage',
    name: '连击',
    rarity: 'legendary',
    accepts: moves => moves.some(multi),
    describe: n => '多段攻击确定至少两段时追加 ' + n + ' 段',
    beforeMultiHit({ parent }, n) {
      if (multi(parent.skill.base) && parent.multihitResult >= 2) parent.multihitResult += n
    },
  },
  {
    id: 'focus',
    name: '专注',
    rarity: 'rare',
    accepts: focused,
    describe: n => '至少两招攻击且同为物攻或特攻时威力 +' + n * 30 + '%',
    powerPercent: move => (attack(move) ? 30 : 0),
  },
  {
    id: 'variety',
    name: '博学',
    rarity: 'rare',
    accepts: diverse,
    describe: (n, skills) => elements(skills) + ' 种攻击属性，威力 +' + elements(skills) * 10 * n + '%',
    powerPercent: (move, skills) => (attack(move) ? elements(skills) * 10 : 0),
  },
]
