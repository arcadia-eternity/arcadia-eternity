import { BattleMessageType, Category, ELEMENT_CHART, Element, elementMultiplier } from '@arcadia-eternity/const'
import { battlePolicies, type BattlePolicy, type DecisionContext } from '@arcadia-eternity/battle/engine'
import { awakening, finalePlan } from '../../packs/expedition-assets/src/standard/finale'
import { guardian, guardianBoss } from '../../packs/expedition-assets/src/standard/guardians'
import { scoreMove } from '../../packs/expedition-assets/src/standard/scoring'

type Pet = DecisionContext['self']['active']
type Move = NonNullable<Pet['skills']>[number]
const hp = (p: Pet) => p.currentHp / p.maxHp
const stacks = (p: Pet, id: string) =>
  p.marks.find(m => m.isActive && (m.baseId === id || m.baseId.endsWith(':' + id)))?.stack ?? 0
const stage = (p: Pet, id: string) => stacks(p, 'stat_stage_' + id + '_up') - stacks(p, 'stat_stage_' + id + '_down')
const matchup = (s: Move, p: Pet) => elementMultiplier(ELEMENT_CHART, s.element, p.element)
const idOf = (s: Move) =>
  s.baseId
    .split(':')
    .at(-1)!
    .replace(/^skill_/, '')
const physical = (p: Pet, s: Move) =>
  s.category === Category.Physical || (s.category === Category.Climax && (p.stats?.atk ?? 0) > (p.stats?.spa ?? 0))

// Only read the public decision view. Full rage signals availability, not
// commitment. Do not run the opposing policy or inspect pending selections.
export function warning(ctx: DecisionContext) {
  const f = ctx.opponent.active
  const king = f.speciesID.endsWith('pet_yuese')
  const transform = f.speciesID === 'pet_sadan' && finalePlan(awakening, stacks(f, awakening)).stage === 2
  const charged = ctx.opponent.rage >= 100
  const sand = king && stacks(f, 'mark_shapo') > 0
  const burst = transform || charged || sand
  const element = transform
    ? Element.Normal
    : king
      ? Element.ElfKing
      : charged && f.speciesID.includes('sadan')
        ? Element.Mystery
        : f.element
  return { king, transform, charged, sand, burst, element }
}

