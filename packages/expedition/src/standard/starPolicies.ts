import type { BattlePolicy, DecisionContext } from '@arcadia-eternity/battle/engine'
import { BattleMessageType as Message } from '@arcadia-eternity/const'
import { planningContext } from '@arcadia-eternity/expedition-assets/battle/standard/planning'
import { counterUrgency, scoreMove } from '@arcadia-eternity/expedition-assets/battle/standard/scoring'
import { tactics } from './tactics'
import { stargazer } from './starRoster'

export const soloPolicy = 'expedition/star-solo'
export const invitePolicy = 'expedition/star-invitation'
export const formationPolicy = 'expedition/star-formation'
export const stargazerPolicy = 'expedition/stargazer'

type Fighter = DecisionContext['self']['active']
const ns = 'star-shadow-community:'
const skill = (name: string) => ns + 'skill_' + name
const mark = (p: Fighter, key: string) => p.marks.find(m => m.isActive && m.baseId === key)
const layers = (p: Fighter, key: string) => mark(p, ns + 'mark_' + key)?.stack ?? 0
const stage = (p: Fighter, key: string) => Math.abs(mark(p, 'stat_stage_' + key)?.stack ?? 0)
const highest = (p: Fighter, dir: 'up' | 'down') =>
  Math.max(
    0,
    ...p.marks
      .filter(m => m.isActive && m.baseId.startsWith('stat_stage_') && m.baseId.endsWith('_' + dir))
      .map(m => Math.abs(m.stack)),
  )
const stat = (p: Fighter, key: string) => stage(p, key + '_up') - stage(p, key + '_down')
function fight(c: DecisionContext) {
  const me = c.self.active,
    foe = c.opponent.active
  const casts =
    c
      .readHistory?.({ type: Message.SkillUse, actorId: me.id, limit: 512 })
      .messages.flatMap(m => (m.type === Message.SkillUse ? [m.data.baseSkill] : [])) ?? []
  const used = (s: string) => casts.some(id => id === skill(s))
  const last = (s: string) => casts.at(-1) === skill(s)
  const pick = (s: string) => c.actions.find(a => c.skill(a)?.baseId === skill(s))
  const first = (s: string) => (!casts.length ? pick(s) : undefined)
  const climax = c.actions.find(a => c.skill(a)?.category === 'Climax')
  return { me, foe, casts, used, last, pick, first, climax }
}

function back(ctx: ReturnType<typeof fight>) {
  const { me, first, pick, used, climax } = ctx
  const shield = layers(me, 'xingchenhuandun_hudun')
  return (
    first('xinggu') ??
    (shield ? pick(used('shengdunjiahu') ? 'xingdunfanbu' : 'shengdunjiahu') : undefined) ??
    climax ??
    pick('fanshejiahu') ??
    pick('xinggu')
  )
}

