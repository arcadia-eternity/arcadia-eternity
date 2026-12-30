import { arenaForms, disguise, growth } from '@arcadia-eternity/expedition-assets/battle/standard/arena'
import { objectiveMark } from '@arcadia-eternity/expedition-assets/battle/world/objectives'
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
const plans = {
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
  bell: ctx => (ctx.turn === 1 ? 'yaoling' : ctx.turn === 2 ? 'zhenling' : 'lingdang'),
  breakfast: ctx => (ctx.turn === 1 ? 'meiweizongzi' : 'danhuangxianrouxian'),
  hammer: () => 'feishi',
  crane: () => 'shahezhiguang',
} satisfies Record<string, Plan>

function policy(plan: Plan): BattlePolicy {
  return {
    decide(ctx) {
      if (ctx.window === 'turn') {
        const id = 'skill_' + plan(ctx)
        const move = ctx.actions.find(a => a.type === 'use-skill' && ctx.skill(a)?.baseId === id)
        if (move) return move
      }
      return battlePolicies.offensive.decide(ctx)
    },
  }
}
export const arenaPolicies = Object.fromEntries(
  Object.entries(plans).map(([name, plan]) => [policyId(name), policy(plan)]),
)

interface Fighter {
  level: number
  nature?: string
  species?: string
  skills?: string[]
  rage?: number
  attack?: number
}
interface Entrant extends Fighter {
  style: keyof typeof plans
  reserve?: Fighter
  mark?: typeof disguise | typeof growth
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
  s10: [
    { style: 'bell', level: 10, species: 'pet_abao', skills: ['yaoling', 'zhenling', 'lingdang'] },
    { ...fast, level: 17 },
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
}

const basics = ['zhuangji', 'suike', 'jianying', 'shazhidanke']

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
  return {
    players,
    controllers: { [arenaRed]: policyId(red.style), [arenaBlue]: policyId(blue.style) },
    options: {
      timerConfig: { enabled: false },
      dualElements: true,
      rngSeed: seed,
      opening: {
        players: {
          // A retreat deadline stops the loop. An arena with survivors on both sides is a void match.
          [arenaRed]: {
            rage: red.rage ?? 20,
            marks: [{ baseId: objectiveMark, params: { objective: JSON.stringify({ kind: 'retreat', turns: 8 }) } }],
          },
          [arenaBlue]: { rage: blue.rage ?? 20 },
        },
        pets,
      },
    },
  } satisfies HostBattleInput
}
