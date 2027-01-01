import { arenaForms, disguise, growth, sprout } from '@arcadia-eternity/expedition-assets/battle/standard/arena'
import { objectiveMark } from '@arcadia-eternity/expedition-assets/battle/world/objectives'
import { actorContext, planningContext } from '@arcadia-eternity/expedition-assets/battle/standard/planning'
import {
  battlePolicies,
  GameRng,
  type BattleOpening,
  type BattlePolicy,
  type DecisionContext,
} from '@arcadia-eternity/battle/engine'
import type { HostBattleInput } from '@arcadia-eternity/battle/host'
import { individualValueSpread } from '@arcadia-eternity/const'
import type { ExpeditionContent } from '../content'
import { createMember, identity } from '../run/party'
import { program } from './arenaProgram'

const arenaRed = identity('arena', 'red')
const arenaBlue = identity('arena', 'blue')
const policyId = (style: string) => 'expedition/arena/' + style
type Plan = (ctx: DecisionContext) => string
type Pet = DecisionContext['self']['active']
const marked = (pet: Pet, id: string) => pet.marks.some(m => m.isActive && m.baseId === id)
const chance = (ctx: DecisionContext, n: number) => ctx.randomInt(1, 100) <= n
// One opening routine. Go back to ordinary pecks if the match lasts longer.
const show = ['shengbo', 'leiguangqiu', 'quanlichongzhuang', 'suike']
const dice = ['zhitouzi', 'duiduichengshuang', 'yifanfengshun', 'wucongxiashou', 'yizhiqianjin']
// A score repeats its last move. The loadout below is derived from the same list.
const routines = {
  guard: ['zhunbeidongzuo', 'xiaxiaxiagouquan', 'xiagouquan', 'quanji'],
  shooter: ['woyaobianqiang', 'danhansanfen', 'yongmengyizhuang', 'danhansanfen', 'zhuangji'],
  flight: ['rejiasu', 'feikongluoxuanzhan', 'lumangchongzhuang', 'fuchongzhuangji'],
  titan: ['jiangu', 'taitanzhinu', 'xiezuojieli'],
  courier: ['youzhengbianma', 'guoshixinjian', 'jiajixinjian', 'putongxinjian'],
  supper: ['ningju', 'huijiachifan', 'jisuyiji', 'juxingxueqiu', 'juxingxueqiu', 'jisuyiji'],
  seat: ['jianqiang', 'shugenyinghua', 'jiancifangyu', 'jianruiciji'],
  bully: ['qilingruoxiao', 'tizhongbaozhang', 'tizhongyapo', 'tizhongyapo', 'chongfeng'],
}
export const courtyardPolicy = policyId('courtyard')
const courtyardTurns = 4
const courtyardSkills = ['changmingbuzhi', 'tianhuo']
const plans = {
  courtyard: ctx => (ctx.turn === 1 || (ctx.turn === 3 && chance(ctx, 50)) ? 'changmingbuzhi' : 'tianhuo'),
  swift: ctx => (chance(ctx, 20) ? 'zhuangji' : 'suike'),
  iron: ctx => (ctx.turn === 1 ? 'jianying' : 'suike'),
  sand: ctx => (marked(ctx.self.active, 'mark_shazhidanke') ? 'suike' : 'shazhidanke'),
  crack: ctx => (marked(ctx.opponent.active, 'stat_stage_spd_down') ? 'shazhidanke' : 'suike'),
  late: ctx => (ctx.turn <= 2 ? 'zhuangji' : 'suike'),
  travel: ctx => (marked(ctx.opponent.active, 'stat_stage_def_down') || ctx.turn > 2 ? 'suike' : 'zhuangji'),
  thunder: ctx => (ctx.self.rage === 100 ? 'leishentianmingshan' : 'suike'),
  yield: ctx =>
    ctx.turn === 1 ? 'touxiang' : marked(ctx.opponent.active, 'stat_stage_spe_up') ? 'xiangjiaopi' : 'kukafei',
  dice: ctx => {
    if (ctx.turn === 1) return dice[0]
    const index = ['mark_yidui', 'mark_shunzi', 'mark_wudui', 'mark_baozi'].findIndex(key =>
      marked(ctx.self.active, key),
    )
    return dice[index + 1]
  },
  heavy: ctx => (ctx.turn === 1 ? 'tizhongbaozhang' : 'tizhongyapo'),
  trip: ctx => (ctx.turn === 2 && chance(ctx, 52) ? 'qiangxingbandao' : 'zhuangji'),
  show: ctx => show[Math.min(ctx.turn, show.length) - 1],
  hiss: ctx => (ctx.turn <= 3 ? 'tianhuo' : 'huoliezitai'),
  relay: ctx => {
    if (ctx.self.active.speciesID === 'pet_zhikejji') return ctx.turn === 1 ? 'yaoling' : 'zhenling'
    const dog = ctx.self.active
    return dog.currentHp * 3 > dog.maxHp * 2 ? 'shengbo' : 'quanlichongzhuang'
  },
  fire: ctx => (ctx.turn === 1 ? 'tianhuo' : 'huoliezitai'),
  egg: ctx => (ctx.turn % 2 === 1 ? 'dianji' : 'diancimaichong'),
  breakfast: ctx => (ctx.turn === 1 ? 'meiweizongzi' : 'danhuangxianrouxian'),
  hammer: () => 'feishi',
  crane: () => 'shahezhiguang',
} satisfies Record<string, Plan>