function single(c: DecisionContext) {
  const ctx = fight(c)
  const { me, foe, first, pick, used, last, climax } = ctx
  const hurt = foe.currentHp < 0.4 * foe.maxHp
  const enhanced = highest(foe, 'up') > 0
  const attack = stage(foe, 'atk_up') || stage(foe, 'spa_up')
  if (climax && c.self.rage >= 100) return climax
  switch (me.speciesID) {
    case 'star-shadow-community:pet_xingzhishouying':
      return (
        first('xingyi') ??
        (enhanced ? pick('shengguangchengjie') : undefined) ??
        (last('xingxi_xingyi') && !used('ruohuafanzhi') && !hurt ? pick('ruohuafanzhi') : undefined) ??
        pick('xingxi_xingyi') ??
        pick('xingyi')
      )
    case 'star-shadow-community:pet_xingzhiquying':
      return (
        first('shenshengquti') ??
        (!used('xingchenjiasuo') ? pick('xingchenjiasuo') : undefined) ??
        (last('niandongposui') && !hurt ? pick('xingying') : undefined) ??
        pick('niandongposui') ??
        pick('xingchenjiasuo') ??
        pick('xingying')
      )
    case 'star-shadow-community:pet_xingzhibiying':
      return (
        first('xingfu') ??
        (!used('xingzhisuo') ? pick('xingzhisuo') : undefined) ??
        (last('liurenzhuanmie') && !hurt ? pick('xingfu') : undefined) ??
        pick('liurenzhuanmie') ??
        pick('xingfu') ??
        pick('xingchen_huinu')
      )
    case 'star-shadow-community:pet_xingzhizuying':
      return (
        first('kongjianzhedie') ??
        (enhanced && !used('xingjijinghua') ? pick('xingjijinghua') : undefined) ??
        (stage(foe, 'spe_up') >= stage(me, 'spe_up') && !last('kongjianzhedie') ? pick('kongjianzhedie') : undefined) ??
        (hurt ? undefined : pick('xingmuqixi')) ??
        pick('xingtu')
      )
    case 'star-shadow-community:pet_xingzhibeiying':
      return back(ctx)
    case 'star-shadow-community:pet_xingzhixinying': {
      const count = layers(me, 'xinghe')
      return (
        first('hezhikuozeng') ??
        (count >= 5 ? pick('touyingyanmie') : undefined) ??
        (count >= 2 && (hurt || last('xingpo') || count >= 3) ? pick('fanzhixinghe') : undefined) ??
        (last('hezhikuozeng') ? undefined : pick('hezhikuozeng')) ??
        pick('xingpo')
      )
    }
    case 'star-shadow-community:pet_sainaliusishengtu': {
      const own = stage(me, 'spe_down'),
        rival = stage(foe, 'spe_down')
      return (
        first('xinggui') ??
        (own && rival && own + rival < 6 ? pick('tongzhoushuangxing') : undefined) ??
        (own + rival >= 2 && !last('guangdehongyuwei') ? pick('guangdehongyuwei') : undefined) ??
        (rival && !last('xingxuanzhen') ? pick('xingxuanzhen') : undefined) ??
        pick('tongzhoushuangxing') ??
        pick('xingxuanzhen') ??
        pick('xinggui')
      )
    }
    case 'star-shadow-community:pet_nafaliaoshengtu':
      return (
        first('suchenquxing') ??
        (stage(foe, 'def_up') || stage(foe, 'spd_up') ? pick('xingshidingcai') : undefined) ??
        (attack || last('xingguzhou') ? pick('shuangxingyinliu') : undefined) ??
        pick('xingguzhou') ??
        pick('shuangxingyinliu')
      )
    case 'star-shadow-community:pet_kuiersailashengtu':
      return (
        first('yousuibixing') ??
        (mark(foe, 'mark_dongshang') ? pick('liuhanxingren') : undefined) ??
        pick('xuhuishuangxing') ??
        pick('xingxuan')
      )
    case 'star-shadow-community:pet_nuokesasishengtu':
      return (
        first('xingbu') ??
        (hurt ? pick('fengshixingxi') : undefined) ??
        (last('fengshixingxi') || attack ? pick('yanwuxingdou') : undefined) ??
        pick('fengshixingxi') ??
        pick('xingjian')
      )
    case 'star-shadow-community:pet_aobixiusishengtu':
      return (
        first('xingni') ??
        (used('shidexianyuyin') && !used('anduoxingxie') && stage(foe, 'spd_down')
          ? pick('anduoxingxie')
          : undefined) ??
        (!last('shidexianyuyin') && !hurt ? pick('shidexianyuyin') : undefined) ??
        pick('xingwu_fushang') ??
        pick('xingni')
      )
    case 'star-shadow-community:pet_taierruisishengtu':
      return (
        first('xinghemishuo') ??
        (!used('xinghefushe') && foe.currentHp > foe.maxHp * 0.5 && me.currentHp < me.maxHp * 0.5
          ? pick('xinghefushe')
          : undefined) ??
        pick('luoxiuxingshi') ??
        pick('xingzhi_baodi')
      )
  }
}

function guard(c: DecisionContext) {
  const ctx = fight(c)
  const { me, casts, used, pick, first } = ctx
  switch (me.speciesID) {
    case 'star-shadow-community:pet_xingzhishouying':
      return first('xingzou')
    case 'star-shadow-community:pet_xingzhiquying':
      return casts.length < 2 && !used('xingchenjiasuo') ? pick('xingchenjiasuo') : undefined
    case 'star-shadow-community:pet_xingzhibiying':
      return first('xingzhisuo')
    case 'star-shadow-community:pet_xingzhibeiying':
      return back(ctx)
    case 'star-shadow-community:pet_xingzhixinying':
      return layers(me, 'xinghe') >= 5 ? pick('touyingyanmie') : undefined
  }
}

