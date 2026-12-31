import {
  EffectTrigger as At,
  MarkInstanceImpl,
  Pet,
  RageContext,
  RemoveMarkContext,
  baseRageAfterSwitch,
  changeRage,
  removeMark,
  defineNativeEffect,
  type BattlePolicy,
} from '@arcadia-eternity/battle/engine'
import {
  Category,
  ELEMENT_CHART,
  elementMultiplier,
  individualValueSpread,
  trainingStat,
  type PetMessage,
  type SkillMessage,
  type effectId,
} from '@arcadia-eternity/const'
import { counterUrgency, scoreMove } from './scoring'
import { planningSkills, unknownTarget } from './planning'

export const liberation = 'expedition/liberation'
export const awakening = 'expedition/awakening'
export const underworld = 'expedition/underworld'
export const plannerId = 'expedition/finale-plan' as effectId
export const finaleEffectId = 'expedition/finale' as effectId
export const finaleLevel = 105
const sinsPool = [
  'shenpan_jiangtefang',
  'mingzhiyinian',
  'baoshizhixin',
  'kuangbaozhiyi',
  'yuwangzhiyi',
  'tanlanzhiyi',
  'xuruozhiyi',
  'dujizhiyi',
  'aomanzhiyi',
  'shenyuanchanhui',
  'liuyimotianshan',
]
const awakenedPool = ['siwangzhaohuan', 'mingwangxuanpan']
const lastStand = ['lianyuhaojie']
const verdict = 'mingwangmieshi'
const royalPool = [
  'huankongshengzhan',
  'fenlingtianqu',
  'shengmingtongdao',
  'wangzhexueni',
  'baolihuangquan',
  'nishixingzhen',
  'zhenshinikongbo',
]
const soulPool = ['lingyikongbu', 'wangzhelunxian', 'qingtianxiuluo', 'buhuolinghun']
const liberatedPool = ['shenglingmieshi', 'jinglingwangzhinu']
const short = (id: string) => id.replace(/^(joseph-community:)?skill_/, '')
const skillIds = (king: boolean) =>
  (king ? [...royalPool, ...soulPool, ...liberatedPool] : [...sinsPool, ...awakenedPool, ...lastStand, verdict]).map(
    name => (king ? 'joseph-community:' : '') + 'skill_' + name,
  )
const moves = { [liberation]: skillIds(true), [awakening]: skillIds(false) }
export function finalFighter(baseHp: number, key: keyof typeof moves) {
  const king = key === liberation
  const ivs = { ...individualValueSpread(16), hp: 31, def: king ? 31 : 16, spd: king ? 31 : 16 }
  const evs = { ...individualValueSpread(0), hp: 252 }
  const hp = trainingStat('hp', baseHp, finaleLevel, ivs.hp, evs.hp, 1)
  return {
    nature: 'Hardy',
    ivs,
    evs,
    maxHp: Math.floor(hp * (king ? 1.559 : 1.693)),
    skills: [...moves[key]],
    ...(king ? { ability: key } : { emblem: 'mark_emblem_mingbian' }),
  }
}
// Keep the committed move and the two successful casts in the native mark snapshot.
// Each move uses its stable loadout position, zero means no cast.
const radix = 32
function unpack(stack: number) {
  return {
    stage: stack % 4,
    planned: Math.floor(stack / 4) % radix,
    last: Math.floor(stack / 4 / radix) % radix,
    prior: Math.floor(stack / 4 / radix / radix),
  }
}
function pack({ stage, planned, last, prior }: ReturnType<typeof unpack>) {
  return stage + 4 * (planned + radix * (last + radix * prior))
}
export function finalePlan(key: keyof typeof moves, stack: number) {
  const { stage, planned } = unpack(stack)
  return { stage, skill: moves[key][planned - 1] }
}
export function finalePolicy(key: keyof typeof moves): BattlePolicy {
  return {
    scriptedLevel: { species: key === liberation ? 'joseph-community:pet_yuese' : 'pet_sadan', level: finaleLevel },
    decide(ctx) {
      const mark = ctx.self.active.marks.find(m => m.baseId === key)
      const skill = mark && finalePlan(key, mark.stack).skill
      return (
        ctx.actions.find(a => skill && ctx.skill(a)?.baseId === skill) ??
        ctx.actions.find(a => a.type === 'do-nothing') ??
        ctx.actions[0]
      )
    },
  }
}
const pct = (p: PetMessage) => p.currentHp / p.maxHp
const marks = (p: PetMessage) => p.marks.filter(m => m.isActive)
const stage = (p: PetMessage, sign: string) =>
  marks(p)
    .filter(m => m.baseId.startsWith('stat_stage_') && m.baseId.endsWith(sign))
    .reduce((v, m) => v + m.stack, 0)