// Estimate opportunities, not battle outcomes. Recompute from public history so
// replaying a branch cannot inherit another branch's estimate.
function actionWindow(ctx: DecisionContext, signals: boolean) {
  const p = ctx.self.active,
    f = ctx.opponent.active
  const plan = signals ? guardianBoss(f.speciesID)?.plannedSkill(stacks(f, guardian))?.split('_').at(-1) : undefined
  const fixed =
    !!plan &&
    [
      'shenmu',
      'shenmai',
      'shenhuan',
      'shenzhao',
      'shenyue',
      'shenqin',
      'shenyi',
      'tongshen',
      'shishen',
      'yuanshen',
    ].includes(plan)
  const cleanse =
    !!plan &&
    ['chunjingzhiye', 'shiyanlian', 'qinlingzhixi', 'shabaotunshi', 'lingyuejinghua', 'caihongxili'].includes(plan)
  const loss = (turn: number) =>
    turn < 1
      ? 0
      : (ctx.readHistory?.({ turn, type: BattleMessageType.Damage }).messages ?? []).reduce(
          (sum, m) =>
            sum +
            (m.type === BattleMessageType.Damage && m.data.target === p.id ? (m.data.hpLoss ?? m.data.damage) : 0),
          0,
        )
  const recent = loss(ctx.turn - 1),
    prior = loss(ctx.turn - 2)
  const observed = stacks(f, 'mark_xueyi') && recent && prior ? (recent + prior) / 2 : Math.max(recent, prior)
  const factor = elementMultiplier(ELEMENT_CHART, f.element, p.element)
  const typical = Math.max(1, observed || f.level * 1.65 * Math.max(0.5, factor))
  const incoming = Math.max(fixed ? 200 : 0, typical * (signals && ctx.opponent.rage >= 100 ? 1.5 : 1))
  const fast = (p.stats?.spe ?? 0) > (f.stats?.spe ?? f.level * 3.65)
  const turns = (health: number) => Math.max(0, Math.ceil((health - incoming) / typical) - (fast ? 0 : 1))
  const remaining = turns(p.currentHp)
  const heal = Math.min(p.maxHp - p.currentHp, Math.floor(p.maxHp / 4))
  const blocked = ['mark_anyingjisheng', 'mark_xuemaidongjie', 'mark_shadu'].some(k => stacks(p, k))
  const shield = stacks(f, 'mark_xueyi')
  const allies = ctx.self.team.filter(q => q.currentHp > 0).length
  const previous =
    ctx.turn > 1 ? ctx.readHistory?.({ turn: ctx.turn - 1, type: BattleMessageType.SkillUse }).messages : undefined
  const healed = previous?.some(
    m => m.type === BattleMessageType.SkillUse && m.data.user === p.id && m.data.baseSkill.endsWith('skill_zhiyu'),
  )
  const recovery = blocked || !stacks(p, 'mark_huifu') ? 0 : Math.floor(p.maxHp / 8)
  const emblem = stacks(p, 'mark_emblem_zhiyu') > 0
  const quarter = Math.floor(p.maxHp / 4)
  const expectedHeal = heal + (emblem ? 0.2 * Math.min(quarter, p.maxHp - p.currentHp - heal) : 0)
  const net = Math.max(1, typical - recovery)
  const sustainable = factor < 1 && p.skills?.some(s => idOf(s) === 'zhiyu') && !blocked
  return {
    remaining,
    fixed,
    incoming,
    support(id: string, damage: number) {
      const targetTurns = Math.ceil((f.currentHp + shield) / Math.max(1, damage))
      if (id === 'zhiyu') {
        // Never rely on a lucky doubled heal to survive the current hit.
        if (
          shield &&
          sustainable &&
          !fixed &&
          !recovery &&
          targetTurns >= 3 &&
          p.currentHp > Math.min(incoming, net) &&
          hp(p) < 0.68 &&
          (!healed || hp(p) < 0.42) &&
          expectedHeal >= net * 0.8
        )
          return damage + 30
        if (blocked || healed || targetTurns <= 1 || p.currentHp + (fast ? heal : 0) <= incoming) return 0
        const after = p.currentHp - incoming + recovery

        const urgent = after <= net * (fast ? 1 : 2)
        const gain = Math.ceil((after + expectedHeal) / net) - Math.max(0, Math.ceil(after / net))
        return urgent && (gain > 1 || (sustainable && expectedHeal > net && hp(p) < 0.35)) ? damage + 15 : 0
      }
      if (fixed) return 0
      if (id === 'xueruo' || id === 'xuruo') {
        const defense = id === 'xuruo'
        const level = Math.max(stage(f, defense ? 'def' : 'atk'), stage(f, defense ? 'spd' : 'spa'))
        if (cleanse || targetTurns < 3 || (!fast && !remaining) || level <= -2) return 0
        const useful = Math.min(targetTurns, remaining + allies - 1)
        if (!defense && sustainable && shield && remaining >= 1 && hp(p) > 0.45 && level >= -1) return damage + 25
        if (!defense && level < 0) return 0
        // Low-output teammates can spend their last action setting up a successor.
        return useful >= 3 && (defense || level > 0 || damage < 180) ? (defense ? 245 : 220) : 0
      }
      const physicalBoost = id === 'qili' || id === 'fengli'
      const next = Math.max(
        0,
        ...(p.skills ?? [])
          .filter(s => s.power > 0 && physical(p, s) === physicalBoost && s.rage <= ctx.self.rage + 15)
          .map(s => s.power * matchup(s, f)),
      )
      const horizon = Math.min(remaining, targetTurns - 1)
      return horizon >= 2 && next > 0 && (horizon >= 3 || next >= 150) ? damage + 10 : 0
    },
  }
}