function policy(plan: Plan): BattlePolicy {
  return {
    decide(input) {
      let ctx = planningContext(input)
      if (ctx.window === 'turn' || ctx.window === 'switch-skill') {
        // Relay acts have one reserve. Continue the routine with the incoming fighter.
        if (ctx.self.active.currentHp <= 0) ctx = actorContext(ctx, ctx.actions[0])
        const id = 'skill_' + plan(ctx)
        const move = ctx.actions.find(
          a => (a.type !== 'switch-skill' || a.pet === ctx.self.active.id) && ctx.skill(a)?.baseId === id,
        )
        if (move) return move
      }
      return battlePolicies.offensive.decide(ctx)
    },
  }
}
export const arenaPolicies = Object.fromEntries([
  ...Object.entries(plans).map(([name, plan]) => [policyId(name), policy(plan)]),
  ...Object.entries(routines).map(([name, moves]) => [
    policyId(name),
    policy(ctx => moves[Math.min(ctx.turn, moves.length) - 1]),
  ]),
])

interface Fighter {
  level: number
  nature?: string
  species?: string
  skills?: string[]
  rage?: number
  attack?: number
}
interface Entrant extends Fighter {
  style: keyof typeof plans | keyof typeof routines
  reserve?: Fighter
  mark?: (typeof arenaForms)[number][0]
}
function routine(style: keyof typeof routines, level: number, nature: string, rage = 60): Entrant {
  return { style, level, nature, rage, skills: [...new Set(routines[style])] }
}
const fast: Entrant = { style: 'swift', level: 15, nature: 'Jolly' }
const iron: Entrant = { style: 'iron', level: 15 }
// Each row fixes both contestants before any wager is made. Rerun simulate-arena.ts
// after changing a matchup, policy or effect to refresh both seating orders.
const fixtures: Record<string, [Entrant, Entrant]> = {
  n1: [
    { ...fast, level: 16 },
    { ...iron, nature: 'Lonely', attack: 96 },
  ],
  n2: [
    { style: 'sand', level: 15, nature: 'Hasty', attack: 130 },
    { ...iron, level: 16, nature: 'Lonely', attack: 215 },
  ],
  n3: [
    { style: 'crack', level: 15, nature: 'Hasty' },
    { style: 'late', level: 15, nature: 'Adamant' },
  ],
  n4: [
    { style: 'travel', level: 15, nature: 'Hardy' },
    { ...fast, nature: 'Hasty' },
  ],
  s1: [{ style: 'thunder', level: 10, skills: ['suike', 'leishentianmingshan'], rage: 100 }, fast],
  s2: [{ style: 'yield', level: 15, nature: 'Modest', skills: ['touxiang', 'kukafei', 'xiangjiaopi'] }, fast],
  s3: [{ style: 'dice', level: 11, skills: dice }, fast],
  s4: [
    { style: 'heavy', level: 16, skills: ['tizhongbaozhang', 'tizhongyapo'] },
    { style: 'trip', level: 15, skills: ['zhuangji', 'qiangxingbandao'] },
  ],
  s5: [{ style: 'travel', level: 11, mark: disguise }, fast],
  s6: [
    { style: 'travel', level: 14, mark: growth },
    { ...fast, attack: 90 },
  ],
  s7: [
    { style: 'show', level: 27, skills: show, rage: 100, nature: 'Hasty', attack: 16 },
    { ...fast, level: 29, nature: 'Lonely', attack: 180 },
  ],
  s8: [{ style: 'fire', level: 14, species: 'pet_loulan', skills: ['tianhuo', 'huoliezitai'] }, fast],
  s9: [
    { style: 'egg', level: 10, species: 'pet_yuandan', skills: ['dianji', 'diancimaichong'] },
    { ...fast, level: 16 },
  ],
  s11: [
    { style: 'egg', level: 38, species: 'pet_yuandan', skills: ['dianji', 'diancimaichong'] },
    {
      style: 'breakfast',
      level: 15,
      species: 'pet_baoxiaozong',
      skills: ['meiweizongzi', 'danhuangxianrouxian'],
      rage: 50,
    },
  ],
  s12: [
    { style: 'hammer', level: 17, nature: 'Jolly', species: 'pet_mogu', skills: ['feishi'] },
    { style: 'crane', level: 15, species: 'pet_shazhihe', skills: ['shahezhiguang'] },
  ],
  s13: [
    { style: 'swift', level: 19, reserve: { level: 4, nature: 'Brave', attack: 255 }, attack: 255, nature: 'Brave' },
    { style: 'crack', level: 19, attack: 211, nature: 'Lonely' },
  ],
  s14: [
    { style: 'dice', level: 20, species: 'pet_abao', skills: dice, rage: 100 },
    { style: 'hiss', level: 15, species: 'pet_acai', skills: ['tianhuo', 'huoliezitai'], rage: 50 },
  ],
  s15: [
    {
      style: 'relay',
      level: 10,
      skills: ['yaoling', 'zhenling'],
      rage: 50,
      reserve: { level: 13, species: 'pet_xiuxiu', skills: ['shengbo', 'quanlichongzhuang'] },
    },
    { ...fast, level: 19, attack: 120 },
  ],
  s16: [
    { ...routine('guard', 24, 'Adamant'), species: 'pet_changbihou' },
    { ...routine('shooter', 25, 'Hasty'), species: 'pet_zhanmusi' },
  ],
  s17: [
    { ...routine('flight', 24, 'Adamant', 100), species: 'pet_kelipu' },
    { ...routine('titan', 22, 'Bold', 100), species: 'pet_ailudake' },
  ],
  s18: [
    { ...routine('courier', 32, 'Timid', 80), species: 'pet_tabiqiu' },
    { ...routine('supper', 32, 'Modest'), species: 'pet_duopuli' },
  ],
  s19: [
    { ...routine('seat', 26, 'Jolly'), species: 'pet_xiaoshugen', mark: sprout },
    { ...routine('bully', 27, 'Adamant'), species: 'pet_bulutuo', attack: 120 },
  ],
  s20: [
    { style: 'courtyard', level: 23, species: 'pet_acai', skills: courtyardSkills, rage: 60 },
    { style: 'courtyard', level: 23, species: 'pet_acai', skills: courtyardSkills, rage: 60 },
  ],
}