const has = (p: PetMessage, k: string) => marks(p).some(m => m.baseId.endsWith(k))
function scorer(
  self: PetMessage,
  foe: PetMessage,
  rage: number,
  foeRage: number,
  hasReserve: boolean,
  phase: number,
  isKing: boolean,
  recent: string[],
  previous: string,
) {
  const boosts = stage(self, '_up'),
    drops = stage(self, '_down'),
    foeBoosts = stage(foe, '_up'),
    foeDrops = stage(foe, '_down')
  const shapo = has(self, 'mark_shapo'),
    air = has(self, 'mark_kongbu'),
    ground = has(foe, 'mark_dixian'),
    covered = air || ground,
    shield = marks(foe).some(m => m.config?.isShield),
    fresh = pct(foe) === 1,
    missing = self.maxHp - self.currentHp
  const danger = foeRage >= 75 || foeBoosts >= 2 || pct(self) < 0.35,
    held = has(foe, 'mark_meihuo')
  return (skill: SkillMessage, effectiveness: number) => {
    const id = short(skill.baseId)
    const mods: NonNullable<Parameters<typeof scoreMove>[4]> = {}
    if (
      (id === 'huankongshengzhan' && rage - skill.rage > 50) ||
      (id === 'dujizhiyi' && boosts < foeBoosts) ||
      (id === 'tanlanzhiyi' && self.currentHp > 30)
    )
      mods.power = 50
    if (id === 'fenlingtianqu') mods.flat = Math.max(0, rage - skill.rage - 30)
    if (id === 'shengmingtongdao') mods.flat = Math.min(100, Math.floor(foe.currentHp * 0.13))
    if (id === 'jinglingwangzhinu') mods.floor = 200
    if (shapo || (id === 'baoshizhixin' && fresh) || id === 'shenglingmieshi') mods.multiplier = 2
    const nova = id === 'zhenshinikongbo'
    const target = nova
      ? { ...foe, marks: foe.marks.filter(x => !['stat_stage_def_up', 'stat_stage_spd_up'].includes(x.baseId)) }
      : foe
    const { score, lethal } = scoreMove(self, target, shapo ? { ...skill, sureHit: true } : skill, effectiveness, mods)
    let weight = score
    if (isKing) {
      const noDefense = covered || shapo || recent.some(x => ['lingyikongbu', 'wangzhelunxian'].includes(x))
      switch (id) {
        case 'wangzhexueni':
          weight +=
            rage > 70 || shapo || self.currentHp <= 115 || (phase === 2 && self.currentHp <= 445)
              ? -150
              : covered
                ? 140
                : rage <= 45 && !danger
                  ? 70
                  : 10
          break
        case 'lingyikongbu':
          weight =
            noDefense || foeRage < 45 || foeRage >= 90 || pct(self) < 0.35 || pct(foe) < 0.6 || rage >= 75 ? -90 : 152
          break
        case 'wangzhelunxian':
          weight +=
            noDefense || recent.includes(id) ? -70 : !lethal && foeRage >= 45 && rage <= 80 && pct(foe) > 0.6 ? 76 : -18
          break
        case 'qingtianxiuluo': {
          // Preserve a soul capture or a protected counterattack. The priority
          // hit can still finish a target even when there is nothing to dispel.
          const urgency = counterUrgency(foeBoosts, pct(foe), foeRage, covered)
          if (shapo || recent.includes(id) || !urgency) weight -= lethal ? 12 : 100
          else weight += 44 * urgency - 30
          break
        }
        case 'buhuolinghun':
          weight += hasReserve ? (lethal ? (rage >= 90 ? 170 : 115) : pct(foe) < 0.46 ? 12 : -14) : -12
          break
        case 'zhenshinikongbo':
          weight += shapo ? 350 : shield || danger ? 130 : phase === 3 ? 65 : 6
          break
        case 'jinglingwangzhinu':
          weight += shield ? -220 : foe.currentHp <= 200 ? 45 : -20
          break
        case 'shenglingmieshi':
          weight += lethal ? 28 : -30
          break
        case 'nishixingzhen':
          weight += foeRage >= 60 && !recent.includes(id) && pct(foe) > 0.6 ? 41 : -15
          break
        case 'huankongshengzhan':
          weight += rage > 75 && phase < 3 && !recent.includes(id) ? 42 : 1
          break
        case 'fenlingtianqu':
          weight += lethal ? 12 : rage > 60 ? -32 : 4
          break
        case 'baolihuangquan':
          // Each enemy stage adds 20 points of crit chance. Shapo already guarantees it.
          weight += (shapo ? 0 : Math.min(5, foeBoosts) * 26) - 10
          break
        case 'shengmingtongdao':
          weight += missing >= 55 && !recent.includes(id) && foe.currentHp > 245 && previous !== id ? 48 : 0
          break
      }
    } else {
      switch (id) {
        case 'mingzhiyinian':
          weight =
            boosts < 2 && !danger && pct(foe) > 0.45 && !recent.includes(id) ? 134 : held && boosts < 4 ? 115 : -100
          break
        case 'shenyuanchanhui': {
          const urgency = counterUrgency(drops, pct(foe), foeRage, held)
          weight = urgency && !recent.includes(id) && rage < 100 ? 70 + 26 * urgency : -50
          break
        }
        case 'xuruozhiyi':
          weight = !foeDrops && !recent.includes(id) && pct(foe) > 0.66 && (held || foeBoosts >= 2) ? 111 : -60
          break
        case 'yuwangzhiyi':
          weight += !held && !recent.includes(id) && danger && pct(foe) > 0.55 ? 48 : -18
          break
        case 'aomanzhiyi':
          weight +=
            boosts > foeBoosts && !has(foe, 'mark_kongju') && !held && !recent.includes(id) ? (lethal ? 0 : 64) : -22
          break
        case 'dujizhiyi':
          if (!lethal && recent.includes(id)) weight -= 50
          else if (boosts < foeBoosts) weight += 62
          break
        case 'baoshizhixin':
          weight += fresh ? 35 : -8
          break
        case 'kuangbaozhiyi':
          weight += rage <= 35 ? 49 : rage >= 60 && rage < 80 && !lethal ? 46 : 0
          break
        case 'tanlanzhiyi':
          weight += self.currentHp <= 30 || pct(self) < 0.3 ? -75 : lethal ? -32 : -8
          break
        case 'liuyimotianshan':
          weight += lethal && foe.currentHp < 155 && rage === 100 ? -28 : 76
          break
        case 'siwangzhaohuan':
          weight += has(self, 'mark_siwangzhaohuan') ? -110 : missing >= 60 && hasReserve ? 125 : 15
          break
        case 'mingwangxuanpan':
          weight += hasReserve && !has(foe, 'mark_xuanpan') ? (lethal ? 105 : pct(foe) < 0.62 ? 14 : -18) : 0
          break
        case 'lianyuhaojie':
          weight = foe.currentHp > 140 && self.currentHp * 4 < self.maxHp ? 250 : 0
          break
      }
    }
    if (skill.power > 0 && effectiveness === 0) weight -= 500
    return weight
  }
}
export const finaleMarks = [liberation, awakening].map(id => ({
  id,
  tags: id === liberation ? ['ability'] : [],
  effect: [finaleEffectId, plannerId],
  config: {
    persistent: true,
    destroyable: false,
    keepOnSwitchOut: true,
    defaultStacks: 1,
    maxStacks: 4 * radix ** 3 - 1,
  },
}))
// Run after status seals have removed their options. The policy uses the saved selection.
export const planner = defineNativeEffect({
  id: plannerId,
  triggers: [At.OnDetermineSelections],
  priority: -1000,
  apply(ctx) {
    const { source } = ctx
    if (!(source instanceof MarkInstanceImpl) || !(source.owner instanceof Pet)) throw Error('Missing finale owner')
    const pet = source.owner,
      side = pet.owner
    if (!side || pet.currentHp <= 0) return
    const isKing = source.baseId === liberation
    const ids = moves[isKing ? liberation : awakening]
    const plan = unpack(source.stack)
    const options = ctx.parent
    if (options.player !== side || !pet.isActive()) return
    const available = planningSkills(options)
    if (!available) return
    const opponent = ctx.battle.getOpponent(side)
    const self = pet.toMessage(side.id)
    const target = opponent.activePet.toMessage(side.id)
    const replacing = target.currentHp <= 0
    const foe = replacing ? { ...target, ...unknownTarget(target.level, target.maxHp) } : target
    const phase = isKing ? plan.stage : self.speciesID === 'pet_baozousadan' ? (pct(self) < 0.25 ? 3 : 2) : 1
    const pool = new Set(
      isKing
        ? [...royalPool, ...(phase >= 2 ? soulPool : []), ...(phase === 3 ? liberatedPool : [])]
        : [...sinsPool, ...(phase > 1 ? awakenedPool : []), ...(phase === 3 ? lastStand : [])],
    )
    const recent = [plan.prior, plan.last].map(i => short(ids[i - 1] ?? ''))
    const previous = short(ids[plan.planned - 1] ?? '')
    const chart = ctx.battle.elementMultipliers ?? ELEMENT_CHART
    const rank = scorer(
      self,
      foe,
      side.currentRage,
      replacing ? baseRageAfterSwitch(opponent.currentRage) : opponent.currentRage,
      opponent.team.filter(p => p.isAlive).length > 1,
      phase,
      isKing,
      recent,
      previous,
    )
    let best = -Infinity
    plan.planned = 0
    for (const skill of available) {
      const id = short(skill.baseId)
      const transform = !isKing && phase === 1 && plan.stage === 2 && id === verdict
      if (!transform && !pool.has(id)) continue
      const score = transform
        ? Infinity
        : rank(skill.toMessage(side.id), elementMultiplier(chart, skill.element, foe.element))
      if (score > best) {
        best = score
        plan.planned = ids.indexOf(skill.baseId) + 1
      }
    }
    if (!plan.planned) options.disable(o => o.type === 'use-skill')
    source.stack = pack(plan)
  },
})
export const finaleEffect = defineNativeEffect({
  id: finaleEffectId,
  triggers: [
    At.OnBattleStart,
    At.AfterUseSkillCheck,
    At.OnDamage,
    At.TurnEnd,
    At.BeforeSort,
    At.BeforeRageLoss,
    At.BeforeRageSet,
    At.BeforeRageGain,
  ],
  apply(ctx) {
    const { source } = ctx
    if (!(source instanceof MarkInstanceImpl) || !(source.owner instanceof Pet)) throw Error('Missing finale owner')
    const pet = source.owner,
      side = pet.owner
    if (!side || pet.currentHp <= 0) return
    const isKing = source.baseId === liberation
    const ids = moves[isKing ? liberation : awakening]
    const plan = unpack(source.stack)
    if (ctx.trigger === At.OnBattleStart) {
      if (!isKing) {
        const change = pet.skills.find(s => s.baseId === 'skill_mingwangmieshi')
        if (change) change.rage = 0
      }
      return
    }
    if (ctx.trigger === At.AfterUseSkillCheck) {
      if (ctx.parent.pet === pet && !ctx.parent.triggered)
        source.stack = pack({ ...plan, prior: plan.last, last: ids.indexOf(ctx.parent.skill.baseId) + 1 })
      return
    }
    if (isKing && ctx.parent instanceof RageContext && ctx.parent.target === side)
      ctx.parent.minimumBalance = Math.max(30, ctx.parent.minimumBalance)
    if (ctx.trigger === At.TurnEnd || (ctx.trigger === At.OnDamage && ctx.parent.target === pet)) {
      const ratio = pet.currentHp / pet.stat.maxHp
      if (!isKing) {
        if (ratio <= 0.5 && plan.stage === 1) source.stack = pack({ ...plan, stage: 2 })
        return
      }
      if (plan.stage < 3 && ratio <= 0.3) {
        // Commit before dispatching nested mark and rage effects.
        source.stack = pack({ ...plan, stage: 3 })
        for (const mark of [...pet.marks])
          if (mark.config.destroyable && !mark.tags.some(t => t === 'ability' || t === 'emblem'))
            removeMark(new RemoveMarkContext(ctx, mark))
        changeRage(new RageContext(ctx, side, 'effect', 'add', 100))
        return
      }
      if (plan.stage === 1 && ratio <= 0.65) source.stack = pack({ ...plan, stage: 2 })
      if (plan.stage === 3 && ctx.trigger === At.TurnEnd) changeRage(new RageContext(ctx, side, 'effect', 'add', 20))
    }
    if (
      isKing &&
      plan.stage === 3 &&
      ctx.trigger === At.BeforeSort &&
      ctx.parent.pet === pet &&
      ctx.parent.category !== Category.Status
    )
      ctx.parent.priority++
  },
})