export interface Tactics {
  actionValue?: boolean
  combos?: boolean
  switches?: boolean
  signals?: boolean
}
export function tacticalPolicy({
  combos = true,
  switches = true,
  signals = true,
  actionValue = false,
}: Tactics = {}): BattlePolicy & { readonly requiresHistory: boolean } {
  return {
    requiresHistory: actionValue,
    decide(ctx) {
      const p = ctx.self.active,
        f = ctx.opponent.active
      const cue = warning(ctx)
      const burst = signals && cue.burst
      const nova = burst && cue.king && cue.charged
      const incoming = (pet: Pet) => elementMultiplier(ELEMENT_CHART, signals ? cue.element : f.element, pet.element)
      const weak = stacks(f, 'mark_ruodianjihao')
      const danger = (pet: Pet) => incoming(pet) * (burst && cue.king ? (cue.sand ? 2 : 1.5) : 1)
      // Conservative speed estimate for the two endgame opponents.
      const pace = (pet: Pet) => (pet.stats?.spe ?? 0) / (f.level * 3.65)
      function offense(user: Pet, s: Move, effectiveness: number) {
        const id = idOf(s)
        const extra = combos
          ? (id === 'feiliupubu' ? 50 * weak : 0) + (id !== 'yanggong' && stacks(user, 'mark_yanggong') ? 50 : 0)
          : 0
        const { lethal, score, attack } = scoreMove(user, f, s, effectiveness, {
          power: extra,
          flat: id === 'xukongzhadan' ? 40 : 0,
        })
        if (!attack || !effectiveness) return 0
        const value = ((score - 10) * f.currentHp) / 100
        // Reserve the top band for predicted knockouts, including costly finishers.
        return lethal ? 2000 + s.priority * 80 - s.rage : Math.min(700, value)
      }
      function bench(pet: Pet) {
        const attacks = (pet.skills ?? []).filter(s => s.power > 0 && s.rage <= Math.max(20, ctx.self.rage))
        const power = Math.max(0, ...attacks.map(s => Math.min(360, offense(pet, s, matchup(s, f)))))
        const defense = ((pet.stats?.def ?? 200) + (pet.stats?.spd ?? 200)) / 400
        const bulk = (pet.currentHp * defense) / Math.max(0.25, danger(pet))
        // If no reserve is likely to withstand a sand-boosted finisher, preserve the stronger attackers.
        const exposed = signals && cue.sand && cue.charged && bulk < 430
        const opener =
          combos &&
          cue.king &&
          hp(f) > 0.55 &&
          (pet.skills ?? []).some(k => idOf(k) === 'xueruo') &&
          stage(f, 'atk') >= 0
            ? 180
            : 0
        return exposed
          ? 200 - power * 0.5 - pet.currentHp * 0.1
          : opener + power + Math.min(900, bulk) * 0.18 + pace(pet) * 55
      }
      const replacements = ctx.actions
        .filter(a => a.type === 'switch-pet')
        .map(a => {
          const pet = ctx.self.team.find(m => m.id === a.pet)!
          return { a, pet, value: bench(pet) }
        })
        .sort((a, b) => b.value - a.value)
      const reserve = replacements[0]
      if (ctx.window === 'forced-switch' || p.currentHp === 0) return reserve?.a ?? battlePolicies.offensive.decide(ctx)
      const window = actionValue && ctx.window === 'turn' ? actionWindow(ctx, signals) : undefined
      const damage = window
        ? Math.max(
            0,
            ...ctx.actions.map(a => {
              const s = ctx.skill(a)
              return s ? offense(p, s, s.effectiveness) : 0
            }),
          )
        : 0
      const options = ctx.actions
        .flatMap(a => {
          const s = ctx.skill(a)
          if (!s) return []
          const user = a.type === 'switch-skill' ? ctx.self.team.find(m => m.id === a.pet)! : p
          const id = idOf(s)
          let score = offense(user, s, s.effectiveness)
          const safe = !burst && hp(user) > 0.72 && hp(f) > 0.48 && incoming(user) <= 1
          const quick = pace(user) > 1.06 || s.priority > 0
          if (score > 0 && quick && !nova && (hp(user) < 0.35 || burst)) score += s.priority * 45
          if (combos && score < 1000) {
            const follow = (user.skills ?? []).some(
              k => k.baseId !== s.baseId && k.power > 0 && physical(user, k) && k.rage <= ctx.self.rage + 15 - s.rage,
            )
            switch (id) {
              case 'qili':
              case 'fengli':
              case 'ruili':
              case 'jiare': {
                const atk = id === 'qili' || id === 'fengli'
                if (
                  safe &&
                  stage(user, atk ? 'atk' : 'spa') === 0 &&
                  (user.skills ?? []).some(k => k.power >= 70 && physical(user, k) === atk && matchup(k, f) >= 1)
                )
                  score = 180
                break
              }
              case 'yanggong':
                if (!stacks(user, 'mark_yanggong') && follow && score > 0) score += hp(user) < 0.42 ? 155 : 68
                break
              case 'fenlitupo':
                if (!(signals && cue.transform) && !stacks(f, 'mark_yishang') && score > 0 && hp(f) > 0.45)
                  score += cue.king ? 148 : 100
                break
              case 'ruodiangongji':
                if (
                  !weak &&
                  score > 0 &&
                  !nova &&
                  !(signals && cue.transform) &&
                  hp(f) > 0.32 &&
                  (user.skills ?? []).some(k => idOf(k) === 'feiliupubu')
                )
                  score += 88
                break
              case 'jiliuchuanji':
                if (weak) score *= 1.4
                break
              case 'mizhenlianshe':
                if (quick && !nova) score *= 1.9
                break
              case 'hanbingshigu':
                score += Math.min(400, 0.13 * f.currentHp)
                break
              case 'xueruo':
                if (
                  hp(f) > 0.35 &&
                  Math.max(stage(f, 'atk'), stage(f, 'spa')) >= (cue.king ? -1 : 0) &&
                  (!nova || hp(user) > 0.65)
                )
                  score = 220
                break
              case 'jinghuazhiye':
                if (stage(f, 'atk') + stage(f, 'spa') >= 2) score = 260
                break
              case 'guaixiao':
                if (stage(f, 'def') === 0 && safe && follow) score = 145
                break
              case 'niliu':
                if (!burst && stage(f, 'spe') === 0 && pace(user) < 1.1) score += 75
                break
            }
          }
          if (window && combos && a.type === 'use-skill') {
            if (
              ['xueruo', 'xuruo', 'zhiyu'].includes(id) ||
              (score > 0 && ['qili', 'fengli', 'ruili', 'jiare'].includes(id))
            )
              score = damage >= 1000 ? 0 : window.support(id, damage)
            if (id === 'laaodehuhuan' && score > 0 && !stacks(p, 'mark_huifu') && damage < 1000) score += p.maxHp / 8
            if (window.remaining === 0 && s.priority > 0 && s.power > 0 && score > 0 && damage < 1000) score += 100
          }
          return [{ a, score }]
        })
        .sort((a, b) => b.score - a.score)
      const best = options[0]
      if (ctx.window === 'turn' && switches && reserve && (!best || best.score < 1000 || nova)) {
        const recent = [1, 2].some(
          n =>
            ctx.turn > n &&
            ctx.readHistory?.({ turn: ctx.turn - n, type: BattleMessageType.PetSwitch }).messages.length,
        )
        if (!recent) {
          if (
            window?.fixed &&
            p.currentHp <= window.incoming &&
            reserve.pet.currentHp > window.incoming &&
            hp(f) > 0.45 &&
            incoming(p) < 1 &&
            !options.some(o => o.score > 0 && (ctx.skill(o.a)?.priority ?? 0) > 0)
          )
            return reserve.a
          const stuck = stacks(p, 'mark_kongju') || stacks(p, 'mark_hunluan') || !best
          const resist = incoming(reserve.pet) < incoming(p) && hp(reserve.pet) > 0.6
          // A low-HP target can feed Capture Soul. A healthy replacement can deny the knockout.
          const capture =
            signals && cue.king && hp(f) <= 0.65 && p.currentHp < 185 && !cue.sand && ctx.opponent.rage < 100
          if (capture && hp(reserve.pet) > 0.8 && reserve.pet.currentHp > 480) return reserve.a
          if (
            (stuck && reserve.value > bench(p) + 30 && hp(reserve.pet) > 0.65) ||
            (!burst && incoming(p) >= 2 && resist && reserve.value > bench(p) + 90)
          )
            return reserve.a
        }
      }
      if (!best || best.score <= 0) return battlePolicies.offensive.decide(ctx)
      return best.a
    },
  }
}