const basics = ['zhuangji', 'suike', 'jianying', 'shazhidanke']

// A ticket names the entrant, including any relay partners. Repeat appearances
// share a card, but two entrants of the same species can have different acts.
export function arenaRoster(seen: ReadonlySet<string>) {
  type Card = {
    name: string
    clue: string
    details?: {
      team: { name: string; species: string; skills: string[] }[]
      form?: string
      opponents: string[]
    }
  }
  const cards = new Map<string, Card>()
  for (const [id, match] of Object.entries(program)) {
    for (const side of [0, 1] as const) {
      const [billing, rival] = side === 0 ? [match.a, match.b] : [match.b, match.a]
      const { name, clue } = billing
      const card: Card = cards.get(name) ?? { name, clue }
      cards.set(name, card)
      if (!seen.has(id)) continue
      const entrant = fixtures[id][side]
      const team = entrant.reserve ? [entrant, entrant.reserve] : [entrant]
      card.details ??= {
        team: team.map((fighter, i) => ({
          name: billing.members?.[i] ?? name,
          species: fighter.species ?? 'pet_zhikejji',
          skills: (fighter.skills ?? basics).map(skill => 'skill_' + skill),
        })),
        form: seen.has(id + '/form') ? arenaForms.find(([mark]) => mark === entrant.mark)?.[1] : undefined,
        opponents: [],
      }
      card.details.opponents.push(rival.name)
    }
  }
  return Array.from(cards.values())
}

