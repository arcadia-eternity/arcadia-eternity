import { trainingStat } from '@arcadia-eternity/const'
import type { PetSchemaType, SkillSchemaType, SpeciesSchemaType } from '@arcadia-eternity/schema'
import { nanoid } from 'nanoid'
import { encounter, souls, spirits } from './world'
import type { Member, Run } from './run'
import { baseLevel, form } from './growth'
import { bossPattern } from './boss'

export function roster(species: SpeciesSchemaType[], skill: (id: string) => SkillSchemaType) {
  const index = new Map(species.filter(row => !row.battleOnly).map(row => [row.num, row]))
  function get(num: number) {
    const row = index.get(num)
    if (!row) throw Error(`远征缺少图鉴编号 ${num}`)
    return row
  }
  function pool(num: number) {
    return [...new Set(get(num).learnable_skills.map(entry => entry.skill_id))].map(id => skill(id))
  }
  function lessons(num: number) {
    const list = get(num).learnable_skills.map(entry => ({ ...entry, level: entry.level ?? 1 }))
    const first = list
      .filter(entry => !entry.hidden && skill(entry.skill_id).category !== 'Climax' && skill(entry.skill_id).power > 0)
      .sort((left, right) => skill(left.skill_id).rage - skill(right.skill_id).rage)
    if (first.length && !first.some(entry => entry.level <= 10 && skill(entry.skill_id).rage <= 20)) first[0].level = 1
    return list
  }
  function loadout(num: number, elite = false, level = 100) {
    const row = get(num)
    const moves = lessons(num)
      .filter(entry => elite || (!entry.hidden && entry.level <= level))
      .map(entry => skill(entry.skill_id))
    const rank = (move: SkillSchemaType) =>
      (move.power * (move.element === row.element ? 1.5 : 1) * move.accuracy) / 100 + (move.priority ?? 0) * 6
    const sorted = moves.sort((left, right) => rank(right) - rank(left))
    const attacks = sorted.filter(move => move.category !== 'Climax' && move.category !== 'Status')
    const climax = sorted.filter(move => move.category === 'Climax')
    const preset = row.presets?.[0]?.fields.skills ?? []
    const boss =
      num === 496
        ? [
            'skill_kuangbaozhiyi',
            'skill_dujizhiyi',
            'skill_mingwangxuanpan',
            'skill_aomanzhiyi',
            'skill_mingwangmieshi',
            'skill_liuyimotianshan',
            'skill_lianyuhaojie',
          ]
        : []
    if (elite && boss.length) {
      if (boss.some(id => !moves.some(move => move.id === id))) throw Error(`首领技能缺失 ${num}`)
      return boss
    }
    const ids = [
      attacks.find(move => move.rage <= 20)?.id,
      ...preset.slice(0, 2),
      attacks[0]?.id,
      ...preset.slice(2),
      attacks.find(move => move.element !== attacks[0]?.element)?.id,
      sorted.find(move => move.category === 'Status')?.id,
      ...attacks.map(move => move.id),
    ]
    const normal = [...new Set(ids)].filter(
      (id): id is string => !!id && moves.some(move => move.id === id && move.category !== 'Climax'),
    )
    return [...normal.slice(0, elite ? 6 : 4), ...climax.slice(0, elite ? 2 : 1).map(move => move.id)]
  }
  function recruit(family: number, level: number): Member {
    const num = form(family, level)
    const known = [
      ...new Set(
        lessons(num)
          .filter(entry => !entry.hidden && entry.level <= level)
          .map(entry => entry.skill_id),
      ),
    ]
    const moves = loadout(num, false, level)
    for (const id of known) {
      if (moves.includes(id)) continue
      const ultimate = skill(id).category === 'Climax'
      if (moves.filter(move => (skill(move).category === 'Climax') === ultimate).length < (ultimate ? 1 : 4))
        moves.push(id)
    }
    if (!moves.length) throw Error(`远征精灵 ${num} 缺少初始技能`)
    return { family, num, level, known, fresh: [], wins: 0, hp: 1, moves, emblem: '', stance: 'swift' }
  }
  const member = (num: number) => recruit(num, 10)
  return { get, skill, pool, loadout, member, recruit, lessons }
}
export type Roster = ReturnType<typeof roster>