function partPolicy(style: 'wild' | 'champion' | 'leader'): BattlePolicy {
  const fallback = tactics(style)
  return {
    decide(input) {
      if (input.window === 'forced-switch') return input.actions.find(a => a.type === 'switch-pet') ?? input.actions[0]
      if (input.window === 'faint-switch') return input.actions.find(a => a.type === 'do-nothing') ?? input.actions[0]
      const c = planningContext(input)
      if (style !== 'champion') return single(c) ?? fallback.decide(c)
      // Each corner holds until defeated. Never substitute the next guard voluntarily.
      const attacks = c.actions.filter(a => a.type !== 'switch-pet' && a.type !== 'switch-skill')
      return guard(c) ?? fallback.decide(attacks.length ? { ...c, actions: attacks } : c)
    },
  }
}

const immune = new Set([
  'mark_mianyiyichang',
  'expedition-phantom:mark_ability_yingchu',
  'northern-spirit-beasts-community:mark_shuangling',
  'southern-soul-beasts-community:mark_ability_hunshi',
  'southern-soul-beasts-community:mark_ability_huntong',
  'southern-soul-beasts-community:mark_ability_shenyuan',
  'star-shadow-community:mark_ability_xingyi',
])

const resist = new Set([
  'mark_mianyibuliang',
  'expedition-phantom:mark_ability_yingchu',
  'northern-spirit-beasts-community:mark_ability_linghuan',
  'northern-spirit-beasts-community:mark_ability_lingmai',
  'northern-spirit-beasts-community:mark_ability_lingqin',
  'northern-spirit-beasts-community:mark_ability_lingyue',
  'northern-spirit-beasts-community:mark_ability_lingzhao',
  'northern-spirit-beasts-community:mark_ability_muling',
  'northern-spirit-beasts-community:mark_ability_xueyi',
  'southern-soul-beasts-community:mark_tongshi',
  'star-shadow-community:mark_ability_xingyi',
  'star-shadow-community:mark_shicaiguang',
])