// Some custom worlds reuse the standard events with a reduced battle catalog.
const entrants = Object.values(fixtures)
  .flat()
  .flatMap(e => (e.reserve ? [e, e.reserve] : [e]))
const requiredSpecies = new Set([
  ...entrants.map(entrant => entrant.species ?? 'pet_zhikejji'),
  ...arenaForms.map(([, species]) => species),
])
const requiredSkills = new Set(entrants.flatMap(entrant => entrant.skills ?? basics).map(move => 'skill_' + move))
const available = new WeakMap<ExpeditionContent, boolean>()
export function arenaAvailable(content: ExpeditionContent) {
  const existing = available.get(content)
  if (existing !== undefined) return existing
  const species = new Set<string>(content.index.species.map(row => row.id))
  const skills = new Set<string>(content.index.skills.map(row => row.id))
  const ready = [...requiredSpecies].every(id => species.has(id)) && [...requiredSkills].every(id => skills.has(id))
  available.set(content, ready)
  return ready
}

// Draw the warm-up independently so reading the clue never advances the battle RNG.
export function arenaWarmup(id: string, seed: string): boolean {
  return id === 'n3' && new GameRng('warmup/' + seed).nextInt(0, 1) === 1
}

export function arenaFight(content: ExpeditionContent, id: string, seed: string, flipped: boolean) {
  const pair = fixtures[id]
  // Equal speeds resolve in seating order. Draw the quicker cat by entrant,
  // so swapping corners or resuming a fight doesn't change who goes first.
  const quickCat = id === 's20' ? new GameRng('courtyard/' + seed).nextInt(0, 1) : undefined
  const pets: NonNullable<BattleOpening['pets']> = {}
  function side(slot: 0 | 1, red: boolean) {
    const entrant = pair[slot]
    const billing = slot === 0 ? program[id].a : program[id].b
    function member(fighter: Fighter, index: number) {
      const { level, nature = 'Hardy', species = 'pet_zhikejji', skills = basics } = fighter
      const pet = createMember(content, identity(seed, slot, index), {
        species,
        nature,
        level,
        name: billing.members?.[index] ?? billing.name,
        ivs: individualValueSpread(31),
        skills: skills.map(move => 'skill_' + move),
      })
      pet.ability = content.index.getSpecies(species).ability[0]
      if (fighter.attack) pet.evs.atk = fighter.attack
      if (slot === quickCat) pet.evs.spe = 32
      if (slot === 1 && arenaWarmup(id, seed)) pet.evs.hp = 32
      return pet
    }
    const team = [member(entrant, 0)]
    if (entrant.reserve) team.push(member(entrant.reserve, 1))
    if (entrant.mark) pets[team[0].id] = { marks: [{ baseId: entrant.mark }] }
    return { id: red ? arenaRed : arenaBlue, name: red ? '红方' : '蓝方', team }
  }
  const redSlot = flipped ? 1 : 0
  const blueSlot = flipped ? 0 : 1
  const red = pair[redSlot]
  const blue = pair[blueSlot]
  const players = [side(redSlot, true), side(blueSlot, false)]
  const turns = id === 's20' ? courtyardTurns : 8
  return {
    players,
    controllers: { [arenaRed]: policyId(red.style), [arenaBlue]: policyId(blue.style) },
    options: {
      timerConfig: { enabled: false },
      scaleStatPenaltiesByLevel: true,
      dualElements: true,
      rngSeed: seed,
      opening: {
        players: {
          // The courtyard also uses this deadline to stop the calls without a KO.
          [arenaRed]: {
            rage: red.rage ?? 20,
            marks: [{ baseId: objectiveMark, params: { objective: JSON.stringify({ kind: 'retreat', turns }) } }],
          },
          [arenaBlue]: { rage: blue.rage ?? 20 },
        },
        pets,
      },
    },
  } satisfies HostBattleInput
}