export function openingRage(run: Run, catalog: Roster) {
  const alive = run.team.filter(pet => pet.hp > 0)
  const relic = (key: Run['relics'][number]) => run.relics.includes(key)
  const diverse = new Set(alive.map(pet => catalog.get(pet.num).element)).size >= 4
  const relay = run.lastLead !== undefined && run.lastLead !== alive[0].family
  if (run.blessing === 'torrent') return 100
  const crystal = run.blessing === 'crystal' && alive[0].stance === 'swift'
  return Math.min(
    100,
    20 +
      (run.tactic === 'rally' ? 30 : 0) +
      (relic('memory') && alive[0].known.length >= 8 ? 20 : 0) +
      (crystal ? 40 : 0) +
      (relic('relay') && relay ? 25 : 0) +
      (relic('prism') && diverse ? 20 : 0) +
      (relic('ember') && alive[0].hp <= 0.6 ? 35 : 0),
  )
}

export function opponentRage(run: Run) {
  return Math.max(0, encounter(run).rage - (run.tactic === 'pressure' ? 15 : 0))
}

export function battleParty(run: Run, catalog: Roster, name: (num: number) => string) {
  const fight = encounter(run)
  const alive = run.team.filter(pet => pet.hp > 0)
  const relic = (key: Run['relics'][number]) => run.relics.includes(key)
  const rage = openingRage(run, catalog)
  const diversity = new Set(alive.map(pet => catalog.get(pet.num).element)).size
  function build(pet: Member, enemy: boolean): PetSchemaType {
    const { num, moves, stance } = pet
    const row = catalog.get(num)
    const level = pet.level
    const evs = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }
    const physical = num === 496 || (num !== 1000 && row.baseStats.atk >= row.baseStats.spa)
    const trained = !enemy || fight.elite
    if (trained) {
      evs[physical ? 'atk' : 'spa'] = 252
      evs[stance === 'swift' ? 'spe' : 'hp'] = 252
    }
    const bonus = enemy
      ? num === 1000
        ? 2.7
        : num === 496
          ? 1.5
          : [...spirits, ...souls].includes(num)
            ? run.step < 20
              ? 1.12
              : 1.45
            : fight.elite && pet === enemies[0]
              ? 1.18
              : 1
      : (relic('shell') && stance === 'guard' ? 1.25 : 1) *
        (relic('oath') && !pet.emblem ? 1.18 : 1) *
        (relic('crest') && pet.emblem ? 1.12 : 1) *
        (run.tactic === 'guard' ? 1.15 : 1) *
        (run.blessing === 'roots' ? 1 + diversity * 0.07 : run.blessing === 'crystal' && stance === 'guard' ? 1.35 : 1)
    return {
      name: name(num),
      id: nanoid(),
      species: row.id,
      level,
      skills: moves.slice(0, 5),
      nature: 'Hardy',
      evs,
      ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
      ability: row.ability[0],
      emblem: pet.emblem || undefined,
      ...(bonus !== 1 && { maxHp: Math.round(trainingStat('hp', row.baseStats.hp, level, 31, evs.hp, 1) * bonus) }),
    }
  }
  const level = enemyLevel(run)
  const enemies = fight.enemies.map((family, index) => {
    const num = enemyForm(run, family, index)
    const elite = fight.elite && index === 0
    return {
      ...catalog.recruit(family, level),
      num,
      moves: catalog.loadout(num, elite && (level >= 40 || fight.segments >= 3), level),
      emblem: elite ? catalog.get(num).emblem[0] : '',
      stance: num === 1000 || num === 496 ? ('guard' as const) : ('swift' as const),
    }
  })
  const lead = enemies[0]
  const phases = fight.elite ? bossPattern(run, catalog, lead.num, lead.moves, fight.segments) : undefined
  if (phases) lead.moves = [...new Set(phases.flat())]
  return {
    player: alive.map(pet => build(pet, false)),
    opponent: enemies.map(pet => build(pet, true)),
    opening: {
      health: alive.map(pet => pet.hp),
      rage,
      opponentRage: opponentRage(run),
      tactical: fight.elite || run.step >= 6,
      clearStageEffect: 'effect_skill_opponent_clear_stage',
      extraSkills: enemies.map(pet => pet.moves.slice(5)),
      phases,
    },
  }
}

export function enemyLevel(run: Run) {
  const fight = encounter(run)
  return Math.min(100, Math.max(5, baseLevel(run.step) + (run.step >= 46 ? 5 : fight.elite ? -2 : -4)))
}

export function enemyForm(run: Run, family: number, index: number) {
  const fight = encounter(run)
  const evolvedLead = fight.elite && index === 0 && !run.raid && run.step % 10 !== 4
  return evolvedLead || fight.segments >= 3 ? family : form(family, enemyLevel(run))
}