function scoreStargazer(input: DecisionContext) {
  const c = planningContext(input)
  const u = c.self.active,
    f = c.opponent.active,
    t = c.turn
  const shield = mark(u, ns + 'mark_xingchenhuandun')
  const flat = shield?.counters?.storedDamage ?? 0
  const protectedByUlt = !!mark(u, ns + 'mark_xingchenpomie')
  const risk = c.opponent.rage >= 80,
    h = u.currentHp / u.maxHp,
    fh = f.currentHp / Math.max(1, f.maxHp),
    rage = c.self.rage
  const boost = highest(f, 'up'),
    down = highest(u, 'down')
  const counter = counterUrgency(boost, fh, c.opponent.rage, flat >= 150)
  const cleanse = counterUrgency(down, fh, c.opponent.rage, flat >= 150)
  const danger = h < 0.35 || risk || boost >= 2
  // Turn-filtered public messages only. Neither speculative decisions nor failed casts accrue penalties.
  const past = [1, 2, 3].flatMap(age =>
    t > age ? (c.readHistory?.({ turn: t - age, limit: 512 }).messages ?? []) : [],
  )
  const casts = past.flatMap(m => (m.type === Message.SkillUse ? [m] : []))
  const penalty = (id: string, weights: number[]) =>
    casts.reduce(
      (sum, m) => sum + (m.data.user === u.id && m.data.baseSkill === skill(id) ? (weights[t - m.turn - 1] ?? 0) : 0),
      0,
    )
  const isImmune = f.marks.some(m => m.isActive && immune.has(m.baseId))
  const isResist = f.marks.some(m => m.isActive && resist.has(m.baseId))
  const blocked = !!mark(f, ns + 'mark_xingxie')
  const heals = past
    .flatMap(m => (m.type === Message.Heal && m.data.target === f.id ? [m.data.actualAmount ?? m.data.amount] : []))
    .filter(n => n > 0)
  const healSum = heals.reduce((sum, n) => sum + n, 0)
  const lastLoss = past.reduce(
    (sum, m) =>
      sum + (m.turn === t - 1 && m.type === Message.Damage && m.data.target === u.id ? (m.data.hpLoss ?? 0) : 0),
    0,
  )
  const previous = casts.filter(m => m.turn === t - 1)
  const faster = stat(f, 'spe') > 0 || (previous[0]?.data.user === f.id && previous.some(m => m.data.user === u.id))
  const safe = h > 0.55 && fh > 0.47 && !risk
  const physical = stat(f, 'spd') > stat(f, 'def') || stat(u, 'atk') > stat(u, 'spa')
  const reduction = mark(u, 'mark_bingshuangzhixing')?.stack ?? 0
  let best = c.actions.find(a => a.type === 'do-nothing') ?? c.actions[0]
  let highestScore = -Infinity
  for (const action of c.actions) {
    const s = c.skill(action)
    if (!s || s.rage > rage) continue
    const id = s.baseId.slice((ns + 'skill_').length)
    const mod =
      id === 'xingchencaijue'
        ? { flat }
        : id === 'xingchenpomie'
          ? { floor: 150 }
          : id === 'xinghuizhinu' && isImmune
            ? { multiplier: 2 }
            : {}
    const foe =
      id === 'shengguangchengjie'
        ? { ...f, marks: f.marks.filter(m => !['stat_stage_def_up', 'stat_stage_spd_up'].includes(m.baseId)) }
        : f
    // 冰霜之星 reduces the next hit, so a nominally lethal priority strike can deal zero.
    const val = scoreMove(u, foe, s, s.effectiveness, { ...mod, flat: (mod.flat ?? 0) - reduction })
    const { attack, expected, lethal } = val
    let w = val.score
    switch (id) {
      case 'xingchenhuandun':
        w = shield ? -110 : 520
        break
      case 'xingchencaijue':
        w += flat ? Math.min(48, flat * 0.15) : -8
        break
      case 'xingchenpomie':
        if (!lethal && !isResist) w += (100 * Math.min(50, Math.max(0, f.currentHp - expected))) / f.currentHp
        w -= penalty(id, [80, 45, 20])
        break
      case 'xingwen':
        w = h > 0.66 ? -80 : h > 0.5 ? 16 : h > 0.4 ? 62 : h > 0.25 ? 102 : 139
        if (lastLoss >= u.maxHp * 0.34) w -= 55
        else if (lastLoss > 0 && h < 0.45 && lastLoss >= u.currentHp) w += 18
        w -= penalty(id, [120, 70, 35])
        break
      case 'xingchen':
        w += rage < 25 ? 52 : rage <= 35 ? 26 : rage >= 60 && rage < 80 && !danger ? 15 : -6
        w -= penalty(id, [18, 7])
        break
      case 'xingchenzhiyin':
      case 'xingyunjuta': {
        const phys = id === 'xingyunjuta',
          st = stat(u, phys ? 'atk' : 'spa')
        if (safe && physical === phys) w += st <= 0 ? 33 : st === 1 ? 14 : 0
        w -= penalty(id, [24, 9])
        break
      }
      case 'liuxingyu':
        w += 6
        break
      case 'jiguangxingren':
        w += lethal ? 0 : faster && h < 0.35 ? 20 : -8
        break
      case 'xinghuizhinu':
        w += isImmune ? 21 : 0
        break
      case 'xingxie':
        w =
          blocked || fh <= 0.25
            ? -65
            : heals.length >= 2 && healSum >= f.maxHp * 0.2
              ? 124
              : healSum >= f.maxHp * 0.2
                ? 57
                : 0
        w -= penalty(id, [75, 45, 20])
        break
      case 'shengguangshenpan':
        w = cleanse ? 70 + 26 * cleanse : -50
        w -= penalty(id, [85, 50])
        break
      case 'shengguangchengjie':
        w += counter ? 44 * counter - 30 : lethal ? -12 : -100
        w -= penalty(id, [90, 52])
        break
      case 'xigemakong':
        w += protectedByUlt ? -60 : lethal && f.currentHp < 140 ? -28 : danger ? 76 : 28
        break
    }
    if (attack && s.effectiveness === 0) w -= 500

    if (w > highestScore) {
      best = action
      highestScore = w
    }
  }
  return best
}
export const starPolicies: Record<string, BattlePolicy> = {
  [soloPolicy]: partPolicy('wild'),
  [invitePolicy]: partPolicy('leader'),
  [formationPolicy]: partPolicy('champion'),
  [stargazerPolicy]: {
    scriptedLevel: { species: stargazer, level: 105 },
    skillSlots: 'encounter',
    decide: scoreStargazer,
  },
}
